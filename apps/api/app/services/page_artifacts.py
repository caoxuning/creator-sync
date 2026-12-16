"""Formal page snapshots. Reads only use independently published resources."""
from copy import deepcopy
import hashlib
import json
import logging
from uuid import UUID, uuid4

from pydantic import ValidationError
from sqlalchemy import func, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app import page_schemas as s
from app.errors import ApiError
from app.models import (BrandProject, BrandSubmission, BrandSubmissionMedia, BrandTask,
    CreatorProductionSubmission, CreatorProductionTask, DetailPageDocument, DetailPageVersion, Media, PageArtifact)
from app.services import brand_closure as closure, brand_common, catalog_media, creator_production_common as common
from app.services import creator_production_media as media, detail_page_exporter as exporter, detail_pages as pages


def public_manifest(manifest):
    return [s.ArtifactImageOut.model_validate(item).model_dump(mode='json') for item in manifest]


def digest(content, source_version, manifest):
    value = {'content': content, 'source_version': source_version, 'manifest': manifest}
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode('utf-8')).hexdigest()


def output(db, artifact_id):
    if artifact_id is None:
        return None
    row = db.get(PageArtifact, artifact_id)
    return s.PageArtifactOut(id=row.id, title=row.content['title'], version_id=row.version_id,
        version_sequence=row.version_sequence, source_version=row.source_version, content=row.content,
        manifest=public_manifest(row.manifest), content_sha256=row.content_sha256, created_at=row.created_at)


def cleanup_failed_submission(db, pid, created, copied_ids):
    try:
        bind = db.get_bind()
        db.rollback()
        if not created:
            return
        with Session(bind=bind) as verification:
            verification.connection(execution_options={'isolation_level': 'READ COMMITTED'})
            verification.execute(text("SET LOCAL lock_timeout = '2s'"))
            verification.execute(text("SET LOCAL statement_timeout = '3s'"))
            # A local rollback does not prove an ambiguous server COMMIT ended.
            # This barrier precedes fresh ownership snapshots; no lower-order locks follow.
            project = verification.scalar(select(BrandProject.id).where(BrandProject.id == pid).with_for_update())
            if project is None:
                logging.getLogger(__name__).warning('Artifact compensation deferred; project ownership barrier unavailable')
                return
            owned = set(verification.scalars(select(Media.storage_key).where(Media.storage_key.in_([p.name for p in created]))))
            for path in created:
                identifier = copied_ids.get(path.name)
                if path.name not in owned and identifier is not None and verification.scalar(select(PageArtifact.id)
                        .where(PageArtifact.manifest.contains([{'published_media_id': str(identifier)}])).limit(1)):
                    owned.add(path.name)
            media.cleanup(verification, [path for path in created if path.name not in owned])
    except SQLAlchemyError:
        # Keep unknown files in place, never in a destructive cleanup queue/journal.
        logging.getLogger(__name__).warning('Artifact compensation deferred; published ownership could not be established')


def submit(db, actor, wid, pid, tid, vid, data, root):
    # common.get locks brand -> creator -> project and rechecks current membership.
    try:
        project, cooperation, member = common.get(db, actor, wid, pid, write=True, manager=True)
    except ApiError as exc:
        if exc.code == 'production_not_found':
            pages.missing()
        if exc.code == 'catalog_archived':
            raise ApiError(409, 'project_locked', 'Archived projects are read-only') from None
        raise
    task = db.scalar(select(CreatorProductionTask).where(CreatorProductionTask.id == tid,
        CreatorProductionTask.project_id == pid).with_for_update().execution_options(populate_existing=True))
    if task is None:
        pages.missing()
    payload = {**data.model_dump(mode='json'), 'version_id': str(vid)}
    previous = db.scalar(select(PageArtifact).where(PageArtifact.task_id == tid, PageArtifact.request_id == data.request_id))
    if previous:
        if previous.request_payload != payload:
            pages.conflict('request_conflict')
        result = common.task_output(db, project, task)
        db.commit()
        return result
    document = db.scalar(select(DetailPageDocument).where(DetailPageDocument.task_id == tid,
        DetailPageDocument.project_id == pid, DetailPageDocument.creator_workspace_id == wid))
    version = db.scalar(select(DetailPageVersion).where(DetailPageVersion.id == vid,
        DetailPageVersion.document_id == document.id)) if document else None
    if version is None:
        pages.missing()
    common.editable(task)
    pages.versions(project, task, document, data)
    if version.source_version != project.source_version:
        pages.conflict('source_conflict')
    common.assignee(db, wid, task.assignee_id, required=True)
    delivery = closure.resolve_delivery(db, project, task.deliverable_id)
    if delivery.content_type != 'detail_page':
        pages.conflict('delivery_required')
    closure.check_quantity(db, delivery, 1)
    content = s.PageContent.model_validate(version.content)
    manifest, blobs = pages.resources(db, project, cooperation, content, root, expected=version.manifest)
    images = {(kind, str(row.id)): row for kind, row in pages.references(db, project, cooperation, content)}
    created, copied_ids = [], {}
    try:
        frozen = []
        for item in manifest:
            original = images[(item['kind'], item['id'])]
            key = media.store(root, blobs[(item['kind'], item['id'])], exporter.EXTENSIONS[item['mime_type']], created)
            copied_ids[key] = uuid4()
            image = Media(id=copied_ids[key], workspace_id=project.workspace_id, brand_id=project.brand_id, uploaded_by=actor.id,
                filename=item['name'], storage_key=key, mime_type=item['mime_type'], size=item['size'],
                width=original.width, height=original.height)
            db.add(image)
            db.flush()
            frozen.append({**item, 'published_media_id': str(image.id)})
        artifact = PageArtifact(project_id=pid, task_id=tid, creator_workspace_id=wid, version_id=vid,
            version_sequence=version.sequence, source_version=version.source_version, content=deepcopy(version.content),
            manifest=frozen, content_sha256=digest(version.content, version.source_version, manifest),
            request_id=data.request_id, request_payload=payload)
        db.add(artifact)
        db.flush()
        if task.brand_task_id is None:
            mirror = BrandTask(workspace_id=project.workspace_id, brand_id=project.brand_id, project_id=pid,
                title=task.title, specification=task.specification, due_date=task.due_date, deliverable_id=delivery.id,
                acknowledged_source_version=project.source_version)
            db.add(mirror)
            db.flush()
            task.brand_task_id = mirror.id
        else:
            mirror = db.get(BrandTask, task.brand_task_id)
            common.editable(mirror)
            mirror.title, mirror.specification, mirror.due_date = task.title, task.specification, task.due_date
            mirror.deliverable_id = delivery.id
            mirror.acknowledged_source_version = project.source_version
        sequence = (db.scalar(select(func.max(BrandSubmission.sequence)).where(BrandSubmission.task_id == mirror.id)) or 0) + 1
        formal = BrandSubmission(workspace_id=project.workspace_id, brand_id=project.brand_id, project_id=pid,
            task_id=mirror.id, sequence=sequence, note=data.note, created_by=actor.id, created_by_name=actor.name,
            deliverable_id=delivery.id, declared_quantity=1, source_version=project.source_version, artifact_id=artifact.id)
        db.add(formal)
        db.flush()
        for position, item in enumerate(frozen):
            db.add(BrandSubmissionMedia(workspace_id=project.workspace_id, brand_id=project.brand_id, project_id=pid,
                task_id=mirror.id, submission_id=formal.id, media_id=UUID(item['published_media_id']), position=position))
        db.add(CreatorProductionSubmission(project_id=pid, task_id=tid, brand_submission_id=formal.id,
            media_ids=[], artifact_id=artifact.id))
        mirror.status = task.status = 'submitted'
        brand_common.bump(mirror)
        brand_common.bump(document)
        return common.finish(db, actor, wid, project, cooperation, 'page.submit', task)
    except BaseException:
        cleanup_failed_submission(db, pid, created, copied_ids)
        raise


def formal_context(db, actor, wid, pid, tid, sid, side):
    if side == 'creator':
        try:
            project, _, _ = common.get(db, actor, wid, pid)
        except ApiError as exc:
            if exc.code == 'production_not_found':
                pages.missing()
            raise
        link = db.scalar(select(CreatorProductionSubmission).join(CreatorProductionTask,
            CreatorProductionTask.id == CreatorProductionSubmission.task_id).where(
                CreatorProductionSubmission.project_id == pid, CreatorProductionSubmission.task_id == tid,
                CreatorProductionSubmission.brand_submission_id == sid, CreatorProductionTask.project_id == pid))
        if link is None:
            pages.missing()
        formal = db.scalar(select(BrandSubmission).where(BrandSubmission.id == sid, BrandSubmission.project_id == pid,
            BrandSubmission.workspace_id == project.workspace_id, BrandSubmission.task_id == db.get(CreatorProductionTask, tid).brand_task_id))
        if formal is None or link.artifact_id != formal.artifact_id:
            pages.missing()
    else:
        brand_common.authorize(db, wid, actor)
        project = db.scalar(select(BrandProject).where(BrandProject.id == pid, BrandProject.workspace_id == wid))
        formal = db.scalar(select(BrandSubmission).where(BrandSubmission.id == sid, BrandSubmission.project_id == pid,
            BrandSubmission.task_id == tid, BrandSubmission.workspace_id == wid)) if project else None
    if formal is None or formal.artifact_id is None:
        pages.missing()
    artifact = db.scalar(select(PageArtifact).where(PageArtifact.id == formal.artifact_id, PageArtifact.project_id == pid))
    if artifact is None or (side == 'creator' and (artifact.task_id != tid or artifact.creator_workspace_id != wid)):
        pages.missing()
    return project, formal, artifact


def frozen_resources(db, project, formal, artifact, root, *, only=None, max_bytes=None):
    max_bytes = exporter.MAX_IMAGE_BYTES if max_bytes is None else max_bytes
    try:
        content = s.PageContent.model_validate(artifact.content)
        manifest = public_manifest(artifact.manifest)
        refs = list(dict.fromkeys((block.kind, str(block.media_id)) for block in content.blocks if block.type == 'image'))
        if (len(manifest) > 20 or [(m['kind'], m['id']) for m in manifest] != refs
                or digest(artifact.content, artifact.source_version, manifest) != artifact.content_sha256):
            pages.conflict('reference_invalid')
        ids = [UUID(m['published_media_id']) for m in artifact.manifest]
        if len(set(ids)) != len(ids):
            pages.conflict('reference_invalid')
        pairs = list(db.execute(select(BrandSubmissionMedia, Media).join(Media, Media.id == BrandSubmissionMedia.media_id)
            .where(BrandSubmissionMedia.submission_id == formal.id, BrandSubmissionMedia.task_id == formal.task_id,
                BrandSubmissionMedia.project_id == project.id, BrandSubmissionMedia.workspace_id == project.workspace_id,
                BrandSubmissionMedia.brand_id == project.brand_id, Media.workspace_id == project.workspace_id,
                Media.brand_id == project.brand_id).order_by(BrandSubmissionMedia.position)))
        if [image.id for _, image in pairs] != ids:
            pages.conflict('reference_invalid')
        if sum(m['size'] for m in manifest) > max_bytes:
            pages.conflict('export_limit')
        total, blobs = 0, {}
        for item, (_, image) in zip(manifest, pairs):
            extension = exporter.EXTENSIONS.get(item['mime_type'])
            if (extension is None or item['name'] != item['kind'] + '-' + item['id'] + '.' + extension
                    or image.mime_type != item['mime_type'] or image.size != item['size']):
                pages.conflict('reference_invalid')
            if only is not None and (item['kind'], item['id']) != only:
                continue
            blob = catalog_media.read(image, root)
            total += len(blob)
            if total > max_bytes:
                pages.conflict('export_limit')
            if len(blob) != item['size'] or hashlib.sha256(blob).hexdigest() != item['sha256']:
                pages.conflict('reference_invalid')
            blobs[(item['kind'], item['id'])] = blob
        return content, manifest, blobs
    except (ValidationError, KeyError, ValueError, TypeError):
        pages.conflict('reference_invalid')


def export(db, actor, wid, pid, tid, sid, side, kind, root):
    project, formal, artifact = formal_context(db, actor, wid, pid, tid, sid, side)
    content, manifest, blobs = frozen_resources(db, project, formal, artifact, root)
    return exporter.build(content, manifest, blobs, kind, formal=True)


def image(db, actor, wid, pid, tid, sid, side, kind, source_id, root):
    project, formal, artifact = formal_context(db, actor, wid, pid, tid, sid, side)
    if not any(m.get('kind') == kind and m.get('id') == str(source_id) for m in artifact.manifest):
        pages.missing()
    _, manifest, blobs = frozen_resources(db, project, formal, artifact, root, only=(kind, str(source_id)))
    item = next(m for m in manifest if m['kind'] == kind and m['id'] == str(source_id))
    return blobs[(kind, str(source_id))], item['mime_type']
