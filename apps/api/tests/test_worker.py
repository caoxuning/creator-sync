from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy import select, text

from app.config import Settings
from app.models import MediaCleanup
from test_catalog import catalog


@pytest.mark.parametrize('url', ['http://localhost/0', 'redis://localhost/1', 'redis://localhost/00', 'redis://localhost/0?ssl_cert_reqs=none', 'redis://localhost/0#x', 'redis:///0'])
def test_worker_rejects_unsafe_urls(url):
    with pytest.raises(ValidationError):
        Settings(redis_url=url)


def test_worker_settings_redacted():
    settings = Settings(redis_url='redis://:private-password@localhost:6379/0')
    assert settings.redis_result_url == 'redis://:private-password@localhost:6379/1'
    assert 'private-password' not in repr(settings)
    assert settings.worker_enabled is False
    with pytest.raises(ValidationError):
        Settings(cleanup_interval=0)
    assert settings.security_log_retention_days == 90
    for bad in (0, 3651):
        with pytest.raises(ValidationError):
            Settings(security_log_retention_days=bad)
    with pytest.raises(ValidationError):
        Settings(environment='production', cookie_secure=True, app_origins='https://example.com', worker_enabled=True)


@pytest.mark.parametrize('scheme', ['redis', 'rediss'])
def test_safe_backend_preserves_configured_result_connection(scheme):
    from app.worker import create_worker
    from app.services.worker_runtime import SafeRedisBackend
    worker = create_worker(Settings(redis_url=f'{scheme}://:test-password@redis-private:6381/0'))
    try:
        backend = worker.backend
        assert isinstance(backend, SafeRedisBackend)
        assert backend.connparams['host'] == 'redis-private'
        assert backend.connparams['port'] == 6381
        assert backend.connparams['db'] == 1
        assert backend.connparams['password'] == 'test-password'
    finally:
        worker.close()


def test_worker_contract():
    from app.worker import app, celery_app, create_worker
    assert app is celery_app
    worker = create_worker(Settings())
    task = worker.tasks['bcp.media.cleanup']
    assert worker.conf.task_default_queue == 'bcp.maintenance'
    assert worker.conf.accept_content == ['json']
    assert worker.conf.result_accept_content == ['json']
    assert worker.conf.task_acks_late and worker.conf.task_reject_on_worker_lost
    assert worker.conf.worker_prefetch_multiplier == 1
    assert worker.conf.broker_connection_retry_on_startup is True
    assert worker.conf.broker_connection_retry is True
    assert worker.conf.broker_connection_max_retries is None
    assert worker.conf.result_expires == 604800
    assert task.soft_time_limit == 40 and task.time_limit == 45
    assert task.max_retries == 3
    import inspect
    security = worker.tasks['bcp.security.cleanup']
    assert security.soft_time_limit == 40 and security.time_limit == 45 and security.max_retries == 3
    assert list(inspect.signature(security.run).parameters) == ['limit']
    longest = max(worker.tasks[name].time_limit for name in ('bcp.media.cleanup', 'bcp.evidence.index', 'bcp.evidence.cleanup', 'bcp.security.cleanup'))
    assert worker.conf.broker_transport_options['visibility_timeout'] == 600
    assert worker.conf.result_backend_transport_options['visibility_timeout'] == 600
    assert worker.conf.visibility_timeout == 600
    assert 600 > longest
    assert worker.conf.beat_schedule['media-cleanup']['task'] == task.name
    assert worker.conf.beat_schedule['security-cleanup']['task'] == security.name
    assert worker.conf.task_routes['bcp.security.cleanup'] == {'queue': 'bcp.maintenance'}
    assert list(inspect.signature(task.run).parameters) == ['limit']
    for bad in [0, 101, True, '100', '../private']:
        with pytest.raises(ValueError, match='invalid_cleanup_limit'):
            task.run(bad)
    for bad in (0, 101, True, '100', '../private'):
        with pytest.raises(ValueError) as security_error:
            security.run(bad)
        assert str(security_error.value) == 'invalid_security_cleanup_limit'


def test_security_cleanup_safe_errors_are_preserved_and_redacted(monkeypatch):
    import json
    import logging
    from uuid import UUID
    from celery.app.trace import LOG_RETRY
    from celery.backends.redis import RedisBackend
    from app.services.worker_runtime import SAFE_ERRORS, SafeRedisBackend, SafeWorkerFormatter
    codes = ('security_cleanup_unavailable', 'invalid_security_cleanup_limit')
    assert set(codes) <= SAFE_ERRORS
    stored = []
    monkeypatch.setattr(RedisBackend, 'store_result',
        lambda self, task_id, result, state, traceback=None, request=None, **kwargs:
        stored.append((task_id, result, state, traceback, request)))
    backend = object.__new__(SafeRedisBackend)
    for code in codes:
        backend.store_result('task-id', RuntimeError(code), 'RETRY', traceback='/private/secret')
        assert str(stored[-1][1]) == code and stored[-1][3] is None
    backend.store_result('task-id', RuntimeError('/private/secret'), 'FAILURE', traceback='trace')
    assert str(stored[-1][1]) == 'cleanup_unavailable' and stored[-1][3] is None
    formatter = SafeWorkerFormatter()
    for code in codes:
        retry_record = logging.LogRecord('celery.app.trace', logging.WARNING, __file__, 1, LOG_RETRY,
            {'id': str(UUID(int=1)), 'exc': f"RuntimeError('{code}')"}, None)
        assert json.loads(formatter.format(retry_record))['code'] == code
        failure_record = logging.LogRecord('celery.app.trace', logging.ERROR, __file__, 1, 'failed', None,
            (RuntimeError, RuntimeError(code), None))
        assert json.loads(formatter.format(failure_record))['code'] == code
    secret = logging.LogRecord('celery.app.trace', logging.ERROR, __file__, 1, 'failed /private/secret', None,
        (RuntimeError, RuntimeError('/private/secret'), None))
    assert 'code' not in json.loads(formatter.format(secret))
    assert '/private/secret' not in formatter.format(secret)


def test_worker_tls_and_exact_producer_payload(monkeypatch):
    import ssl
    from celery import Celery
    from app.worker import create_worker
    from app.services.worker_cleanup import enqueue_best_effort
    settings = Settings(redis_url='REDISS://:private-password@localhost:6379/0')
    worker = create_worker(settings)
    assert worker.conf.broker_use_ssl == {'ssl_cert_reqs': ssl.CERT_REQUIRED}
    assert worker.conf.redis_backend_use_ssl == {'ssl_cert_reqs': ssl.CERT_REQUIRED}
    captured = []
    tid = str(uuid4())
    def send(self, name, **kwargs):
        captured.append((name, kwargs))
        return type('Result', (), {'id': tid})()
    monkeypatch.setattr(Celery, 'send_task', send)
    assert enqueue_best_effort(settings, 17) == tid
    assert captured == [('bcp.media.cleanup', {'kwargs': {'limit': 17}, 'queue': 'bcp.maintenance', 'retry': False})]


def test_worker_real_pg_bounded_idempotent_and_journal(database, tmp_path):
    from app.services.worker_cleanup import run_cleanup
    from app.services.catalog_cleanup_journal import record
    root = tmp_path / 'private'
    root.mkdir()
    keys = [uuid4().hex + '.png' for _ in range(3)]
    for key in keys:
        (root / key).write_bytes(b'private')
    with database.sessions() as db:
        db.add_all([MediaCleanup(storage_key=k) for k in keys[:2]])
        db.commit()
    record(root, [keys[2]])
    result = run_cleanup(database, root, 1)
    assert result == {'processed': 1, 'completed': 1, 'pending': 0, 'queue_empty': False}
    assert run_cleanup(database, root, 100)['queue_empty'] is True
    assert run_cleanup(database, root, 100)['processed'] == 0
    assert not any((root / k).exists() for k in keys)


def test_worker_pending_safe_error_and_rollback(database, tmp_path, monkeypatch):
    from app.services.worker_cleanup import run_cleanup
    from app.services import catalog_media
    root = tmp_path / 'private'
    root.mkdir()
    key = uuid4().hex + '.png'
    with database.sessions() as db:
        db.add(MediaCleanup(storage_key=key))
        db.commit()
    original = catalog_media.path_for
    def denied(*args):
        raise OSError('secret-path-password')
    monkeypatch.setattr(catalog_media, 'path_for', denied)
    with pytest.raises(RuntimeError, match='^cleanup_pending$'):
        run_cleanup(database, root, 100)
    with database.sessions() as db:
        assert db.scalar(select(MediaCleanup)).attempts == 1
    monkeypatch.setattr(catalog_media, 'path_for', original)
    from sqlalchemy import event
    rolled_back = []
    event.listen(database.sessions, 'after_rollback', lambda session: rolled_back.append(True))
    def broken(db, root, limit):
        db.execute(text('SELECT 1 / 0'))
    monkeypatch.setattr(catalog_media, 'retry_cleanup', broken)
    with pytest.raises(RuntimeError, match='^cleanup_unavailable$'):
        run_cleanup(database, root, 100)
    assert rolled_back
    with database.sessions() as db:
        assert db.scalar(select(MediaCleanup)).attempts == 1


def test_worker_retries_only_safe_exception(monkeypatch):
    from celery.exceptions import Retry
    from app.worker import create_worker
    from app.services import worker_cleanup
    def broken(*args):
        raise RuntimeError('cleanup_pending')
    monkeypatch.setattr(worker_cleanup, 'run_cleanup', broken)
    task = create_worker(Settings()).tasks['bcp.media.cleanup']
    task.push_request(retries=0, called_directly=False, is_eager=True)
    try:
        with pytest.raises(Retry) as error:
            task.run(100)
        assert str(error.value.exc) == 'cleanup_pending'
    finally:
        task.pop_request()
    task.push_request(retries=3, called_directly=False, is_eager=True)
    try:
        with pytest.raises(RuntimeError, match='^cleanup_pending$'):
            task.run(100)
    finally:
        task.pop_request()


def test_worker_delete_commits_when_broker_down_without_inline(client, catalog, database, monkeypatch):
    from app.models import Media
    from app.services import catalog_media
    from test_catalog_media import upload
    base, brand, _, product, sku, _, _ = catalog
    response = upload(client, base, brand, product, sku)
    assert response.status_code == 201
    mid = response.json()['id']
    client.app.state.settings.worker_enabled = True
    def no_inline(*args):
        pytest.fail('inline cleanup must not run')
    monkeypatch.setattr(catalog_media, 'retry_cleanup_best_effort', no_inline)
    def broker_down(*args, **kwargs):
        with database.sessions() as db:
            assert db.scalar(select(MediaCleanup)) is not None
            assert db.get(Media, __import__('uuid').UUID(mid)) is None
        raise OSError('secret-password-host')
    from celery import Celery
    monkeypatch.setattr(Celery, 'send_task', broker_down)
    assert client.delete(base + '/media/' + mid).status_code == 200
    with database.sessions() as db:
        row = db.scalar(select(MediaCleanup))
        assert (client.app.state.settings.catalog_storage_dir / row.storage_key).exists()


def test_worker_startup_skips_inline(database, monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.services import catalog_media
    def no_inline(*args):
        pytest.fail('inline startup cleanup must not run')
    monkeypatch.setattr(catalog_media, 'retry_cleanup_best_effort', no_inline)
    with TestClient(create_app(settings=Settings(worker_enabled=True), database=database)):
        pass


def test_worker_backend_omits_tracebacks_and_sanitizes(monkeypatch):
    from app.worker import create_worker
    from celery.backends.redis import RedisBackend
    worker = create_worker(Settings())
    backend = worker.backend
    captured = {}
    def store(self, task_id, result, state, **kwargs):
        captured.update(result=result, state=state, **kwargs)
    monkeypatch.setattr(RedisBackend, 'store_result', store)
    backend.store_result(str(uuid4()), OSError('secret-path-password'), 'FAILURE', traceback='private-path')
    assert captured['traceback'] is None
    assert str(captured['result']) == 'cleanup_unavailable'


def test_worker_skips_locked_obligations_and_revalidates_paths(database, tmp_path):
    from app.services.worker_cleanup import run_cleanup
    root = tmp_path / 'private'
    root.mkdir()
    key = uuid4().hex + '.png'
    (root / key).write_bytes(b'private')
    with database.sessions() as db:
        db.add(MediaCleanup(storage_key=key))
        db.commit()
    with database.sessions() as locked:
        locked.scalar(select(MediaCleanup).with_for_update())
        assert run_cleanup(database, root, 100) == {'processed': 0, 'completed': 0, 'pending': 0, 'queue_empty': False}
        assert (root / key).exists()
    assert run_cleanup(database, root, 100)['completed'] == 1
    outside = tmp_path / 'outside.png'
    outside.write_bytes(b'preserve')
    with database.sessions() as db:
        db.add(MediaCleanup(storage_key='../outside.png'))
        db.commit()
    with pytest.raises(RuntimeError, match='^cleanup_pending$'):
        run_cleanup(database, root, 100)
    assert outside.read_bytes() == b'preserve'


def test_worker_logging_whitelists_events_without_raw_uri():
    import json
    import logging
    from app.services.worker_runtime import SafeWorkerFormatter
    formatter = SafeWorkerFormatter()
    record = logging.LogRecord('app.services.worker_cleanup', logging.WARNING, '/private/path', 1, 'cleanup_enqueue_deferred', (), None)
    assert json.loads(formatter.format(record))['event'] == 'cleanup_enqueue_deferred'
    tid = str(uuid4())
    record = logging.LogRecord('celery.app.trace', logging.ERROR, '/private/path', 1, 'redis://:secret@private-host/0', (), (RuntimeError, RuntimeError('cleanup_pending'), None))
    record.data = {'id': tid, 'exc': 'redis://:secret@private-host/0', 'args': ['/private/path']}
    payload = json.loads(formatter.format(record))
    assert payload['event'] == 'task_failure'
    assert payload['task_id'] == tid
    assert payload['code'] == 'cleanup_pending'
    assert not any(value in formatter.format(record) for value in ['redis://', 'secret', 'private-host', '/private/path'])
    from celery.app.trace import LOG_RETRY
    retry = logging.LogRecord('celery.app.trace', logging.INFO, '/private/path', 1, LOG_RETRY, {'id': tid, 'exc': "Retry in 5s: RuntimeError('cleanup_pending')"}, None)
    retry_payload = json.loads(formatter.format(retry))
    assert retry_payload['event'] == 'task_retry'
    assert retry_payload['task_id'] == tid
    assert retry_payload['code'] == 'cleanup_pending'
