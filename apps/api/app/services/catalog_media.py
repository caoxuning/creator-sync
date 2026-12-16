import re
import logging
import warnings
from io import BytesIO
from pathlib import Path
from uuid import uuid4
from urllib.parse import unquote

from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import exists, select

from app.catalog_schemas import MediaInput
from app.errors import ApiError
from app.models import BrandBriefMedia, BrandSourceMedia, BrandSubmissionMedia, ContentPlanItemMedia, CooperationMedia, Media, MediaCleanup
from app.services import catalog
from app.services.common import audit, require_manager

MAX_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 12_000_000
FORMATS = {"JPEG": ("image/jpeg", "jpg"), "PNG": ("image/png", "png"), "WEBP": ("image/webp", "webp")}


def storage_error():
    return ApiError(503, "storage_unavailable", "Image storage is unavailable")


def too_large():
    return ApiError(413, "image_too_large", "Image exceeds size limits")


class BoundedImageBuffer(BytesIO):
    def __init__(self, max_bytes=MAX_BYTES):
        super().__init__()
        self.max_bytes = max_bytes

    def write(self, data):
        if self.tell() + len(data) > self.max_bytes:
            raise too_large()
        return super().write(data)


def decode(file, *, max_bytes=MAX_BYTES):
    raw = bytearray()
    while True:
        chunk = file.read(min(65536, max_bytes + 1 - len(raw)))
        if not chunk:
            break
        raw.extend(chunk)
        if len(raw) > max_bytes:
            raise too_large()
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(raw), formats=list(FORMATS)) as probe:
                fmt = probe.format
                if probe.width * probe.height > MAX_PIXELS:
                    raise too_large()
                if probe.width < 1 or probe.height < 1:
                    raise ValueError
                probe.verify()
            with Image.open(BytesIO(raw), formats=list(FORMATS)) as decoded:
                decoded.load()
                oriented = ImageOps.exif_transpose(decoded)
                mode = "RGBA" if fmt != "JPEG" and ("A" in oriented.getbands() or "transparency" in oriented.info) else "RGB"
                converted = oriented.convert(mode)
                # A fresh pixel-only image prevents EXIF/ICC/text metadata propagation.
                with Image.new(mode, converted.size) as clean, BoundedImageBuffer(max_bytes) as output:
                    clean.paste(converted)
                    clean.save(output, format=fmt)
                    return output.getvalue(), *FORMATS[fmt], clean.width, clean.height
    except (Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise too_large() from None
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError, EOFError, OverflowError):
        raise ApiError(422, "invalid_image", "A valid JPEG, PNG or WebP image is required") from None


def path_for(root: Path, key: str):
    if not re.fullmatch(r"[0-9a-f]{32}\.(jpg|png|webp)", key):
        raise storage_error()
    path = root / key
    if path.is_symlink() or path.resolve().parent != root.resolve():
        raise storage_error()
    return path


def safe_filename(filename):
    if not filename or "\x00" in unquote(filename):
        raise ApiError(422, "invalid_input", "Request data is invalid")
    name = re.split(r"[/\\]", filename)[-1].strip()
    if not name or name in {".", ".."} or len(name) > 255 or any(ord(char) < 32 for char in name):
        raise ApiError(422, "invalid_input", "Request data is invalid")
    return name


def create(db, actor, wid, data, file, root):
    catalog.authorize(db, wid, actor, write=True, manager=data.product_id is None)
    catalog.media_parents(db, wid, data, writable=True)
    filename = safe_filename(file.filename)
    try:
        content, mime, extension, width, height = decode(file.file)
    except OSError:
        raise storage_error() from None
    key = uuid4().hex + "." + extension
    path = path_for(root, key)
    created = False
    try:
        root.mkdir(parents=True, exist_ok=True)
        with path.open("xb") as target:
            created = True
            target.write(content)
    except OSError:
        if created:
            path.unlink(missing_ok=True)
        raise storage_error() from None
    try:
        row = Media(workspace_id=wid, uploaded_by=actor.id, filename=filename, storage_key=key, mime_type=mime, size=len(content), width=width, height=height, **data.model_dump())
        db.add(row)
        db.flush()
        return catalog.finish(db, actor, wid, row, "media.create")
    except BaseException:
        db.rollback()
        try:
            path.unlink(missing_ok=True)
        except OSError:
            raise storage_error() from None
        raise


def read(row, root):
    try:
        path = path_for(root, row.storage_key)
        with path.open("rb") as source:
            data = source.read(MAX_BYTES + 1)
        if len(data) != row.size or len(data) > MAX_BYTES:
            raise storage_error()
        return data
    except OSError:
        raise storage_error() from None


def effectivity(row):
    return {'media_id': row.id, 'effective': row.effective, 'version': row.version}


def update_effectivity(db, actor, wid, mid, data):
    member = catalog.authorize(db, wid, actor, write=True)
    row = catalog.find(db, Media, wid, mid)
    if row.product_id is None:
        require_manager(member)
    if member.role not in {'owner', 'admin'} and row.uploaded_by != actor.id:
        raise ApiError(403, 'forbidden', 'Only a manager or uploader may change image effectivity')
    catalog.media_parents(db, wid, row, writable=True)
    catalog.check_version(row, data)
    row.effective = data.effective
    row.version += 1
    audit(db, actor.id, 'catalog.media.effectivity', wid, media_id=str(row.id))
    db.flush()
    result = effectivity(row)
    db.commit()
    return result


def delete(db, actor, wid, mid, root, *, defer_cleanup=False):
    member = catalog.authorize(db, wid, actor, write=True)
    row = catalog.find(db, Media, wid, mid)
    if row.product_id is None:
        require_manager(member)
    if member.role not in {"owner", "admin"} and row.uploaded_by != actor.id:
        raise ApiError(403, "forbidden", "Only a manager or uploader may delete this image")
    catalog.media_parents(db, wid, MediaInput(brand_id=row.brand_id, product_id=row.product_id, sku_id=row.sku_id), writable=True)
    if db.scalar(select(exists().where(ContentPlanItemMedia.media_id == mid))):
        raise ApiError(409, "media_in_use", "Image is referenced by a content plan item")
    if db.scalar(select(exists().where(BrandBriefMedia.media_id == mid))):
        raise ApiError(409, "media_in_use", "Image is referenced by a brief")
    if db.scalar(select(exists().where(BrandSubmissionMedia.media_id == mid))):
        raise ApiError(409, "media_in_use", "Image is protected by delivery evidence")
    if db.scalar(select(exists().where(BrandSourceMedia.media_id == mid))):
        raise ApiError(409, "media_in_use", "Image is protected by project source history")
    if db.scalar(select(exists().where(CooperationMedia.media_id == mid))):
        raise ApiError(409, "media_in_use", "Image is protected by cooperation sharing history")
    # Logical deletion and the durable cleanup obligation commit atomically.
    # Bytes remain private and untouched until that commit succeeds.
    try:
        audit(db, actor.id, "catalog.media.delete", wid, media_id=str(row.id))
        db.add(MediaCleanup(storage_key=row.storage_key))
        db.delete(row)
        db.flush()
        db.commit()
    except BaseException:
        db.rollback()
        raise
    # Cleanup must not turn a committed logical deletion into a failed command.
    if not defer_cleanup:
        retry_cleanup_best_effort(db, root)
    return {"ok": True}


def retry_cleanup(db, root, limit=100):
    rows = list(db.scalars(select(MediaCleanup).order_by(MediaCleanup.attempts, MediaCleanup.created_at, MediaCleanup.id).limit(limit).with_for_update(skip_locked=True)))
    completed = 0
    for row in rows:
        try:
            path_for(root, row.storage_key).unlink(missing_ok=True)
        except (OSError, ApiError):
            row.attempts += 1
            row.last_error = "storage_unavailable"
        else:
            db.delete(row)
            completed += 1
    db.commit()
    return {"processed": len(rows), "completed": completed, "pending": len(rows) - completed}


def retry_cleanup_best_effort(db, root):
    from sqlalchemy.exc import SQLAlchemyError
    from app.services.catalog_cleanup_journal import restore
    try:
        restore(db, root)
        return retry_cleanup(db, root)
    except Exception:
        # Do not expose file paths, driver messages or credentials in cleanup logs.
        logging.getLogger(__name__).warning("Private media cleanup deferred; durable retry records retained")
        try:
            db.rollback()
        except SQLAlchemyError:
            pass
        return None
