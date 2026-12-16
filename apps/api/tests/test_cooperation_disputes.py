from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import time
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError
from fastapi.testclient import TestClient
from app.main import create_app

from test_brand import brand_api
from test_catalog import auth, catalog, error, join, ok
from test_cooperations import cooperation
from test_creator_production import production, task, picture, save, send, review


def path(c, side='creator'):
    return c['cw' if side == 'creator' else 'bw'] + '/cooperations/' + c['row']['id'] + '/disputes'


def opening(client, c, **extra):
    page = ok(client.get(path(c)))
    return client.post(path(c), json={'reason': 'Delivery disagreement', 'cooperation_version': page['cooperation_version'], 'request_id': str(uuid4()), **extra})


def test_dispute_durable_history_retry_stale_resolution_reopen_and_archive_block(client, production, database):
    c = production
    page = ok(client.get(path(c)))
    assert page['items'] == [] and page['can_write']
    payload = {'reason': 'Delivery disagreement', 'cooperation_version': page['cooperation_version'], 'request_id': str(uuid4())}
    row = ok(client.post(path(c), json=payload), 201)
    assert ok(client.post(path(c), json=payload), 201) == row
    error(opening(client, c), 409, 'dispute_open_exists')
    assert row['status'] == 'open' and row['version'] == 1
    assert [e['kind'] for e in row['entries']] == ['opened']
    note = ok(client.post(path(c) + '/' + row['id'] + '/notes', json={'version': 1, 'body': 'Discuss exact delivery'}))
    error(client.post(path(c) + '/' + row['id'] + '/resolve', json={'version': 1, 'body': 'Manual agreement'}), 409, 'version_conflict')
    auth(client, c['bt'])
    assert ok(client.get(path(c, 'brand')))['items'] == [note]
    assert 'pending_disputes' in ok(client.get(c['pp']))['archive_blockers']
    resolved = ok(client.post(path(c, 'brand') + '/' + row['id'] + '/resolve', json={'version': 2, 'body': 'Manual agreement'}))
    assert resolved['status'] == 'resolved'
    assert 'pending_disputes' not in ok(client.get(c['pp']))['archive_blockers']
    reopened = ok(client.post(path(c, 'brand') + '/' + row['id'] + '/reopen', json={'version': 3, 'body': 'Remaining disagreement'}))
    assert reopened['status'] == 'open' and reopened['version'] == 4
    assert [e['kind'] for e in reopened['entries']] == ['opened', 'note', 'resolved', 'reopened']
    assert reopened['entries'][:2] == note['entries']
    with database.sessions() as db:
        from app.models import BrandProject
        p = db.get(BrandProject, UUID(c['p'].split('/')[-1]))
        assert p.amount_minor == 12000 and p.terms_version == 1 and p.status == 'active'
    auth(client, c['ct'])
    assert 'pending_disputes' in ok(client.get(c['p']))['archive_blockers']
    p = ok(client.get(c['p']))
    error(client.post(c['p'] + '/complete', json={'version': p['version']}), 409, 'project_incomplete')
    with database.engine.connect() as conn:
        with pytest.raises(DBAPIError, match='append-only'):
            conn.execute(text('UPDATE cooperation_dispute_entries SET body = :body WHERE dispute_id = :id'), {'body': 'overwrite', 'id': row['id']})
        conn.rollback()
        with pytest.raises(DBAPIError, match='append-only'):
            conn.execute(text('DELETE FROM cooperation_dispute_entries WHERE dispute_id = :id'), {'id': row['id']})
        conn.rollback()


@pytest.mark.parametrize('side', ['brand', 'creator'])
@pytest.mark.parametrize('role', ['admin', 'member', 'viewer'])
def test_dispute_current_managers_only_and_readers(client, production, register, side, role):
    c = production
    prefix, token = (c['bw'], c['bt']) if side == 'brand' else (c['cw'], c['ct'])
    _, token, _ = join(client, register, prefix + '/catalog', token, role, side + role + '@example.com')
    auth(client, token)
    page = ok(client.get(path(c, side)))
    assert page['can_write'] == (role == 'admin')
    result = client.post(path(c, side), json={'reason': 'Reason', 'cooperation_version': page['cooperation_version'], 'request_id': str(uuid4())})
    assert result.status_code == (201 if role == 'admin' else 403), result.text


def test_dispute_outsider_revoked_membership_stale_scope_and_terminal_readonly(client, production, register, database):
    c = production
    page = ok(client.get(path(c)))
    error(opening(client, c, cooperation_version=page['cooperation_version'] - 1), 409, 'version_conflict')
    row = ok(opening(client, c), 201)
    _, outsider = register('outsider-dispute@example.com')
    assert client.get(path(c)).status_code == 404
    other = ok(client.post('/api/v1/workspaces', json={'name': 'Unrelated', 'kind': 'client'}))
    assert client.get('/api/v1/workspaces/' + other['id'] + '/cooperations/' + c['row']['id'] + '/disputes').status_code == 404
    auth(client, c['ct'])
    with database.sessions() as db:
        from app.models import Membership, BrandProject
        member = db.scalar(select(Membership).where(Membership.user_id == UUID(c['creator']['id'])))
        member.role = 'viewer'
        db.commit()
    error(client.post(path(c) + '/' + row['id'] + '/notes', json={'version': 1, 'body': 'No longer manager'}), 403, 'forbidden')
    auth(client, c['bt'])
    with database.sessions() as db:
        from app.models import BrandProject
        p = db.get(BrandProject, UUID(c['p'].split('/')[-1]))
        p.status = 'archived'
        db.commit()
    assert not ok(client.get(path(c, 'brand')))['can_write']
    error(client.post(path(c, 'brand') + '/' + row['id'] + '/resolve', json={'version': 1, 'body': 'Archived'}), 409, 'dispute_read_only')


def test_dispute_lists_and_history_are_bounded_and_paginated(client, production):
    c = production
    row = ok(opening(client, c), 201)
    for i in range(22):
        row = ok(client.post(path(c) + '/' + row['id'] + '/notes', json={'version': row['version'], 'body': 'Note ' + str(i)}))
    assert len(row['entries']) == 20 and row['entry_total'] == 23
    history = ok(client.get(path(c) + '/' + row['id'] + '/entries', params={'limit': 5, 'offset': 20}))
    assert history['total'] == 23 and len(history['items']) == 3
    assert history['items'][0]['kind'] == 'opened'
    page = ok(client.get(path(c), params={'limit': 1, 'offset': 1}))
    assert page['total'] == 1 and page['items'] == []
    assert client.get(path(c), params={'limit': 1000}).status_code == 422
    error(client.get(path(c) + '/' + row['id'] + '/entries', params={'version': 1}), 409, 'version_conflict')


def test_dispute_is_the_only_archive_blocker_after_actual_completion(client, production):
    c = production
    t = task(client, c)
    images = [ok(picture(client, c), 201) for _ in range(3)]
    t = ok(send(client, c, ok(save(client, c, t, images))))
    ok(review(client, c, t, 'accepted'))
    p = ok(client.get(c['p']))
    ok(client.post(c['p'] + '/complete', json={'version': p['version']}))
    row = ok(opening(client, c), 201)
    auth(client, c['bt'])
    bp = ok(client.get(c['pp']))
    assert bp['archive_blockers'] == ['pending_disputes']
    error(client.post(c['pp'] + '/archive', json={'version': bp['version']}), 409, 'project_incomplete')
    ok(client.post(path(c, 'brand') + '/' + row['id'] + '/resolve', json={'version': 1, 'body': 'Manually recorded conclusion'}))
    bp = ok(client.get(c['pp']))
    assert not bp['archive_blockers']
    ok(client.post(c['pp'] + '/archive', json={'version': bp['version']}))
    error(client.post(path(c, 'brand') + '/' + row['id'] + '/reopen', json={'version': 2, 'body': 'Cannot reopen archived'}), 409, 'dispute_read_only')


@pytest.mark.parametrize('same_request', [False, True])
def test_dispute_concurrent_creates_serialize_one_open_and_idempotent_history(client, production, database, same_request):
    c = production
    version = ok(client.get(path(c)))['cooperation_version']
    request_id = str(uuid4())
    barrier = Barrier(2)
    def run(index):
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            other.cookies.set('bcp_session', c['ct'])
            barrier.wait(timeout=10)
            return other.post(path(c), json={'reason': 'Concurrent disagreement', 'cooperation_version': version, 'request_id': request_id if same_request else str(uuid4())})
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(run, range(2)))
    assert sorted(r.status_code for r in results) == ([201, 201] if same_request else [201, 409])
    page = ok(client.get(path(c)))
    assert page['total'] == 1 and page['items'][0]['entry_total'] == 1


def test_dispute_resolution_is_record_only_reopen_conflict_and_failed_audit_atomic(client, production, database):
    c = production
    first = ok(opening(client, c), 201)
    first = ok(client.post(path(c) + '/' + first['id'] + '/resolve', json={'version': 1, 'body': 'Recorded by one party only'}))
    second = ok(opening(client, c), 201)
    error(client.post(path(c) + '/' + first['id'] + '/reopen', json={'version': 2, 'body': 'Cannot have two open'}), 409, 'dispute_open_exists')
    error(client.post(path(c) + '/' + first['id'] + '/notes', json={'version': 2, 'body': 'Resolved is immutable'}), 409, 'dispute_state_conflict')
    error(client.post(path(c) + '/' + second['id'] + '/notes', json={'version': 1, 'body': '  '}), 422, 'invalid_input')
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION fail_dispute_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER fail_dispute_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = 'cooperation.dispute.note') EXECUTE FUNCTION fail_dispute_audit()"))
    error(client.post(path(c) + '/' + second['id'] + '/notes', json={'version': 1, 'body': 'Rolled back'}), 503, 'database_unavailable')
    current = ok(client.get(path(c)))['items'][0]
    assert current == second


@pytest.mark.parametrize('terminal', ['terminated', 'brand_archived'])
def test_dispute_terminal_states_preserve_reads_refuse_all_writes_and_replays(client, production, database, terminal):
    c = production
    page = ok(client.get(path(c)))
    payload = {'reason': 'Historical reason', 'cooperation_version': page['cooperation_version'], 'request_id': str(uuid4())}
    row = ok(client.post(path(c), json=payload), 201)
    if terminal == 'terminated':
        termination = c['cw'] + '/cooperations/' + c['row']['id'] + '/termination'
        term = ok(client.post(termination, json={'reason': 'Stop execution', 'base_terms_version': 1}), 201)
        term = ok(client.post(termination + '/confirm', json={'version': term['version']}))
        auth(client, c['bt'])
        ok(client.post(termination.replace(c['cw'], c['bw']) + '/confirm', json={'version': term['version']}))
        auth(client, c['ct'])
    else:
        with database.sessions() as db:
            from app.models import Brand, BrandProject
            p = db.get(BrandProject, UUID(c['p'].split('/')[-1]))
            db.get(Brand, p.brand_id).archived = True
            db.commit()
    assert not ok(client.get(path(c)))['can_write']
    error(client.post(path(c), json=payload), 409, 'dispute_read_only')
    for suffix in ['notes', 'resolve', 'reopen']:
        error(client.post(path(c) + '/' + row['id'] + '/' + suffix, json={'version': 1, 'body': 'No terminal write'}), 409, 'dispute_read_only')


def test_dispute_nul_text_rejected_before_postgres(client, production):
    c = production
    error(opening(client, c, reason='Bad\x00reason'), 422, 'invalid_input')
    row = ok(opening(client, c), 201)
    error(client.post(path(c) + '/' + row['id'] + '/notes', json={'version': 1, 'body': 'Bad\x00note'}), 422, 'invalid_input')


def test_dispute_revoked_invitation_is_readonly_without_fabricated_execution(client, cooperation):
    c = cooperation
    row = ok(client.post(c['bw'] + '/cooperations/' + c['row']['id'] + '/revoke', json={'version': c['row']['version']}))
    auth(client, c['ct'])
    page = ok(client.get(path(c)))
    assert not page['can_write'] and page['items'] == []
    error(client.post(path(c), json={'reason': 'Revoked', 'request_id': str(uuid4()), 'cooperation_version': row['version']}), 409, 'dispute_read_only')


@pytest.mark.parametrize('side', ['brand', 'creator'])
@pytest.mark.parametrize('mutation', ['demote', 'remove'])
def test_dispute_waiting_write_rechecks_current_manager_after_lock(client, production, database, register, side, mutation):
    from app.models import Membership, Workspace
    c = production
    row = ok(opening(client, c), 201)
    prefix, owner = (c['bw'], c['bt']) if side == 'brand' else (c['cw'], c['ct'])
    _, token, member = join(client, register, prefix + '/catalog', owner, 'admin', 'waiting-dispute@example.com')
    wid = UUID(prefix.split('/')[4])
    def run():
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            other.cookies.set('bcp_session', token)
            return other.post(path(c, side) + '/' + row['id'] + '/notes', json={'version': 1, 'body': 'Must not pass stale authorization'})
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        controller.scalar(select(Workspace).where(Workspace.id == wid).with_for_update())
        blocker = controller.scalar(text('SELECT pg_backend_pid()'))
        membership = controller.get(Membership, UUID(member['id']))
        if mutation == 'demote':
            membership.role = 'viewer'
        else:
            controller.delete(membership)
        controller.flush()
        future = pool.submit(run)
        blocked = False
        try:
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                with database.engine.connect() as observer:
                    blocked = observer.scalar(text('SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE :pid = ANY(pg_blocking_pids(pid)))'), {'pid': blocker})
                if blocked:
                    break
                time.sleep(0.02)
        finally:
            controller.commit()
        assert blocked
        error(future.result(timeout=10), 403 if mutation == 'demote' else 404, 'forbidden' if mutation == 'demote' else 'workspace_not_found')
