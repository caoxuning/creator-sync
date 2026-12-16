from uuid import uuid4

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import SQLAlchemyError

from app import production_schemas as s
from app.errors import ApiError
from app.models import CreatorProductionUpload, Media, MediaCleanup
from app.services import catalog_media as media
from app.services import creator_production_common as common
from app.services.common import audit


def cleanup(db, paths):
    failed_keys = set()
    for path in paths:
        try:
            path.unlink(missing_ok=True)
        except OSError:
            failed_keys.add(path.name)
    if failed_keys:
        # The business transaction has rolled back; commit retry obligations separately.
        try:
            db.execute(insert(MediaCleanup).values([
                {'storage_key': key, 'attempts': 1, 'last_error': 'storage_unavailable'}
                for key in sorted(failed_keys)
            ]).on_conflict_do_nothing(index_elements=['storage_key']))
            db.commit()
        except SQLAlchemyError:
            try:
                db.rollback()
            except SQLAlchemyError:
                pass
            from app.services.catalog_cleanup_journal import record
            record(paths[0].parent, failed_keys)
        raise media.storage_error() from None


def store(root, content, extension, created):
    key = uuid4().hex + '.' + extension
    path = media.path_for(root, key)
    try:
        root.mkdir(parents=True, exist_ok=True)
        with path.open('xb') as target:
            created.append(path)
            target.write(content)
    except OSError:
        raise media.storage_error() from None
    return key


def upload(db, actor, wid, pid, file, root):
    project, _, member = common.get(db, actor, wid, pid, write=True)
    if member.role == 'member' and not any(row.assignee_id == actor.id and row.status in common.EDITABLE for row in common.tasks(db, project)):
        raise ApiError(403, 'forbidden', 'A current assigned editable task is required')
    filename = media.safe_filename(file.filename)
    try:
        content, mime, extension, width, height = media.decode(file.file)
    except OSError:
        raise media.storage_error() from None
    created = []
    try:
        key = store(root, content, extension, created)
        row = CreatorProductionUpload(project_id=pid, uploaded_by=actor.id, filename=filename, storage_key=key, mime_type=mime, size=len(content), width=width, height=height)
        db.add(row)
        audit(db, actor.id, 'production.upload', wid, project_id=str(pid))
        db.flush()
        result = s.UploadOut.model_validate(row)
        db.commit()
        return result
    except BaseException:
        db.rollback()
        cleanup(db, created)
        raise


def read(db, actor, wid, pid, mid, root):
    project, _, _ = common.get(db, actor, wid, pid)
    row = common.uploads(db, project, [mid])[0]
    return media.read(row, root), row.mime_type


def publish(db, actor, project, image, root, created):
    # Stable mapping is essential: repeated use must not mint a new proof identity.
    if image.published_media_id:
        return image.published_media_id
    content = media.read(image, root)
    key = store(root, content, image.storage_key.rsplit('.', 1)[1], created)
    row = Media(workspace_id=project.workspace_id, brand_id=project.brand_id, uploaded_by=actor.id,
        filename=image.filename, storage_key=key, mime_type=image.mime_type, size=image.size, width=image.width, height=image.height)
    db.add(row)
    db.flush()
    image.published_media_id = row.id
    return row.id
