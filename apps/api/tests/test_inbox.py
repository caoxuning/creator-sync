from datetime import timedelta
from datetime import UTC, datetime
from uuid import UUID, uuid4
from concurrent.futures import ThreadPoolExecutor
import pytest

from sqlalchemy import select, text
from app.models import AuditEvent, Membership, now
from test_catalog import auth, catalog, join, ok
from test_brand import brand_api
from test_cooperations import cooperation, accepted
from test_resource_scheduling import resource, booking
from test_creator_production import production, task, picture, save, send, review
from test_accepted_library import accepted as accepted_delivery, registered, request_body, approve
from test_cooperation_changes import proposal, decide
from test_brand import project_api, task_create


def test_cooperation_projection_receipt_and_live_quotation(client, cooperation, database):
    c = cooperation
    auth(client, c['ct'])
    path = c['cw'] + '/inbox'
    page = ok(client.get(path + '/notifications'))
    assert page['total'] == page['unread_count'] == 1
    item = page['items'][0]
    assert set(item) == {'id', 'category', 'title', 'resource_title', 'source_href', 'actor_name', 'occurred_at', 'read'}
    assert item['category'] == 'cooperation' and not item['read']
    assert item['source_href'].endswith('/cooperations/' + c['row']['id'])
    todos = ok(client.get(path + '/todos'))
    assert todos['total'] == 1 and todos['items'][0]['category'] == 'quotation'
    assert todos['items'][0]['due_label'] == '邀请有效至'
    for _ in range(2):
        assert ok(client.post(path + '/notifications/' + item['id'] + '/read')) == {'event_ids': [item['id']], 'read': True}
    assert ok(client.get(path + '/unread'))['unread_count'] == 0
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM inbox_read_receipts')) == 1
    accepted(client, c)
    assert ok(client.get(path + '/notifications'))['total'] == 1
    assert ok(client.get(path + '/todos'))['items'][0]['due_date'] is None
    auth(client, c['bt'])
    assert ok(client.get(c['bw'] + '/inbox/notifications'))['total'] == 1


def test_booking_source_ids_self_exclusion_and_live_todos(client, workspace, register, database):
    ws, owner, token = workspace
    base = '/api/v1/workspaces/' + ws['id']
    _, other, _ = join(client, register, base + '/catalog', token, 'admin')
    auth(client, token)
    r = resource(client, base)
    start = now() + timedelta(days=2)
    b = ok(client.post(base + '/resource-bookings', json=booking([r], starts_at=start.isoformat(), ends_at=(start + timedelta(hours=1)).isoformat())))
    assert ok(client.get(base + '/inbox/notifications'))['total'] == 0
    auth(client, other)
    page = ok(client.get(base + '/inbox/notifications'))
    assert page['total'] == 1 and page['items'][0]['category'] == 'schedule'
    assert 'booking_id=' + b['id'] in page['items'][0]['source_href']
    todos = ok(client.get(base + '/inbox/todos'))
    assert todos['total'] == todos['counts']['upcoming'] == 1
    assert todos['items'][0]['due_label'] == '预约开始'
    auth(client, token)
    ok(client.post(base + '/resource-bookings/' + b['id'] + '/cancel', json={'version': 1, 'reason': 'Cancelled'}))
    auth(client, other)
    assert ok(client.get(base + '/inbox/todos'))['total'] == 0
    assert ok(client.get(base + '/inbox/notifications'))['total'] == 2


def test_formal_delivery_uses_private_task_id_and_live_review(client, production):
    c = production
    t = task(client, c)
    assert ok(client.get(c['cw'] + '/inbox/todos?category=task'))['items'][0]['source_href'].endswith('?task=' + t['id'])
    images = [ok(picture(client, c), 201)]
    t = ok(save(client, c, t, images))
    auth(client, c['bt'])
    assert ok(client.get(c['bw'] + '/inbox/notifications?category=delivery'))['total'] == 0
    auth(client, c['ct'])
    t = ok(send(client, c, t))
    auth(client, c['bt'])
    page = ok(client.get(c['bw'] + '/inbox/notifications?category=delivery'))
    assert page['total'] == 1 and page['items'][0]['source_href'].endswith('?task=' + t['brand_task_id'])
    assert ok(client.get(c['bw'] + '/inbox/todos?category=review'))['total'] == 1
    ok(review(client, c, t, 'changes_requested', 'Adjust'))
    page = ok(client.get(c['cw'] + '/inbox/notifications?category=delivery'))
    assert page['total'] == 1 and page['items'][0]['source_href'].endswith('?task=' + t['id'])
    assert all(s not in str(page) for s in ('Private note', 'Private specification', 'amount_minor', 'storage_key', 'details'))
    auth(client, c['bt'])
    assert ok(client.get(c['bw'] + '/inbox/todos?category=review'))['total'] == 0


def test_change_bilateral_notification_and_unconfirmed_side_todo(client, production):
    c = production
    row = ok(proposal(client, c), 201)
    auth(client, c['bt'])
    assert ok(client.get(c['bw'] + '/inbox/notifications?category=change'))['total'] == 1
    todo = ok(client.get(c['bw'] + '/inbox/todos?category=change'))['items'][0]
    assert todo['due_date'] is None and todo['due_label'] is None
    row = ok(decide(client, c, row, 'brand'))
    assert ok(client.get(c['bw'] + '/inbox/todos?category=change'))['total'] == 0
    assert ok(client.get(c['bw'] + '/inbox/notifications?category=change'))['total'] == 1
    ok(decide(client, c, row, 'creator'))
    auth(client, c['bt'])
    assert ok(client.get(c['bw'] + '/inbox/notifications?category=change'))['total'] == 2
    assert ok(client.get(c['bw'] + '/inbox/todos?category=change'))['total'] == 0


def test_library_reuse_current_source_and_safe_dto(client, accepted_delivery, register):
    c, sid = accepted_delivery
    path, asset, target = registered(client, c, sid)
    _, token, _ = join(client, register, c['cb'], c['bt'], 'admin')
    auth(client, c['bt'])
    reuse = ok(client.post(path + '/reuses', json=request_body(asset, target)), 201)
    auth(client, token)
    page = ok(client.get(c['bw'] + '/inbox/notifications?category=library'))
    assert page['total'] == 1 and page['items'][0]['source_href'].endswith('?reuse_id=' + reuse['id'])
    assert ok(client.get(c['bw'] + '/inbox/todos?category=reuse'))['total'] == 1
    ok(approve(client, path, asset, reuse))
    assert ok(client.get(c['bw'] + '/inbox/todos?category=reuse'))['total'] == 0
    auth(client, c['bt'])
    assert ok(client.get(c['bw'] + '/inbox/notifications?category=library'))['total'] == 1


def test_internal_assignee_tasks_and_manager_proposal(client, project_api, register):
    base, pp, project, bp, brief, proposal_row, _, cb, _ = project_api
    token = client.cookies.get('bcp_session')
    user, member_token, _ = join(client, register, cb, token, 'member')
    auth(client, token)
    t = task_create(client, pp, assignee_id=user['id'])
    auth(client, member_token)
    page = ok(client.get(base.removesuffix('/brand') + '/inbox/todos'))
    assert page['total'] == 1 and page['items'][0]['id'] == 'task:' + t['id']
    assert page['items'][0]['due_label'] == '任务截止日'


@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_current_roles_not_a_historical_authorization_snapshot(client, cooperation, register, database, role):
    c = cooperation
    token = c['ct']
    if role != 'owner':
        _, token, _ = join(client, register, c['cw'] + '/catalog', c['ct'], role)
        with database.sessions() as db:
            m = db.scalar(select(Membership).where(Membership.workspace_id == UUID(c['cw'].split('/')[-1]), Membership.role == role))
            m.created_at -= timedelta(days=1)
            db.commit()
    auth(client, token)
    path = c['cw'] + '/inbox'
    page = ok(client.get(path + '/notifications'))
    assert page['total'] == (1 if role in ('owner', 'admin') else 0)
    assert ok(client.get(path + '/todos'))['total'] == (1 if role in ('owner', 'admin') else 0)
    if role == 'admin':
        eid = page['items'][0]['id']
        with database.sessions() as db:
            m.role = 'viewer'
            db.merge(m)
            db.commit()
        assert ok(client.get(path + '/notifications', params={'as_of': page['as_of']}))['total'] == 0
        assert client.post(path + '/notifications/' + eid + '/read').status_code == 404


def test_window_filter_before_pagination_unread_count_and_atomic_read(client, cooperation, database):
    c = cooperation
    wid = UUID(c['bw'].split('/')[-1])
    with database.sessions() as db:
        source = db.scalar(select(AuditEvent).where(AuditEvent.action == 'cooperation.invited'))
        for n in range(4):
            db.add(AuditEvent(actor_id=source.actor_id, workspace_id=wid, action=source.action,
                details=source.details, created_at=now() - timedelta(seconds=n + 1)))
        for details in ({}, {'cooperation_id': 'broken'}, {'cooperation_id': str(uuid4())}, {'cooperation_id': 4}):
            db.add(AuditEvent(actor_id=source.actor_id, workspace_id=wid, action=source.action, details=details))
        db.add(AuditEvent(actor_id=source.actor_id, workspace_id=wid, action=source.action, details=source.details, created_at=now() - timedelta(days=31)))
        m = db.scalar(select(Membership).where(Membership.workspace_id == UUID(c['cw'].split('/')[-1])))
        m.created_at = now() - timedelta(days=60)
        db.commit()
    auth(client, c['ct'])
    path = c['cw'] + '/inbox'
    page = ok(client.get(path + '/notifications?limit=2&offset=1'))
    assert page['total'] == page['unread_count'] == 5 and len(page['items']) == 2
    ids = [r['id'] for r in page['items']]
    assert client.post(path + '/notifications/read', json={'event_ids': [ids[0], str(uuid4())]}).status_code == 404
    assert ok(client.get(path + '/unread'))['unread_count'] == 5
    assert ok(client.post(path + '/notifications/read', json={'event_ids': ids}))['event_ids'] == ids
    assert ok(client.get(path + '/notifications?unread_only=true'))['total'] == 3
    filtered = ok(client.get(path + '/notifications?category=delivery'))
    assert filtered['total'] == 0 and filtered['unread_count'] == 3
    assert client.post(path + '/notifications/read', json={'event_ids': ids + ids}).status_code == 422
    for bad in ([], [str(uuid4())] * 101):
        assert client.post(path + '/notifications/read', json={'event_ids': bad}).status_code == 422
    for upper in ('2026-01-01T00:00:00', (now() + timedelta(days=1)).isoformat()):
        assert client.get(path + '/notifications', params={'as_of': upper}).status_code == 422
    assert client.get(path + '/notifications?category=').status_code == 422
    with database.sessions() as db:
        m = db.get(Membership, m.id)
        m.created_at = now()
        db.commit()
    assert ok(client.get(path + '/notifications', params={'as_of': page['as_of']}))['total'] == 0
    assert client.post(path + '/notifications/' + ids[0] + '/read').status_code == 404


def fingerprint(conn):
    from sqlalchemy import inspect
    return {name: conn.scalar(text(f'SELECT md5(COALESCE(string_agg(row_to_json(t)::text, chr(10) ORDER BY row_to_json(t)::text), \'\')) FROM "{name}" t'))
        for name in inspect(conn).get_table_names() if name not in ('inbox_read_receipts', 'alembic_version')}


def test_get_and_concurrent_receipts_no_business_or_audit_mutation(client, cooperation, database):
    from fastapi.testclient import TestClient
    from app.main import create_app
    c = cooperation
    auth(client, c['ct'])
    path = c['cw'] + '/inbox'
    with database.engine.connect() as conn:
        before = fingerprint(conn)
    eid = ok(client.get(path + '/notifications'))['items'][0]['id']
    for suffix in ('/notifications', '/unread', '/todos'):
        ok(client.get(path + suffix))
    with database.engine.connect() as conn:
        assert fingerprint(conn) == before
        assert conn.scalar(text('SELECT count(*) FROM inbox_read_receipts')) == 0
    def read():
        with TestClient(create_app(database=database), base_url='http://testserver', headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, c['ct'])
            return other.post(path + '/notifications/' + eid + '/read').status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert list(pool.map(lambda _: read(), range(2))) == [200, 200]
    with database.engine.connect() as conn:
        assert fingerprint(conn) == before
        assert conn.scalar(text('SELECT count(*) FROM inbox_read_receipts')) == 1


def test_membership_removal_rejoin_and_foreign_event_cannot_revive(client, cooperation, database):
    c = cooperation
    auth(client, c['ct'])
    path = c['cw'] + '/inbox'
    page = ok(client.get(path + '/notifications'))
    eid = page['items'][0]['id']
    ok(client.post(path + '/notifications/' + eid + '/read'))
    with database.sessions() as db:
        m = db.scalar(select(Membership).where(Membership.user_id == UUID(c['creator']['id'])))
        wid, uid = m.workspace_id, m.user_id
        db.delete(m)
        db.commit()
    assert client.get(path + '/unread').status_code == 404
    assert client.post(path + '/notifications/' + eid + '/read').status_code == 404
    with database.sessions() as db:
        db.add(Membership(workspace_id=wid, user_id=uid, role='admin'))
        db.commit()
    assert ok(client.get(path + '/notifications'))['total'] == 0
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM inbox_read_receipts')) == 0


def test_migration_only_one_table_and_existing_rows_unchanged(client, cooperation, database):
    from alembic import command
    from sqlalchemy import inspect
    from test_multi_cooperation import migration_config
    from pathlib import Path
    import hashlib
    assert hashlib.sha256((Path(__file__).parents[1] / 'migrations/versions/0022_messaging.py').read_bytes()).hexdigest().upper() == '529B2D3B5193305A1E1CD75A48796ABC7B0D30A281D6BD65E09A3D9FC5810C55'
    with database.engine.begin() as conn:
        command.downgrade(migration_config(conn), '0023_inbox_reads')
        before = fingerprint(conn)
        head_tables = set(inspect(conn).get_table_names())
        assert conn.scalar(text('SELECT count(*) FROM inbox_read_receipts')) == 0
        command.downgrade(migration_config(conn), '0022_messaging')
        assert head_tables - set(inspect(conn).get_table_names()) == {'inbox_read_receipts'}
        command.upgrade(migration_config(conn), '0023_inbox_reads')
        assert set(inspect(conn).get_table_names()) == head_tables
        assert fingerprint(conn) == before
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == '0023_inbox_reads'


@pytest.mark.parametrize('kind', ['client', 'creator'])
@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_person_booking_eight_roles_and_shanghai_week(client, register, database, kind, role, monkeypatch):
    from app.services import inbox
    user, owner = register(kind + role + '@example.com')
    ws = ok(client.post('/api/v1/workspaces', json={'name': 'Team', 'kind': kind}))
    base = '/api/v1/workspaces/' + ws['id']
    token = owner
    if role != 'owner':
        user, token, _ = join(client, register, base + '/catalog', owner, role)
    auth(client, owner)
    if role == 'viewer':
        r = resource(client, base)
    else:
        r = resource(client, base, kind='person', user_id=user['id'])
    start = datetime(2028, 3, 5, 16, 30, tzinfo=UTC)
    b = ok(client.post(base + '/resource-bookings', json=booking([r], starts_at=start.isoformat(), ends_at=(start + timedelta(hours=1)).isoformat())))
    auth(client, token)
    assert ok(client.get(base + '/inbox/notifications?category=schedule'))['total'] == (0 if role in ('owner', 'viewer') else 1)
    monkeypatch.setattr(inbox, 'now', lambda: start - timedelta(hours=2))
    auth(client, token)
    page = ok(client.get(base + '/inbox/todos?category=booking'))
    assert page['total'] == (0 if role == 'viewer' else 1)
    if page['items']:
        row = page['items'][0]
        assert row['due_date'] == '2028-03-06' and row['priority'] == 'upcoming'
        assert row['source_href'].endswith('week=2028-03-06')
        monkeypatch.setattr(inbox, 'now', lambda: start)
        assert ok(client.get(base + '/inbox/todos'))['items'][0]['status_label'] == '进行中'


def test_receipt_constraint_failure_rolls_back_all_selected(client, cooperation, database):
    c = cooperation
    with database.sessions() as db:
        old = db.scalar(select(AuditEvent).where(AuditEvent.action == 'cooperation.invited'))
        extra = AuditEvent(actor_id=old.actor_id, workspace_id=old.workspace_id, action=old.action, details=old.details)
        db.add(extra)
        db.commit()
        forbidden_id = str(extra.id)
    auth(client, c['ct'])
    path = c['cw'] + '/inbox'
    ids = [i['id'] for i in ok(client.get(path + '/notifications'))['items']]
    ids.sort(key=lambda eid: eid == forbidden_id)
    with database.engine.begin() as conn:
        conn.execute(text(f"ALTER TABLE inbox_read_receipts ADD CONSTRAINT reject_one CHECK (event_id != '{forbidden_id}'::uuid)"))
    response = client.post(path + '/notifications/read', json={'event_ids': ids})
    assert response.status_code == 503 and response.json()['error']['code'] == 'database_unavailable'
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM inbox_read_receipts')) == 0
    assert ok(client.get(path + '/unread'))['unread_count'] == 2


def test_uncommitted_and_rolledback_business_audit_is_never_projected(client, cooperation, database):
    c = cooperation
    auth(client, c['ct'])
    path = c['cw'] + '/inbox'
    with database.sessions() as db:
        event = db.scalar(select(AuditEvent).where(AuditEvent.action == 'cooperation.invited'))
        db.add(AuditEvent(actor_id=event.actor_id, workspace_id=event.workspace_id, action=event.action, details=event.details))
        db.flush()
        assert ok(client.get(path + '/notifications'))['total'] == 1
        db.rollback()
    assert ok(client.get(path + '/notifications'))['total'] == 1


def test_lock_wait_fresh_membership_rejects_demotion(client, cooperation, database):
    from app.main import create_app
    from fastapi.testclient import TestClient
    from test_resource_scheduling import wait_for_blocker
    c = cooperation
    auth(client, c['ct'])
    path = c['cw'] + '/inbox'
    eid = ok(client.get(path + '/notifications'))['items'][0]['id']
    with database.engine.connect() as blocker:
        transaction = blocker.begin()
        blocker.execute(text('SELECT id FROM workspaces WHERE id=:wid FOR UPDATE'), {'wid': c['cw'].split('/')[-1]})
        pid = blocker.scalar(text('SELECT pg_backend_pid()'))
        def read():
            with TestClient(create_app(database=database), base_url='http://testserver', headers={'Origin': 'http://127.0.0.1:3000'}) as other:
                auth(other, c['ct'])
                return other.post(path + '/notifications/' + eid + '/read').status_code
        with ThreadPoolExecutor(max_workers=1) as pool:
            future = pool.submit(read)
            try:
                assert wait_for_blocker(database, pid)
                blocker.execute(text("UPDATE memberships SET role='viewer' WHERE workspace_id=:wid"), {'wid': c['cw'].split('/')[-1]})
                transaction.commit()
            finally:
                if transaction.is_active:
                    transaction.rollback()
            assert future.result(timeout=10) == 404
    assert ok(client.get(path + '/unread'))['unread_count'] == 0


def test_asof_freezes_events_but_not_source_state_or_read(client, cooperation, database):
    c = cooperation
    auth(client, c['ct'])
    path = c['cw'] + '/inbox'
    page = ok(client.get(path + '/notifications'))
    eid = page['items'][0]['id']
    upper = page['as_of']
    with database.sessions() as db:
        e = db.get(AuditEvent, UUID(eid))
        db.add(AuditEvent(actor_id=e.actor_id, workspace_id=e.workspace_id, action=e.action, details=e.details, created_at=now() + timedelta(microseconds=1)))
        db.commit()
    assert ok(client.get(path + '/notifications', params={'as_of': upper}))['total'] == 1
    assert ok(client.get(path + '/notifications'))['total'] == 2
    ok(client.post(path + '/notifications/' + eid + '/read'))
    assert ok(client.get(path + '/notifications', params={'as_of': upper, 'unread_only': True}))['total'] == 0
    accepted(client, c)
    assert ok(client.get(path + '/todos'))['items'][0]['due_date'] is None


def test_same_user_on_both_workspaces_never_receives_own_action(client, cooperation, database):
    c = cooperation
    with database.sessions() as db:
        creator = db.scalar(select(Membership).where(Membership.workspace_id == UUID(c['cw'].split('/')[-1])))
        inviter = db.scalar(select(AuditEvent.actor_id).where(AuditEvent.action == 'cooperation.invited'))
        creator.user_id = inviter
        db.commit()
    auth(client, c['bt'])
    assert ok(client.get(c['cw'] + '/inbox/notifications'))['total'] == 0


def test_damaged_delivery_mapping_does_not_leak_counts(client, production, database):
    from app.models import CreatorProductionTask
    c = production
    t = task(client, c)
    t = ok(send(client, c, ok(save(client, c, t, [ok(picture(client, c), 201)]))))
    with database.sessions() as db:
        private = db.get(CreatorProductionTask, UUID(t['id']))
        private.brand_task_id = None
        db.commit()
    auth(client, c['bt'])
    assert ok(client.get(c['bw'] + '/inbox/notifications?category=delivery'))['total'] == 0


def test_formal_without_creator_mapping_cannot_leak_to_other_side(client, production, database):
    from app.models import CreatorProductionSubmission
    c = production
    t = task(client, c)
    t = ok(send(client, c, ok(save(client, c, t, [ok(picture(client, c), 201)]))))
    ok(review(client, c, t, 'changes_requested', 'Adjust'))
    with database.sessions() as db:
        link = db.scalar(select(CreatorProductionSubmission))
        db.delete(link)
        db.commit()
    auth(client, c['bt'])
    # A forged brand event must not legitimize a broken bilateral formal source.
    with database.sessions() as db:
        original = db.scalar(select(AuditEvent).where(AuditEvent.action == 'brand.submission.review'))
        db.add(AuditEvent(actor_id=UUID(c['creator']['id']), workspace_id=original.workspace_id,
            action=original.action, details=original.details))
        db.commit()
    assert ok(client.get(c['bw'] + '/inbox/notifications?category=delivery'))['total'] == 0


def test_historical_actor_no_longer_currently_readable_is_null(client, cooperation, database):
    c = cooperation
    with database.sessions() as db:
        m = db.scalar(select(Membership).where(Membership.workspace_id == UUID(c['bw'].split('/')[-1])))
        db.delete(m)
        db.commit()
    auth(client, c['ct'])
    page = ok(client.get(c['cw'] + '/inbox/notifications'))
    assert page['total'] == 1 and page['items'][0]['actor_name'] is None


def test_asof_uses_current_rolling_window_not_historical_feed(client, cooperation, database, monkeypatch):
    from app.services import inbox
    c = cooperation
    current = now()
    lower = current - timedelta(days=30)
    monkeypatch.setattr(inbox, 'now', lambda: current)
    with database.sessions() as db:
        m = db.scalar(select(Membership).where(Membership.user_id == UUID(c['creator']['id'])))
        m.created_at = current - timedelta(days=60)
        original = db.scalar(select(AuditEvent).where(AuditEvent.action == 'cooperation.invited'))
        original.created_at = current - timedelta(days=27)
        for days in (28, 40):
            db.add(AuditEvent(actor_id=original.actor_id, workspace_id=original.workspace_id,
                action=original.action, details=original.details, created_at=current - timedelta(days=days)))
        boundary = AuditEvent(actor_id=original.actor_id, workspace_id=original.workspace_id,
            action=original.action, details=original.details, created_at=lower)
        db.add(boundary)
        db.commit()
        boundary_id = str(boundary.id)
    auth(client, c['ct'])
    path = c['cw'] + '/inbox'
    page = ok(client.get(path + '/notifications', params={'as_of': (current - timedelta(days=26)).isoformat()}))
    assert page['total'] == page['unread_count'] == 3
    assert datetime.fromisoformat(page['window_start']) == lower
    assert ok(client.get(path + '/notifications', params={'as_of': lower.isoformat()}))['total'] == 1
    ok(client.post(path + '/notifications/' + boundary_id + '/read'))
    response = client.get(path + '/notifications', params={'as_of': (lower - timedelta(microseconds=1)).isoformat()})
    assert response.status_code == 422 and response.json()['error']['code'] == 'invalid_input'
    monkeypatch.setattr(inbox, 'now', lambda: current + timedelta(microseconds=1))
    assert client.post(path + '/notifications/' + boundary_id + '/read').status_code == 404


def test_task_counts_all_rows_and_actual_shanghai_dates(client, project_api, database, monkeypatch):
    from app.services import inbox
    _, pp, _, _, _, _, _, _, _ = project_api
    with database.sessions() as db:
        uid = str(db.scalar(select(Membership.user_id).where(Membership.role == 'owner')))
    for due in ('2028-02-29', '2028-03-01', '2028-03-05', '2028-03-20'):
        task_create(client, pp, assignee_id=uid, due_date=due)
    monkeypatch.setattr(inbox, 'now', lambda: datetime(2028, 2, 29, 16, 30, tzinfo=UTC))
    path = pp.split('/brand/')[0] + '/inbox/todos'
    page = ok(client.get(path + '?limit=1'))
    assert page['total'] == 4 and len(page['items']) == 1
    assert page['counts'] == {'total': 4, 'overdue': 1, 'today': 1, 'upcoming': 1}
    assert page['items'][0]['priority'] == 'overdue'
    page = ok(client.get(path + '?category=review'))
    assert page['total'] == 0 and page['counts']['total'] == 4


def test_internal_proposal_change_manager_only_and_real_parents(client, project_api, register, database):
    base, pp, project, bp, *_ = project_api
    token = client.cookies.get('bcp_session')
    _, admin_token, admin = join(client, register, base.removesuffix('/brand') + '/catalog', token, 'admin')
    with database.sessions() as db:
        db.get(Membership, UUID(admin['id'])).created_at -= timedelta(days=1)
        db.commit()
    path = base.removesuffix('/brand') + '/inbox'
    auth(client, admin_token)
    page = ok(client.get(path + '/notifications?category=cooperation'))
    assert page['total'] == 1 and page['items'][0]['source_href'].endswith('/briefs/' + bp.split('/')[-1])
    auth(client, token)
    current = ok(client.get(pp))
    row = ok(client.post(pp + '/changes', json={'project_version': current['version'], 'title': 'Crop', 'reason': 'Need crop', 'scope': 'Crop', 'delta_amount_minor': 0}), 201)
    auth(client, admin_token)
    assert ok(client.get(path + '/notifications?category=change'))['total'] == 1
    todo = ok(client.get(path + '/todos?category=change'))['items'][0]
    assert todo['id'] == 'change:' + row['id'] and todo['due_date'] is None
    with database.sessions() as db:
        from app.models import BrandProject
        db.get(BrandProject, UUID(project['id'])).terms_version += 1
        db.commit()
    assert ok(client.get(path + '/todos?category=change'))['total'] == 0


def test_third_workspace_and_forged_local_audit_fail_closed(client, cooperation, register, database):
    c = cooperation
    register('outsider@example.com')
    ws = ok(client.post('/api/v1/workspaces', json={'name': 'Unrelated', 'kind': 'client'}))
    with database.sessions() as db:
        e = db.scalar(select(AuditEvent).where(AuditEvent.action == 'cooperation.invited'))
        eid = str(e.id)
        db.add(AuditEvent(actor_id=e.actor_id, workspace_id=UUID(ws['id']), action=e.action, details=e.details))
        db.commit()
    path = '/api/v1/workspaces/' + ws['id'] + '/inbox'
    assert ok(client.get(path + '/notifications'))['total'] == 0
    assert ok(client.get(path + '/unread'))['unread_count'] == 0
    assert client.post(path + '/notifications/' + eid + '/read').status_code == 404
    denied = client.get(c['cw'] + '/inbox/notifications')
    assert denied.status_code == 404 and denied.json()['error']['code'] == 'inbox_not_found'
