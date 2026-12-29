"""Q6 real-PostgreSQL contract: lifecycle closure, expired vector cleanup and redacted observations."""
import json
import logging
from uuid import UUID, uuid4

import pytest
from sqlalchemy import event, func, select

from app.models import EvidenceEmbedding, PageBlockGeneration, PlatformAdministrator
from test_brand import brand_api
from test_catalog import auth, catalog, ok, error
from test_cooperations import cooperation
from test_creator_production import production
from test_detail_pages import page, save as save_draft, view
from test_evidence_embedding_client import DEFAULT_MODEL_FINGERPRINT
from test_page_block_generation import GenerationStub, default_output, request_data, post_generate
from test_task_evidence_hybrid import EmbeddingStub, configure as configure_embedding, build_index, approve_source, evidence


@pytest.fixture
def stub():
    with EmbeddingStub() as server:
        yield server


@pytest.fixture
def gen():
    with GenerationStub() as server:
        yield server


@pytest.fixture
def administrator(client, register, database):
    user, token = register('q6-operations-admin@example.com')
    with database.sessions.begin() as db:
        db.add(PlatformAdministrator(user_id=UUID(user['id']), active=True))
    return user, token


def test_termination_closes_evidence_403_archive_keeps_read_only_evidence(client, page, database, gen):
    from app.models import BrandProject, Cooperation, CooperationTermination, now
    c = page
    ok(save_draft(client, c))
    data = request_data(client, c, gen, instruction='请保持事实准确')
    with database.sessions() as db:
        db.get(BrandProject, UUID(c['p'].split('/')[-1])).status = 'archived'
        db.commit()
    assert view(client, c)['locked'] is True
    assert view(client, c)['evidence_closed'] is False
    archived = ok(evidence(client, c, q='Private'))
    assert archived['source_version'] == 1 and any(item['id'] == 'task.title' for item in archived['items'])
    error(post_generate(client, c, data), 409, 'project_locked')

    with database.sessions() as db:
        project = db.get(BrandProject, UUID(c['p'].split('/')[-1]))
        project.status = 'active'
        row = db.scalar(select(Cooperation).where(Cooperation.project_id == project.id))
        user_id = UUID(c['creator']['id'])
        db.add(CooperationTermination(cooperation_id=row.id, project_id=project.id,
            brand_workspace_id=row.brand_workspace_id, creator_workspace_id=row.creator_workspace_id,
            proposed_by=user_id, reason='synthetic q6 test', base_terms_version=max(1, project.terms_version),
            status='terminated', brand_confirmed_by=user_id, creator_confirmed_by=user_id,
            brand_confirmed_at=now(), creator_confirmed_at=now(), terminated_at=now()))
        db.commit()
    error(evidence(client, c), 403, 'cooperation_terminated')
    error(evidence(client, c, q='Private'), 403, 'cooperation_terminated')
    closed = view(client, c)
    assert closed['locked'] is True and closed['evidence_closed'] is True
    error(post_generate(client, c, data), 409, 'cooperation_terminated')
    assert gen.requests == []


@pytest.mark.parametrize('case', ['empty', 'lexical', 'embedding_fallback', 'hybrid'])
def test_concurrent_termination_is_rejected_before_any_evidence_return(client, page, database, stub, monkeypatch, case):
    from app.models import BrandProject, Cooperation, CooperationTermination, now
    from app.services import evidence_selection
    c = page
    if case == 'hybrid':
        configure_embedding(client, stub)
        build_index(database, client, c)
    original = evidence_selection.select_items
    terminated = []
    def terminate_then_select(*args, **kwargs):
        if not terminated:
            terminated.append(True)
            with database.sessions() as other:
                project = other.get(BrandProject, UUID(c['p'].split('/')[-1]))
                row = other.scalar(select(Cooperation).where(Cooperation.project_id == project.id))
                user_id = UUID(c['creator']['id'])
                other.add(CooperationTermination(cooperation_id=row.id, project_id=project.id,
                    brand_workspace_id=row.brand_workspace_id, creator_workspace_id=row.creator_workspace_id,
                    proposed_by=user_id, reason='synthetic concurrent termination', base_terms_version=max(1, project.terms_version),
                    status='terminated', brand_confirmed_by=user_id, creator_confirmed_by=user_id,
                    brand_confirmed_at=now(), creator_confirmed_at=now(), terminated_at=now()))
                other.commit()
        return original(*args, **kwargs)
    monkeypatch.setattr(evidence_selection, 'select_items', terminate_then_select)
    params = {'q': 'Private'} if case != 'empty' else {}
    if case == 'lexical':
        params['mode'] = 'lexical_baseline'
    error(evidence(client, c, **params), 403, 'cooperation_terminated')
    assert terminated == [True]


def test_expired_evidence_cleanup_keeps_current_version_and_is_bounded(client, page, database, stub):
    from app.services.evidence_cleanup import run_cleanup
    c = page
    configure_embedding(client, stub)
    first = build_index(database, client, c)
    assert first['inserted'] > 0
    approve_source(database, c, 'Approved v2 material')
    second = build_index(database, client, c)
    assert second['source_version'] == 2 and second['inserted'] == first['inserted']
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(EvidenceEmbedding)) == first['inserted'] * 2
    assert run_cleanup(database, 1) == {'deleted': 1}
    total_remaining = first['inserted'] * 2 - 1
    deleted = 1
    while deleted:
        deleted = run_cleanup(database, 100)['deleted']
        total_remaining -= deleted
        assert deleted >= 0
    assert total_remaining == first['inserted']
    with database.sessions() as db:
        rows = list(db.scalars(select(EvidenceEmbedding)))
        assert len(rows) == first['inserted']
        assert {row.source_version for row in rows} == {2}
    for bad in (0, 101, True, '100', '../private'):
        with pytest.raises(ValueError, match='invalid_evidence_cleanup_limit'):
            run_cleanup(database, bad)


def test_evidence_cleanup_worker_contract_and_safe_retry(client, page, database, monkeypatch):
    from celery.exceptions import Retry
    from app.worker import create_worker
    from app.config import Settings
    from app.services import evidence_cleanup
    worker = create_worker(Settings())
    try:
        task = worker.tasks['bcp.evidence.cleanup']
        assert task.name == 'bcp.evidence.cleanup' and task.soft_time_limit > 0 and task.time_limit > task.soft_time_limit
        assert worker.conf.task_routes['bcp.evidence.cleanup'] == {'queue': 'bcp.maintenance'}
        assert worker.conf.beat_schedule['evidence-cleanup']['task'] == task.name
        for bad in (0, 101, True, '100'):
            with pytest.raises(ValueError, match='invalid_evidence_cleanup_limit'):
                task.run(bad)
        def unavailable(database, limit):
            raise RuntimeError('evidence_cleanup_unavailable')
        monkeypatch.setattr(evidence_cleanup, 'run_cleanup', unavailable)
        task.push_request(retries=0, called_directly=False, is_eager=True)
        try:
            with pytest.raises(Retry) as retry:
                task.run(100)
            assert str(retry.value.exc) == 'evidence_cleanup_unavailable'
        finally:
            task.pop_request()
    finally:
        worker.close()


def test_worker_safe_errors_preserve_q6_codes_and_redact_unknown(monkeypatch):
    from celery.app.trace import LOG_RETRY
    from celery.backends.redis import RedisBackend
    from app.services.worker_runtime import SAFE_ERRORS, SafeRedisBackend, SafeWorkerFormatter
    assert {'evidence_cleanup_unavailable', 'invalid_evidence_cleanup_limit'} <= SAFE_ERRORS
    stored = []
    monkeypatch.setattr(RedisBackend, 'store_result',
        lambda self, task_id, result, state, traceback=None, request=None, **kwargs:
        stored.append((task_id, result, state, traceback, request)))
    backend = object.__new__(SafeRedisBackend)
    for code in ('evidence_cleanup_unavailable', 'invalid_evidence_cleanup_limit'):
        backend.store_result('task-id', RuntimeError(code), 'RETRY', traceback='/private/secret')
        assert stored[-1][1].__class__ is RuntimeError and str(stored[-1][1]) == code and stored[-1][3] is None
    backend.store_result('task-id', RuntimeError('/private/secret'), 'FAILURE', traceback='trace')
    assert str(stored[-1][1]) == 'cleanup_unavailable' and stored[-1][3] is None
    formatter = SafeWorkerFormatter()
    for code in ('evidence_cleanup_unavailable', 'invalid_evidence_cleanup_limit'):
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


def test_usage_observes_index_and_generation_without_private_content(client, page, database, stub, gen, administrator):
    c = page
    auth(client, c['ct'])
    ok(save_draft(client, c))
    configure_embedding(client, stub)
    build_index(database, client, c)
    stub.fail_all = True
    with pytest.raises(RuntimeError, match='evidence_index_unavailable'):
        build_index(database, client, c)
    stub.fail_all = False

    data = request_data(client, c, gen, instruction='SECRET_Q6_INSTRUCTION')
    from datetime import timedelta
    from app.models import now
    with database.sessions() as db:
        db.add(PageBlockGeneration(project_id=UUID(c['p'].split('/')[-1]), task_id=UUID(c['tid']),
            creator_workspace_id=UUID(c['cw'].split('/')[4]), actor_id=UUID(c['creator']['id']),
            request_id=str(uuid4()), payload_sha256='d' * 64, block_id=str(uuid4()),
            block_type='text', model_fingerprint=gen.fingerprint, status='pending', evidence_meta={},
            created_at=now() - timedelta(seconds=1000)))
        db.commit()
    ok(post_generate(client, c, data))
    gen.fail_mode = 'down'
    error(post_generate(client, c, request_data(client, c, gen, instruction='SECRET_Q6_FAILED')), 503, 'page_generation_model_unavailable')
    gen.fail_mode = None

    auth(client, administrator[1])
    statements = []
    def capture(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement.lower())
    event.listen(database.engine, 'before_cursor_execute', capture)
    try:
        result = ok(client.get('/api/v1/platform/operations/usage'))
    finally:
        event.remove(database.engine, 'before_cursor_execute', capture)
    ai = result['ai']
    assert ai['embedding'] == {'runs': 2, 'succeeded': 1, 'failed': 1, 'total_latency_ms': ai['embedding']['total_latency_ms']}
    assert isinstance(ai['embedding']['total_latency_ms'], int) and ai['embedding']['total_latency_ms'] >= 0
    assert ai['generation']['requests'] == 3 and ai['generation']['succeeded'] == 1 and ai['generation']['failed'] == 2
    assert ai['generation']['pending'] == 0 and ai['generation']['prompt_tokens'] == 20 and ai['generation']['completion_tokens'] == 12
    quota_ms = int(round((float(client.app.state.settings.page_generation_timeout_seconds) + 60) * 1000))
    assert isinstance(ai['generation']['total_latency_ms'], int) and ai['generation']['total_latency_ms'] >= quota_ms
    payload = json.dumps(result, ensure_ascii=False)
    assert 'SECRET_Q6_INSTRUCTION' not in payload and 'SECRET_Q6_FAILED' not in payload and '（建议）' not in payload
    usage_sql = [sql for sql in statements if 'evidence_index_runs' in sql or 'page_block_generations' in sql]
    assert usage_sql
    for word in ('proposal', 'payload_sha256', 'instruction', 'evidence_meta', 'request_id'):
        assert not any(word in sql for sql in usage_sql)


def test_evidence_index_run_migration_keeps_rows_and_roundtrips_when_empty(client, page, database, stub):
    from _migration_head import run_revision
    from sqlalchemy import inspect, text
    c = page
    configure_embedding(client, stub)
    build_index(database, client, c)
    with pytest.raises(RuntimeError, match='Preserve evidence index run observations before downgrade'):
        with database.engine.begin() as conn:
            run_revision(conn, '0038_evidence_index_runs', 'downgrade')
    with database.engine.begin() as conn:
        assert 'evidence_index_runs' in inspect(conn).get_table_names()
        assert conn.scalar(text('SELECT count(*) FROM evidence_index_runs')) == 1
        conn.execute(text('DELETE FROM evidence_index_runs'))
        run_revision(conn, '0038_evidence_index_runs', 'downgrade')
        assert 'evidence_index_runs' not in inspect(conn).get_table_names()
        run_revision(conn, '0038_evidence_index_runs', 'upgrade')
        assert 'evidence_index_runs' in inspect(conn).get_table_names()
