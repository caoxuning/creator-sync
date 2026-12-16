from concurrent.futures import ThreadPoolExecutor
from datetime import date
from threading import Barrier
import time
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, inspect, select, text
from sqlalchemy.exc import IntegrityError

from app.main import create_app
from app.models import BrandProject, BrandTask, Cooperation, Membership, Workspace
from test_brand import brand_api
from test_catalog import auth, catalog, error, join, ok
from test_cooperations import cooperation
from test_creator_production import picture, production, review, save, send, task


CHANGE_FIELDS = {
    'id', 'cooperation_id', 'project_id', 'version', 'title', 'reason', 'scope',
    'delta_amount_minor', 'new_due_date', 'deliverables', 'base_terms_version',
    'base_scope', 'base_amount_minor', 'base_due_date', 'status', 'proposed_by',
    'proposed_by_name', 'proposed_workspace_id', 'created_at', 'updated_at',
    'brand_confirmed_by_name', 'brand_confirmed_at', 'creator_confirmed_by_name',
    'creator_confirmed_at', 'decision_comment', 'outdated',
}


def changes(c, side='creator'):
    return c['cw' if side == 'creator' else 'bw'] + '/cooperations/' + c['row']['id'] + '/changes'


def proposal(client, c, **overrides):
    return client.post(changes(c), json={
        'base_terms_version': 1, 'title': 'One extra photograph', 'reason': 'New product angle',
        'scope': 'Four photographs', 'delta_amount_minor': 3000, 'new_due_date': '2028-04-02',
        'deliverables': [{'title': 'Extra angle', 'content_type': 'image', 'required_quantity': 1}],
        **overrides,
    })


def decide(client, c, row, side='creator', verb='confirm', version=None, **extra):
    auth(client, c['ct' if side == 'creator' else 'bt'])
    return client.post(changes(c, side) + '/' + row['id'] + '/' + verb,
                       json={'version': row['version'] if version is None else version, **extra})


def test_change_table_is_real_migration_with_scoped_constraints(database):
    with database.engine.connect() as conn:
        assert 'cooperation_changes' in inspect(conn).get_table_names()
        from _migration_head import current_head
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()


def test_brand_project_relation_resolves_without_snapshot_cooperation_id(client, production):
    c = production
    auth(client, c['bt'])
    project = ok(client.get(c['pp']))
    assert 'cooperation_id' not in project['scope_snapshot']
    assert project['cooperation_id'] == c['row']['id']


def test_contract_two_explicit_confirmations_atomic_application_and_retry(client, production, database):
    c = production
    with database.sessions() as db:
        before = db.get(BrandProject, UUID(c['p'].split('/')[-1]))
        original = (before.scope_snapshot, before.current_source_snapshot, before.amount_minor, before.due_date)
    page = ok(client.get(changes(c)))
    assert set(page) == {'items', 'total', 'project_id', 'terms_version', 'current_scope', 'current_amount_minor', 'current_due_date', 'locked'}
    assert page['items'] == [] and page['terms_version'] == 1 and not page['locked']
    row = ok(proposal(client, c), 201)
    assert set(row) == CHANGE_FIELDS
    assert row['base_scope'] == 'Three photographs' and row['base_amount_minor'] == 12000
    assert row['base_due_date'] == '2028-03-31' and row['base_terms_version'] == 1
    assert row['status'] == 'pending' and row['version'] == 1
    assert row['creator_confirmed_at'] is None and row['brand_confirmed_at'] is None
    first = ok(decide(client, c, row, 'brand'))
    assert first['status'] == 'pending' and first['version'] == 2
    assert first['brand_confirmed_at'] and first['creator_confirmed_at'] is None
    assert ok(decide(client, c, row, 'brand')) == first
    auth(client, c['bt'])
    assert ok(client.get(c['pp']))['amount_minor'] == 12000
    error(decide(client, c, row), 409, 'version_conflict')
    applied = ok(decide(client, c, first))
    assert applied['status'] == 'applied' and applied['version'] == 3 and not applied['outdated']
    assert ok(decide(client, c, first)) == applied
    assert ok(decide(client, c, row, 'brand')) == applied
    auth(client, c['ct'])
    p = ok(client.get(c['p']))
    assert p['scope'] == 'Four photographs' and p['amount_minor'] == 15000 and p['due_date'] == '2028-04-02'
    assert len(p['deliverables']) == 2 and not p['tasks']
    page = ok(client.get(changes(c)))
    assert page['terms_version'] == 2 and page['items'] == [applied]
    assert ok(client.get(changes(c), params={'limit': 1, 'offset': 1}))['items'] == []
    assert all(word not in str(page) for word in ['storage_key', 'email', 'scope_snapshot', 'draft_note', 'guidelines'])
    with database.sessions() as db:
        from app.models import AuditEvent, CooperationEvent, CooperationQuote
        project = db.get(BrandProject, UUID(p['id']))
        assert project.scope_snapshot == original[0] and project.current_source_snapshot == original[1]
        quote = db.scalar(select(CooperationQuote).where(CooperationQuote.status == 'submitted'))
        assert quote.scope == 'Three photographs' and quote.amount_minor == 12000
        actions = list(db.scalars(select(CooperationEvent.action).where(CooperationEvent.action.like('change.%'))))
        assert sorted(actions) == ['change.applied', 'change.brand_confirmed', 'change.creator_confirmed', 'change.proposed']
        events = list(db.scalars(select(AuditEvent).where(AuditEvent.action.like('cooperation.change.%'))))
        assert len(events) == 4
        assert all(set(e.details) <= {'cooperation_id', 'change_id', 'project_id', 'workspace_id'} for e in events)


def test_same_account_in_both_workspaces_requires_two_side_requests(client, production, database):
    c = production
    with database.sessions() as db:
        creator = db.get(Membership, db.scalar(select(Membership.id).where(Membership.user_id == UUID(c['creator']['id']))))
        db.add(Membership(workspace_id=UUID(c['bw'].split('/')[4]), user_id=creator.user_id, role='admin'))
        db.commit()
    row = ok(proposal(client, c), 201)
    first = ok(decide(client, c, row))
    assert first['brand_confirmed_at'] is None and first['status'] == 'pending'
    assert ok(decide(client, c, row)) == first
    # The same identity must deliberately address the opposite workspace.
    response = client.post(changes(c, 'brand') + '/' + row['id'] + '/confirm', json={'version': first['version']})
    assert ok(response)['status'] == 'applied'


@pytest.mark.parametrize('side', ['brand', 'creator'])
@pytest.mark.parametrize('role', ['admin', 'member', 'viewer'])
def test_roles_members_propose_only_and_current_workspace_is_authoritative(client, production, register, side, role):
    c = production
    prefix = c['bw' if side == 'brand' else 'cw']
    owner = c['bt' if side == 'brand' else 'ct']
    _, token, _ = join(client, register, prefix + '/catalog', owner, role, side + role + '@example.com')
    auth(client, token)
    ok(client.get(changes(c, side)))
    payload = {'base_terms_version': 1, 'title': 'Scope', 'reason': 'Reason', 'scope': 'Revised scope', 'delta_amount_minor': 0, 'deliverables': []}
    response = client.post(changes(c, side), json=payload)
    if role == 'viewer':
        error(response, 403, 'forbidden')
        return
    row = ok(response, 201)
    for verb, extra in [('confirm', {}), ('reject', {'comment': 'Not suitable'})]:
        response = client.post(changes(c, side) + '/' + row['id'] + '/' + verb, json={'version': row['version'], **extra})
        assert response.status_code == (200 if role == 'admin' else 403), response.text
        if role == 'admin':
            row = response.json()
    if role == 'member':
        assert ok(client.post(changes(c, side) + '/' + row['id'] + '/withdraw', json={'version': row['version']}))['status'] == 'withdrawn'


def test_outdated_proposal_stays_resolvable_but_cannot_confirm(client, production):
    c = production
    old = ok(proposal(client, c), 201)
    other = ok(proposal(client, c, title='Alternative'), 201)
    first = ok(decide(client, c, old, 'brand'))
    alternative = ok(decide(client, c, other))
    ok(decide(client, c, alternative, 'brand'))
    error(decide(client, c, first), 409, 'change_outdated')
    auth(client, c['ct'])
    page = ok(client.get(changes(c)))
    assert next(x for x in page['items'] if x['id'] == old['id'])['outdated']
    error(proposal(client, c), 409, 'change_outdated')
    withdrawn = ok(decide(client, c, first, verb='withdraw'))
    assert withdrawn['status'] == 'withdrawn' and withdrawn['brand_confirmed_at']
    error(decide(client, c, withdrawn), 409, 'change_resolved')


def test_task_progress_does_not_stale_terms_and_pending_blocks_closure(client, production):
    c = production
    row = ok(proposal(client, c), 201)
    t = task(client, c)
    p = ok(client.get(c['p']))
    assert 'pending_changes' in p['archive_blockers']
    error(client.post(c['p'] + '/complete', json={'version': p['version']}), 409, 'project_incomplete')
    auth(client, c['bt'])
    bp = ok(client.get(c['pp']))
    assert 'pending_changes' in bp['archive_blockers']
    error(client.post(c['pp'] + '/archive', json={'version': bp['version']}), 409, 'project_incomplete')
    first = ok(decide(client, c, row, 'brand'))
    assert ok(decide(client, c, first))['status'] == 'applied'


def test_pending_is_the_only_remaining_closeout_blocker_then_withdraw_unblocks(client, production):
    c = production
    t = task(client, c)
    images = [ok(picture(client, c), 201) for _ in range(3)]
    t = ok(send(client, c, ok(save(client, c, t, images))))
    ok(review(client, c, t, 'accepted'))
    row = ok(proposal(client, c), 201)
    p = ok(client.get(c['p']))
    assert p['archive_blockers'] == ['pending_changes', 'creator_completion_required']
    error(client.post(c['p'] + '/complete', json={'version': p['version']}), 409, 'project_incomplete')
    ok(decide(client, c, row, verb='withdraw'))
    p = ok(client.get(c['p']))
    assert ok(client.post(c['p'] + '/complete', json={'version': p['version']}))['creator_completed_at']
    auth(client, c['bt'])
    p = ok(client.get(c['pp']))
    assert ok(client.post(c['pp'] + '/archive', json={'version': p['version']}))['status'] == 'archived'


@pytest.mark.parametrize('side', ['brand', 'creator'])
def test_deadline_revalidates_both_task_tables_at_application(client, production, database, side):
    c = production
    row = ok(proposal(client, c, new_due_date='2028-03-29'), 201)
    first = ok(decide(client, c, row, 'brand'))
    auth(client, c['ct'])
    if side == 'creator':
        task(client, c)
    else:
        with database.sessions() as db:
            p = db.get(BrandProject, UUID(c['p'].split('/')[-1]))
            db.add(BrandTask(workspace_id=p.workspace_id, brand_id=p.brand_id, project_id=p.id, title='Existing brand task', due_date=date(2028, 3, 30)))
            db.commit()
    error(decide(client, c, first), 409, 'project_dates_conflict')
    auth(client, c['ct'])
    current = ok(client.get(changes(c)))['items'][0]
    assert current['creator_confirmed_at'] is None and current['version'] == first['version']


@pytest.mark.parametrize('side', ['brand', 'creator'])
@pytest.mark.parametrize('status', ['accepted', 'cancelled', 'todo', 'in_progress', 'submitted', 'changes_requested'])
def test_bilateral_deadline_only_constrains_active_task_dates(client, production, database, side, status):
    from app.models import BrandDeliverable, CreatorProductionTask

    c = production
    row = ok(proposal(client, c, title='Earlier deadline', scope='Three photographs',
                      delta_amount_minor=0, new_due_date='2028-03-29', deliverables=[]), 201)
    first = ok(decide(client, c, row, 'brand'))
    with database.sessions() as db:
        project = db.get(BrandProject, UUID(row['project_id']))
        values = {'project_id': project.id, 'title': 'Previously planned work',
                  'due_date': date(2028, 3, 30), 'status': status}
        if side == 'brand':
            model = BrandTask
            planned = model(workspace_id=project.workspace_id, brand_id=project.brand_id, **values)
        else:
            model = CreatorProductionTask
            delivery = db.scalar(select(BrandDeliverable.id).where(BrandDeliverable.project_id == project.id))
            planned = model(deliverable_id=delivery, **values)
        db.add(planned)
        db.commit()
        task_id = planned.id

    response = decide(client, c, first)
    if status in {'accepted', 'cancelled'}:
        assert ok(response)['status'] == 'applied'
        page = ok(client.get(changes(c)))
        assert page['current_due_date'] == '2028-03-29' and page['terms_version'] == 2
    else:
        error(response, 409, 'project_dates_conflict')
        page = ok(client.get(changes(c)))
        assert page['current_due_date'] == '2028-03-31' and page['terms_version'] == 1
        assert page['items'][0] == first
    with database.sessions() as db:
        unchanged = db.get(model, task_id)
        assert unchanged.status == status and unchanged.due_date == date(2028, 3, 30)


@pytest.mark.parametrize('field,value', [
    ('delta_amount_minor', True), ('delta_amount_minor', 100000001),
    ('scope', '  '), ('title', ''), ('reason', '  '),
    ('new_due_date', '2028-03-31T00:00:00Z'),
    ('deliverables', [{'title': 'Bad', 'content_type': 'image', 'required_quantity': 0}]),
    ('deliverables', [{'title': 'Bad', 'content_type': 'image', 'required_quantity': True}]),
    ('deliverables', [{'title': 'Bad', 'content_type': 'unknown', 'required_quantity': 1}]),
])
def test_request_validation(client, production, field, value):
    error(proposal(client, production, **{field: value}), 422, 'invalid_input')


def test_noop_and_invalid_total_rejected_without_writing(client, production):
    c = production
    error(proposal(client, c, scope='Three photographs', delta_amount_minor=0, new_due_date=None, deliverables=[]), 422, 'change_noop')
    row = ok(proposal(client, c, delta_amount_minor=-12001), 201)
    first = ok(decide(client, c, row, 'brand'))
    error(decide(client, c, first), 409, 'change_amount_invalid')


def test_reject_requires_comment_withdraw_is_proposer_or_proposing_manager_only(client, production, register):
    c = production
    _, other, _ = join(client, register, c['cw'] + '/catalog', c['ct'], 'member', 'other@example.com')
    auth(client, c['ct'])
    row = ok(proposal(client, c), 201)
    error(decide(client, c, row, 'brand', 'withdraw'), 403, 'forbidden')
    auth(client, other)
    error(client.post(changes(c) + '/' + row['id'] + '/withdraw', json={'version': 1}), 403, 'forbidden')
    error(decide(client, c, row, 'brand', 'reject', comment='  '), 422, 'invalid_input')
    rejected = ok(decide(client, c, row, 'brand', 'reject', comment='Too expensive'))
    assert rejected['status'] == 'rejected' and rejected['decision_comment'] == 'Too expensive'
    error(decide(client, c, rejected), 409, 'change_resolved')
    error(decide(client, c, rejected, verb='withdraw'), 409, 'change_resolved')


@pytest.mark.parametrize('state', ['archived', 'completed'])
def test_locked_projects_refuse_new_proposals_and_confirmation(client, production, database, state):
    c = production
    row = ok(proposal(client, c), 201)
    with database.sessions() as db:
        from app.models import now
        p = db.get(BrandProject, UUID(row['project_id']))
        if state == 'archived':
            p.status = 'archived'
        else:
            p.creator_completed_at = now()
        db.commit()
    assert ok(client.get(changes(c)))['locked']
    error(proposal(client, c), 409, 'project_locked')
    error(decide(client, c, row), 409, 'project_locked')
    assert ok(decide(client, c, row, verb='withdraw'))['status'] == 'withdrawn'


def test_crossworkspace_and_revoked_access_denied(client, production, register):
    c = production
    row = ok(proposal(client, c), 201)
    _, token, member = join(client, register, c['cw'] + '/catalog', c['ct'], 'admin', 'revoked@example.com')
    auth(client, c['ct'])
    ok(client.delete(c['cw'] + '/members/' + member['id']))
    auth(client, token)
    error(client.get(changes(c)), 404, 'workspace_not_found')
    error(client.post(changes(c) + '/' + row['id'] + '/confirm', json={'version': 1}), 404, 'workspace_not_found')
    register('outsider@example.com')
    w = ok(client.post('/api/v1/workspaces', json={'name': 'Other studio', 'kind': 'creator'}))
    path = changes(c).replace(c['cw'], '/api/v1/workspaces/' + w['id'])
    error(client.get(path), 404, 'cooperation_not_found')
    error(client.post(path + '/' + row['id'] + '/confirm', json={'version': 1}), 404, 'cooperation_not_found')


@pytest.mark.parametrize('action', ['cooperation.change.creator_confirmed', 'cooperation.change.applied'])
def test_final_confirmation_audit_failure_rolls_back_every_effect(client, production, database, action):
    c = production
    row = ok(proposal(client, c), 201)
    first = ok(decide(client, c, row, 'brand'))
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION fail_change_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER fail_change_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = '" + action + "') EXECUTE FUNCTION fail_change_audit()"))
    error(decide(client, c, first), 503, 'database_unavailable')
    auth(client, c['ct'])
    page = ok(client.get(changes(c)))
    assert page['items'] == [first] and page['terms_version'] == 1 and page['current_amount_minor'] == 12000
    assert len(ok(client.get(c['p']))['deliverables']) == 1
    with database.sessions() as db:
        from app.models import CooperationEvent
        assert db.scalar(select(func.count()).select_from(CooperationEvent).where(CooperationEvent.action == 'change.applied')) == 0


def test_concurrent_opposite_confirmations_serialize_without_duplicate_addition(client, production, database):
    c = production
    row = ok(proposal(client, c), 201)
    barrier = Barrier(2)

    def run(side):
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            other.cookies.set('bcp_session', c['ct' if side == 'creator' else 'bt'])
            barrier.wait(timeout=10)
            return other.post(changes(c, side) + '/' + row['id'] + '/confirm', json={'version': 1})

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(run, ['brand', 'creator']))
    assert sorted(r.status_code for r in results) == [200, 409]
    first = next(r.json() for r in results if r.status_code == 200)
    second_side = 'creator' if first['brand_confirmed_at'] else 'brand'
    assert ok(decide(client, c, first, second_side))['status'] == 'applied'


@pytest.mark.parametrize('side', ['brand', 'creator'])
@pytest.mark.parametrize('mutation', ['demote', 'remove'])
def test_waiting_confirmation_rechecks_permissions_after_workspace_lock(client, production, database, register, side, mutation):
    c = production
    row = ok(proposal(client, c), 201)
    prefix, owner = (c['bw'], c['bt']) if side == 'brand' else (c['cw'], c['ct'])
    _, token, member = join(client, register, prefix + '/catalog', owner, 'admin', 'waiting@example.com')
    wid = UUID(prefix.split('/')[4])

    def run():
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            other.cookies.set('bcp_session', token)
            return other.post(changes(c, side) + '/' + row['id'] + '/confirm', json={'version': 1})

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
        assert blocked, 'Confirmation must serialize with membership changes'
        error(future.result(timeout=10), 403 if mutation == 'demote' else 404, 'forbidden' if mutation == 'demote' else 'workspace_not_found')


def test_database_constraints_reject_incoherent_status_scope_and_confirmation(client, production, database):
    row = ok(proposal(client, production), 201)
    from app.models import CooperationChange
    table = CooperationChange.__table__
    with database.engine.connect() as conn:
        saved = dict(conn.execute(select(table).where(table.c.id == UUID(row['id']))).mappings().one())
    invalid = [
        {'status': 'approved'}, {'version': 0}, {'base_terms_version': 0}, {'base_amount_minor': -1},
        {'scope': ' '}, {'delta_amount_minor': 100000001}, {'status': 'applied'},
        {'proposed_workspace_id': uuid4()}, {'project_id': uuid4()},
        {'brand_confirmed_at': saved['created_at']}, {'deliverables': {}},
        {'deliverables': [{'title': 'Bad', 'content_type': 'image', 'required_quantity': 0}]},
        {'deliverables': [{'title': 'Bad', 'content_type': 'image', 'required_quantity': True}]},
        {'deliverables': [{'title': 'Bad', 'required_quantity': 1}]},
        {'deliverables': [{'title': 'Bad', 'content_type': 'image', 'required_quantity': 1, 'storage_key': 'private'}]},
    ]
    for override in invalid:
        with database.engine.connect() as conn:
            with pytest.raises(IntegrityError):
                conn.execute(table.insert().values(**{**saved, 'id': uuid4(), **override}))
            conn.rollback()
