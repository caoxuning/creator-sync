"""Do not persist tracebacks or raw backend/task exceptions in Redis results."""
from celery.backends.redis import RedisBackend

SAFE_ERRORS = {'cleanup_pending', 'cleanup_unavailable', 'invalid_cleanup_limit'}


class SafeRedisBackend(RedisBackend):
    def store_result(self, task_id, result, state, traceback=None, request=None, **kwargs):
        if isinstance(result, BaseException):
            code = str(result)
            result = RuntimeError(code if code in SAFE_ERRORS else 'cleanup_unavailable')
        return super().store_result(task_id, result, state, traceback=None, request=request, **kwargs)
