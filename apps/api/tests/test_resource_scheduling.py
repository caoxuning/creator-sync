from uuid import UUID, uuid4
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import time

import pytest
from sqlalchemy import text

from test_catalog import auth, error, join, ok
from test_brand import brand_api, project_api, task_create
from test_catalog import catalog
from test_cooperations import cooperation
from test_creator_production import production, task as private_task


def parallel_request(database, token, path, body):
    from fastapi.testclient import TestClient
    from app.main import create_app
    with TestClient(create_app(database=database), base_url='http://testserver',
                    headers={'Origin': 'http://127.0.0.1:3000'}) as other:
        auth(other, token)
        return other.post(path, json=body)


def wait_for_blocker(database, blocker):
    until = time.monotonic() + 6
    while time.monotonic() < until:
        with database.engine.connect() as conn:
            if conn.scalar(text('SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE :pid = ANY(pg_blocking_pids(pid)))'), {'pid': blocker}):
                return True
        time.sleep(.02)
    return False


def resource(client, base, **changes):
    return ok(client.post(base + '/resources', json={
        'request_id': str(uuid4()), 'name': 'Camera', 'kind': 'equipment', **changes}))


def booking(resources, **changes):
    return {'request_id': str(uuid4()), 'title': 'Shoot',
        'resources': [{'id': r['id'], 'version': r['version']} for r in resources],
        'starts_at': '2028-03-01T09:00:00+08:00', 'ends_at': '2028-03-01T10:00:00+08:00', **changes}


def test_resource_endpoint_persists_private_resource(client, workspace):
    ws, user, token = workspace
    base = '/api/v1/workspaces/' + ws['id']
    row = resource(client, base)
    assert row['eligible'] and row['version'] == 1 and row['kind'] == 'equipment'
    assert set(row) == {'id', 'kind', 'user_id', 'member_name', 'name', 'skills', 'notes',
        'archived', 'eligible', 'version', 'created_at', 'updated_at'}
    assert ok(client.get(base + '/resources')) == {'items': [row], 'total': 1}
    assert ok(client.get(base + '/resources/' + row['id'])) == row


def test_empty_resource_migration_roundtrip(database):
    from alembic import command
    from sqlalchemy import inspect
    from test_multi_cooperation import migration_config
    with database.engine.begin() as conn:
        assert 'team_resources' in inspect(conn).get_table_names()
        command.downgrade(migration_config(conn), '0017_submission_feedback')
        assert 'team_resources' not in inspect(conn).get_table_names()
        command.upgrade(migration_config(conn), 'head')
        from _migration_head import current_head
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()


def test_atomic_half_open_booking_replay_reschedule_cancel(client, workspace, database):
    base = '/api/v1/workspaces/' + workspace[0]['id']
    a, b = resource(client, base), resource(client, base, kind='venue', name='Studio')
    body = booking([a, b])
    path = base + '/resource-bookings'
    first = ok(client.post(path, json=body))
    assert first['warnings'] == [] and first['events'] == [] and first['state'] == 'confirmed'
    assert ok(client.post(path, json=body)) == first
    error(client.post(path, json={**body, 'notes': 'Changed'}), 409, 'resource_request_conflict')
    check = {k: body[k] for k in ('resources', 'starts_at', 'ends_at')}
    found = ok(client.post(path + '/check', json=check))
    assert not found['available'] and len(found['conflicts']) == 2
    error(client.post(path, json=booking([a])), 409, 'schedule_conflict')
    adjacent = ok(client.post(path, json=booking([a], starts_at=body['ends_at'], ends_at='2028-03-01T11:00:00+08:00')))
    error(client.post(path, json=booking([b], starts_at='2028-03-01T01:30:00Z', ends_at='2028-03-01T02:30:00Z')), 409, 'schedule_conflict')
    revised = ok(client.post(path + '/' + first['id'] + '/reschedule', json={
        **check, 'version': 1, 'title': 'Later shoot', 'reason': 'Moved',
        'starts_at': '2028-03-02T09:00:00+08:00', 'ends_at': '2028-03-02T10:00:00+08:00'}))
    assert revised['version'] == 2 and revised['events'][0]['before']['title'] == 'Shoot'
    assert revised['events'][0]['after']['title'] == 'Later shoot'
    ok(client.post(path, json=booking([b])))
    cancelled = ok(client.post(path + '/' + revised['id'] + '/cancel', json={'version': 2, 'reason': 'Cancelled'}))
    assert cancelled['state'] == 'cancelled' and len(cancelled['events']) == 2
    assert ok(client.post(path, json=body)) == cancelled
    error(client.post(path + '/' + revised['id'] + '/cancel', json={'version': 3, 'reason': 'Again'}), 409, 'booking_locked')
    ok(client.post(path, json=booking([a, b], starts_at=revised['starts_at'], ends_at=revised['ends_at'])))
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM resource_bookings')) == 4


@pytest.mark.parametrize('kind', ['client', 'creator'])
@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_eight_roles_manager_and_self_availability(client, register, kind, role):
    user, owner = register(kind + role + '@example.com')
    ws = ok(client.post('/api/v1/workspaces', json={'name': 'Private team', 'kind': kind}))
    base = '/api/v1/workspaces/' + ws['id']
    if role == 'owner':
        actor, token = user, owner
    else:
        actor, token, _ = join(client, register, base + '/catalog', owner, role, kind + role + 'member@example.com')
    auth(client, owner)
    camera = resource(client, base)
    person = resource(client, base, name='Self', kind='person', user_id=(actor if role != 'viewer' else user)['id'])
    other = resource(client, base, name='Other', kind='venue')
    auth(client, token)
    assert ok(client.get(base + '/resources'))['total'] == 3
    check = booking([camera])
    check = {key: check[key] for key in ('resources', 'starts_at', 'ends_at')}
    assert ok(client.post(base + '/resource-bookings/check', json=check))['available']
    manager = role in {'owner', 'admin'}
    create = client.post(base + '/resources', json={'request_id': str(uuid4()), 'name': 'New', 'kind': 'equipment'})
    assert create.status_code == (200 if manager else 403)
    patch = client.patch(base + '/resources/' + camera['id'], json={'version': 1, 'notes': 'Updated'})
    assert patch.status_code == (200 if manager else 403)
    camera = ok(client.get(base + '/resources/' + camera['id']))
    book = client.post(base + '/resource-bookings', json=booking([camera]))
    assert book.status_code == (200 if manager else 403)
    ubody = {'request_id': str(uuid4()), 'resource_version': 1, 'starts_at': '2028-03-03T09:00:00+08:00',
        'ends_at': '2028-03-03T10:00:00+08:00', 'reason': 'Unavailable'}
    upath = base + '/resources/' + person['id'] + '/unavailability'
    response = client.post(upath, json=ubody)
    if role == 'viewer':
        error(response, 403, 'forbidden')
    else:
        row = ok(response)
        assert row['can_manage']
        assert ok(client.post(upath, json=ubody)) == row
        error(client.post(upath, json={**ubody, 'reason': 'Changed'}), 409, 'resource_request_conflict')
        row = ok(client.post(upath + '/' + row['id'] + '/cancel', json={'version': 1, 'resource_version': 1}))
        assert row['cancelled']
        assert ok(client.post(upath, json=ubody)) == row
    assert client.post(base + '/resources/' + other['id'] + '/unavailability', json={**ubody, 'request_id': str(uuid4())}).status_code == (200 if manager else 403)
    if manager:
        row = book.json()
        ok(client.post(base + '/resource-bookings/' + row['id'] + '/cancel', json={'version': 1, 'reason': 'Release'}))


def test_validation_timezones_bounds_and_exact_original_replay(client, workspace):
    base = '/api/v1/workspaces/' + workspace[0]['id']
    for changes in ({'name': ''}, {'name': ' '}, {'name': 'x'*101}, {'skills': ['x','x']}, {'skills': [' ']},
                    {'skills': ['x'*41]}, {'skills': ['x']*21}, {'notes': 'x'*1001}, {'notes': '\0'},
                    {'kind': 'person'}, {'user_id': workspace[1]['id']}, {'target_side': 'creator'}):
        error(client.post(base + '/resources', json={'request_id': str(uuid4()), 'name': 'Camera', 'kind': 'equipment', **changes}), 422, 'invalid_input')
    r = resource(client, base, skills=['photo', 'video'])
    for patch in ({'kind': 'person'}, {'user_id': workspace[1]['id']}, {'name': None}, {'skills': None}, {'archived': None}, {'notes': None}):
        error(client.patch(base + '/resources/' + r['id'], json={'version': 1, **patch}), 422, 'invalid_input')
    path = base + '/resource-bookings'
    body = booking([r])
    for changes in ({'starts_at': '2028-03-01T09:00:00'}, {'ends_at': body['starts_at']},
                    {'ends_at': '2028-03-09T09:00:00+08:00'}, {'resources': []},
                    {'resources': body['resources']*2}, {'resources': body['resources']*11},
                    {'title': ' '}, {'title': 'x'*101}, {'task_id': str(uuid4())}, {'project_version': 1},
                    {'target_side': 'brand'}, {'starts_at': 1234}, {'notes': '\0'}, {'resources': [{'id': r['id'], 'version': True}]}):
        error(client.post(path, json={**body, **changes}), 422, 'invalid_input')
    first = ok(client.post(path, json=body))
    assert first['starts_at'] == '2028-03-01T01:00:00Z'
    assert ok(client.post(path, json=body)) == first
    error(client.post(path, json={**body, 'starts_at': first['starts_at']}), 409, 'resource_request_conflict')
    error(client.post(path, json={**body, 'notes': ''}), 409, 'resource_request_conflict')
    ok(client.post(path, json=booking([r], starts_at='2028-03-02T00:00:00Z', ends_at='2028-03-09T00:00:00Z')))
    params = {'from': '2028-03-01T01:30:00Z', 'to': '2028-03-01T01:40:00Z', 'limit': 1}
    listing = ok(client.get(path, params=params))
    assert listing['total'] == 1 and listing['items'][0]['id'] == first['id']
    for params in ({'from': '2028-03-01', 'to': '2028-03-02T00:00:00Z'},
                   {'from': '2028-03-01T00:00:00Z', 'to': '2028-05-03T00:00:00Z'},
                   {'from': '2028-03-02T00:00:00Z', 'to': '2028-03-01T00:00:00Z'}):
        error(client.get(path, params=params), 422, 'invalid_input')


def test_person_removed_readonly_archive_history_and_scope(client, workspace, register, database):
    from app.models import Membership
    ws, owner, token = workspace
    base = '/api/v1/workspaces/' + ws['id']
    user, mt, member = join(client, register, base + '/catalog', token, 'member')
    auth(client, token)
    r = resource(client, base, kind='person', user_id=user['id'])
    error(client.post(base + '/resources', json={'request_id': str(uuid4()), 'name': 'Duplicate', 'kind': 'person', 'user_id': user['id']}), 409, 'resource_request_conflict')
    body = booking([r])
    b = ok(client.post(base + '/resource-bookings', json=body))
    error(client.patch(base + '/resources/' + r['id'], json={'version': 1, 'archived': True}), 409, 'resource_in_use')
    with database.sessions() as db:
        row = db.get(Membership, UUID(member['id']))
        row.role = 'viewer'
        db.commit()
    assert not ok(client.get(base + '/resources/' + r['id']))['eligible']
    assert ok(client.get(base + '/resource-bookings/' + b['id']))['warnings'] == ['resource_ineligible']
    error(client.post(base + '/resource-bookings', json=booking([r])), 409, 'resource_ineligible')
    auth(client, mt)
    error(client.post(base + '/resources/' + r['id'] + '/unavailability', json={'request_id': str(uuid4()), 'resource_version': 1,
        'starts_at': body['starts_at'], 'ends_at': body['ends_at'], 'reason': 'Self'}), 403, 'forbidden')
    auth(client, token)
    with database.sessions() as db:
        row = db.get(Membership, UUID(member['id']))
        db.delete(row)
        db.commit()
    assert ok(client.get(base + '/resources/' + r['id']))['member_name'] == 'Owner'
    ok(client.post(base + '/resource-bookings/' + b['id'] + '/cancel', json={'version': 1, 'reason': 'Release'}))
    archived = ok(client.patch(base + '/resources/' + r['id'], json={'version': 1, 'archived': True}))
    assert archived['archived'] and not archived['eligible']
    assert ok(client.get(base + '/resources'))['total'] == 0
    assert ok(client.get(base + '/resources', params={'archived': True}))['total'] == 1
    invitation = ok(client.post(base + '/invitations', json={'email': user['email'], 'role': 'member'}))
    auth(client, mt)
    ok(client.post('/api/v1/invitations/accept', json={'token': invitation['token']}))
    auth(client, token)
    restored = ok(client.patch(base + '/resources/' + r['id'], json={'version': archived['version'], 'archived': False}))
    assert restored['id'] == r['id'] and restored['eligible']
    assert ok(client.get(base + '/resource-bookings/' + b['id']))['warnings'] == []
    outsider, ot = register('outside@example.com')
    other = ok(client.post('/api/v1/workspaces', json={'name': 'Other', 'kind': 'creator'}))
    ob = '/api/v1/workspaces/' + other['id']
    for path in (base + '/resources', base + '/resource-bookings/' + b['id'], ob + '/resources/' + r['id'], ob + '/resource-bookings/' + b['id']):
        error(client.get(path), 404, 'resource_not_found')
    error(client.post(ob + '/resource-bookings/check', json={k: body[k] for k in ('resources','starts_at','ends_at')}), 404, 'resource_not_found')


def test_unavailability_conflicts_bounds_and_atomic_multiresource(client, workspace):
    base = '/api/v1/workspaces/' + workspace[0]['id']
    a, b = resource(client, base), resource(client, base, kind='person', user_id=workspace[1]['id'])
    path = base + '/resource-bookings'
    upath = base + '/resources/' + b['id'] + '/unavailability'
    body = {'request_id': str(uuid4()), 'resource_version': 1, 'starts_at': '2028-03-01T09:00:00+08:00',
        'ends_at': '2028-03-01T10:00:00+08:00', 'reason': 'Leave'}
    u = ok(client.post(upath, json=body))
    error(client.post(path, json=booking([a,b])), 409, 'schedule_conflict')
    assert ok(client.get(path, params={'from': body['starts_at'], 'to': body['ends_at']})) == {'items': [], 'total': 0}
    booked = ok(client.post(path, json=booking([a])))
    check = {k: booking([b])[k] for k in ('resources','starts_at','ends_at')}
    conflicts = ok(client.post(path + '/check', json=check))
    assert conflicts['conflicts'][0]['kind'] == 'unavailability' and conflicts['conflicts'][0]['id'] == u['id']
    error(client.post(base + '/resources/' + a['id'] + '/unavailability', json={**body, 'request_id': str(uuid4())}), 409, 'schedule_conflict')
    for change in ({'ends_at': '2028-04-02T09:00:00+08:00'}, {'reason': ' '}, {'starts_at': '2028-03-01T09:00:00'}):
        error(client.post(upath, json={**body, **change}), 422, 'invalid_input')
    ok(client.post(upath + '/' + u['id'] + '/cancel', json={'version': 1, 'resource_version': 1}))
    ok(client.post(path, json=booking([b])))
    error(client.post(path + '/' + booked['id'] + '/reschedule', json={**check, 'version': 1, 'title': 'Both',
        'reason': 'Try', 'resources': [{'id': x['id'], 'version': 1} for x in [a,b]]}), 409, 'schedule_conflict')
    assert ok(client.get(path + '/' + booked['id']))['version'] == 1
    ok(client.post(upath, json={**body, 'request_id': str(uuid4()), 'starts_at': '2028-03-10T00:00:00Z', 'ends_at': '2028-04-10T00:00:00Z'}))
    assert ok(client.get(upath, params={'from': '2028-03-01T00:00:00Z', 'to': '2028-05-02T00:00:00Z', 'limit': 1}))['total'] == 2


def test_internal_targets_deadlines_current_warnings_and_no_business_mutation(client, project_api, database):
    from datetime import date
    from app.models import BrandProject, BrandTask
    _, pp, p, *_ = project_api
    base = pp.split('/brand/projects/')[0]
    t = task_create(client, pp)
    p = ok(client.get(pp))
    r = resource(client, base)
    assert ok(client.get(base + '/resource-targets'))['items'] == [{k: p[k] for k in ('id','title','version','due_date')}]
    tasks = ok(client.get(base + '/resource-targets/' + p['id'] + '/tasks'))
    assert tasks['items'] == [{k: t[k] for k in ('id','title','version','due_date','status')}]
    body = booking([r], project_id=p['id'], project_version=p['version'], task_id=t['id'], task_version=t['version'])
    path = base + '/resource-bookings'
    for changes in ({'project_version': 999}, {'task_version': 999}):
        error(client.post(path, json={**body, **changes}), 409, 'resource_version_conflict')
    error(client.post(path, json={**body, 'ends_at': '2028-03-02T00:00:00.000001+08:00'}), 409, 'schedule_deadline')
    b = ok(client.post(path, json={**body, 'ends_at': '2028-03-02T00:00:00+08:00'}))
    assert b['project']['id'] == p['id'] and b['task']['id'] == t['id']
    assert ok(client.get(pp)) == p
    immutable = {k: body[k] for k in ('resources','starts_at','ends_at','project_version','task_version')}
    error(client.post(path + '/' + b['id'] + '/reschedule', json={**immutable, 'version': 1,
        'title': 'Other association', 'reason': 'Invalid', 'project_id': p['id']}), 422, 'invalid_input')
    with database.sessions() as db:
        project = db.get(BrandProject, UUID(p['id']))
        task = db.get(BrandTask, UUID(t['id']))
        project.due_date = date(2028,2,28)
        task.due_date = date(2028,2,28)
        task.status = 'cancelled'
        db.commit()
    current = ok(client.get(path + '/' + b['id']))
    assert current['warnings'] == ['outside_project_deadline','outside_task_deadline','task_closed']
    reschedule = {k: body[k] for k in ('resources','starts_at','ends_at','project_version','task_version')}
    error(client.post(path + '/' + b['id'] + '/reschedule', json={**reschedule, 'version': 1, 'title': 'Again', 'reason': 'Moved'}), 409, 'schedule_target_invalid')
    assert ok(client.get(base + '/resource-targets/' + p['id'] + '/tasks'))['total'] == 0
    ok(client.post(path + '/' + b['id'] + '/cancel', json={'version': 1, 'reason': 'Release'}))
    error(client.post(path + '/' + b['id'] + '/reschedule', json={**reschedule, 'version': 2, 'title': 'Again', 'reason': 'Moved'}), 409, 'booking_locked')


def test_bilateral_targets_are_side_private_and_creator_plain_project_fk(client, production, database):
    from app.models import BrandProject, CreatorProductionTask
    c = production
    t = private_task(client, c)
    p = ok(client.get(c['p']))
    cr = resource(client, c['cw'])
    assert ok(client.get(c['cw'] + '/resource-targets'))['items'][0]['id'] == p['id']
    assert ok(client.get(c['cw'] + '/resource-targets/' + p['id'] + '/tasks'))['items'][0]['id'] == t['id']
    body = booking([cr], project_id=p['id'], project_version=p['version'], task_id=t['id'], task_version=t['version'])
    cb = ok(client.post(c['cw'] + '/resource-bookings', json=body))
    assert cb['task']['title'] == 'Private task'
    with database.engine.connect() as conn:
        row = conn.execute(text('SELECT workspace_id, project_id, target_side FROM resource_bookings')).first()
        assert str(row.workspace_id) == c['cw'].split('/')[-1] and str(row.project_id) == p['id'] and row.target_side == 'creator'
    auth(client, c['bt'])
    assert ok(client.get(c['bw'] + '/resource-targets/' + p['id'] + '/tasks')) == {'items': [], 'total': 0}
    br = resource(client, c['bw'])
    bp = ok(client.get(c['pp']))
    bad = booking([br], project_id=p['id'], project_version=bp['version'], task_id=t['id'], task_version=t['version'])
    error(client.post(c['bw'] + '/resource-bookings', json=bad), 409, 'schedule_target_invalid')
    bb = ok(client.post(c['bw'] + '/resource-bookings', json=booking([br], project_id=p['id'], project_version=bp['version'])))
    assert bb['task'] is None and bb['project']['id'] == p['id']
    error(client.get(c['bw'] + '/resource-bookings/' + cb['id']), 404, 'resource_not_found')
    error(client.get(c['bw'] + '/resources/' + cr['id']), 404, 'resource_not_found')
    with database.sessions() as db:
        assert db.get(BrandProject, UUID(p['id'])).version == bp['version']
        assert db.get(CreatorProductionTask, UUID(t['id'])).version == t['version']


def test_booking_audit_failure_rollback_event_limit_and_harmful_downgrade(client, workspace, database):
    from alembic import command
    from test_multi_cooperation import migration_config
    base = '/api/v1/workspaces/' + workspace[0]['id']
    r = resource(client, base)
    body = booking([r])
    path = base + '/resource-bookings'
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_schedule_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_schedule_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action LIKE 'resource.booking.%') EXECUTE FUNCTION reject_schedule_audit()"))
    error(client.post(path, json=body), 503, 'database_unavailable')
    with database.engine.begin() as conn:
        assert conn.scalar(text('SELECT count(*) FROM resource_bookings')) == 0
        assert conn.scalar(text('SELECT count(*) FROM resource_booking_items')) == 0
        conn.execute(text('DROP TRIGGER reject_schedule_audit ON audit_events'))
    b = ok(client.post(path, json=body))
    for index in range(99):
        b = ok(client.post(path + '/' + b['id'] + '/reschedule', json={
            **{k: body[k] for k in ('resources','starts_at','ends_at')},
            'version': b['version'], 'title': 'Shoot ' + str(index), 'reason': 'Revised'}))
    assert b['version'] == 100 and len(b['events']) == 99
    history = b['events']
    check = {k: body[k] for k in ('resources','starts_at','ends_at')}
    assert not ok(client.post(path + '/check', json=check))['available']
    error(client.post(path + '/' + b['id'] + '/reschedule', json={**check,
        'version': 100, 'title': 'One too many', 'reason': 'Cannot consume cancellation slot'}), 409, 'booking_history_limit')
    assert ok(client.get(path + '/' + b['id'])) == b
    b = ok(client.post(path + '/' + b['id'] + '/cancel', json={'version': 100, 'reason': 'Release'}))
    assert b['version'] == 101 and b['state'] == 'cancelled' and len(b['events']) == 100
    assert b['events'][:99] == history and b['events'][-1]['action'] == 'cancelled'
    assert ok(client.post(path + '/check', json=check))['available']
    error(client.post(path + '/' + b['id'] + '/cancel', json={'version': 101, 'reason': 'Again'}), 409, 'booking_locked')
    assert ok(client.post(path, json=body)) == b
    with database.engine.begin() as conn:
        assert conn.scalar(text("SELECT count(*) FROM audit_events WHERE action LIKE 'resource.booking.%'")) == 101
        with pytest.raises(RuntimeError, match='Resource scheduling data exists'), conn.begin_nested():
            command.downgrade(migration_config(conn), '0017_submission_feedback')
        from _migration_head import current_head
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()
    replacement = ok(client.post(path, json=booking([r])))
    assert replacement['id'] != b['id']
    # A raw imported/legacy row at 100 remains guarded, without dropping its history.
    snapshot = {k: replacement[k] for k in ('title','starts_at','ends_at','state','notes')}
    snapshot['resource_ids'] = [r['id']]
    imported = [{'id': str(uuid4()), 'action': 'rescheduled', 'actor_name': 'Imported manager',
        'note': 'Legacy history', 'before': snapshot, 'after': snapshot,
        'created_at': replacement['created_at']} for _ in range(100)]
    from app.resource_models import ResourceBooking
    with database.sessions() as db:
        legacy = db.get(ResourceBooking, UUID(replacement['id']))
        legacy.version = 101
        legacy.events = imported
        db.commit()
    error(client.post(path + '/' + replacement['id'] + '/cancel', json={'version': 101, 'reason': 'Raw legacy cap'}), 409, 'booking_history_limit')
    legacy = ok(client.get(path + '/' + replacement['id']))
    assert legacy['events'] == imported and legacy['state'] == 'confirmed'


@pytest.mark.parametrize('unavailable', [False, True])
def test_real_concurrent_bookings_and_unavailable_only_one_wins(client, workspace, database, unavailable):
    ws, user, token = workspace
    base = '/api/v1/workspaces/' + ws['id']
    resources = [resource(client, base, name='Resource ' + str(i)) for i in range(3)]
    path = base + '/resource-bookings'
    body = booking(resources)
    if unavailable:
        second_path = base + '/resources/' + resources[1]['id'] + '/unavailability'
        second = {'request_id': str(uuid4()), 'resource_version': 1, 'starts_at': body['starts_at'],
            'ends_at': body['ends_at'], 'reason': 'Away'}
    else:
        second_path = path
        second = booking(list(reversed(resources)))
    barrier = Barrier(2)
    def call(p, b):
        barrier.wait(timeout=6)
        return parallel_request(database, token, p, b)
    with ThreadPoolExecutor(max_workers=2) as pool:
        a = pool.submit(call, path, body)
        b = pool.submit(call, second_path, second)
        results = [a.result(timeout=15), b.result(timeout=15)]
    assert sorted(r.status_code for r in results) == [200,409]
    error(next(r for r in results if r.status_code == 409), 409, 'schedule_conflict')
    with database.engine.connect() as conn:
        nbookings = conn.scalar(text('SELECT count(*) FROM resource_bookings'))
        nunavailable = conn.scalar(text('SELECT count(*) FROM resource_unavailability'))
        assert nbookings + nunavailable == 1
        assert conn.scalar(text('SELECT count(*) FROM resource_booking_items')) == 3*nbookings


@pytest.mark.parametrize('mutation', ['remove', 'viewer', 'member'])
def test_waiting_manager_write_rechecks_membership_before_replay(client, workspace, register, database, mutation):
    from sqlalchemy import select
    from app.models import Membership, Workspace
    ws, owner, ot = workspace
    base = '/api/v1/workspaces/' + ws['id']
    actor, token, member = join(client, register, base + '/catalog', ot, 'admin', 'schedule-admin@example.com')
    auth(client, ot)
    r = resource(client, base)
    body = booking([r])
    auth(client, token)
    first = ok(client.post(base + '/resource-bookings', json=body))
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        controller.scalar(select(Workspace).where(Workspace.id == UUID(ws['id'])).with_for_update())
        blocker = controller.scalar(text('SELECT pg_backend_pid()'))
        future = pool.submit(parallel_request, database, token, base + '/resource-bookings', body)
        try:
            assert wait_for_blocker(database, blocker), 'Request must actually wait on the workspace row'
            row = controller.get(Membership, UUID(member['id']))
            if mutation == 'remove':
                controller.delete(row)
            else:
                row.role = mutation
        finally:
            controller.commit()
        error(future.result(timeout=12), 404 if mutation == 'remove' else 403,
              'resource_not_found' if mutation == 'remove' else 'forbidden')
    auth(client, ot)
    assert ok(client.get(base + '/resource-bookings/' + first['id']))['version'] == 1


def test_linked_creator_waits_brand_first_and_rechecks_resource_eligibility(client, production, register, database):
    from sqlalchemy import select
    from app.models import Membership, Workspace
    c = production
    user, token, member = join(client, register, c['cw'] + '/catalog', c['ct'], 'member', 'schedule-person@example.com')
    auth(client, c['ct'])
    r = resource(client, c['cw'], kind='person', user_id=user['id'])
    p = ok(client.get(c['p']))
    body = booking([r], project_id=p['id'], project_version=p['version'])
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        controller.scalar(select(Workspace).where(Workspace.id == UUID(c['bw'].split('/')[-1])).with_for_update())
        blocker = controller.scalar(text('SELECT pg_backend_pid()'))
        future = pool.submit(parallel_request, database, c['ct'], c['cw'] + '/resource-bookings', body)
        try:
            assert wait_for_blocker(database, blocker)
            with database.sessions() as observer:
                assert observer.scalar(select(Workspace).where(Workspace.id == UUID(c['cw'].split('/')[-1])).with_for_update(nowait=True))
            controller.get(Membership, UUID(member['id'])).role = 'viewer'
        finally:
            controller.commit()
        error(future.result(timeout=12), 409, 'resource_ineligible')
    assert ok(client.get(c['cw'] + '/resource-bookings', params={'from': body['starts_at'], 'to': body['ends_at']}))['total'] == 0


def test_resource_row_lock_wait_rechecks_version_and_no_partial_items(client, workspace, database):
    from sqlalchemy import select
    from sqlalchemy.exc import OperationalError
    from app.resource_models import TeamResource
    ws, user, token = workspace
    base = '/api/v1/workspaces/' + ws['id']
    a, b = sorted([resource(client, base), resource(client, base)], key=lambda row: row['id'])
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        row = controller.scalar(select(TeamResource).where(TeamResource.id == UUID(b['id'])).with_for_update())
        blocker = controller.scalar(text('SELECT pg_backend_pid()'))
        future = pool.submit(parallel_request, database, token, base + '/resource-bookings', booking([b,a]))
        try:
            assert wait_for_blocker(database, blocker)
            with database.sessions() as observer:
                with pytest.raises(OperationalError) as caught, observer.begin_nested():
                    observer.scalar(select(TeamResource).where(TeamResource.id == UUID(a['id'])).with_for_update(nowait=True))
                assert caught.value.orig.sqlstate == '55P03', 'Lower UUID must already be locked even when submitted in reverse order'
            row.version += 1
            row.archived = True
        finally:
            controller.commit()
        error(future.result(timeout=12), 409, 'resource_version_conflict')
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM resource_bookings')) == 0
        assert conn.scalar(text('SELECT count(*) FROM resource_booking_items')) == 0


def test_numeric_epoch_is_not_an_aware_datetime_contract(client, workspace):
    base = '/api/v1/workspaces/' + workspace[0]['id']
    r = resource(client, base)
    body = booking([r])
    error(client.post(base + '/resource-bookings', json={**body, 'starts_at': '1835485200', 'ends_at': '1835488800'}), 422, 'invalid_input')
    error(client.get(base + '/resource-bookings', params={'from': '1835485200', 'to': '1835488800'}), 422, 'invalid_input')


def test_lost_commit_reply_replay_and_actor_binding(client, workspace, register, database, monkeypatch):
    from psycopg import OperationalError
    base = '/api/v1/workspaces/' + workspace[0]['id']
    r = resource(client, base)
    body = booking([r])
    path = base + '/resource-bookings'
    commit = database.engine.dialect.do_commit
    lost = []
    def committed_reply_lost(connection):
        commit(connection)
        if not lost:
            lost.append(True)
            raise OperationalError('Injected lost COMMIT reply')
    with monkeypatch.context() as fault:
        fault.setattr(database.engine.dialect, 'do_commit', committed_reply_lost)
        error(client.post(path, json=body), 503, 'database_unavailable')
    b = ok(parallel_request(database, workspace[2], path, body))
    assert ok(client.post(path, json=body)) == b
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM resource_bookings')) == 1
        assert conn.scalar(text('SELECT count(*) FROM resource_booking_items')) == 1
        assert conn.scalar(text("SELECT count(*) FROM audit_events WHERE action = 'resource.booking.create'")) == 1
    user, token, member = join(client, register, base + '/catalog', workspace[2], 'admin', 'other-schedule-admin@example.com')
    auth(client, token)
    error(client.post(path, json=body), 409, 'resource_request_conflict')


def test_0018_only_adds_tables_preserves_old_rows_and_adds_no_extension(client, project_api, database):
    from alembic import command
    from sqlalchemy import inspect
    from test_multi_cooperation import migration_config
    _, pp, p, *_ = project_api
    task_create(client, pp)
    new = {'team_resources','resource_unavailability','resource_bookings','resource_booking_items'}
    with database.engine.begin() as conn:
        # Keep this historical table-diff assertion scoped to 0018 itself.
        command.downgrade(migration_config(conn), '0018_resource_scheduling')
        tables = set(inspect(conn).get_table_names()) - new - {'alembic_version'}
        def snapshot():
            return {name: sorted((dict(r) for r in conn.execute(text(f'SELECT * FROM "{name}"')).mappings()), key=repr) for name in tables}
        before = snapshot()
        extensions = list(conn.execute(text('SELECT extname, extversion FROM pg_extension ORDER BY extname')))
        command.downgrade(migration_config(conn), '0017_submission_feedback')
        assert set(inspect(conn).get_table_names()) == tables | {'alembic_version'}
        assert snapshot() == before
        command.upgrade(migration_config(conn), '0018_resource_scheduling')
        assert set(inspect(conn).get_table_names()) == tables | new | {'alembic_version'}
        assert snapshot() == before
        assert list(conn.execute(text('SELECT extname, extversion FROM pg_extension ORDER BY extname'))) == extensions
        fk = next(f for f in inspect(conn).get_foreign_keys('resource_bookings') if f['referred_table'] == 'brand_projects')
        assert fk['constrained_columns'] == ['project_id'] and fk['referred_columns'] == ['id']
        assert inspect(conn).get_pk_constraint('resource_booking_items')['constrained_columns'] == ['booking_id','resource_id']
        command.upgrade(migration_config(conn), 'head')


def test_ten_resources_advisory_check_no_reservation_and_stale_ref(client, workspace):
    base = '/api/v1/workspaces/' + workspace[0]['id']
    rs = [resource(client, base, name='Camera ' + str(i)) for i in range(10)]
    body = booking(rs)
    path = base + '/resource-bookings'
    check = {k: body[k] for k in ('resources','starts_at','ends_at')}
    assert ok(client.post(path + '/check', json=check)) == {'available': True, 'conflicts': []}
    assert ok(client.post(path + '/check', json=check)) == {'available': True, 'conflicts': []}
    b = ok(client.post(path, json=body))
    assert len(b['resources']) == 10
    error(client.post(path, json=booking(rs)), 409, 'schedule_conflict')
    changed = ok(client.patch(base + '/resources/' + rs[0]['id'], json={'version': 1, 'name': 'Changed'}))
    error(client.post(path, json=booking(rs, starts_at='2028-03-02T01:00:00Z', ends_at='2028-03-02T02:00:00Z')), 409, 'resource_version_conflict')
    assert changed['version'] == 2


def test_reschedule_and_cancel_audit_failure_roll_back_items_and_events(client, workspace, database):
    base = '/api/v1/workspaces/' + workspace[0]['id']
    a,b = resource(client, base), resource(client, base)
    body = booking([a])
    path = base + '/resource-bookings'
    original = ok(client.post(path, json=body))
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_mutation_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_mutation_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action IN ('resource.booking.rescheduled','resource.booking.cancelled')) EXECUTE FUNCTION reject_mutation_audit()"))
    reschedule = {k: body[k] for k in ('starts_at','ends_at')}
    error(client.post(path + '/' + original['id'] + '/reschedule', json={**reschedule, 'resources': [{'id': b['id'],'version': 1}],
        'title': 'Moved', 'version': 1, 'reason': 'Resource changed'}), 503, 'database_unavailable')
    assert ok(client.get(path + '/' + original['id'])) == original
    error(client.post(path + '/' + original['id'] + '/cancel', json={'version': 1, 'reason': 'Release'}), 503, 'database_unavailable')
    assert ok(client.get(path + '/' + original['id'])) == original
    check = {k: body[k] for k in ('resources','starts_at','ends_at')}
    assert not ok(client.post(path + '/check', json=check))['available']
    check['resources'] = [{'id': b['id'],'version': 1}]
    assert ok(client.post(path + '/check', json=check))['available']


def test_creation_audit_identifies_actual_resource_and_unavailability(client, workspace, database):
    base = '/api/v1/workspaces/' + workspace[0]['id']
    r = resource(client, base)
    u = ok(client.post(base + '/resources/' + r['id'] + '/unavailability', json={
        'request_id': str(uuid4()), 'resource_version': 1, 'starts_at': '2028-03-03T00:00:00Z',
        'ends_at': '2028-03-03T01:00:00Z', 'reason': 'Maintenance'}))
    with database.engine.connect() as conn:
        rows = dict(conn.execute(text("SELECT action, details->>'resource_id' FROM audit_events WHERE action IN ('resource.create','resource.unavailability.create')")).all())
        assert rows == {'resource.create': r['id'], 'resource.unavailability.create': u['id']}


def test_real_database_limits_json_time_state_and_composite_scope(client, workspace, database):
    from sqlalchemy.exc import IntegrityError
    base = '/api/v1/workspaces/' + workspace[0]['id']
    r = resource(client, base)
    second = resource(client, base)
    b = ok(client.post(base + '/resource-bookings', json=booking([r])))
    u = ok(client.post(base + '/resources/' + second['id'] + '/unavailability', json={
        'request_id': str(uuid4()), 'resource_version': 1, 'starts_at': '2028-03-03T00:00:00Z',
        'ends_at': '2028-03-03T01:00:00Z', 'reason': 'Maintenance'}))
    other = ok(client.post('/api/v1/workspaces', json={'name': 'Other scope', 'kind': 'creator'}))
    cases = [
        ('team_resources', "name = ' '", r['id']),
        ('team_resources', "notes = repeat('x',1001)", r['id']),
        ('team_resources', "kind = 'person'", r['id']),
        ('team_resources', "skills = '{}'::jsonb", r['id']),
        ('team_resources', "skills = '[1]'::jsonb", r['id']),
        ('team_resources', "skills = jsonb_build_array(repeat('x',41))", r['id']),
        ('resource_unavailability', 'ends_at = starts_at', u['id']),
        ('resource_unavailability', "ends_at = starts_at + interval '32 days'", u['id']),
        ('resource_unavailability', 'version = 0', u['id']),
        ('resource_bookings', "state = 'reserved'", b['id']),
        ('resource_bookings', "target_side = 'external'", b['id']),
        ('resource_bookings', 'ends_at = starts_at', b['id']),
        ('resource_bookings', "ends_at = starts_at + interval '8 days'", b['id']),
        ('resource_bookings', "events = '{}'::jsonb", b['id']),
        ('resource_bookings', "events = (SELECT jsonb_agg('{}'::jsonb) FROM generate_series(1,101))", b['id']),
        ('resource_bookings', 'version = 0', b['id']),
    ]
    with database.engine.begin() as conn:
        for table, update, identifier in cases:
            with pytest.raises(IntegrityError), conn.begin_nested():
                conn.execute(text(f'UPDATE {table} SET {update} WHERE id = :id'), {'id': UUID(identifier)})
        for table, key, identifier in [('resource_unavailability','id',u['id']), ('resource_booking_items','booking_id',b['id'])]:
            with pytest.raises(IntegrityError) as caught, conn.begin_nested():
                conn.execute(text(f'UPDATE {table} SET workspace_id = :wid WHERE {key} = :id'), {'wid': UUID(other['id']), 'id': UUID(identifier)})
            assert caught.value.orig.sqlstate == '23503'
