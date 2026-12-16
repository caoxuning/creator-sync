from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from threading import Barrier
import time
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select, text

from test_brand import brand_api, project_api
from test_catalog import auth, catalog, error, join, ok
from test_cooperations import cooperation
from test_creator_production import production, task


def content(c, **changes):
    sid = str(uuid4())
    return {'title': 'Private creative plan', 'concept': 'A clear product story',
            'sections': [{'id': sid, 'title': 'Opening', 'copy': 'Private script', 'voiceover': 'Hello'}],
            'shots': [{'id': str(uuid4()), 'title': 'Front view', 'visual': 'Show the product',
                       'voiceover': '', 'duration_seconds': 5, 'section_id': sid,
                       'media_ids': [c['images'][0]['id']]}], **changes}


def view(client, c, brand=False):
    return ok(client.get(c['pp' if brand else 'p'] + '/creative'))


def versions(row):
    return {k: row[k] for k in ('version', 'project_version')}


def save(client, c, value=None, **changes):
    row = view(client, c)
    return client.post(c['p'] + '/creative/draft', json={**versions(row), 'source_version': row['source_version'],
                       'content': content(c) if value is None else value, **changes})


def submit_data(client, c):
    row = view(client, c)
    return {**versions(row), 'source_version': row['source_version'], 'request_id': str(uuid4())}


def submit(client, c, data=None):
    return client.post(c['p'] + '/creative/submit', json=data or submit_data(client, c))


def review(client, c, decision='confirmed', rid=None, **changes):
    auth(client, c['bt'])
    row = view(client, c, True)
    result = client.post(c['pp'] + '/creative/revisions/' + (rid or row['revisions'][0]['id']) + '/review',
                         json={**versions(row), 'decision': decision, 'note': '', **changes})
    auth(client, c['ct'])
    return result


def link(client, c, row, tid, item=None, remove=False, **changes):
    revision = next(r for r in row['revisions'] if r['id'] == row['confirmed_revision_id'])
    data = {**versions(row), 'revision_id': revision['id'],
            'item_id': item or revision['content']['sections'][0]['id'], 'task_id': tid, **changes}
    return client.post(c['p'] + '/creative/links' + ('/remove' if remove else ''), json=data)


def test_read_model_and_private_snapshot_lifecycle(client, production, database):
    c = production
    row = view(client, c)
    assert set(row) == {'project_id', 'cooperation_id', 'version', 'project_version', 'source_version',
                        'draft_source_version', 'draft', 'revisions', 'confirmed_revision_id', 'task_links',
                        'tasks', 'references', 'can_edit', 'can_submit', 'can_review', 'can_link', 'locked'}
    assert row['version'] == 0 and row['draft'] is None and row['revisions'] == []
    assert [r['id'] for r in row['references']] == [c['images'][0]['id']]
    original = content(c)
    row = ok(save(client, c, original))
    assert row['version'] == 1 and row['draft'] == original
    auth(client, c['bt'])
    brand = view(client, c, True)
    assert brand['draft'] is brand['draft_source_version'] is None
    assert brand['revisions'] == brand['task_links'] == brand['tasks'] == []
    assert 'Private script' not in str(brand)
    auth(client, c['ct'])
    row = ok(submit(client, c))
    revision = row['revisions'][0]
    assert set(revision) == {'id', 'sequence', 'content', 'source_version', 'status', 'review_note', 'reviewed_at', 'created_at'}
    assert revision['content'] == original and revision['status'] == 'pending'
    ok(review(client, c, 'changes_requested', note='Please revise the opening'))
    ok(save(client, c, {**original, 'title': 'Second version'}))
    row = ok(submit(client, c))
    assert [r['status'] for r in row['revisions']] == ['pending', 'changes_requested']
    row = ok(review(client, c))
    confirmed = row['confirmed_revision_id']
    ok(save(client, c, {**original, 'title': 'Still private'}))
    row = ok(submit(client, c))
    assert row['confirmed_revision_id'] == confirmed
    assert row['revisions'][-1]['content'] == original
    auth(client, c['bt'])
    brand = view(client, c, True)
    assert brand['draft'] is None and brand['tasks'] == brand['task_links'] == []
    assert brand['revisions'][1]['content']['title'] == 'Second version'
    with database.sessions() as db:
        from app.models import AuditEvent
        events = list(db.scalars(select(AuditEvent).where(AuditEvent.action.like('creative.%'))))
        assert len(events) == 8
        assert all(set(e.details) <= {'project_id', 'plan_id', 'revision_id'} for e in events)


@pytest.mark.parametrize('side', ['creator', 'brand'])
@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_roles_and_draft_never_exposed_to_brand(client, production, register, side, role):
    c = production
    ok(save(client, c))
    ok(submit(client, c))
    token = c['ct' if side == 'creator' else 'bt']
    wid = c['cw' if side == 'creator' else 'bw']
    member = None
    if role != 'owner':
        auth(client, token)
        _, current, member = join(client, register, wid + '/catalog', token, role, side + role + '@example.com')
        auth(client, current)
    else:
        auth(client, token)
    row = view(client, c, side == 'brand')
    manager = role in {'owner', 'admin'}
    assert row['can_edit'] == (side == 'creator' and role != 'viewer')
    assert row['can_submit'] == row['can_link'] == (side == 'creator' and manager)
    assert row['can_review'] == (side == 'brand' and manager)
    if side == 'brand':
        assert row['draft'] is row['draft_source_version'] is None and row['tasks'] == row['task_links'] == []
        response = client.post(c['pp'] + '/creative/revisions/' + row['revisions'][0]['id'] + '/review',
                               json={**versions(row), 'decision': 'confirmed', 'note': ''})
        assert response.status_code == (200 if manager else 403)
        assert client.post(c['pp'] + '/creative/draft', json={**versions(row), 'source_version': 1, 'content': content(c)}).status_code in {403, 404}
    else:
        assert row['draft'] is not None
        assert save(client, c).status_code == (403 if role == 'viewer' else 200)
        assert submit(client, c).status_code == (200 if manager else 403)
    if member:
        auth(client, token)
        ok(client.delete(wid + '/members/' + member['id']))
        auth(client, current)
        assert client.get((c['p'] if side == 'creator' else c['pp']) + '/creative').status_code == 404


def test_versions_source_pending_superseded_and_review_states(client, production, database):
    c = production
    row = ok(save(client, c))
    error(save(client, c, version=0), 409, 'creative_version_conflict')
    error(save(client, c, source_version=999), 409, 'creative_source_conflict')
    error(save(client, c, project_version=999), 409, 'creative_version_conflict')
    first = ok(submit(client, c))['revisions'][0]
    row = ok(submit(client, c))
    assert [r['status'] for r in row['revisions']] == ['pending', 'superseded']
    error(review(client, c, rid=first['id']), 409, 'creative_state_conflict')
    error(review(client, c, 'changes_requested', note='  '), 422, 'invalid_input')
    with database.sessions() as db:
        from app.models import BrandProject
        project = db.get(BrandProject, UUID(row['project_id']))
        project.source_version += 1
        db.commit()
    error(review(client, c), 409, 'creative_source_conflict')
    error(submit(client, c), 409, 'creative_source_conflict')
    ok(review(client, c, 'changes_requested', note='Source changed'))
    ok(save(client, c))
    row = ok(submit(client, c))
    assert row['revisions'][0]['source_version'] == 2
    row = ok(review(client, c))
    error(review(client, c), 409, 'creative_state_conflict')
    error(review(client, c, rid=str(uuid4()), version=999), 404, 'creative_not_found')


def test_input_validation_references_and_empty_submit(client, production):
    c = production
    base = content(c)
    bad = [dict(base, title=' '), dict(base, title='x' * 121), dict(base, concept='x' * 4001),
           dict(base, sections=base['sections'] * 31), dict(base, shots=base['shots'] * 61),
           dict(base, sections=base['sections'] * 2),
           dict(base, shots=[{**base['shots'][0], 'id': base['sections'][0]['id']}]),
           dict(base, shots=[{**base['shots'][0], 'section_id': str(uuid4())}])]
    for field, value in [('duration_seconds', True), ('duration_seconds', 0), ('duration_seconds', 601),
                         ('duration_seconds', 1.5), ('media_ids', [str(uuid4())] * 2),
                         ('media_ids', [str(uuid4()) for _ in range(11)]), ('visual', 'x' * 2001),
                         ('voiceover', 'x' * 2001)]:
        bad.append(dict(base, shots=[{**base['shots'][0], field: value}]))
    bad += [dict(base, sections=[{**base['sections'][0], 'copy': 'x' * 4001}]),
            dict(base, sections=[{**base['sections'][0], 'voiceover': 'x' * 2001}]),
            dict(base, concept='bad\x00text')]
    for value in bad:
        error(save(client, c, value), 422, 'invalid_input')
    huge = dict(base, shots=[], sections=[{'id': str(uuid4()), 'title': 'X', 'copy': '\u4e2d' * 4000, 'voiceover': ''} for _ in range(30)])
    error(save(client, c, huge), 422, 'invalid_input')
    for mid in (c['images'][1]['id'], str(uuid4())):
        value = dict(base, shots=[{**base['shots'][0], 'media_ids': [mid]}])
        error(save(client, c, value), 409, 'creative_reference_invalid')
    ok(save(client, c, dict(base, sections=[], shots=[])))
    error(submit(client, c), 409, 'creative_empty')
    ok(save(client, c, dict(base, shots=[{**base['shots'][0], 'section_id': None}])))


@pytest.mark.parametrize('same_key', [True, False])
def test_submit_concurrent_and_strict_request_body(client, production, database, same_key):
    from fastapi.testclient import TestClient
    from app.main import create_app
    c = production
    ok(save(client, c))
    data = submit_data(client, c)
    barrier = Barrier(2)

    def write(i):
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, c['ct'])
            barrier.wait(timeout=10)
            return other.post(c['p'] + '/creative/submit', json={**data, 'request_id': data['request_id'] if same_key or i == 0 else str(uuid4())})

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(write, range(2)))
    assert sorted(r.status_code for r in responses) == ([200, 200] if same_key else [200, 409])
    row = view(client, c)
    assert len(row['revisions']) == 1
    with database.sessions() as db:
        from app.models import CreativeRevision
        winning_data = db.scalar(select(CreativeRevision)).request_payload
    assert ok(submit(client, c, winning_data)) == row
    error(submit(client, c, {**winning_data, 'version': row['version']}), 409, 'creative_request_conflict')
    assert view(client, c) == row


def test_links_current_confirmed_private_tasks_scope_and_history(client, production, database):
    c = production
    t = task(client, c)
    value = content(c)
    ok(save(client, c, value))
    ok(submit(client, c))
    ok(review(client, c))
    row = view(client, c)
    before = ok(client.get(c['p']))
    error(link(client, c, row, str(uuid4()), version=999), 404, 'creative_not_found')
    error(link(client, c, row, t['id'], item=str(uuid4())), 404, 'creative_not_found')
    row = ok(link(client, c, row, t['id']))
    assert row['tasks'] == [{'id': t['id'], 'title': t['title'], 'status': t['status']}]
    assert len(row['task_links']) == 1
    row = ok(link(client, c, row, t['id']))
    assert len(row['task_links']) == 1
    assert ok(client.get(c['p']))['tasks'] == before['tasks']
    error(link(client, c, row, t['id'], item=value['shots'][0]['id'], remove=True), 404, 'creative_not_found')
    row = ok(link(client, c, row, t['id'], remove=True))
    assert row['task_links'] == []
    row = ok(link(client, c, row, t['id']))
    old = row['confirmed_revision_id']
    ok(save(client, c, value))
    ok(submit(client, c))
    ok(review(client, c))
    row = view(client, c)
    assert row['task_links'][0]['revision_id'] == old
    error(link(client, c, row, t['id'], revision_id=old), 409, 'creative_state_conflict')
    auth(client, c['bt'])
    assert view(client, c, True)['task_links'] == view(client, c, True)['tasks'] == []
    auth(client, c['ct'])
    with database.sessions() as db:
        from app.models import BrandProject
        p = db.get(BrandProject, UUID(row['project_id']))
        p.source_version += 1
        db.commit()
    error(link(client, c, view(client, c), t['id']), 409, 'creative_source_conflict')


@pytest.mark.parametrize('lock', ['archive', 'complete', 'brand'])
def test_locked_history_and_all_write_commands(client, production, database, lock):
    from app.models import Brand, BrandProject, now
    c = production
    t = task(client, c)
    ok(save(client, c))
    ok(submit(client, c))
    ok(review(client, c))
    row = ok(submit(client, c))
    with database.sessions() as db:
        p = db.get(BrandProject, UUID(row['project_id']))
        if lock == 'archive':
            p.status = 'archived'
        elif lock == 'complete':
            p.creator_completed_at = now()
        else:
            db.get(Brand, p.brand_id).archived = True
        db.commit()
    row = view(client, c)
    assert row['locked'] and not any(row[k] for k in ('can_edit', 'can_submit', 'can_link', 'can_review'))
    error(save(client, c), 409, 'project_locked')
    error(submit(client, c), 409, 'project_locked')
    error(review(client, c), 409, 'project_locked')
    error(link(client, c, row, t['id']), 409, 'project_locked')
    error(link(client, c, row, t['id'], remove=True), 409, 'project_locked')


def test_internal_and_foreign_scope(client, project_api, production, register):
    c = production
    auth(client, c['bt'])
    error(client.get(project_api[1] + '/creative'), 404, 'creative_not_found')
    error(client.get(c['base'] + '/projects/' + str(uuid4()) + '/creative'), 404, 'creative_not_found')
    register('foreign-creative@example.com')
    ws = ok(client.post('/api/v1/workspaces', json={'name': 'Foreign', 'kind': 'creator'}))
    path = '/api/v1/workspaces/' + ws['id'] + '/production/projects/' + c['p'].split('/')[-1] + '/creative'
    error(client.get(path), 404, 'creative_not_found')
    error(client.post(path + '/submit', json={'version': 0, 'project_version': 1, 'source_version': 1, 'request_id': str(uuid4())}), 404, 'creative_not_found')


def test_revision_cap_and_revalidate_shared_media_at_submit(client, production, database):
    from app.models import Cooperation, CreativePlan, CreativeRevision
    c = production
    row = ok(save(client, c))
    with database.sessions() as db:
        co = db.get(Cooperation, UUID(row['cooperation_id']))
        original = deepcopy(co.shared_media_snapshot)
        co.shared_media_snapshot = []
        db.commit()
    error(submit(client, c), 409, 'creative_reference_invalid')
    with database.sessions() as db:
        db.get(Cooperation, UUID(row['cooperation_id'])).shared_media_snapshot = original
        plan = db.scalar(select(CreativePlan))
        for i in range(50):
            db.add(CreativeRevision(plan_id=plan.id, sequence=i + 1, request_id=uuid4(), request_payload={},
                                   content=plan.draft, source_version=1, status='superseded'))
        db.commit()
    assert len(view(client, c)['revisions']) == 50
    error(submit(client, c), 409, 'creative_limit')


def test_migration_roundtrip_and_data_loss_refused(client, production, database):
    from sqlalchemy import inspect
    from _migration_head import run_revision
    with database.engine.begin() as conn:
        run_revision(conn, '0014_creative_planning', 'downgrade')
        assert 'creative_plans' not in inspect(conn).get_table_names()
        run_revision(conn, '0014_creative_planning', 'upgrade')
        assert {'creative_plans', 'creative_revisions'} <= set(inspect(conn).get_table_names())
    row = ok(save(client, production))
    with database.engine.begin() as conn:
        with pytest.raises(RuntimeError, match='Creative planning data exists'), conn.begin_nested():
            run_revision(conn, '0014_creative_planning', 'downgrade')
        from _migration_head import current_head
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()
    assert view(client, production) == row


@pytest.mark.parametrize(('side', 'downgrade'), [('creator', False), ('creator', True), ('brand', False), ('brand', True)])
def test_lock_order_and_membership_recheck_after_wait(client, production, database, register, side, downgrade):
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.models import Membership, Workspace
    c = production
    ok(save(client, c))
    ok(submit(client, c))
    wid = c['cw' if side == 'creator' else 'bw']
    token = c['ct' if side == 'creator' else 'bt']
    auth(client, token)
    user, current, _ = join(client, register, wid + '/catalog', token, 'admin', side + '-waiting@example.com')
    row = view(client, c, side == 'brand')
    path = c['p'] + '/creative/submit' if side == 'creator' else c['pp'] + '/creative/revisions/' + row['revisions'][0]['id'] + '/review'
    data = {**versions(row), **({'source_version': row['source_version'], 'request_id': str(uuid4())} if side == 'creator' else {'decision': 'confirmed', 'note': ''})}
    brand_id, creator_id = (UUID(c[k].split('/')[4]) for k in ('bw', 'cw'))
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        controller.scalar(select(Workspace).where(Workspace.id == brand_id).with_for_update())
        blocker = controller.scalar(text('SELECT pg_backend_pid()'))

        def write():
            with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
                auth(other, current)
                return other.post(path, json=data)

        future = pool.submit(write)
        try:
            blocked = False
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                with database.engine.connect() as observer:
                    blocked = observer.scalar(text('SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE :pid = ANY(pg_blocking_pids(pid)))'), {'pid': blocker})
                if blocked:
                    break
                time.sleep(0.02)
            assert blocked
            with database.sessions() as observer:
                assert observer.scalar(select(Workspace).where(Workspace.id == creator_id).with_for_update(nowait=True))
            member = controller.scalar(select(Membership).where(Membership.workspace_id == UUID(wid.split('/')[4]), Membership.user_id == UUID(user['id'])))
            if downgrade:
                member.role = 'viewer'
            else:
                controller.delete(member)
        finally:
            controller.commit()
        assert future.result(timeout=10).status_code == (403 if downgrade else 404)
    auth(client, token)
    assert view(client, c, side == 'brand') == row


def test_task_link_limit_includes_history_and_task_list_is_not_truncated(client, production, database):
    from app.models import BrandProject, CreativePlan, CreatorProductionTask
    c = production
    ok(save(client, c))
    ok(submit(client, c))
    ok(review(client, c))
    row = view(client, c)
    revision = row['revisions'][0]
    delivery = ok(client.get(c['p']))['deliverables'][0]['id']
    with database.sessions() as db:
        p = db.get(BrandProject, UUID(row['project_id']))
        ids = []
        for i in range(201):
            t = CreatorProductionTask(project_id=p.id, title=f'Task {i}', due_date=p.due_date, deliverable_id=UUID(delivery))
            db.add(t)
            db.flush()
            ids.append(str(t.id))
        plan = db.scalar(select(CreativePlan))
        plan.task_links = [{'revision_id': revision['id'], 'item_id': revision['content']['sections'][0]['id'], 'task_id': tid} for tid in ids[:200]]
        db.commit()
    row = view(client, c)
    assert len(row['tasks']) == 201 and len(row['task_links']) == 200
    error(link(client, c, row, ids[-1]), 409, 'creative_limit')
    row = ok(link(client, c, row, ids[0]))
    assert len(row['task_links']) == 200
    row = ok(link(client, c, row, ids[0], remove=True))
    assert len(ok(link(client, c, row, ids[-1]))['task_links']) == 200


def test_links_reject_actual_foreign_order_and_brand_task_ids(client, production, database):
    from app.models import BrandProject, BrandTask
    from test_brand import brief_data
    from test_cooperations import confirm, submitted
    c = production
    auth(client, c['bt'])
    brief = ok(client.post(c['base'] + '/briefs', json=brief_data({'id': c['brief']['brand_id']}, title='Another creative order')), 201)
    brief = ok(client.patch(c['base'] + '/briefs/' + brief['id'], json={'version': 1, 'status': 'ready'}))
    invitation = ok(client.post(c['bw'] + '/cooperations', json={**c['data'], 'brief_id': brief['id'], 'brief_version': brief['version'], 'shared_media_ids': []}), 201)
    other = {**c, 'brief': brief, 'row': invitation}
    confirmed = ok(confirm(client, other, submitted(client, other)))
    other['p'] = c['production'] + '/' + confirmed['project_id']
    auth(client, c['ct'])
    foreign_task = task(client, other)
    ok(save(client, c))
    ok(submit(client, c))
    ok(review(client, c))
    row = view(client, c)
    error(link(client, c, row, foreign_task['id'], version=999), 404, 'creative_not_found')
    foreign = ok(save(client, other, content(other, shots=[])))
    foreign = ok(submit(client, other))
    own_task = task(client, c)
    row = view(client, c)
    error(link(client, c, row, own_task['id'], revision_id=foreign['revisions'][0]['id']), 404, 'creative_not_found')
    assert all(t['id'] != foreign_task['id'] for t in row['tasks'])
    with database.sessions() as db:
        p = db.get(BrandProject, UUID(row['project_id']))
        mirror = BrandTask(workspace_id=p.workspace_id, brand_id=p.brand_id, project_id=p.id,
                           title='Formal brand mirror', due_date=p.due_date, deliverable_id=UUID(own_task['deliverable_id']))
        db.add(mirror)
        db.flush()
        mirror_id = str(mirror.id)
        db.commit()
    error(link(client, c, row, mirror_id), 404, 'creative_not_found')


@pytest.mark.parametrize('command', ['draft', 'submit', 'review', 'link', 'remove'])
def test_each_write_has_atomic_audit_and_project_version(client, production, database, command):
    c = production
    t = task(client, c)
    ok(save(client, c))
    ok(submit(client, c))
    if command in {'link', 'remove'}:
        ok(review(client, c))
    if command == 'remove':
        ok(link(client, c, view(client, c), t['id']))
    before = view(client, c)
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_creative_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_creative_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action LIKE 'creative.%') EXECUTE FUNCTION reject_creative_audit()"))
    response = (save(client, c) if command == 'draft' else submit(client, c) if command == 'submit' else
                review(client, c) if command == 'review' else link(client, c, before, t['id'], remove=command == 'remove'))
    error(response, 503, 'database_unavailable')
    assert view(client, c) == before


def test_committed_submit_lost_response_replays_without_second_revision(client, production, database, monkeypatch):
    from app.errors import ApiError
    from app.models import AuditEvent, CreativeRevision
    from app.services import creative_planning as service
    c = production
    ok(save(client, c))
    data = submit_data(client, c)
    finish = service.finish

    def lost(*args, **kwargs):
        finish(*args, **kwargs)
        raise ApiError(503, 'response_unavailable', 'Committed response unavailable')

    with monkeypatch.context() as fault:
        fault.setattr(service, 'finish', lost)
        error(submit(client, c, data), 503, 'response_unavailable')
    committed = view(client, c)
    ok(save(client, c, content(c, title='Later private edit')))
    current = view(client, c)
    assert ok(submit(client, c, data)) == current
    assert current['revisions'] == committed['revisions']
    with database.sessions() as db:
        revision = db.scalar(select(CreativeRevision))
        assert revision.request_payload == data
        assert len(list(db.scalars(select(AuditEvent).where(AuditEvent.action == 'creative.submit')))) == 1


def test_every_write_uses_existing_origin_guard_and_anonymous_reads_denied(client, production):
    c = production
    ok(save(client, c))
    row = ok(submit(client, c))
    for path in (c['p'] + '/creative/draft', c['p'] + '/creative/submit', c['p'] + '/creative/links',
                 c['p'] + '/creative/links/remove', c['pp'] + '/creative/revisions/' + row['revisions'][0]['id'] + '/review'):
        assert client.post(path, json={}, headers={'Origin': 'https://untrusted.invalid'}).status_code == 403
    client.cookies.clear()
    assert client.get(c['p'] + '/creative').status_code == 401
    assert client.get(c['pp'] + '/creative').status_code == 401


def test_snapshot_item_order_plain_text_and_all_versions_preserved(client, production, database):
    from app.models import CreativeRevision
    c = production
    value = content(c)
    value['sections'].append({'id': str(uuid4()), 'title': 'Close', 'copy': '<script>plain text</script>', 'voiceover': ''})
    row = ok(save(client, c, value))
    assert 'copy_text' not in str(row)
    row = ok(submit(client, c))
    original = row['revisions'][0]
    changed = deepcopy(value)
    changed['sections'].reverse()
    changed['shots'][0]['visual'] = 'New image direction'
    ok(save(client, c, changed))
    row = ok(submit(client, c))
    assert row['draft'] == changed
    assert row['revisions'][1]['content'] == value
    assert row['revisions'][1]['created_at'] == original['created_at']
    with database.sessions() as db:
        stored = db.get(CreativeRevision, UUID(original['id']))
        assert stored.content == value and stored.source_version == original['source_version']


def test_absent_plan_submit_and_strict_command_payloads(client, production):
    c = production
    error(submit(client, c), 409, 'creative_empty')
    data = submit_data(client, c)
    for field, value in [('version', -1), ('version', True), ('project_version', 0), ('source_version', 0),
                         ('request_id', 'bad-uuid'), ('extra', 'forbidden')]:
        error(submit(client, c, {**data, field: value}), 422, 'invalid_input')
    ok(save(client, c))
    ok(submit(client, c))
    error(review(client, c, note='x' * 2001), 422, 'invalid_input')
