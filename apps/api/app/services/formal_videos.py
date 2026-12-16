"""Video-only formal submission; image/page services remain authoritative."""
import hashlib
import re
from uuid import uuid4
from sqlalchemy import func, select, or_

from app.errors import ApiError
from app.models import BrandSubmission, BrandTask, CreatorProductionSubmission
from app.video_models import FormalVideoUpload, FormalSubmissionVideo
from app.video_schemas import VideoOut, ReviewVideoOut
from app.services import brand_closure as closure, catalog_media, creator_production_common as common
from app.services.brand_common import bump
from app.services.common import audit
from app.services.creator_production_media import cleanup

MAX_BYTES = 32 * 1024 * 1024


def storage_path(root, key):
    if not re.fullmatch(r'[0-9a-f]{32}\.mp4', key):
        raise ApiError(409, 'video_reference_invalid', 'Video storage key is invalid')
    path = root / key
    if path.is_symlink() or path.resolve().parent != root.resolve():
        raise ApiError(409, 'video_reference_invalid', 'Video storage path is invalid')
    return path


def find_upload(db, pid, tid, identifier):
    row = db.scalar(select(FormalVideoUpload).where(FormalVideoUpload.id == identifier,
        FormalVideoUpload.project_id == pid, FormalVideoUpload.task_id == tid))
    if row is None:
        common.missing()
    return row


def path_for(row, root):
    path = storage_path(root, row.storage_key)
    if path.is_symlink() or not path.is_file() or path.stat().st_size != row.size:
        raise ApiError(409, 'video_reference_invalid', 'Video file is unavailable')
    digest = hashlib.sha256()
    with path.open('rb') as source:
        for block in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(block)
    if digest.hexdigest() != row.sha256:
        raise ApiError(409, 'video_reference_invalid', 'Video file identity changed')
    return path


def upload(db, actor, wid, pid, tid, file, root):
    from app.services.formal_video_probe import probe
    from app.brand_schemas import VersionInput
    project, _, member = common.get(db, actor, wid, pid, write=True)
    # Reuse task assignment authority without requiring a client-controlled revision on upload.
    from app.models import CreatorProductionTask
    current = db.get(CreatorProductionTask, tid)
    if current is None:
        common.missing()
    row = common.task(db, project, tid, VersionInput(version=current.version), actor, member)
    common.editable(row)
    delivery = closure.resolve_delivery(db, project, row.deliverable_id)
    if delivery.content_type != 'short_video':
        raise ApiError(409, 'video_task_required', 'A short-video delivery task is required')
    if not (file.filename or '').lower().endswith('.mp4') or file.content_type != 'video/mp4':
        raise ApiError(422, 'video_invalid', 'MP4 is required')
    root.mkdir(parents=True, exist_ok=True)
    key = uuid4().hex + '.mp4'
    path = storage_path(root, key)
    created = []
    try:
        size, digest = 0, hashlib.sha256()
        with path.open('xb') as target:
            created.append(path)
            while block := file.file.read(min(1024 * 1024, MAX_BYTES + 1 - size)):
                size += len(block)
                if size > MAX_BYTES:
                    raise ApiError(413, 'video_too_large', 'Video must not exceed 32 MiB')
                target.write(block)
                digest.update(block)
        duration = probe(path)
        video = FormalVideoUpload(project_id=pid, task_id=tid, uploaded_by=actor.id,
            filename=catalog_media.safe_filename(file.filename), storage_key=key, sha256=digest.hexdigest(),
            size=size, duration_ms=duration)
        db.add(video)
        audit(db, actor.id, 'production.video.upload', wid, project_id=str(pid), task_id=str(tid))
        db.flush()
        result = VideoOut.model_validate(video)
        db.commit()
        return result
    except BaseException:
        db.rollback()
        cleanup(db, created)
        raise


def list_uploads(db, actor, wid, pid, tid, offset=0):
    project, _, _ = common.get(db, actor, wid, pid)
    from app.models import CreatorProductionTask
    if db.scalar(select(CreatorProductionTask.id).where(CreatorProductionTask.id == tid,
            CreatorProductionTask.project_id == project.id)) is None:
        common.missing()
    scope = (FormalVideoUpload.project_id == pid, FormalVideoUpload.task_id == tid)
    return {'total': db.scalar(select(func.count()).select_from(FormalVideoUpload).where(*scope)),
        'items': [VideoOut.model_validate(v) for v in db.scalars(select(FormalVideoUpload).where(*scope)
            .order_by(FormalVideoUpload.created_at.desc(), FormalVideoUpload.id).limit(50).offset(offset))]}


def submit(db, actor, wid, pid, tid, data, root):
    project, cooperation, member = common.get(db, actor, wid, pid, write=True, manager=True)
    row = common.task(db, project, tid, data, actor, member, manager=True)
    common.editable(row)
    common.assignee(db, wid, row.assignee_id, required=True)
    delivery = closure.resolve_delivery(db, project, row.deliverable_id)
    if delivery.content_type != 'short_video':
        raise ApiError(409, 'video_task_required', 'A short-video delivery task is required')
    closure.check_quantity(db, delivery, 1)
    video = find_upload(db, pid, tid, data.video_id)
    if db.scalar(select(FormalSubmissionVideo.id).join(BrandSubmission,
            BrandSubmission.id == FormalSubmissionVideo.submission_id).where(
            FormalSubmissionVideo.sha256 == video.sha256, BrandSubmission.project_id == pid,
            or_(BrandSubmission.decision == 'accepted', BrandSubmission.task_id != row.brand_task_id)
            if row.brand_task_id else True).limit(1)):
        raise ApiError(409, 'video_proof_reused', 'This video proof is already bound to another task or accepted')
    path_for(video, root)
    if row.brand_task_id is None:
        mirror = BrandTask(workspace_id=project.workspace_id, brand_id=project.brand_id, project_id=pid,
            title=row.title, specification=row.specification, due_date=row.due_date,
            deliverable_id=delivery.id, acknowledged_source_version=project.source_version)
        db.add(mirror)
        db.flush()
        row.brand_task_id = mirror.id
    else:
        mirror = db.get(BrandTask, row.brand_task_id)
        common.editable(mirror)
        closure.check_execution(db, project, mirror)
    sequence = (db.scalar(select(func.max(BrandSubmission.sequence)).where(BrandSubmission.task_id == mirror.id)) or 0) + 1
    formal = BrandSubmission(workspace_id=project.workspace_id, brand_id=project.brand_id, project_id=pid,
        task_id=mirror.id, sequence=sequence, note=data.note, created_by=actor.id, created_by_name=actor.name,
        deliverable_id=delivery.id, declared_quantity=1, source_version=project.source_version)
    db.add(formal)
    db.flush()
    db.add(FormalSubmissionVideo(submission_id=formal.id, upload_id=video.id,
        sha256=video.sha256, duration_ms=video.duration_ms))
    db.add(CreatorProductionSubmission(project_id=pid, task_id=tid, brand_submission_id=formal.id, media_ids=[]))
    mirror.status = row.status = 'submitted'
    bump(mirror)
    return common.finish(db, actor, wid, project, cooperation, 'video.submit', row)


def formal_pair(db, formal):
    pair = db.execute(select(FormalSubmissionVideo, FormalVideoUpload).join(FormalVideoUpload,
        FormalVideoUpload.id == FormalSubmissionVideo.upload_id).where(FormalSubmissionVideo.submission_id == formal.id,
        FormalVideoUpload.project_id == formal.project_id)).first()
    if pair and (pair[0].sha256 != pair[1].sha256 or pair[0].duration_ms != pair[1].duration_ms):
        raise ApiError(409, 'video_reference_invalid', 'Formal video identity changed')
    return pair


def resources(db, formal):
    pair = formal_pair(db, formal)
    return [ReviewVideoOut(id=pair[0].id, name=pair[1].filename, duration_ms=pair[0].duration_ms)] if pair else []


def formal_path(db, formal, identifier, root):
    pair = formal_pair(db, formal)
    if not pair or pair[0].id != identifier:
        common.missing()
    return path_for(pair[1], root)
