from uuid import UUID, uuid4

import pytest
from sqlalchemy import select, text

from app.models import AuditEvent, PlatformAdministrator, PlatformAccountAction, PlatformAccountStatus, PlatformSecurityEvent, User
from test_catalog import auth, ok


@pytest.fixture
def platform(client, register, database):
    admin, token = register('platform@example.com')
    with database.sessions() as db:
        db.add(PlatformAdministrator(user_id=UUID(admin['id']), active=True))
        db.commit()
    target, target_token = register('target@example.com')
    auth(client, token)
    return admin, token, target, target_token


def command_body(**kw):
    return {'request_id': str(uuid4()), 'version': 0, 'suspended': True, 'reason': 'Account review', **kw}


def path(target):
    return '/api/v1/platform/users/' + target['id']


def test_platform_capabilities_safe_dto_and_no_public_grant(client, register, platform, database):
    admin, token, target, other = platform
    assert ok(client.get('/api/v1/auth/capabilities')) == {'platform_admin': True}
    page = ok(client.get('/api/v1/platform/users'))
    assert page['total'] == 2
    assert set(page['items'][0]) == {'id', 'name', 'email', 'created_at', 'suspended', 'status_version', 'is_platform_admin'}
    assert ok(client.get(path(target)))['status_version'] == 0
    auth(client, other)
    assert ok(client.get('/api/v1/auth/capabilities')) == {'platform_admin': False}
    for url in ('/api/v1/platform/users', path(admin), path(admin) + '/actions'):
        response = client.get(url)
        assert response.status_code == 403 and response.json()['error']['code'] == 'platform_forbidden'
    assert client.post(path(target) + '/status', json=command_body()).status_code == 403
    with database.sessions() as db:
        assert db.get(PlatformAdministrator, UUID(target['id'])) is None


@pytest.mark.parametrize('kind', ['client', 'creator'])
@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_eight_team_roles_cannot_enter_platform(client, register, database, kind, role):
    from app.models import Membership
    user, _ = register()
    workspace = ok(client.post('/api/v1/workspaces', json={'name': 'Team', 'kind': kind}))
    with database.sessions() as db:
        db.scalar(select(Membership).where(Membership.user_id == UUID(user['id']))).role = role
        db.commit()
    assert ok(client.get('/api/v1/auth/capabilities')) == {'platform_admin': False}
    assert client.get('/api/v1/platform/users').status_code == 403


def test_status_receipt_replay_current_state_raw_json_and_history(client, platform, database):
    _, _, target, _ = platform
    p = path(target)
    body = command_body()
    first = ok(client.post(p + '/status', json=body))
    assert first['user']['suspended'] and first['user']['status_version'] == 1
    assert 'request_payload' not in first['operation']
    restored = ok(client.post(p + '/status', json=command_body(version=1, suspended=False)))
    replay = ok(client.post(p + '/status', json=body))
    assert replay['operation'] == first['operation'] and replay['user'] == restored['user']
    assert client.post(p + '/status', json={**body, 'reason': 'Other'}).json()['error']['code'] == 'platform_request_conflict'
    assert client.post(p + '/status', json=command_body()).json()['error']['code'] == 'platform_account_version_conflict'
    assert client.post(p + '/status', json=command_body(version=2, suspended=False)).json()['error']['code'] == 'platform_account_unchanged'
    history = ok(client.get(p + '/actions?limit=1'))
    assert history['total'] == 2 and len(history['items']) == 1
    with database.sessions() as db:
        assert db.scalar(select(PlatformAccountAction.request_payload).where(PlatformAccountAction.id == UUID(first['operation']['id']))) == body


@pytest.mark.parametrize('mutation', [{'version': True}, {'version': 1.0}, {'suspended': 1}, {'reason': ' '}, {'reason': ''}, {'reason': 'x'*1001}, {'reason': '\x00'}, {'workspace_id': str(uuid4())}, {'user_role': 'owner'}])
def test_status_strict_input(client, platform, mutation):
    assert client.post(path(platform[2]) + '/status', json=command_body(**mutation)).status_code == 422


def test_protected_admin_revoke_and_pagination_search(client, platform, database):
    admin, _, target, _ = platform
    assert client.post(path(admin) + '/status', json=command_body()).json()['error']['code'] == 'platform_account_protected'
    assert ok(client.get('/api/v1/platform/users?q=%25'))['total'] == 0
    assert ok(client.get('/api/v1/platform/users?q=' + target['id']))['total'] == 1
    assert ok(client.get('/api/v1/platform/users?q=TARGET&limit=1&offset=1')) == {'items': [], 'total': 1}
    assert ok(client.get('/api/v1/platform/users?suspended=true'))['total'] == 0
    for query in ('limit=0', 'limit=101', 'offset=-1', 'q=' + 'x'*101):
        assert client.get('/api/v1/platform/users?' + query).status_code == 422
    with database.sessions() as db:
        db.get(PlatformAdministrator, UUID(admin['id'])).active = False
        db.commit()
    assert client.get('/api/v1/platform/users').status_code == 403
    assert ok(client.get('/api/v1/auth/capabilities')) == {'platform_admin': False}


def test_status_audit_failure_rolls_back_all_writes(client, platform, database):
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_platform_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_platform_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = 'platform.account.status') EXECUTE FUNCTION reject_platform_audit()"))
    response = client.post(path(platform[2]) + '/status', json=command_body())
    assert response.status_code == 503
    with database.sessions() as db:
        assert db.get(PlatformAccountStatus, UUID(platform[2]['id'])) is None
        assert db.scalar(select(PlatformAccountAction.id)) is None


def test_cli_grant_revoke_existing_only_and_last_admin(database, register):
    from app.platform_admin import change_grant
    from app.errors import ApiError
    user, _ = register()
    other, _ = register('other@example.com')
    with database.sessions() as db:
        with pytest.raises(ApiError):
            change_grant(db, 'missing@example.com', True)
        db.rollback()
        change_grant(db, user['email'], True)
        with pytest.raises(ApiError, match='platform_last_administrator'):
            change_grant(db, user['email'], False)
        db.rollback()
        change_grant(db, other['email'], True)
        change_grant(db, user['email'], False)
        assert not db.get(PlatformAdministrator, UUID(user['id'])).active


def test_cli_grant_events_have_no_target_as_actor_and_skip_noops(client, register, database):
    from app.platform_admin import change_grant
    user, _ = register('cli-audit@example.com')
    other, _ = register('cli-noop@example.com')
    uid, other_id = UUID(user['id']), UUID(other['id'])
    with database.sessions() as db:
        change_grant(db, user['email'], True)
        change_grant(db, user['email'], True)  # already active: no-op
        assert change_grant(db, other['email'], False)['active'] is False  # never granted: no-op
        rows = db.scalars(select(PlatformSecurityEvent).where(PlatformSecurityEvent.target_id == uid)).all()
        assert [(row.action, row.effect, row.actor_id, row.operation_id) for row in rows] == [
            ('platform.administrator.grant', 'granted', None, None)]
        audits = db.scalars(select(AuditEvent).where(AuditEvent.action.like('platform.administrator.%'))).all()
        assert [(row.action, row.actor_id, row.details.get('target_user_id')) for row in audits] == [
            ('platform.administrator.grant', None, str(uid))]
        assert db.scalars(select(PlatformSecurityEvent).where(PlatformSecurityEvent.target_id == other_id)).all() == []
        change_grant(db, other['email'], True)
        change_grant(db, other['email'], False)
        change_grant(db, other['email'], False)  # already revoked: no-op
        rows = db.scalars(select(PlatformSecurityEvent).where(PlatformSecurityEvent.target_id == other_id)
            .order_by(PlatformSecurityEvent.created_at)).all()
        assert [(row.action, row.effect, row.actor_id) for row in rows] == [
            ('platform.administrator.grant', 'granted', None),
            ('platform.administrator.revoke', 'revoked', None)]


def test_paused_password_sessions_recovery_and_direct_issuance(client, platform, database):
    from app.models import SessionToken, now
    from app.security import new_token, token_digest
    from app.services.accounts import issue_session
    from app.errors import ApiError
    from datetime import timedelta
    _, admin_token, target, old_token = platform
    p = path(target)
    ok(client.post(p + '/status', json=command_body()))
    auth(client, old_token)
    assert client.get('/api/v1/auth/me').status_code == 401
    response = client.post('/api/v1/auth/login', json={'email': target['email'], 'password': 'wrong'})
    assert response.status_code == 401 and response.json()['error']['code'] == 'invalid_credentials'
    response = client.post('/api/v1/auth/login', json={'email': target['email'], 'password': 'Private-password-234'})
    assert response.status_code == 403 and response.json()['error']['code'] == 'account_suspended'
    with database.sessions() as db:
        with pytest.raises(ApiError, match='account_suspended'):
            issue_session(db, db.get(User, UUID(target['id'])))
        db.rollback()
        raw = new_token()
        db.add(SessionToken(user_id=UUID(target['id']), token_hash=token_digest(raw), expires_at=now()+timedelta(days=1)))
        db.commit()
    auth(client, raw)
    assert client.get('/api/v1/auth/me').json()['error']['code'] == 'account_suspended'
    auth(client, admin_token)
    ok(client.post(p + '/status', json=command_body(version=1, suspended=False)))
    auth(client, old_token)
    assert client.get('/api/v1/auth/me').status_code == 401
    assert client.post('/api/v1/auth/login', json={'email': target['email'], 'password': 'Private-password-234'}).status_code == 200


@pytest.mark.parametrize('same_request', [True, False])
def test_real_concurrent_status_receipts(client, platform, database, same_request):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from test_resource_scheduling import parallel_request
    body = command_body()
    barrier = Barrier(2)
    def call(value):
        barrier.wait(timeout=6)
        return parallel_request(database, platform[1], path(platform[2]) + '/status', value)
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(call, body), pool.submit(call, body if same_request else command_body())]
        results = [f.result(timeout=15) for f in futures]
    assert sorted(r.status_code for r in results) == ([200, 200] if same_request else [200, 409])
    if same_request:
        assert results[0].json() == results[1].json()
    with database.sessions() as db:
        assert len(db.scalars(select(PlatformAccountAction)).all()) == 1


def test_waiting_actor_grant_rechecked_before_receipt(client, platform, database):
    from concurrent.futures import ThreadPoolExecutor
    from test_resource_scheduling import parallel_request, wait_for_blocker
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        row = controller.scalar(select(PlatformAdministrator).where(PlatformAdministrator.user_id == UUID(platform[0]['id'])).with_for_update())
        blocker = controller.scalar(text('SELECT pg_backend_pid()'))
        future = pool.submit(parallel_request, database, platform[1], path(platform[2]) + '/status', command_body())
        try:
            assert wait_for_blocker(database, blocker)
            row.active = False
        finally:
            controller.commit()
        result = future.result(timeout=15)
        assert result.status_code == 403
    with database.sessions() as db:
        assert db.get(PlatformAccountStatus, UUID(platform[2]['id'])) is None


def test_target_becoming_admin_is_rechecked_after_user_lock(client, platform, database):
    from concurrent.futures import ThreadPoolExecutor
    from test_resource_scheduling import parallel_request, wait_for_blocker
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        controller.scalar(select(User).where(User.id == UUID(platform[2]['id'])).with_for_update())
        blocker = controller.scalar(text('SELECT pg_backend_pid()'))
        future = pool.submit(parallel_request, database, platform[1], path(platform[2]) + '/status', command_body())
        try:
            assert wait_for_blocker(database, blocker)
            controller.add(PlatformAdministrator(user_id=UUID(platform[2]['id']), active=True))
        finally:
            controller.commit()
        result = future.result(timeout=15)
        assert result.status_code == 409 and result.json()['error']['code'] == 'platform_account_protected'


def test_login_waits_for_suspension_before_session_issue(client, platform, database):
    from concurrent.futures import ThreadPoolExecutor
    from test_resource_scheduling import parallel_request, wait_for_blocker
    from app.models import SessionToken
    uid = UUID(platform[2]['id'])
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        controller.scalar(select(User).where(User.id == uid).with_for_update())
        blocker = controller.scalar(text('SELECT pg_backend_pid()'))
        future = pool.submit(parallel_request, database, '', '/api/v1/auth/login',
            {'email': platform[2]['email'], 'password': 'Private-password-234'})
        try:
            assert wait_for_blocker(database, blocker)
            controller.add(PlatformAccountStatus(user_id=uid, suspended=True, version=1))
        finally:
            controller.commit()
        assert future.result(timeout=15).json()['error']['code'] == 'account_suspended'
    with database.sessions() as db:
        assert len(db.scalars(select(SessionToken).where(SessionToken.user_id == uid)).all()) == 1


def test_cli_concurrent_last_admin_serialization(client, platform, database):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from app.platform_admin import change_grant
    from app.errors import ApiError
    with database.sessions() as db:
        change_grant(db, platform[2]['email'], True)
    barrier = Barrier(2)
    def revoke(email):
        with database.sessions() as db:
            barrier.wait(timeout=6)
            try:
                change_grant(db, email, False)
                return 'revoked'
            except ApiError as exc:
                db.rollback()
                return exc.code
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(revoke, u['email']) for u in (platform[0], platform[2])]
        assert sorted(f.result(timeout=15) for f in futures) == ['platform_last_administrator', 'revoked']
    with database.sessions() as db:
        assert len(db.scalars(select(PlatformAdministrator).where(PlatformAdministrator.active.is_(True))).all()) == 1


def test_cli_main_exact_email_paused_guard_and_rollback(client, platform, database, monkeypatch, capsys):
    import app.platform_admin as cli
    from app.errors import ApiError
    monkeypatch.setattr(cli, 'Database', lambda url: database)
    cli.main(['--email', platform[2]['email'], '--grant'])
    assert 'active' in capsys.readouterr().out
    with pytest.raises(SystemExit):
        cli.main(['--email', platform[2]['email'].upper(), '--grant'])
    with database.sessions() as db:
        cli.change_grant(db, platform[2]['email'], False)
        db.add(PlatformAccountStatus(user_id=UUID(platform[2]['id']), suspended=True, version=1))
        db.commit()
        with pytest.raises(ApiError, match='account_suspended'):
            cli.change_grant(db, platform[2]['email'], True)
        db.rollback()
        assert not db.get(PlatformAdministrator, UUID(platform[2]['id'])).active


def test_read_and_status_preserve_all_unrelated_rows(client, platform, database):
    from sqlalchemy import inspect
    from test_platform_accounts_schema import rows
    with database.engine.connect() as conn:
        tables = set(inspect(conn).get_table_names()) - {'alembic_version'}
        before = rows(conn, tables)
    for url in ('/api/v1/platform/users', path(platform[2]), path(platform[2]) + '/actions'):
        ok(client.get(url))
    with database.engine.connect() as conn:
        assert rows(conn, tables) == before
    first = ok(client.post(path(platform[2]) + '/status', json=command_body()))
    changed = {'sessions', 'audit_events', 'platform_account_statuses', 'platform_account_actions', 'platform_security_events'}
    with database.engine.connect() as conn:
        assert rows(conn, tables - changed) == {k: v for k, v in before.items() if k not in changed}
        details = conn.scalar(text("SELECT details FROM audit_events WHERE action = 'platform.account.status'"))
        assert details == {'target_user_id': platform[2]['id'], 'operation_id': first['operation']['id']}
        event = conn.execute(text("SELECT action, effect, actor_id, target_id, operation_id FROM platform_security_events")).one()
        assert tuple(event) == ('platform.account.status', 'suspended', UUID(platform[0]['id']),
                                UUID(platform[2]['id']), UUID(first['operation']['id']))


def test_cli_revoking_actor_cannot_deadlock_status_audit_foreign_key(client, platform, database, monkeypatch):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Event
    from app.platform_admin import change_grant
    from app.platform_schemas import PlatformAccountStatusInput
    from app.services import platform_accounts as service
    from test_resource_scheduling import wait_for_blocker
    actor_id, target_id = UUID(platform[0]['id']), UUID(platform[2]['id'])
    # Keep a second administrator so actor revocation is allowed.
    another = ok(client.post('/api/v1/auth/register', json={'email': 'second@example.com', 'name': 'Second', 'password': 'Private-password-234'}))
    with database.sessions() as db:
        change_grant(db, another['email'], True)
    locked, proceed = Event(), Event()
    original = service.require_admin
    pid = []
    def controlled(db, actor, lock=False):
        result = original(db, actor, lock)
        if lock:
            pid.append(db.scalar(text('SELECT pg_backend_pid()')))
            locked.set()
            assert proceed.wait(timeout=10)
        return result
    monkeypatch.setattr(service, 'require_admin', controlled)
    def status():
        with database.sessions() as db:
            body = command_body()
            return service.change_status(db, db.get(User, actor_id), target_id, PlatformAccountStatusInput.model_validate(body), body)
    def revoke():
        with database.sessions() as db:
            return change_grant(db, platform[0]['email'], False)
    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(status)
        assert locked.wait(timeout=6)
        second = pool.submit(revoke)
        try:
            assert wait_for_blocker(database, pid[0])
        finally:
            proceed.set()
        assert first.result(timeout=15).user.suspended
        assert second.result(timeout=15)['active'] is False


def test_replay_returns_current_promoted_target_and_original_json_conflicts(client, platform, database):
    from app.platform_admin import change_grant
    body = command_body()
    p = path(platform[2])
    original = ok(client.post(p + '/status', json=body))
    ok(client.post(p + '/status', json=command_body(version=1, suspended=False)))
    with database.sessions() as db:
        change_grant(db, platform[2]['email'], True)
    replay = ok(client.post(p + '/status', json=body))
    assert replay['operation'] == original['operation']
    assert replay['user']['is_platform_admin'] and not replay['user']['suspended']
    # The UUID parses identically, but is a different original JSON request.
    response = client.post(p + '/status', json={**body, 'request_id': body['request_id'].upper()})
    assert response.json()['error']['code'] == 'platform_request_conflict'


@pytest.mark.parametrize('protected_self', [False, True])
def test_protected_admin_rejects_before_target_user_lock(client, platform, database, protected_self):
    from concurrent.futures import ThreadPoolExecutor
    from test_resource_scheduling import parallel_request
    target = platform[0] if protected_self else platform[2]
    if not protected_self:
        with database.sessions() as db:
            db.add(PlatformAdministrator(user_id=UUID(target['id']), active=True))
            db.commit()
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        controller.scalar(select(User).where(User.id == UUID(target['id'])).with_for_update())
        try:
            result = pool.submit(parallel_request, database, platform[1], path(target) + '/status', command_body()).result(timeout=5)
            assert result.json()['error']['code'] == 'platform_account_protected'
        finally:
            controller.rollback()


def test_cli_audit_failure_rollback_and_missing_schema_fails_closed(client, platform, database):
    from app.platform_admin import change_grant
    from sqlalchemy.exc import SQLAlchemyError
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_grant_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_grant_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = 'platform.administrator.grant') EXECUTE FUNCTION reject_grant_audit()"))
    with database.sessions() as db:
        with pytest.raises(SQLAlchemyError):
            change_grant(db, platform[2]['email'], True)
        db.rollback()
        assert db.get(PlatformAdministrator, UUID(platform[2]['id'])) is None
    with database.engine.begin() as conn:
        conn.execute(text('DROP TABLE platform_account_statuses'))
    response = client.get('/api/v1/auth/me')
    assert response.status_code == 503 and response.json()['error']['code'] == 'database_unavailable'


def test_public_unauthenticated_and_admin_not_found_boundaries(client, platform):
    unknown = '/api/v1/platform/users/' + str(uuid4())
    assert client.get(unknown).json()['error']['code'] == 'platform_user_not_found'
    assert client.get(unknown + '/actions').status_code == 404
    assert client.post(unknown + '/status', json=command_body()).status_code == 404
    auth(client, platform[3])
    assert client.get(unknown).json()['error']['code'] == 'platform_forbidden'
    client.cookies.clear()
    for url in ('/api/v1/auth/capabilities', '/api/v1/platform/users', unknown):
        assert client.get(url).status_code == 401


def test_session_issued_before_pause_is_revoked_after_lock_wait(client, platform, database):
    from concurrent.futures import ThreadPoolExecutor
    from test_resource_scheduling import parallel_request, wait_for_blocker
    from app.services.accounts import issue_session
    from app.models import SessionToken
    uid = UUID(platform[2]['id'])
    with database.sessions() as issuing, ThreadPoolExecutor(max_workers=1) as pool:
        issue_session(issuing, issuing.get(User, uid))
        issuing.flush()
        blocker = issuing.scalar(text('SELECT pg_backend_pid()'))
        future = pool.submit(parallel_request, database, platform[1], path(platform[2]) + '/status', command_body())
        try:
            assert wait_for_blocker(database, blocker)
        finally:
            issuing.commit()
        assert future.result(timeout=15).status_code == 200
    with database.sessions() as db:
        assert not db.scalars(select(SessionToken).where(SessionToken.user_id == uid, SessionToken.revoked_at.is_(None))).all()


def test_cli_waiting_on_user_rechecks_pause(client, platform, database):
    from concurrent.futures import ThreadPoolExecutor
    from test_resource_scheduling import wait_for_blocker
    from app.platform_admin import change_grant
    from app.errors import ApiError
    def grant():
        with database.sessions() as db:
            try:
                change_grant(db, platform[2]['email'], True)
            except ApiError as exc:
                return exc.code
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        controller.scalar(select(User).where(User.id == UUID(platform[2]['id'])).with_for_update())
        blocker = controller.scalar(text('SELECT pg_backend_pid()'))
        future = pool.submit(grant)
        try:
            assert wait_for_blocker(database, blocker)
            controller.add(PlatformAccountStatus(user_id=UUID(platform[2]['id']), suspended=True, version=1))
        finally:
            controller.commit()
        assert future.result(timeout=15) == 'account_suspended'


def test_login_rechecks_current_password_after_user_lock(client, platform, database):
    from concurrent.futures import ThreadPoolExecutor
    from test_resource_scheduling import parallel_request, wait_for_blocker
    from app.security import hash_password
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        user = controller.scalar(select(User).where(User.id == UUID(platform[2]['id'])).with_for_update())
        blocker = controller.scalar(text('SELECT pg_backend_pid()'))
        future = pool.submit(parallel_request, database, '', '/api/v1/auth/login',
            {'email': platform[2]['email'], 'password': 'Private-password-234'})
        try:
            assert wait_for_blocker(database, blocker)
            user.password_hash = hash_password('Changed-private-password-678')
        finally:
            controller.commit()
        result = future.result(timeout=15)
        assert result.status_code == 401 and result.json()['error']['code'] == 'invalid_credentials'


def test_audit_rollback_restores_sessions_and_request_id_can_retry(client, platform, database):
    from test_platform_accounts_schema import rows
    tables = {'sessions', 'platform_account_statuses', 'platform_account_actions', 'audit_events'}
    with database.engine.begin() as conn:
        before = rows(conn, tables)
        conn.execute(text("CREATE FUNCTION reject_status_once() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_status_once BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = 'platform.account.status') EXECUTE FUNCTION reject_status_once()"))
    body = command_body()
    assert client.post(path(platform[2]) + '/status', json=body).status_code == 503
    with database.engine.begin() as conn:
        assert rows(conn, tables) == before
        conn.execute(text('DROP TRIGGER reject_status_once ON audit_events'))
    result = ok(client.post(path(platform[2]) + '/status', json=body))
    assert result['user']['status_version'] == 1


def test_public_cannot_self_grant_or_rewrite_platform_history(client, platform):
    response = client.post('/api/v1/auth/register', json={'email': 'forged@example.com', 'name': 'Forged',
        'password': 'Private-password-234', 'platform_admin': True})
    assert response.status_code == 422
    for url in (path(platform[2]) + '/grant', path(platform[2]) + '/revoke', path(platform[2]) + '/actions'):
        assert client.post(url, json={}).status_code in (404, 405)
    for query in ('limit=101', 'limit=0', 'offset=-1'):
        assert client.get(path(platform[2]) + '/actions?' + query).status_code == 422


def test_target_logout_and_suspension_do_not_deadlock_and_replay_is_atomic(client, platform, database, monkeypatch, request):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Event
    from app.models import AuditEvent, SessionToken
    from app.routes import auth as auth_routes
    from sqlalchemy import event
    from test_resource_scheduling import parallel_request, wait_for_blocker
    locked, finish_logout = Event(), Event()
    logout_pid = []
    original_audit = auth_routes.audit
    sqlstates = []

    def record_database_error(context):
        sqlstates.append(getattr(context.original_exception, 'sqlstate', None))

    event.listen(database.engine, 'handle_error', record_database_error)
    request.addfinalizer(lambda: event.remove(database.engine, 'handle_error', record_database_error))

    def hold_logout_audit(db, actor_id, action, *args, **kwargs):
        if action == 'account.logout':
            # Existing HTTP logout has locked its SessionToken, but has not yet
            # inserted the audit whose actor FK needs User KEY SHARE.
            logout_pid.append(db.scalar(text('SELECT pg_backend_pid()')))
            locked.set()
            assert finish_logout.wait(timeout=12)
        return original_audit(db, actor_id, action, *args, **kwargs)

    monkeypatch.setattr(auth_routes, 'audit', hold_logout_audit)
    body = command_body()
    with ThreadPoolExecutor(max_workers=2) as pool:
        logout = pool.submit(parallel_request, database, platform[3], '/api/v1/auth/logout', {})
        assert locked.wait(timeout=6)
        suspension = pool.submit(parallel_request, database, platform[1], path(platform[2]) + '/status', body)
        try:
            # Force suspension to own its target User lock and wait for the
            # logout's SessionToken before allowing logout's FK insert.
            assert wait_for_blocker(database, logout_pid[0])
        finally:
            finish_logout.set()
        logout_result = logout.result(timeout=15)
        suspension_result = suspension.result(timeout=15)
    assert [logout_result.status_code, suspension_result.status_code] == [200, 200], f'PG SQLSTATEs: {sqlstates}'
    assert not sqlstates
    receipt = suspension_result.json()
    assert receipt['user']['suspended'] and receipt['user']['status_version'] == 1
    assert ok(client.post(path(platform[2]) + '/status', json=body)) == receipt
    uid = UUID(platform[2]['id'])
    with database.sessions() as db:
        state = db.get(PlatformAccountStatus, uid)
        assert state.suspended and state.version == 1
        operations = db.scalars(select(PlatformAccountAction).where(PlatformAccountAction.target_user_id == uid)).all()
        assert len(operations) == 1 and operations[0].request_payload == body
        assert not db.scalars(select(SessionToken).where(SessionToken.user_id == uid, SessionToken.revoked_at.is_(None))).all()
        logout_audits = db.scalars(select(AuditEvent).where(AuditEvent.actor_id == uid, AuditEvent.action == 'account.logout')).all()
        status_audits = db.scalars(select(AuditEvent).where(AuditEvent.action == 'platform.account.status')).all()
        assert len(logout_audits) == len(status_audits) == 1
        assert status_audits[0].details == {'target_user_id': str(uid), 'operation_id': receipt['operation']['id']}
