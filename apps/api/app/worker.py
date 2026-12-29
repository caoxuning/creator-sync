"""Linux Celery entry point. The database outbox, not Redis, owns cleanup duty."""
import logging
import ssl

from celery import Celery, signals
from kombu import Queue

from app.config import Settings
from app.db import Database
from app.services import evidence_cleanup, evidence_index, security_log, worker_cleanup
from app.services.worker_runtime import SafeWorkerFormatter


@signals.setup_logging.connect
def safe_worker_logging(**kwargs):
    # Celery/transport tracebacks and connection banners can contain private URLs.
    handler = logging.StreamHandler()
    handler.setFormatter(SafeWorkerFormatter())
    logging.basicConfig(level=kwargs.get('loglevel') or logging.WARNING, handlers=[handler], force=True)
    for name in ('celery', 'celery.task', 'celery.worker', 'kombu', 'redis'):
        logger = logging.getLogger(name)
        logger.handlers.clear()
        logger.propagate = True


def create_worker(settings=None):
    settings = settings or Settings()
    worker = Celery('bcp', broker=settings.redis_url)
    # Override the scheme handler, not backend_cls: Celery must retain the URL.
    worker.loader.override_backends = {
        **worker.loader.override_backends,
        'redis': 'app.services.worker_runtime:SafeRedisBackend',
        'rediss': 'app.services.worker_runtime:SafeRedisBackend',
    }
    worker.conf.update(
        result_backend=settings.redis_result_url,
        task_default_queue='bcp.maintenance',
        task_queues=(Queue('bcp.maintenance'),),
        task_create_missing_queues=False,
        task_routes={'bcp.media.cleanup': {'queue': 'bcp.maintenance'},
                     'bcp.evidence.index': {'queue': 'bcp.maintenance'},
                     'bcp.evidence.cleanup': {'queue': 'bcp.maintenance'},
                     'bcp.security.cleanup': {'queue': 'bcp.maintenance'}},
        task_serializer='json', result_serializer='json',
        accept_content=['json'], result_accept_content=['json'],
        task_acks_late=True, task_reject_on_worker_lost=True,
        worker_prefetch_multiplier=1, task_track_started=True,
        task_send_sent_event=False, worker_send_task_events=False,
        result_expires=604800, task_remote_tracebacks=False,
        broker_connection_timeout=2, broker_connection_max_retries=None,
        broker_connection_retry=True, broker_connection_retry_on_startup=True,
        broker_transport_options={'visibility_timeout': 600, 'socket_connect_timeout': 2, 'socket_timeout': 2, 'max_retries': 0},
        result_backend_transport_options={'visibility_timeout': 600, 'retry_policy': {'timeout': 2, 'max_retries': 0}},
        visibility_timeout=600, redis_socket_connect_timeout=2, redis_socket_timeout=2,
        redis_retry_on_timeout=False, result_backend_always_retry=False,
        task_publish_retry=False,
        beat_schedule={'media-cleanup': {'task': 'bcp.media.cleanup', 'schedule': settings.cleanup_interval, 'kwargs': {'limit': 100}, 'options': {'queue': 'bcp.maintenance', 'expires': settings.cleanup_interval}},
                       'evidence-cleanup': {'task': 'bcp.evidence.cleanup', 'schedule': settings.cleanup_interval, 'kwargs': {'limit': 100}, 'options': {'queue': 'bcp.maintenance', 'expires': settings.cleanup_interval}},
                       'security-cleanup': {'task': 'bcp.security.cleanup', 'schedule': settings.cleanup_interval, 'kwargs': {'limit': 100}, 'options': {'queue': 'bcp.maintenance', 'expires': settings.cleanup_interval}}},
    )
    if settings.redis_url.startswith('rediss:'):
        worker.conf.broker_use_ssl = {'ssl_cert_reqs': ssl.CERT_REQUIRED}
        worker.conf.redis_backend_use_ssl = {'ssl_cert_reqs': ssl.CERT_REQUIRED}

    @worker.task(bind=True, shared=False, name='bcp.media.cleanup', soft_time_limit=40, time_limit=45, max_retries=3)
    def cleanup(self, limit=100):
        worker_cleanup.validate_limit(limit)
        try:
            database = Database(settings.database_url)
            try:
                return worker_cleanup.run_cleanup(database, settings.catalog_storage_dir, limit)
            finally:
                database.engine.dispose()
        except Exception as error:
            code = str(error) if isinstance(error, RuntimeError) and str(error) in {'cleanup_pending', 'cleanup_unavailable'} else 'cleanup_unavailable'
        # Retry outside the except block so raw errors cannot appear as context.
        raise self.retry(exc=RuntimeError(code), countdown=5) from None

    @worker.task(bind=True, shared=False, name='bcp.evidence.cleanup', soft_time_limit=40, time_limit=45, max_retries=3)
    def cleanup_evidence(self, limit=100):
        evidence_cleanup.validate_limit(limit)
        try:
            database = Database(settings.database_url)
            try:
                return evidence_cleanup.run_cleanup(database, limit)
            finally:
                database.engine.dispose()
        except Exception as error:
            code = str(error) if isinstance(error, RuntimeError) and str(error) == 'evidence_cleanup_unavailable' else 'evidence_cleanup_unavailable'
        # Retry outside the except block so raw errors cannot leak.
        raise self.retry(exc=RuntimeError(code), countdown=5) from None

    @worker.task(bind=True, shared=False, name='bcp.security.cleanup', soft_time_limit=40, time_limit=45, max_retries=3)
    def cleanup_security(self, limit=100):
        security_log.validate_policy(settings.security_log_retention_days, limit)
        try:
            database = Database(settings.database_url)
            try:
                return security_log.run_cleanup(database, settings.security_log_retention_days, limit)
            finally:
                database.engine.dispose()
        except Exception:
            pass
        # Retry outside the except block so raw errors cannot leak.
        raise self.retry(exc=RuntimeError('security_cleanup_unavailable'), countdown=5) from None

    @worker.task(bind=True, shared=False, name='bcp.evidence.index', soft_time_limit=300, time_limit=330, max_retries=3)
    def index_evidence(self, workspace_id, project_id, task_id):
        ids = evidence_index.validate_job(workspace_id, project_id, task_id)
        try:
            database = Database(settings.database_url)
            try:
                return evidence_index.run_index_build(database, settings, *ids)
            finally:
                database.engine.dispose()
        except Exception as error:
            code = str(error) if isinstance(error, RuntimeError) and str(error) in {
                'evidence_index_not_found', 'evidence_index_unavailable'} else 'evidence_index_unavailable'
        # Retry outside the except block so raw errors/results cannot leak.
        raise self.retry(exc=RuntimeError(code), countdown=5) from None

    return worker


celery_app = create_worker()
app = celery_app
