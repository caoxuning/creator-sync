"""Feedback changes formal review counters, never review decisions or private drafts."""
from uuid import NAMESPACE_URL, UUID, uuid4, uuid5

from sqlalchemy import func, select

from app import feedback_schemas as s
from app.errors import ApiError
from app.models import (Brand, BrandProject, BrandSubmission, BrandSubmissionMedia, BrandTask, Cooperation,
    CreatorProductionSubmission, CreatorProductionTask, Media, PageArtifact, SubmissionFeedback, Workspace, now)
from app.services import brand_common, catalog_media, page_artifacts
from app.services.common import access, audit


def missing():
    raise ApiError(404, 'feedback_not_found', 'Formal feedback resource not found')


def conflict(code):
    raise ApiError(409, 'feedback_' + code, 'Feedback changed or is not writable; refresh and retry')


def member(db, actor, wid, side):
    try:
        workspace, membership = access(db, wid, actor)
    except ApiError:
        missing()
    if workspace.kind != ('client' if side == 'brand' else 'creator'):
        missing()
    return membership


def context(db, actor, wid, pid, tid, sid, side, *, write=False):
    membership = member(db, actor, wid, side)
    cooperation = db.scalar(select(Cooperation).where(Cooperation.project_id == pid,
        Cooperation.status == 'confirmed'))
    project = db.scalar(select(BrandProject).where(BrandProject.id == pid))
    if project is None or (side == 'brand' and project.workspace_id != wid) or (
            side == 'creator' and (cooperation is None or cooperation.creator_workspace_id != wid)):
        missing()
    if write:
        # Shared order with reviews, new formal submissions and membership mutations.
        identifiers = [project.workspace_id]
        if cooperation:
            identifiers.append(cooperation.creator_workspace_id)
        for identifier in identifiers:
            db.scalar(select(Workspace).where(Workspace.id == identifier).with_for_update()
                .execution_options(populate_existing=True))
        membership = member(db, actor, wid, side)
        cooperation = db.scalar(select(Cooperation).where(Cooperation.project_id == pid,
            Cooperation.status == 'confirmed').execution_options(populate_existing=True))
        if side == 'creator' and (cooperation is None or cooperation.creator_workspace_id != wid):
            missing()
        project = db.scalar(select(BrandProject).where(BrandProject.id == pid).with_for_update()
            .execution_options(populate_existing=True))
        if membership.role == 'viewer':
            raise ApiError(403, 'forbidden', 'Write permission required')
    if side == 'creator':
        private = db.scalar(select(CreatorProductionTask).where(CreatorProductionTask.id == tid,
            CreatorProductionTask.project_id == pid).execution_options(populate_existing=True))
        link = db.scalar(select(CreatorProductionSubmission).where(CreatorProductionSubmission.task_id == tid,
            CreatorProductionSubmission.project_id == pid, CreatorProductionSubmission.brand_submission_id == sid))
        if private is None or link is None or private.brand_task_id is None:
            missing()
        formal_tid = private.brand_task_id
    else:
        formal_tid = tid
    query = select(BrandTask).where(BrandTask.id == formal_tid, BrandTask.project_id == pid,
        BrandTask.workspace_id == project.workspace_id, BrandTask.brand_id == project.brand_id)
    task = db.scalar((query.with_for_update() if write else query).execution_options(populate_existing=True))
    formal = db.scalar(select(BrandSubmission).where(BrandSubmission.id == sid,
        BrandSubmission.task_id == formal_tid, BrandSubmission.project_id == pid,
        BrandSubmission.workspace_id == project.workspace_id, BrandSubmission.brand_id == project.brand_id)
        .execution_options(populate_existing=True))
    if task is None or formal is None or (side == 'creator' and link.artifact_id != formal.artifact_id):
        missing()
    if formal.artifact_id is not None:
        try:
            page_artifacts.formal_context(db, actor, wid, pid, tid, sid, side)
        except ApiError as exc:
            if exc.status == 404:
                missing()
            raise
    return project, task, formal, membership


def writable(db, project, task, formal, membership):
    from app.services.cooperation_terminations import record
    termination = record(db, project.id)
    if termination and termination.status == 'terminated':
        return False
    latest = db.scalar(select(func.max(BrandSubmission.sequence)).where(BrandSubmission.task_id == task.id))
    brand = db.get(Brand, project.brand_id, populate_existing=True)
    return (membership.role != 'viewer' and project.status == 'active' and not project.creator_completed_at
        and brand is not None and not brand.archived and task.status not in {'accepted', 'cancelled'}
        and formal.sequence == latest and formal.decision in {'pending', 'changes_requested'})


def capabilities(row, side, can_write):
    origin = row.author_side == side
    return {'can_address': can_write and not origin and row.status == 'open',
            'can_resolve': can_write and origin and row.status in {'open', 'addressed'},
            'can_reopen': can_write and origin and row.status in {'addressed', 'resolved'}}


def versions(project, task, data):
    if data.task_version != task.version or data.project_version != project.version:
        conflict('version_conflict')


def resource_id(formal, link):
    return uuid5(NAMESPACE_URL, f'urn:bcp:submission-resource:{formal.id}:{link.media_id}')


def media_pairs(db, project, formal):
    pairs = list(db.execute(select(BrandSubmissionMedia, Media).join(Media, Media.id == BrandSubmissionMedia.media_id)
        .where(BrandSubmissionMedia.submission_id == formal.id, BrandSubmissionMedia.task_id == formal.task_id,
            BrandSubmissionMedia.project_id == project.id, BrandSubmissionMedia.workspace_id == project.workspace_id,
            BrandSubmissionMedia.brand_id == project.brand_id, Media.workspace_id == project.workspace_id,
            Media.brand_id == project.brand_id).order_by(BrandSubmissionMedia.position).limit(21)))
    if len(pairs) > 20:
        raise ApiError(409, 'page_reference_invalid', 'Formal resource set is invalid')
    return pairs


def resources(db, project, formal, root):
    pairs = media_pairs(db, project, formal)
    blocks = []
    if formal.artifact_id:
        artifact = db.get(PageArtifact, formal.artifact_id)
        # Validate the immutable manifest and binding even for metadata-only reads.
        content, _, _ = page_artifacts.frozen_resources(db, project, formal, artifact, root, only=('', ''))
        for block in content.blocks:
            if block.type in {'heading', 'text'}:
                summary = block.text
            elif block.type == 'image':
                summary = block.caption or block.alt
            else:
                summary = '; '.join(' '.join(filter(None, (r.key, r.value, r.unit))) for r in block.rows)
            blocks.append(s.ReviewBlockOut(id=block.id, type=block.type, summary=summary[:240]))
    return [s.ReviewImageOut(id=resource_id(formal, link),
        name=f'Page image {index + 1}' if formal.artifact_id else image.filename,
        mime_type=image.mime_type, width=image.width, height=image.height) for index, (link, image) in enumerate(pairs)], blocks


def read_image(db, project, formal, identifier, root):
    # Enumerate only this formal version's bounded associations. Never reverse-search IDs.
    pair = next(((link, image) for link, image in media_pairs(db, project, formal)
        if resource_id(formal, link) == identifier), None)
    if pair is None:
        missing()
    _, image = pair
    if formal.artifact_id:
        artifact = db.get(PageArtifact, formal.artifact_id)
        page_artifacts.frozen_resources(db, project, formal, artifact, root, only=('', ''))
        item = next((m for m in artifact.manifest if m.get('published_media_id') == str(image.id)), None)
        if item is None:
            raise ApiError(409, 'page_reference_invalid', 'Formal resource binding is invalid')
        _, _, blobs = page_artifacts.frozen_resources(db, project, formal, artifact, root,
            only=(item['kind'], item['id']))
        return blobs[(item['kind'], item['id'])], image.mime_type
    return catalog_media.read(image, root), image.mime_type


def output(db, project, task, formal, membership, side, root):
    from app.services import formal_videos
    can_write = writable(db, project, task, formal, membership)
    images, blocks = resources(db, project, formal, root)
    videos = formal_videos.resources(db, formal)
    image_ids, block_ids = {str(image.id) for image in images}, {str(block.id) for block in blocks}
    rows = db.scalars(select(SubmissionFeedback).where(SubmissionFeedback.submission_id == formal.id,
        SubmissionFeedback.project_id == project.id, SubmissionFeedback.task_id == task.id)
        .order_by(SubmissionFeedback.created_at, SubmissionFeedback.id).limit(501))
    items = []
    for row in rows:
        if row.target['kind'] == 'video' and not any(v.id == UUID(row.target['resource_id'])
                and 0 <= row.target['timestamp_ms'] <= v.duration_ms for v in videos):
            missing()
        if (row.target['kind'] == 'image' and row.target['resource_id'] not in image_ids) or (
                row.target['kind'] == 'block' and row.target['block_id'] not in block_ids):
            missing()
        items.append(brand_common.fields(row, s.FeedbackOut, **capabilities(row, side, can_write)))
    return s.FeedbackWorkspace(task_version=task.version, project_version=project.version,
        submission_id=formal.id, submission_sequence=formal.sequence, decision=formal.decision,
        can_write=can_write, side=side, images=images, blocks=blocks, videos=videos, items=items)


def read(db, actor, wid, pid, tid, sid, side, root):
    project, task, formal, membership = context(db, actor, wid, pid, tid, sid, side)
    return output(db, project, task, formal, membership, side, root)


def image(db, actor, wid, pid, tid, sid, side, identifier, root):
    project, _, formal, _ = context(db, actor, wid, pid, tid, sid, side)
    return read_image(db, project, formal, identifier, root)


def finish(db, actor, wid, project, task, row, action):
    brand_common.bump(project)
    brand_common.bump(task)
    audit(db, actor.id, 'submission.feedback.' + action, wid, project_id=str(project.id),
        task_id=str(task.id), submission_id=str(row.submission_id), feedback_id=str(row.id))
    db.flush()


def create(db, actor, wid, pid, tid, sid, side, data, root):
    project, task, formal, membership = context(db, actor, wid, pid, tid, sid, side, write=True)
    payload = {**data.model_dump(mode='json'), 'submission_id': str(sid)}
    previous = db.scalar(select(SubmissionFeedback).where(SubmissionFeedback.submission_id == sid,
        SubmissionFeedback.author_id == actor.id, SubmissionFeedback.request_id == data.request_id))
    if previous:
        if previous.request_payload != payload:
            conflict('request_conflict')
        result = output(db, project, task, formal, membership, side, root)
        db.commit()
        return result
    if not writable(db, project, task, formal, membership):
        conflict('locked')
    versions(project, task, data)
    images, blocks = resources(db, project, formal, root)
    if data.target.kind == 'block':
        if data.target.block_id not in {block.id for block in blocks}:
            missing()
    elif data.target.kind == 'video':
        from app.services import formal_videos
        video = next((v for v in formal_videos.resources(db, formal) if v.id == data.target.resource_id), None)
        if video is None:
            missing()
        if data.target.timestamp_ms > video.duration_ms:
            conflict('timestamp_invalid')
        formal_videos.formal_path(db, formal, video.id, root)
    else:
        if data.target.resource_id not in {image.id for image in images}:
            missing()
        read_image(db, project, formal, data.target.resource_id, root)
    if db.scalar(select(func.count()).select_from(SubmissionFeedback)
            .where(SubmissionFeedback.submission_id == sid)) >= 500:
        conflict('limit')
    row = SubmissionFeedback(project_id=pid, task_id=task.id, submission_id=sid,
        author_workspace_id=wid, author_id=actor.id, author_name=actor.name, author_side=side,
        target=data.target.model_dump(mode='json'), comment=data.comment,
        request_id=data.request_id, request_payload=payload)
    db.add(row)
    db.flush()
    finish(db, actor, wid, project, task, row, 'create')
    result = output(db, project, task, formal, membership, side, root)
    db.commit()
    return result


def change_status(db, actor, wid, pid, tid, sid, side, fid, data, root):
    project, task, formal, membership = context(db, actor, wid, pid, tid, sid, side, write=True)
    row = db.scalar(select(SubmissionFeedback).where(SubmissionFeedback.id == fid,
        SubmissionFeedback.submission_id == sid, SubmissionFeedback.task_id == task.id,
        SubmissionFeedback.project_id == pid).with_for_update().execution_options(populate_existing=True))
    if row is None:
        missing()
    if not writable(db, project, task, formal, membership):
        conflict('locked')
    versions(project, task, data)
    if row.version != data.version:
        conflict('version_conflict')
    origin = row.author_side == side
    if (data.status == 'addressed' and origin) or (data.status in {'open', 'resolved'} and not origin):
        raise ApiError(403, 'forbidden', 'Only the appropriate cooperation side may change this state')
    allowed = {'addressed': not origin and row.status == 'open',
               'resolved': origin and row.status in {'open', 'addressed'},
               'open': origin and row.status in {'addressed', 'resolved'}}
    if not allowed[data.status]:
        conflict('state_invalid')
    if len(row.events) >= 50:
        conflict('limit')
    row.events = [*row.events, {'id': str(uuid4()), 'actor_id': str(actor.id), 'actor_name': actor.name, 'side': side,
        'from_status': row.status, 'to_status': data.status, 'note': data.note, 'created_at': now().isoformat()}]
    row.status = data.status
    brand_common.bump(row)
    finish(db, actor, wid, project, task, row, 'status')
    result = output(db, project, task, formal, membership, side, root)
    db.commit()
    return result
