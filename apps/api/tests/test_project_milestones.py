from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime
from threading import Barrier
import time
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select, text

from test_brand import brand_api, project_api
from test_catalog import auth, catalog, error, join, ok
from test_cooperations import cooperation
from test_creator_production import production


@pytest.fixture(params=['brand', 'production'])
def execution(request, client):
    if request.param == 'brand':
        fixture = request.getfixturevalue('project_api')
        return {'side': 'brand', 'p': fixture[1], 'token': request.getfixturevalue('brand_api')[-1],
                'catalog': fixture[-2], 'brand': fixture[-1]}
    fixture = request.getfixturevalue('production')
    return {'side': 'production', 'p': fixture['p'], 'token': fixture['ct'],
            'catalog': fixture['cw'] + '/catalog', 'c': fixture}


def payload(client, e, **changes):
    return {'project_version': ok(client.get(e['p']))['version'], 'title': 'Prepare images',
            'description': 'Check the production goals', 'kind': 'checkpoint',
            'due_date': '2028-03-01', 'task_ids': [], 'deliverable_ids': [], **changes}


def create(client, e, **changes):
    return client.post(e['p'] + '/milestones', json={'request_id': str(uuid4()), **payload(client, e, **changes)})


def command(client, e, row, action, note='Checked the stage goals', **changes):
    data = {'project_version': ok(client.get(e['p']))['version'], 'version': row['version'],
            'note': note, **changes}
    return client.post(e['p'] + '/milestones/' + row['id'] + '/' + action, json=data)


def update(client, e, row, **changes):
    data = payload(client, e, **{k: row[k] for k in ('title', 'description', 'kind', 'due_date', 'task_ids', 'deliverable_ids')})
    return client.patch(e['p'] + '/milestones/' + row['id'], json={**data, 'version': row['version'], **changes})


def new_task(client, e, **changes):
    if e['side'] == 'brand':
        from test_brand_internal import task
        return task(client, e['p'], **changes)
    from test_creator_production import task
    return task(client, e['c'], **changes)


def deliver(client, e, quantity, **task_changes):
    if e['side'] == 'brand':
        from test_brand_internal import accept
        from test_catalog_media import upload
        return accept(client, e['p'], new_task(client, e, **task_changes),
                      [ok(upload(client, e['catalog'], e['brand']), 201) for _ in range(quantity)])
    from test_creator_production import picture, review, save, send
    c = e['c']
    row = new_task(client, e, **task_changes)
    row = ok(send(client, c, ok(save(client, c, row, [ok(picture(client, c), 201) for _ in range(quantity)]))))
    return ok(review(client, c, row, 'accepted'))


def test_milestone_endpoint_exists_on_real_pg(client, execution):
    e = execution
    assert client.get(e['p'] + '/milestones').status_code == 200
    row = ok(create(client, e), 201)
    assert row['status'] == 'planned' and row['version'] == 1
    assert ok(client.get(e['p'] + '/milestones')) == {'items': [row], 'total': 1}


def test_checkpoint_confirmation_has_no_delivery_or_task_side_effects(client, execution, database):
    from app.models import AuditEvent
    e = execution
    task = new_task(client, e)
    row = ok(create(client, e, task_ids=[task['id']]), 201)
    assert set(row) == {'id', 'workspace_id', 'project_id', 'title', 'description', 'kind', 'due_date',
                        'status', 'task_ids', 'deliverable_ids', 'version', 'completion_note', 'completed_at',
                        'created_at', 'updated_at', 'can_complete', 'blockers', 'needs_recheck', 'overdue', 'outside_project_deadline'}
    assert not row['can_complete'] and not row['needs_recheck'] and row['blockers'] == []
    row = ok(command(client, e, row, 'start', ''))
    assert row['can_complete']
    before = ok(client.get(e['p']))
    tasks_before = ok(client.get(e['p'] + '/tasks')) if e['side'] == 'brand' else before['tasks']
    error(command(client, e, row, 'complete', '  '), 422, 'invalid_input')
    row = ok(command(client, e, row, 'complete', 'Goals checked, not a delivery acceptance'))
    after = ok(client.get(e['p']))
    assert after['version'] == before['version'] + 1
    assert row['completion_note'] == 'Goals checked, not a delivery acceptance' and row['completed_at']
    assert row['status'] == 'completed' and not row['can_complete']
    assert after['deliverables'] == before['deliverables']
    assert (ok(client.get(e['p'] + '/tasks')) if e['side'] == 'brand' else after['tasks']) == tasks_before
    with database.sessions() as db:
        events = list(db.scalars(select(AuditEvent).where(AuditEvent.action.like('milestone.%'))))
        assert len(events) == 3
        assert all(set(event.details) == {'project_id', 'milestone_id'} for event in events)


def test_states_versions_full_patch_and_notes(client, execution):
    e = execution
    project_version = ok(client.get(e['p']))['version']
    row = ok(create(client, e), 201)
    error(command(client, e, row, 'start', project_version=project_version), 409, 'milestone_version_conflict')
    error(update(client, e, row, version=999), 409, 'milestone_version_conflict')
    error(command(client, e, row, 'complete'), 409, 'milestone_state_conflict')
    error(command(client, e, row, 'reopen'), 409, 'milestone_state_conflict')
    error(update(client, e, row, kind='acceptance', deliverable_ids=[ok(client.get(e['p']))['deliverables'][0]['id']]), 409, 'milestone_state_conflict')
    assert client.patch(e['p'] + '/milestones/' + row['id'], json={'version': 1, 'project_version': 1, 'title': 'Partial'}).status_code == 422
    row = ok(update(client, e, row, title='New title'))
    assert row['title'] == 'New title' and row['version'] == 2
    row = ok(command(client, e, row, 'start'))
    error(command(client, e, row, 'start'), 409, 'milestone_state_conflict')
    row = ok(update(client, e, row, description='Active edit'))
    row = ok(command(client, e, row, 'complete'))
    error(command(client, e, row, 'complete'), 409, 'milestone_state_conflict')
    error(update(client, e, row), 409, 'milestone_state_conflict')
    error(command(client, e, row, 'cancel'), 409, 'milestone_state_conflict')
    error(command(client, e, row, 'reopen', ''), 422, 'invalid_input')
    completed_at = row['completed_at']
    row = ok(command(client, e, row, 'reopen', 'Goals changed'))
    assert row['status'] == 'planned'
    assert row['completed_at'] == completed_at and row['completion_note'] == 'Checked the stage goals'
    error(command(client, e, row, 'cancel', ''), 422, 'invalid_input')
    row = ok(command(client, e, row, 'cancel', 'No longer needed'))
    assert row['status'] == 'cancelled'
    error(command(client, e, row, 'complete'), 409, 'milestone_state_conflict')
    row = ok(command(client, e, row, 'reopen', 'Resume goals'))
    assert row['status'] == 'planned'
    row = ok(command(client, e, row, 'start'))
    assert ok(command(client, e, row, 'cancel'))['status'] == 'cancelled'


def test_acceptance_uses_actual_quantities_not_tasks_or_cancellation(client, execution):
    e = execution
    delivery = ok(client.get(e['p']))['deliverables'][0]
    error(create(client, e, kind='acceptance'), 422, 'invalid_input')
    row = ok(create(client, e, kind='acceptance', deliverable_ids=[delivery['id']]), 201)
    row = ok(command(client, e, row, 'start'))
    assert row['blockers'] == ['milestone_acceptance_incomplete'] and not row['can_complete']
    error(command(client, e, row, 'complete'), 409, 'milestone_incomplete')
    deliver(client, e, 1)
    task = new_task(client, e)
    ok(client.patch(e['p'] + '/tasks/' + task['id'], json={'version': task['version'], 'status': 'cancelled'}))
    error(command(client, e, row, 'complete'), 409, 'milestone_incomplete')
    assert ok(client.get(e['p']))['deliverables'][0]['accepted_quantity'] == 1
    deliver(client, e, 2)
    current = ok(client.get(e['p'] + '/milestones'))['items'][0]
    assert current['can_complete'] and current['blockers'] == []
    assert ok(command(client, e, row, 'complete'))['status'] == 'completed'


def test_source_pending_blocks_and_completed_read_model_preserves_history(client, execution, database):
    from app.models import BrandProject, BrandTask
    e = execution
    deliver(client, e, 3)
    delivery = ok(client.get(e['p']))['deliverables'][0]
    row = ok(create(client, e, kind='acceptance', deliverable_ids=[delivery['id']]), 201)
    row = ok(command(client, e, row, 'start'))
    row = ok(command(client, e, row, 'complete'))
    # A new unverified formal task for this delivery must be detected even if not in task_ids.
    task = new_task(client, e)
    if e['side'] == 'production':
        # Quantity is already full; use an isolated fixture row to model later source invalidation.
        with database.sessions() as db:
            project = db.get(BrandProject, UUID(row['project_id']))
            db.add(BrandTask(workspace_id=project.workspace_id, brand_id=project.brand_id, project_id=project.id,
                             title='Unverified formal work', due_date=project.due_date,
                             deliverable_id=UUID(delivery['id']), acknowledged_source_version=1))
            project.source_version += 1
            db.commit()
    else:
        from test_brand_internal import sources
        sources(client, e['p'])
    current = ok(client.get(e['p'] + '/milestones'))['items'][0]
    assert current['needs_recheck'] and current['blockers'] == ['milestone_source_unverified']
    assert current['completed_at'] == row['completed_at'] and current['completion_note'] == row['completion_note']
    row = ok(command(client, e, row, 'reopen'))
    row = ok(command(client, e, row, 'start'))
    error(command(client, e, row, 'complete'), 409, 'milestone_incomplete')


@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_role_matrix_and_removed_members(client, execution, register, role):
    e = execution
    row = ok(create(client, e), 201)
    member = None
    if role != 'owner':
        _, token, member = join(client, register, e['catalog'], e['token'], role, role + '-milestone@example.com')
        auth(client, token)
    ok(client.get(e['p'] + '/milestones'))
    response = create(client, e)
    assert response.status_code == (201 if role in {'owner', 'admin'} else 403)
    for action in ('update', 'start'):
        response = update(client, e, row) if action == 'update' else command(client, e, row, 'start')
        assert response.status_code == (200 if role in {'owner', 'admin'} else 403)
        if response.status_code == 200:
            row = response.json()
    if member:
        auth(client, e['token'])
        wid = e['catalog'].removesuffix('/catalog')
        ok(client.delete(wid + '/members/' + member['id']))
        auth(client, token)
        assert client.get(e['p'] + '/milestones').status_code == 404
        assert client.post(e['p'] + '/milestones', json={'request_id': str(uuid4()), 'project_version': 1, 'title': 'Forbidden', 'description': '', 'kind': 'checkpoint', 'due_date': '2028-03-01', 'task_ids': [], 'deliverable_ids': []}).status_code == 404


def test_private_scope_and_external_brand_rejection(client, production, register):
    c = production
    e = {'p': c['p']}
    row = ok(create(client, e), 201)
    auth(client, c['bt'])
    error(client.get(c['pp'] + '/milestones'), 409, 'external_project_read_only')
    error(create(client, {'p': c['pp']}), 409, 'external_project_read_only')
    error(client.patch(c['pp'] + '/milestones/' + row['id'], json={**payload(client, {'p': c['pp']}), 'version': row['version']}), 409, 'external_project_read_only')
    error(client.post(c['pp'] + '/milestones/' + row['id'] + '/start', json={'project_version': 1, 'version': 1, 'note': ''}), 409, 'external_project_read_only')
    auth(client, c['ct'])
    register('foreign-milestone@example.com')
    foreign = ok(client.post('/api/v1/workspaces', json={'name': 'Foreign', 'kind': 'creator'}))
    path = '/api/v1/workspaces/' + foreign['id'] + '/production/projects/' + row['project_id']
    assert client.get(path + '/milestones').status_code == 404
    assert client.post(path + '/milestones/' + row['id'] + '/start', json={'project_version': 1, 'version': 1, 'note': ''}).status_code == 404


def test_references_limits_dates_and_missing_id(client, execution):
    e = execution
    task = new_task(client, e)
    delivery = ok(client.get(e['p']))['deliverables'][0]['id']
    for changes in ({'task_ids': [task['id']] * 2}, {'deliverable_ids': [delivery] * 2},
                    {'task_ids': [str(uuid4()) for _ in range(201)]},
                    {'deliverable_ids': [str(uuid4()) for _ in range(51)]},
                    {'title': ' '}, {'description': 'bad\x00text'}, {'due_date': '2028-03-01T00:00:00'}):
        error(create(client, e, **changes), 422, 'invalid_input')
    for changes in ({'task_ids': [str(uuid4())]}, {'deliverable_ids': [str(uuid4())]}):
        error(create(client, e, **changes), 404, 'milestone_not_found')
    error(create(client, e, due_date='2028-04-01'), 409, 'milestone_dates_conflict')
    row = ok(create(client, e, task_ids=[task['id']], deliverable_ids=[delivery]), 201)
    error(update(client, e, row, due_date='2028-04-01'), 409, 'milestone_dates_conflict')
    error(command(client, e, {**row, 'id': str(uuid4())}, 'start'), 404, 'milestone_not_found')
    error(update(client, e, {**row, 'id': str(uuid4())}), 404, 'milestone_not_found')
    assert ok(client.get(e['p'] + '/milestones'))['total'] == 1


def test_actual_task_source_and_cross_project_references(client, production, database):
    from test_creator_production import picture, save, send, task
    c = production
    e = {'p': c['p']}
    t = ok(send(client, c, ok(save(client, c, task(client, c), [ok(picture(client, c), 201)]))))
    error(create(client, e, task_ids=[t['brand_task_id']]), 404, 'milestone_not_found')
    ok(create(client, e, task_ids=[t['id']]), 201)
    # Same workspace is insufficient: the task and delivery must belong to this exact order.
    from test_brand import brief_data
    from test_cooperations import confirm, submitted
    auth(client, c['bt'])
    brief = ok(client.post(c['base'] + '/briefs', json=brief_data({'id': c['brief']['brand_id']}, title='Other order')), 201)
    brief = ok(client.patch(c['base'] + '/briefs/' + brief['id'], json={'version': 1, 'status': 'ready'}))
    invitation = ok(client.post(c['bw'] + '/cooperations', json={**c['data'], 'brief_id': brief['id'], 'brief_version': brief['version'], 'shared_media_ids': []}), 201)
    other = {**c, 'brief': brief, 'row': invitation}
    confirmed = ok(confirm(client, other, submitted(client, other)))
    other['p'] = c['production'] + '/' + confirmed['project_id']
    auth(client, c['ct'])
    other_task = task(client, other)
    other_delivery = ok(client.get(other['p']))['deliverables'][0]['id']
    for values in ({'task_ids': [other_task['id']]}, {'deliverable_ids': [other_delivery]}):
        error(create(client, e, **values), 404, 'milestone_not_found')
    row = ok(client.get(c['p'] + '/milestones'))['items'][0]
    error(update(client, e, row, task_ids=[other_task['id']]), 404, 'milestone_not_found')


def test_cap_includes_history_and_listing_order_no_truncation(client, execution, database):
    from app.models import ProjectMilestone
    e = execution
    row = ok(create(client, e, due_date='2028-03-20'), 201)
    with database.sessions() as db:
        for i in range(99):
            db.add(ProjectMilestone(workspace_id=UUID(row['workspace_id']), project_id=UUID(row['project_id']),
                                    title=f'Stage {i}', description='', kind='checkpoint', due_date=date(2028, 3, 1),
                                    status='cancelled' if i % 2 else 'completed'))
        db.commit()
    page = ok(client.get(e['p'] + '/milestones'))
    assert page['total'] == len(page['items']) == 100 and page['items'][-1]['id'] == row['id']
    error(create(client, e), 409, 'milestone_limit')


def test_200_task_references_are_not_truncated(client, execution, database):
    from app.models import BrandProject, BrandTask, CreatorProductionTask
    e = execution
    p = ok(client.get(e['p']))
    with database.sessions() as db:
        project = db.get(BrandProject, UUID(p['id']))
        ids = []
        for i in range(200):
            values = {'project_id': project.id, 'title': f'Task {i}', 'due_date': project.due_date,
                      'deliverable_id': UUID(p['deliverables'][0]['id'])}
            if e['side'] == 'brand':
                values.update(workspace_id=project.workspace_id, brand_id=project.brand_id)
            task = (BrandTask if e['side'] == 'brand' else CreatorProductionTask)(**values)
            db.add(task)
            db.flush()
            ids.append(str(task.id))
        db.commit()
    row = ok(create(client, e, task_ids=ids), 201)
    assert row['task_ids'] == ids
    assert ok(client.get(e['p'] + '/milestones'))['items'][0]['task_ids'] == ids


def test_deadline_drift_is_read_risk_and_does_not_silently_rewrite(client, execution, database):
    from app.models import BrandProject
    e = execution
    row = ok(create(client, e), 201)
    with database.sessions() as db:
        project = db.get(BrandProject, UUID(row['project_id']))
        project.due_date = date(2020, 1, 1)
        db.commit()
    current = ok(client.get(e['p'] + '/milestones'))['items'][0]
    assert current['outside_project_deadline'] and current['due_date'] == row['due_date']
    error(command(client, e, row, 'start'), 409, 'milestone_dates_conflict')
    row = ok(update(client, e, row, due_date='2020-01-01'))
    assert row['overdue']


def test_closed_projects_and_inactive_brand_are_read_only(client, execution, database):
    from app.models import Brand, BrandProject, now
    e = execution
    row = ok(create(client, e), 201)
    for closed in ('archived', 'creator_completed', 'brand_archived'):
        with database.sessions() as db:
            p = db.get(BrandProject, UUID(row['project_id']))
            brand = db.get(Brand, p.brand_id)
            p.status = 'archived' if closed == 'archived' else 'active'
            p.creator_completed_at = now() if closed == 'creator_completed' else None
            brand.archived = closed == 'brand_archived'
            db.commit()
        ok(client.get(e['p'] + '/milestones'))
        # Brand-internal projects cannot actually have creator completion in normal workflows.
        if closed == 'creator_completed' and e['side'] == 'brand':
            continue
        assert create(client, e).status_code == 409
        assert update(client, e, row).status_code == 409
        assert command(client, e, row, 'start').status_code == 409


@pytest.mark.parametrize('mutation', ['demote', 'remove'])
def test_write_rechecks_membership_after_workspace_lock(client, execution, register, database, mutation):
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.models import Membership, Workspace
    e = execution
    _, token, member = join(client, register, e['catalog'], e['token'], 'admin', 'racing-milestone@example.com')
    auth(client, e['token'])
    data = payload(client, e)
    wid = UUID(e['catalog'].split('/')[4])
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        controller.scalar(select(Workspace).where(Workspace.id == wid).with_for_update())
        membership = controller.get(Membership, UUID(member['id']))
        if mutation == 'demote':
            membership.role = 'viewer'
        else:
            controller.delete(membership)
        controller.flush()
        blocker = controller.scalar(text('SELECT pg_backend_pid()'))

        def write():
            with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
                auth(other, token)
                return other.post(e['p'] + '/milestones', json={'request_id': str(uuid4()), **data})

        future = pool.submit(write)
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
        assert blocked, 'Milestone writes must serialize with workspace membership changes'
        error(future.result(timeout=10), 403 if mutation == 'demote' else 404, 'forbidden' if mutation == 'demote' else 'workspace_not_found')
    assert ok(client.get(e['p'] + '/milestones'))['total'] == 0


def test_concurrent_create_serializes_project_version(client, execution, database):
    from fastapi.testclient import TestClient
    from app.main import create_app
    e = execution
    data = payload(client, e)
    barrier = Barrier(2)

    def write(_):
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, e['token'])
            barrier.wait(timeout=10)
            return other.post(e['p'] + '/milestones', json={'request_id': str(uuid4()), **data}).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(write, range(2))) == [201, 409]
    assert ok(client.get(e['p'] + '/milestones'))['total'] == 1


def test_audit_failure_rolls_back_milestone_and_project_version(client, execution, database):
    e = execution
    before = ok(client.get(e['p']))
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_milestone_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_milestone_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action LIKE 'milestone.%') EXECUTE FUNCTION reject_milestone_audit()"))
    error(create(client, e), 503, 'database_unavailable')
    assert ok(client.get(e['p'])) == before
    assert ok(client.get(e['p'] + '/milestones'))['total'] == 0


def test_migration_refuses_data_loss(client, execution, database):
    from _migration_head import run_revision
    e = execution
    row = ok(create(client, e), 201)
    with database.engine.begin() as conn:
        with pytest.raises(RuntimeError, match='Milestone data exists'), conn.begin_nested():
            run_revision(conn, '0013_project_milestones', 'downgrade')
        from _migration_head import current_head
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()
    assert ok(client.get(e['p'] + '/milestones'))['items'][0] == row


def test_pending_submission_source_is_checked_even_after_task_ack(client, project_api, database):
    from app.models import BrandProject, BrandSubmission, BrandTask
    from test_brand_internal import accept, task
    from test_catalog_media import upload
    _, pp, *_, cb, brand = project_api
    e = {'p': pp}
    # Set up a fully delivered order plus a later pending formal submission in the isolated schema.
    accepted = accept(client, pp, task(client, pp), [ok(upload(client, cb, brand), 201) for _ in range(3)])
    delivery = ok(client.get(pp))['deliverables'][0]
    row = ok(create(client, e, kind='acceptance', deliverable_ids=[delivery['id']]), 201)
    row = ok(command(client, e, row, 'start'))
    with database.sessions() as db:
        project = db.get(BrandProject, UUID(row['project_id']))
        later = BrandTask(workspace_id=project.workspace_id, brand_id=project.brand_id, project_id=project.id,
                          title='Later formal submission', due_date=project.due_date, status='submitted',
                          deliverable_id=UUID(delivery['id']), acknowledged_source_version=project.source_version + 1)
        db.add(later)
        db.flush()
        db.add(BrandSubmission(workspace_id=project.workspace_id, brand_id=project.brand_id, project_id=project.id,
                               task_id=later.id, sequence=1, note='', created_by=db.get(BrandSubmission, UUID(accepted['id'])).created_by,
                               created_by_name='Owner', deliverable_id=UUID(delivery['id']), declared_quantity=0,
                               source_version=project.source_version))
        project.source_version += 1
        db.commit()
    current = ok(client.get(pp + '/milestones'))['items'][0]
    assert current['blockers'] == ['milestone_source_unverified'] and not current['can_complete']
    error(command(client, e, row, 'complete'), 409, 'milestone_incomplete')


def test_all_linked_deliveries_must_be_complete(client, execution, database):
    from app.models import BrandDeliverable, BrandProject
    e = execution
    p = ok(client.get(e['p']))
    with database.sessions() as db:
        project = db.get(BrandProject, UUID(p['id']))
        extra = BrandDeliverable(workspace_id=project.workspace_id, brand_id=project.brand_id, project_id=project.id,
                                 title='Second delivery', content_type='image', required_quantity=1)
        db.add(extra)
        db.flush()
        extra_id = str(extra.id)
        db.commit()
    row = ok(create(client, e, kind='acceptance', deliverable_ids=[p['deliverables'][0]['id'], extra_id]), 201)
    row = ok(command(client, e, row, 'start'))
    deliver(client, e, 3, deliverable_id=p['deliverables'][0]['id'])
    error(command(client, e, row, 'complete'), 409, 'milestone_incomplete')
    deliver(client, e, 1, deliverable_id=extra_id)
    assert ok(command(client, e, row, 'complete'))['status'] == 'completed'


def test_each_command_revalidates_existing_references(client, execution, database):
    from app.models import BrandTask, CreatorProductionTask
    e = execution
    task = new_task(client, e)
    row = ok(create(client, e, task_ids=[task['id']]), 201)
    with database.sessions() as db:
        db.delete(db.get(BrandTask if e['side'] == 'brand' else CreatorProductionTask, UUID(task['id'])))
        db.commit()
    before = ok(client.get(e['p']))
    error(command(client, e, row, 'start'), 404, 'milestone_not_found')
    error(update(client, e, row), 404, 'milestone_not_found')
    assert ok(client.get(e['p'])) == before
    row = ok(update(client, e, row, task_ids=[]))
    assert ok(command(client, e, row, 'start'))['status'] == 'active'


def test_creator_locks_brand_before_creator_workspace(client, production, database):
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.models import Workspace
    c = production
    e = {'p': c['p']}
    data = payload(client, e)
    brand_id, creator_id = (UUID(c[key].split('/')[4]) for key in ('bw', 'cw'))
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        controller.scalar(select(Workspace).where(Workspace.id == brand_id).with_for_update())
        blocker = controller.scalar(text('SELECT pg_backend_pid()'))

        def write():
            with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
                auth(other, c['ct'])
                return other.post(c['p'] + '/milestones', json={'request_id': str(uuid4()), **data})

        future = pool.submit(write)
        blocked = False
        try:
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                with database.engine.connect() as observer:
                    blocked = observer.scalar(text('SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE :pid = ANY(pg_blocking_pids(pid)))'), {'pid': blocker})
                if blocked:
                    break
                time.sleep(0.02)
            assert blocked, 'Creator milestone write must first wait for the brand workspace'
            with database.sessions() as observer:
                assert observer.scalar(select(Workspace).where(Workspace.id == creator_id).with_for_update(nowait=True))
        finally:
            controller.commit()
        ok(future.result(timeout=10), 201)


@pytest.mark.parametrize(('instant', 'overdue'), [
    (datetime(2028, 3, 1, 15, 59, 59, tzinfo=UTC), False),
    (datetime(2028, 3, 1, 16, 0, 0, tzinfo=UTC), True),
])
def test_overdue_uses_shanghai_business_date_at_shanghai_midnight(client, execution, monkeypatch, instant, overdue):
    from app.services import project_milestones as service
    monkeypatch.setattr(service, 'now', lambda: instant)
    e = execution
    row = ok(create(client, e, due_date='2028-03-01'), 201)
    assert row['overdue'] is overdue
    assert ok(client.get(e['p'] + '/milestones'))['items'][0]['overdue'] is overdue
    row = ok(command(client, e, row, 'start'))
    assert row['overdue'] is overdue
    row = ok(command(client, e, row, 'complete'))
    assert not row['overdue']


def test_deadline_shortening_allows_cancel_reopen_and_explicit_date_repair(client, execution, database):
    from app.models import BrandProject, ProjectMilestone
    e = execution
    p = ok(client.get(e['p']))
    with database.sessions() as db:
        db.add(ProjectMilestone(workspace_id=UUID(e['catalog'].split('/')[4]), project_id=UUID(p['id']),
                                title='Original stage', description='', kind='checkpoint', due_date=date(2028, 3, 1)))
        db.commit()
    row = ok(client.get(e['p'] + '/milestones'))['items'][0]
    row = ok(command(client, e, row, 'start'))
    row = ok(command(client, e, row, 'complete', 'Original stage confirmed'))
    with database.sessions() as db:
        project = db.get(BrandProject, UUID(row['project_id']))
        project.due_date = date(2028, 2, 1)
        db.commit()
    row = ok(command(client, e, row, 'reopen', 'Deadline shortened'))
    assert row['status'] == 'planned' and row['outside_project_deadline']
    assert row['due_date'] == '2028-03-01' and row['completion_note'] == 'Original stage confirmed'
    error(command(client, e, row, 'start'), 409, 'milestone_dates_conflict')
    row = ok(update(client, e, row, due_date='2028-02-01'))
    row = ok(command(client, e, row, 'start'))
    with database.sessions() as db:
        project = db.get(BrandProject, UUID(row['project_id']))
        project.due_date = date(2028, 1, 1)
        db.commit()
    error(command(client, e, row, 'complete'), 409, 'milestone_dates_conflict')
    row = ok(command(client, e, row, 'cancel', 'Pause until schedule repair'))
    assert row['status'] == 'cancelled' and row['outside_project_deadline']
    row = ok(command(client, e, row, 'reopen', 'Repair schedule'))
    assert row['status'] == 'planned' and row['outside_project_deadline']
    row = ok(update(client, e, row, due_date='2028-01-01'))
    assert not row['outside_project_deadline']


def test_create_idempotency_same_key_payload_and_conflict(client, execution, database):
    from app.models import AuditEvent
    e = execution
    data = {'request_id': str(uuid4()), **payload(client, e)}
    path = e['p'] + '/milestones'
    row = ok(client.post(path, json=data), 201)
    project = ok(client.get(e['p']))
    # Lost response retry has a stale project_version; a deliberate recheck may use the new one.
    assert ok(client.post(path, json=data), 201) == row
    assert ok(client.post(path, json={**data, 'project_version': project['version']}), 201) == row
    error(client.post(path, json={**data, 'title': 'Different business payload'}), 409, 'milestone_request_conflict')
    assert ok(client.get(e['p'])) == project
    assert ok(client.get(path)) == {'items': [row], 'total': 1}
    error(client.patch(path + '/' + row['id'], json={**payload(client, e), 'version': row['version'], 'request_id': data['request_id']}), 422, 'invalid_input')
    with database.sessions() as db:
        events = list(db.scalars(select(AuditEvent).where(AuditEvent.action == 'milestone.create')))
        assert len(events) == 1
        stored = db.execute(text('SELECT request_id, request_payload FROM project_milestones WHERE id=:id'), {'id': row['id']}).one()
        assert str(stored.request_id) == data['request_id']
        assert stored.request_payload == {key: value for key, value in data.items() if key not in {'request_id', 'project_version'}}


def test_create_idempotency_retry_after_rolled_back_5xx(client, execution, database):
    e = execution
    data = {'request_id': str(uuid4()), **payload(client, e)}
    path = e['p'] + '/milestones'
    before = ok(client.get(e['p']))
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_idempotent_create() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_idempotent_create BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = 'milestone.create') EXECUTE FUNCTION reject_idempotent_create()"))
    error(client.post(path, json=data), 503, 'database_unavailable')
    assert ok(client.get(e['p'])) == before and ok(client.get(path))['total'] == 0
    with database.engine.begin() as conn:
        conn.execute(text('DROP TRIGGER reject_idempotent_create ON audit_events'))
    row = ok(client.post(path, json=data), 201)
    assert ok(client.post(path, json=data), 201) == row
    assert ok(client.get(path))['total'] == 1


def test_create_idempotency_retry_after_commit_response_failure(client, execution, database, monkeypatch):
    from app.errors import ApiError
    from app.models import AuditEvent
    from app.services import project_milestones as service
    e = execution
    data = {'request_id': str(uuid4()), **payload(client, e)}
    path = e['p'] + '/milestones'
    original = service.finish

    def lost_response(*args, **kwargs):
        original(*args, **kwargs)
        raise ApiError(503, 'response_unavailable', 'Response unavailable after commit')

    with monkeypatch.context() as failure:
        failure.setattr(service, 'finish', lost_response)
        error(client.post(path, json=data), 503, 'response_unavailable')
    stored = ok(client.get(path))['items'][0]
    after_commit = ok(client.get(e['p']))
    assert ok(client.post(path, json=data), 201) == stored
    assert ok(client.get(e['p'])) == after_commit
    with database.sessions() as db:
        assert len(list(db.scalars(select(AuditEvent).where(AuditEvent.action == 'milestone.create')))) == 1


def test_create_idempotency_concurrent_same_key(client, execution, database):
    from fastapi.testclient import TestClient
    from app.main import create_app
    e = execution
    data = {'request_id': str(uuid4()), **payload(client, e)}
    barrier = Barrier(2)

    def write(_):
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, e['token'])
            barrier.wait(timeout=10)
            return ok(other.post(e['p'] + '/milestones', json=data), 201)

    with ThreadPoolExecutor(max_workers=2) as pool:
        a, b = pool.map(write, range(2))
    assert a == b
    assert ok(client.get(e['p'] + '/milestones')) == {'items': [a], 'total': 1}
