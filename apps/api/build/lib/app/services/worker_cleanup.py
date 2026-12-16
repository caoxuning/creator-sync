"""Bounded cleanup of durable catalog obligations; no queue-supplied paths."""
import logging

from sqlalchemy import exists, select

from app.models import MediaCleanup
from app.services import catalog_media
from app.services.catalog_cleanup_journal import restore


def validate_limit(limit):
    if type(limit) is not int or not 1 <= limit <= 100:
        raise ValueError("invalid_cleanup_limit")
    return limit


def run_cleanup(database, root, limit):
    validate_limit(limit)
    try:
        with database.sessions() as db:
            try:
                restore(db, root)
                result = catalog_media.retry_cleanup(db, root, limit)
                result['queue_empty'] = not db.scalar(select(exists().where(MediaCleanup.id.is_not(None))))
            except Exception:
                db.rollback()
                raise
    except Exception:
        raise RuntimeError('cleanup_unavailable') from None
    if result['pending']:
        raise RuntimeError('cleanup_pending')
    return result


def enqueue_best_effort(settings, limit=100):
    try:
        from app.worker import create_worker
        worker = create_worker(settings)
        try:
            return worker.send_task('bcp.media.cleanup', kwargs={'limit': validate_limit(limit)}, queue='bcp.maintenance', retry=False).id
        finally:
            worker.close()
    except Exception:
        logging.getLogger(__name__).warning('cleanup_enqueue_deferred')
        return None
