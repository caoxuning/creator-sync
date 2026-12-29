"""Private task documents; snapshots and exports never create formal submissions."""
from copy import deepcopy
import hashlib
from uuid import UUID

from sqlalchemy import func, select

from app import page_schemas as s
from app.errors import ApiError
from app.models import BrandDeliverable, CooperationMedia, CreatorProductionTask, CreatorProductionUpload, DetailPageDocument, DetailPageVersion, Media
from app.services import catalog_media, creator_production_common as common, detail_page_exporter as exporter
from app.services.brand_common import bump, fields
from app.services.common import audit
from app.services.creative_planning import locked as project_locked


def missing():
    raise ApiError(404, 'page_not_found', 'Detail page resource not found')


def conflict(code):
    raise ApiError(409, 'page_' + code, 'Detail page changed or cannot accept this command; refresh and recheck')


def can_write(actor, member, task):
    return member.role in {'owner', 'admin'} or (member.role == 'member' and task.assignee_id == actor.id)


def context(db, actor, wid, pid, tid, *, write=False):
    try:
        project, cooperation, member = common.get(db, actor, wid, pid, write=write)
    except ApiError as exc:
        if exc.code == 'production_not_found':
            missing()
        if exc.code == 'catalog_archived':
            raise ApiError(409, 'project_locked', 'Archived projects are read-only') from None
        raise
    query = select(CreatorProductionTask).where(CreatorProductionTask.id == tid, CreatorProductionTask.project_id == pid)
    task = db.scalar((query.with_for_update() if write else query).execution_options(populate_existing=True))
    if task is None:
        missing()
    delivery = db.scalar(select(BrandDeliverable).where(BrandDeliverable.id == task.deliverable_id, BrandDeliverable.project_id == pid))
    if delivery is None or delivery.content_type != 'detail_page':
        conflict('delivery_required')
    if write:
        if not can_write(actor, member, task):
            raise ApiError(403, 'forbidden', 'Only the current assignee or a manager may edit this task')
        common.editable(task)
    document = db.scalar(select(DetailPageDocument).where(DetailPageDocument.task_id == tid, DetailPageDocument.project_id == pid,
                         DetailPageDocument.creator_workspace_id == wid).execution_options(populate_existing=True))
    return project, cooperation, member, task, document


def history(db, document):
    return list(db.scalars(select(DetailPageVersion).where(DetailPageVersion.document_id == document.id)
                .order_by(DetailPageVersion.sequence.desc()))) if document else []


def output(db, actor, project, cooperation, member, task, document):
    from app.services import brand_closure as closure, cooperation_terminations
    locked = project_locked(db, project) or task.status not in common.EDITABLE
    termination = cooperation_terminations.record(db, project.id)
    evidence_closed = bool(termination is not None and termination.status == 'terminated')
    editable = not locked and can_write(actor, member, task)
    saved = history(db, document)
    delivery = db.get(BrandDeliverable, task.deliverable_id)
    can_submit = (not locked and member.role in {'owner', 'admin'} and task.assignee_id is not None
        and closure.assignee_eligible(db, cooperation.creator_workspace_id, task.assignee_id)
        and any(row.source_version == project.source_version for row in saved)
        and delivery.required_quantity > closure.accepted_quantity(db, delivery.id))
    return s.PageWorkspace(project_id=project.id, task_id=task.id, cooperation_id=cooperation.id,
        version=document.version if document else 0, task_version=task.version, project_version=project.version,
        source_version=project.source_version, draft_source_version=document.draft_source_version if document else None,
        draft=document.draft if document else None, versions=[fields(row, s.PageVersionOut) for row in saved],
        can_edit=editable, can_snapshot=editable, can_submit=can_submit, locked=locked,
        evidence_closed=evidence_closed)


def get(db, actor, wid, pid, tid):
    return output(db, actor, *context(db, actor, wid, pid, tid))


def versions(project, task, document, data):
    if (project.version != data.project_version or task.version != data.task_version
            or (document.version if document else 0) != data.version):
        conflict('version_conflict')
    if project.source_version != data.source_version:
        conflict('source_conflict')


def shared_images(db, cooperation):
    ids = [UUID(item['id']) for item in cooperation.shared_media_snapshot]
    rows = {row.id: row for row in db.scalars(select(Media).join(CooperationMedia, CooperationMedia.media_id == Media.id)
            .where(CooperationMedia.cooperation_id == cooperation.id, Media.workspace_id == cooperation.brand_workspace_id, Media.id.in_(ids)))}
    return [rows[mid] for mid in dict.fromkeys(ids) if mid in rows]


def references(db, project, cooperation, content):
    refs = list(dict.fromkeys((block.kind, block.media_id) for block in content.blocks if block.type == 'image'))
    shared = {row.id: row for row in shared_images(db, cooperation)} if any(k == 'shared' for k, _ in refs) else {}
    ids = [mid for kind, mid in refs if kind == 'upload']
    uploads = {row.id: row for row in db.scalars(select(CreatorProductionUpload)
               .where(CreatorProductionUpload.project_id == project.id, CreatorProductionUpload.id.in_(ids)))} if ids else {}
    result = []
    for kind, mid in refs:
        row = (shared if kind == 'shared' else uploads).get(mid)
        if row is None:
            conflict('reference_invalid')
        result.append((kind, row))
    return result


def images(db, actor, wid, pid, tid, kind, limit, offset):
    project, cooperation, _, _, _ = context(db, actor, wid, pid, tid)
    shared = shared_images(db, cooperation) if kind in {'all', 'shared'} else []
    query = select(CreatorProductionUpload).where(CreatorProductionUpload.project_id == pid)
    count = db.scalar(select(func.count()).select_from(query.subquery())) if kind in {'all', 'upload'} else 0
    items = [fields(row, s.PageImageOut, kind='shared') for row in shared[offset:offset + limit]]
    if count and len(items) < limit:
        uploads = db.scalars(query.order_by(CreatorProductionUpload.created_at.desc(), CreatorProductionUpload.id.desc())
                             .offset(max(0, offset - len(shared))).limit(limit - len(items)))
        items.extend(fields(row, s.PageImageOut, kind='upload') for row in uploads)
    return s.PageImagePage(items=items, total=len(shared) + count)


def resources(db, project, cooperation, content, root, expected=None):
    rows = references(db, project, cooperation, content)
    if sum(row.size for _, row in rows) > exporter.MAX_IMAGE_BYTES:
        conflict('export_limit')
    total, manifest, blobs = 0, [], {}
    for kind, row in rows:
        extension = exporter.EXTENSIONS.get(row.mime_type)
        if extension is None:
            conflict('reference_invalid')
        data = catalog_media.read(row, root)
        total += len(data)
        if total > exporter.MAX_IMAGE_BYTES:
            conflict('export_limit')
        manifest.append({'kind': kind, 'id': str(row.id), 'name': kind + '-' + str(row.id) + '.' + extension,
                         'mime_type': row.mime_type, 'size': len(data), 'sha256': hashlib.sha256(data).hexdigest()})
        blobs[(kind, str(row.id))] = data
    if expected is not None and manifest != expected:
        conflict('reference_invalid')
    return manifest, blobs


def finish(db, actor, wid, project, cooperation, member, task, document, action, *, created=False, snapshot=None):
    bump(project)
    bump(task)
    if not created:
        bump(document)
    db.flush()
    audit(db, actor.id, 'page.' + action, wid, project_id=str(project.id), task_id=str(task.id), document_id=str(document.id),
          **({'version_id': str(snapshot.id)} if snapshot else {}))
    result = output(db, actor, project, cooperation, member, task, document)
    db.commit()
    return result


def save_draft(db, actor, wid, pid, tid, data):
    project, cooperation, member, task, document = context(db, actor, wid, pid, tid, write=True)
    versions(project, task, document, data)
    references(db, project, cooperation, data.content)
    created = document is None
    if created:
        document = DetailPageDocument(task_id=tid, project_id=pid, creator_workspace_id=wid)
        db.add(document)
    document.draft = data.content.model_dump(mode='json')
    document.draft_source_version = project.source_version
    return finish(db, actor, wid, project, cooperation, member, task, document, 'draft.save', created=created)


def snapshot(db, actor, wid, pid, tid, data, root):
    project, cooperation, member, task, document = context(db, actor, wid, pid, tid, write=True)
    payload = data.model_dump(mode='json')
    if document:
        existing = db.scalar(select(DetailPageVersion).where(DetailPageVersion.document_id == document.id, DetailPageVersion.request_id == data.request_id))
        if existing:
            if existing.request_payload != payload:
                conflict('request_conflict')
            result = output(db, actor, project, cooperation, member, task, document)
            db.commit()
            return result
    versions(project, task, document, data)
    if document is None:
        conflict('empty')
    if document.draft_source_version != project.source_version:
        conflict('source_conflict')
    content = s.PageContent.model_validate(document.draft)
    if not content.blocks:
        conflict('empty')
    rows = history(db, document)
    if len(rows) >= 50:
        conflict('snapshot_limit')
    manifest, _ = resources(db, project, cooperation, content, root)
    row = DetailPageVersion(document_id=document.id, sequence=max((r.sequence for r in rows), default=0) + 1,
        request_id=data.request_id, request_payload=payload, content=deepcopy(document.draft), source_version=project.source_version, manifest=manifest)
    db.add(row)
    return finish(db, actor, wid, project, cooperation, member, task, document, 'snapshot', snapshot=row)


def export(db, actor, wid, pid, tid, vid, kind, root):
    project, cooperation, _, _, document = context(db, actor, wid, pid, tid)
    row = db.scalar(select(DetailPageVersion).where(DetailPageVersion.id == vid, DetailPageVersion.document_id == document.id)) if document else None
    if row is None:
        missing()
    content = s.PageContent.model_validate(row.content)
    manifest, blobs = resources(db, project, cooperation, content, root, expected=row.manifest)
    return exporter.build(content, manifest, blobs, kind)
