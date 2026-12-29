"""Do not persist tracebacks or raw backend/task exceptions in Redis results."""
import json
import logging
from uuid import UUID

from celery.backends.redis import RedisBackend

SAFE_ERRORS = {'cleanup_pending', 'cleanup_unavailable', 'invalid_cleanup_limit',
               'evidence_index_not_found', 'evidence_index_unavailable', 'invalid_evidence_index_job',
               'evidence_cleanup_unavailable', 'invalid_evidence_cleanup_limit',
               'security_cleanup_unavailable', 'invalid_security_cleanup_limit'}


class SafeWorkerFormatter(logging.Formatter):
    def format(self, record):
        event = 'worker_event'
        if record.msg == 'cleanup_enqueue_deferred':
            event = 'cleanup_enqueue_deferred'
        elif record.msg == 'evidence_index_enqueue_deferred':
            event = 'evidence_index_enqueue_deferred'
        elif record.name == 'celery.app.trace':
            event = 'task_failure' if record.levelno >= logging.ERROR else 'task_event'
            from celery.app.trace import LOG_RETRY, LOG_SUCCESS
            if record.msg == LOG_RETRY:
                event = 'task_retry'
            elif record.msg == LOG_SUCCESS:
                event = 'task_success'
        elif record.name.startswith(('celery.worker.consumer', 'kombu', 'redis')):
            event = 'broker_event'
        elif record.name == 'celery.beat':
            event = 'beat_event'
        payload = {'event': event, 'level': record.levelno}
        data = getattr(record, 'data', None)
        data = data if isinstance(data, dict) else record.args if isinstance(record.args, dict) else {}
        tid = data.get('id', getattr(record, 'task_id', None))
        if isinstance(tid, str):
            try:
                payload['task_id'] = str(UUID(tid))
            except ValueError:
                pass
        error = record.exc_info[1] if record.exc_info else None
        if isinstance(error, BaseException) and str(error) in SAFE_ERRORS:
            payload['code'] = str(error)
        # Celery retry info has no exc_info; accept only exact known repr values.
        for code in SAFE_ERRORS:
            if data.get('exc') in ("RuntimeError('" + code + "')", "Retry in 5s: RuntimeError('" + code + "')"):
                payload['code'] = code
        return json.dumps(payload)


class SafeRedisBackend(RedisBackend):
    def store_result(self, task_id, result, state, traceback=None, request=None, **kwargs):
        if isinstance(result, BaseException):
            code = str(result)
            result = RuntimeError(code if code in SAFE_ERRORS else 'cleanup_unavailable')
        return super().store_result(task_id, result, state, traceback=None, request=request, **kwargs)
