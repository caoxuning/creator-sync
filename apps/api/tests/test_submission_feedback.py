from uuid import UUID, uuid4
from uuid import NAMESPACE_URL, uuid5
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import time

import pytest
from sqlalchemy import select, text

from test_brand import brand_api, project_api
from test_catalog import auth, catalog, error, join, ok
from test_cooperations import cooperation
from test_creator_production import production, task, picture, review
from test_detail_pages import page
from test_page_artifacts import prepared, send, bases


def feedback_bases(c, t):
    return tuple(base.removesuffix('/artifact') + '/feedback' for base in bases(c, t))


def counts(workspace):
    return {key: workspace[key] for key in ('task_version', 'project_version')}


def create_body(workspace, **changes):
    target = changes.get('target')
    if target is None:
        target = {'kind': 'block', 'block_id': workspace['blocks'][0]['id']}
    return {**counts(workspace), 'request_id': str(uuid4()), 'target': target, 'comment': 'Please revise', **changes}


def status_body(workspace, status, note=''):
    return {**counts(workspace), 'version': workspace['items'][0]['version'], 'status': status, 'note': note}


def test_formal_page_feedback_read_and_create_use_formal_counters_without_acceptance(client, page, database):
    from app.models import BrandTask, CreatorProductionTask
    c = page
    t = ok(send(client, c, prepared(client, c)))
    creator, brand = feedback_bases(c, t)
    before = ok(client.get(creator))
    assert set(before) == {'task_version', 'project_version', 'submission_id', 'submission_sequence',
                           'decision', 'can_write', 'side', 'images', 'blocks', 'items'}
    assert before['items'] == [] and before['side'] == 'creator' and before['can_write']
    assert before['decision'] == 'pending' and before['submission_sequence'] == 1
    assert [b['type'] for b in before['blocks']] == ['heading', 'text', 'image', 'parameters']
    assert all(set(b) == {'id', 'type', 'summary'} and len(b['summary']) <= 240 for b in before['blocks'])
    with database.sessions() as db:
        formal_before = db.get(BrandTask, UUID(t['brand_task_id']))
        assert before['task_version'] == formal_before.version
        private_version = db.get(CreatorProductionTask, UUID(c['tid'])).version
    auth(client, c['bt'])
    bw = ok(client.get(brand))
    assert counts(bw) == counts(before) and bw['side'] == 'brand'
    result = ok(client.post(brand, json=create_body(bw)))
    assert result['task_version'] == before['task_version'] + 1
    assert result['project_version'] == before['project_version'] + 1
    item = result['items'][0]
    assert set(item) == {'id', 'submission_id', 'target', 'comment', 'status', 'version', 'author_name',
                         'author_side', 'created_at', 'updated_at', 'events', 'can_address', 'can_resolve', 'can_reopen'}
    assert item['status'] == 'open' and item['events'] == [] and item['version'] == 1
    assert item['author_side'] == 'brand' and item['can_resolve'] and not item['can_address']
    assert not any(key in str(result) for key in ('storage_key', 'request_payload', 'published_media_id', 'source_snapshot'))
    auth(client, c['ct'])
    assert ok(client.get(c['p']))['deliverables'][0]['accepted_quantity'] == 0
    with database.sessions() as db:
        assert db.get(BrandTask, UUID(t['brand_task_id'])).status == 'submitted'
        private = db.get(CreatorProductionTask, UUID(c['tid']))
        assert private.status == 'submitted' and private.version == private_version


def test_feedback_empty_migration_roundtrip(database):
    from alembic import command
    from sqlalchemy import inspect
    from test_multi_cooperation import migration_config
    with database.engine.begin() as conn:
        assert 'submission_feedback' in inspect(conn).get_table_names()
        command.downgrade(migration_config(conn), '0016_page_artifacts')
        assert 'submission_feedback' not in inspect(conn).get_table_names()
        command.upgrade(migration_config(conn), 'head')
        from _migration_head import current_head
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()


@pytest.mark.parametrize('side', ['brand', 'creator'])
@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_all_eight_roles_read_but_only_nonviewers_create(client, page, register, side, role):
    c = page
    t = ok(send(client, c, prepared(client, c)))
    base = feedback_bases(c, t)[side == 'brand']
    wid, token = (c['bw'], c['bt']) if side == 'brand' else (c['cw'], c['ct'])
    if role != 'owner':
        token = join(client, register, wid + '/catalog', token, role, side + role + '-feedback@example.com')[1]
    auth(client, token)
    w = ok(client.get(base))
    assert w['can_write'] == (role != 'viewer') and w['side'] == side
    assert client.get(base + '/images/' + w['images'][0]['id']).status_code == 200
    response = client.post(base, json=create_body(w))
    if role == 'viewer':
        error(response, 403, 'forbidden')
    else:
        assert ok(response)['items'][0]['author_side'] == side


def test_status_policy_events_replay_and_versions(client, page):
    c = page
    t = ok(send(client, c, prepared(client, c)))
    creator, brand = feedback_bases(c, t)
    auth(client, c['bt'])
    body = create_body(ok(client.get(brand)))
    w = ok(client.post(brand, json=body))
    assert ok(client.post(brand, json=body)) == w
    error(client.post(brand, json={**body, 'comment': 'Different'}), 409, 'feedback_request_conflict')
    path = '/' + w['items'][0]['id'] + '/status'
    error(client.post(brand + path, json=status_body(w, 'addressed', 'Self')), 403, 'forbidden')
    error(client.post(brand + path, json=status_body(w, 'open')), 409, 'feedback_state_invalid')
    auth(client, c['ct'])
    w = ok(client.get(creator))
    assert w['items'][0]['can_address'] and not w['items'][0]['can_resolve']
    error(client.post(creator + path, json=status_body(w, 'resolved')), 403, 'forbidden')
    error(client.post(creator + path, json=status_body(w, 'addressed')), 422, 'invalid_input')
    stale = status_body(w, 'addressed', 'Corrected lighting')
    w = ok(client.post(creator + path, json=stale))
    assert w['items'][0]['status'] == 'addressed' and not w['items'][0]['can_address']
    assert len(w['items'][0]['events']) == 1
    event = w['items'][0]['events'][0]
    assert set(event) == {'id', 'actor_name', 'side', 'from_status', 'to_status', 'note', 'created_at'}
    assert event['side'] == 'creator' and event['from_status'] == 'open' and event['to_status'] == 'addressed'
    error(client.post(creator + path, json=stale), 409, 'feedback_version_conflict')
    auth(client, c['bt'])
    w = ok(client.get(brand))
    assert w['items'][0]['can_resolve'] and w['items'][0]['can_reopen']
    w = ok(client.post(brand + path, json=status_body(w, 'resolved', 'Checked')))
    assert not w['items'][0]['can_resolve'] and w['items'][0]['can_reopen']
    error(client.post(brand + path, json=status_body(w, 'resolved')), 409, 'feedback_state_invalid')
    w = ok(client.post(brand + path, json=status_body(w, 'open', 'Needs more work')))
    assert w['items'][0]['version'] == 4 and len(w['items'][0]['events']) == 3
    assert ok(client.post(brand, json=body)) == w
    auth(client, c['ct'])
    assert ok(client.get(c['p']))['deliverables'][0]['accepted_quantity'] == 0


def test_strict_targets_input_and_scope(client, page):
    c = page
    t = ok(send(client, c, prepared(client, c)))
    creator, brand = feedback_bases(c, t)
    w = ok(client.get(creator))
    body = create_body(w)
    image = {'kind': 'image', 'resource_id': str(uuid4()), 'x': 0, 'y': 0, 'width': 1, 'height': 1}
    for target in ({'kind': 'block'}, {**body['target'], 'x': 0},
                   {**image, 'width': 0}, {**image, 'height': -1}, {**image, 'x': -0.1},
                   {**image, 'y': 0.5}, {**image, 'width': 1.1}, {**image, 'x': True},
                   {**image, 'x': '0'}, {**image, 'height': None}, {'kind': 'video', 'time': 1}):
        error(client.post(creator, json={**body, 'target': target}), 422, 'invalid_input')
    for field, value in [('task_version', True), ('project_version', 0), ('comment', ''),
                         ('comment', '  '), ('comment', 'x' * 2001), ('comment', 'x\0'), ('decision', 'accepted')]:
        error(client.post(creator, json={**body, field: value}), 422, 'invalid_input')
    for value in ('NaN', 'Infinity', '-Infinity'):
        raw = __import__('json').dumps({**body, 'target': {**image, 'x': '__VALUE__'}}).replace('"__VALUE__"', value)
        error(client.post(creator, content=raw, headers={'Content-Type': 'application/json'}), 422, 'invalid_input')
    for field in ('task_version', 'project_version'):
        error(client.post(creator, json={**body, field: 999}), 409, 'feedback_version_conflict')
    error(client.post(creator, json={**body, 'target': image}), 404, 'feedback_not_found')
    error(client.post(creator, json={**body, 'target': {'kind': 'block', 'block_id': str(uuid4())}}), 404, 'feedback_not_found')
    for path in (creator.replace(w['submission_id'], str(uuid4())),
                 creator.replace('/tasks/' + c['tid'], '/tasks/' + str(uuid4())),
                 creator.replace('/projects/' + c['p'].split('/')[-1], '/projects/' + str(uuid4()))):
        error(client.get(path), 404, 'feedback_not_found')
    error(client.get(brand), 404, 'feedback_not_found')
    error(client.post(creator, json=body, headers={'Origin': 'https://wrong.invalid'}), 403, 'origin_forbidden')
    client.cookies.clear()
    error(client.get(creator), 401, 'unauthenticated')


def test_feedback_harmful_downgrade_and_audit_rollback(client, page, database):
    from _migration_head import run_revision
    c = page
    t = ok(send(client, c, prepared(client, c)))
    creator = feedback_bases(c, t)[0]
    before = ok(client.get(creator))
    body = create_body(before)
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_feedback_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_feedback_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action LIKE 'submission.feedback.%') EXECUTE FUNCTION reject_feedback_audit()"))
    error(client.post(creator, json=body), 503, 'database_unavailable')
    assert ok(client.get(creator)) == before
    with database.engine.begin() as conn:
        assert conn.scalar(text('SELECT count(*) FROM submission_feedback')) == 0
        conn.execute(text('DROP TRIGGER reject_feedback_audit ON audit_events'))
    after = ok(client.post(creator, json=body))
    with database.engine.begin() as conn:
        assert conn.scalar(text("SELECT count(*) FROM audit_events WHERE action = 'submission.feedback.create'")) == 1
        tables = __import__('sqlalchemy').inspect(conn).get_table_names()
        with pytest.raises(RuntimeError, match='Submission feedback data exists'), conn.begin_nested():
            run_revision(conn, '0017_submission_feedback', 'downgrade')
        from _migration_head import current_head
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()
        assert __import__('sqlalchemy').inspect(conn).get_table_names() == tables
    assert ok(client.get(creator)) == after


@pytest.mark.parametrize('same_request', [True, False])
def test_concurrent_creation_is_serial_and_idempotent(client, page, database, same_request):
    from fastapi.testclient import TestClient
    from app.main import create_app
    c = page
    t = ok(send(client, c, prepared(client, c)))
    base = feedback_bases(c, t)[0]
    body = create_body(ok(client.get(base)))
    barrier = Barrier(2)
    def write(index):
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, c['ct'])
            barrier.wait(timeout=10)
            return other.post(base, json={**body, 'request_id': body['request_id'] if same_request or index == 0 else str(uuid4())})
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(write, range(2)))
    assert sorted(r.status_code for r in responses) == ([200, 200] if same_request else [200, 409])
    if same_request:
        assert responses[0].json() == responses[1].json()
    w = ok(client.get(base))
    assert len(w['items']) == 1 and w['project_version'] == body['project_version'] + 1
    with database.engine.connect() as conn:
        assert conn.scalar(text("SELECT count(*) FROM audit_events WHERE action = 'submission.feedback.create'")) == 1


@pytest.mark.parametrize('side', ['brand', 'creator'])
@pytest.mark.parametrize('mutation', ['demote', 'remove'])
def test_membership_is_rechecked_after_brand_lock_before_feedback_write(client, page, register, database, side, mutation):
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.models import Membership, Workspace
    c = page
    t = ok(send(client, c, prepared(client, c)))
    base = feedback_bases(c, t)[side == 'brand']
    wid, token = (c['bw'], c['bt']) if side == 'brand' else (c['cw'], c['ct'])
    user, current, membership = join(client, register, wid + '/catalog', token, 'member', side + mutation + '-feedback@example.com')
    before = ok(client.get(base))
    body = create_body(before)
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        controller.scalar(select(Workspace).where(Workspace.id == UUID(c['bw'].split('/')[-1])).with_for_update())
        blocker = controller.scalar(text('SELECT pg_backend_pid()'))
        def write():
            with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
                auth(other, current)
                return other.post(base, json=body)
        future = pool.submit(write)
        try:
            waiting = wait_for_blocker(database, blocker)
            assert waiting, 'Write must really wait for the brand workspace lock'
            with database.sessions() as observer:
                assert observer.scalar(select(Workspace).where(Workspace.id == UUID(c['cw'].split('/')[-1])).with_for_update(nowait=True))
            row = controller.get(Membership, UUID(membership['id']))
            if mutation == 'remove':
                controller.delete(row)
            else:
                row.role = 'viewer'
        finally:
            controller.commit()
        error(future.result(timeout=10), 404 if mutation == 'remove' else 403,
              'feedback_not_found' if mutation == 'remove' else 'forbidden')
    auth(client, token)
    assert counts(ok(client.get(base))) == counts(before)
    assert ok(client.get(base))['items'] == []


def wait_for_blocker(database, blocker):
    deadline = time.monotonic() + 6
    while time.monotonic() < deadline:
        with database.engine.connect() as observer:
            if observer.scalar(text('SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE :pid = ANY(pg_blocking_pids(pid)))'), {'pid': blocker}):
                return True
        time.sleep(.02)
    return False


def test_submission_500_and_event_50_limits_preserve_history_and_replay(client, page, database):
    from app.models import SubmissionFeedback
    c = page
    t = ok(send(client, c, prepared(client, c)))
    creator, brand = feedback_bases(c, t)
    body = create_body(ok(client.get(creator)))
    first = ok(client.post(creator, json=body))
    fid = first['items'][0]['id']
    with database.sessions() as db:
        original = db.get(SubmissionFeedback, UUID(fid))
        for index in range(499):
            db.add(SubmissionFeedback(project_id=original.project_id, task_id=original.task_id,
                submission_id=original.submission_id, author_workspace_id=original.author_workspace_id,
                author_id=original.author_id, author_name=original.author_name, author_side='creator',
                target=original.target, comment='Additional ' + str(index), request_id=uuid4(), request_payload={}))
        db.commit()
    w = ok(client.get(creator))
    assert len(w['items']) == 500
    error(client.post(creator, json=create_body(w)), 409, 'feedback_limit')
    assert ok(client.post(creator, json=body)) == w
    # Exercise all 50 actual state events rather than manufacturing event JSON.
    for index in range(50):
        if index % 2 == 0:
            auth(client, c['bt'])
            base, status, note = brand, 'addressed', 'Updated'
        else:
            auth(client, c['ct'])
            base, status, note = creator, 'open', ''
        w = ok(client.get(base))
        w = ok(client.post(base + '/' + fid + '/status', json=status_body(w, status, note)))
    auth(client, c['bt'])
    w = ok(client.get(brand))
    assert len(w['items'][0]['events']) == 50
    assert w['items'][0]['version'] == 51
    error(client.post(brand + '/' + fid + '/status', json=status_body(w, 'addressed', 'Again')), 409, 'feedback_limit')
    assert ok(client.get(brand)) == w


@pytest.mark.parametrize('artifact', [False, True])
def test_actual_formal_images_scoped_uuid_and_no_private_source_grants(client, page, database, artifact):
    from app.models import BrandDeliverable, BrandSubmissionMedia, CreatorProductionUpload, Cooperation, Media
    from app.services.catalog_media import path_for
    from test_creator_production import save as image_save, send as image_send
    c = page
    if artifact:
        t = ok(send(client, c, prepared(client, c)))
    else:
        with database.sessions() as db:
            delivery = db.scalar(select(BrandDeliverable))
            delivery.content_type = 'image'
            delivery.required_quantity = 2
            db.commit()
        private = ok(picture(client, c), 201)
        t = ok(image_send(client, c, ok(image_save(client, c, ok(client.get(c['p']))['tasks'][0], [private]))))
        p = ok(client.get(c['p']))
        assert p['deliverables'][0]['required_quantity'] == 2
        assert p['deliverables'][0]['accepted_quantity'] == 0 and t['submissions'][0]['declared_quantity'] == 1
    creator, brand = feedback_bases(c, t)
    w = ok(client.get(creator))
    assert len(w['images']) == 1
    image = w['images'][0]
    assert set(image) == {'id', 'name', 'mime_type', 'width', 'height'}
    with database.sessions() as db:
        formal_link = db.scalar(select(BrandSubmissionMedia).where(BrandSubmissionMedia.submission_id == UUID(w['submission_id'])))
        published = db.get(Media, formal_link.media_id)
        assert image['id'] == str(uuid5(NAMESPACE_URL, f"urn:bcp:submission-resource:{w['submission_id']}:{formal_link.media_id}"))
        expected = path_for(client.app.state.settings.catalog_storage_dir, published.storage_key).read_bytes()
        raw_id = str(formal_link.media_id)
        if not artifact:
            upload = db.get(CreatorProductionUpload, UUID(private['id']))
            path_for(client.app.state.settings.catalog_storage_dir, upload.storage_key).unlink()
        db.get(Cooperation, UUID(c['row']['id'])).shared_media_snapshot = []
        db.commit()
    for token, base in [(c['ct'], creator), (c['bt'], brand)]:
        auth(client, token)
        response = client.get(base + '/images/' + image['id'])
        assert response.status_code == 200 and response.content == expected
        assert 'no-store' in response.headers['cache-control']
        assert response.headers['x-content-type-options'] == 'nosniff'
        error(client.get(base + '/images/' + raw_id), 404, 'feedback_not_found')
        error(client.get(base + '/images/' + c['images'][0]['id']), 404, 'feedback_not_found')
        if not artifact:
            error(client.get(base + '/images/' + private['id']), 404, 'feedback_not_found')
    auth(client, c['ct'])
    assert client.get(c['bw'] + '/catalog/media/' + raw_id + '/content').status_code == 404
    assert client.get(c['pp'] + '/sources').status_code == 404
    body = create_body(w, target={'kind': 'image', 'resource_id': image['id'], 'x': 0.1, 'y': 0.2, 'width': 0.9, 'height': 0.8})
    result = ok(client.post(creator, json=body))
    assert result['items'][0]['target'] == body['target']
    # A formal copy must never fall back to a private upload or live shared source.
    with database.sessions() as db:
        if not artifact:
            upload = db.get(CreatorProductionUpload, UUID(private['id']))
            path_for(client.app.state.settings.catalog_storage_dir, upload.storage_key).write_bytes(expected)
        published = db.get(Media, UUID(raw_id))
        path_for(client.app.state.settings.catalog_storage_dir, published.storage_key).unlink()
    error(client.get(creator + '/images/' + image['id']), 503, 'storage_unavailable')


def test_new_formal_version_locks_old_feedback_and_rekeys_same_picture(client, production, database):
    from test_creator_production import save as image_save, send as image_send
    c = production
    image = ok(picture(client, c), 201)
    t = ok(image_send(client, c, ok(image_save(client, c, task(client, c), [image]))))
    c['tid'] = t['id']
    creator, brand = feedback_bases(c, t)
    w = ok(client.get(creator))
    rid = w['images'][0]['id']
    target = {'kind': 'image', 'resource_id': rid, 'x': 0, 'y': 0, 'width': 1, 'height': 1}
    body = create_body(w, target=target)
    w = ok(client.post(creator, json=body))
    ok(review(client, c, t, 'changes_requested', 'Revise'))
    returned = ok(client.get(creator))
    assert returned['can_write'] and returned['decision'] == 'changes_requested'
    returned = ok(client.post(creator + '/' + w['items'][0]['id'] + '/status', json=status_body(returned, 'resolved')))
    t = ok(client.get(c['p']))['tasks'][0]
    t = ok(image_send(client, c, ok(image_save(client, c, t, [image]))))
    latest = feedback_bases(c, t)[0]
    new = ok(client.get(latest))
    old = ok(client.get(creator))
    assert not old['can_write'] and len(old['items']) == 1
    assert not any(old['items'][0][key] for key in ('can_address', 'can_resolve', 'can_reopen'))
    assert new['can_write'] and new['items'] == [] and new['submission_sequence'] == 2
    assert new['images'][0]['id'] != rid
    assert client.get(creator + '/images/' + rid).status_code == 200
    error(client.get(latest + '/images/' + rid), 404, 'feedback_not_found')
    error(client.get(creator + '/images/' + new['images'][0]['id']), 404, 'feedback_not_found')
    error(client.post(latest, json=create_body(new, target=target)), 404, 'feedback_not_found')
    error(client.post(creator, json=create_body(old, target=target)), 409, 'feedback_locked')
    error(client.post(creator + '/' + old['items'][0]['id'] + '/status', json=status_body(old, 'open')), 409, 'feedback_locked')
    assert ok(client.post(creator, json=body)) == old
    assert ok(client.get(c['p']))['deliverables'][0]['accepted_quantity'] == 0


def test_internal_brand_record_has_feedback_without_invented_creator_party(client, project_api, database):
    from test_brand import task_create
    from test_catalog_media import upload
    _, pp, _, _, _, _, _, cb, brand = project_api
    t = task_create(client, pp)
    image = ok(upload(client, cb, brand), 201)
    formal = ok(client.post(pp + '/tasks/' + t['id'] + '/submissions', json={
        'version': t['version'], 'media_ids': [image['id']], 'declared_quantity': 1}), 201)
    base = pp + '/tasks/' + t['id'] + '/submissions/' + formal['id'] + '/feedback'
    w = ok(client.get(base))
    assert w['side'] == 'brand' and w['blocks'] == [] and len(w['images']) == 1
    target = {'kind': 'image', 'resource_id': w['images'][0]['id'], 'x': 0, 'y': 0, 'width': 1, 'height': 1}
    w = ok(client.post(base, json=create_body(w, target=target)))
    assert w['items'][0]['can_resolve'] and not w['items'][0]['can_address']
    error(client.get(base.replace('/brand/', '/production/')), 404, 'feedback_not_found')


@pytest.mark.parametrize('side', ['brand', 'creator'])
@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_eight_roles_opposite_address_and_origin_resolve_are_side_not_author_rights(client, page, register, side, role):
    c = page
    t = ok(send(client, c, prepared(client, c)))
    creator, brand = feedback_bases(c, t)
    base, other_base = (brand, creator) if side == 'brand' else (creator, brand)
    wid, token, other_token = (c['bw'], c['bt'], c['ct']) if side == 'brand' else (c['cw'], c['ct'], c['bt'])
    current = token if role == 'owner' else join(client, register, wid + '/catalog', token, role, side + role + '-status@example.com')[1]
    auth(client, other_token)
    w = ok(client.post(other_base, json=create_body(ok(client.get(other_base)))))
    path = '/' + w['items'][0]['id'] + '/status'
    auth(client, current)
    w = ok(client.get(base))
    assert w['items'][0]['can_address'] == (role != 'viewer')
    response = client.post(base + path, json=status_body(w, 'addressed', 'Updated'))
    if role == 'viewer':
        error(response, 403, 'forbidden')
    else:
        assert ok(response)['items'][0]['status'] == 'addressed'
    # A different member on the proposing side can resolve/reopen; not author-only.
    auth(client, token)
    own = ok(client.post(base, json=create_body(ok(client.get(base)))))
    fid = own['items'][-1]['id']
    auth(client, current)
    w = ok(client.get(base))
    item = next(i for i in w['items'] if i['id'] == fid)
    assert item['can_resolve'] == (role != 'viewer') and not item['can_reopen']
    data = {**counts(w), 'version': item['version'], 'status': 'resolved', 'note': ''}
    response = client.post(base + '/' + fid + '/status', json=data)
    if role == 'viewer':
        error(response, 403, 'forbidden')
    else:
        result = ok(response)
        item = next(i for i in result['items'] if i['id'] == fid)
        assert item['can_reopen'] and not item['can_resolve']


def test_review_and_feedback_race_never_silently_overwrite_old_confirmation(client, page, database):
    from fastapi.testclient import TestClient
    from app.main import create_app
    c = page
    t = ok(send(client, c, prepared(client, c)))
    creator, brand = feedback_bases(c, t)
    w = ok(client.get(creator))
    body = create_body(w)
    barrier = Barrier(2)
    def write(index):
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, c['ct'] if index == 0 else c['bt'])
            barrier.wait(timeout=10)
            if index == 0:
                return other.post(creator, json=body)
            return other.post(brand.removesuffix('/feedback') + '/review', json={
                'version': w['task_version'], 'decision': 'accepted', 'comment': ''})
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(write, range(2)))
    assert sorted(r.status_code for r in responses) == [200, 409]
    result = ok(client.get(creator))
    if responses[0].status_code == 200:
        error(responses[1], 409, 'version_conflict')
        assert len(result['items']) == 1 and result['decision'] == 'pending'
        assert ok(client.get(c['p']))['deliverables'][0]['accepted_quantity'] == 0
    else:
        error(responses[0], 409, 'feedback_locked')
        assert result['items'] == [] and result['decision'] == 'accepted' and not result['can_write']


def test_status_audit_failure_rolls_back_events_and_both_versions(client, page, database):
    c = page
    t = ok(send(client, c, prepared(client, c)))
    creator, brand = feedback_bases(c, t)
    w = ok(client.post(creator, json=create_body(ok(client.get(creator)))))
    auth(client, c['bt'])
    before = ok(client.get(brand))
    path = brand + '/' + w['items'][0]['id'] + '/status'
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_feedback_status_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_feedback_status_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = 'submission.feedback.status') EXECUTE FUNCTION reject_feedback_status_audit()"))
    error(client.post(path, json=status_body(before, 'addressed', 'Updated')), 503, 'database_unavailable')
    assert ok(client.get(brand)) == before
    with database.engine.connect() as conn:
        assert conn.scalar(text("SELECT count(*) FROM audit_events WHERE action = 'submission.feedback.status'")) == 0


def test_queued_new_formal_submission_makes_waiting_status_stale(client, production, database):
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.models import Workspace
    from test_creator_production import save as image_save, send as image_send
    c = production
    t = task(client, c)
    image = ok(picture(client, c), 201)
    t = ok(image_send(client, c, ok(image_save(client, c, t, [image]))))
    c['tid'] = t['id']
    creator, brand = feedback_bases(c, t)
    auth(client, c['bt'])
    w = ok(client.get(brand))
    target = {'kind': 'image', 'resource_id': w['images'][0]['id'], 'x': 0, 'y': 0, 'width': 1, 'height': 1}
    w = ok(client.post(brand, json=create_body(w, target=target)))
    ok(review(client, c, t, 'changes_requested', 'Revise'))
    t = ok(image_save(client, c, ok(client.get(c['p']))['tasks'][0], [image]))
    before = ok(client.get(creator))
    def write(new_formal):
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, c['ct'])
            if new_formal:
                return image_send(other, c, t)
            return other.post(creator + '/' + w['items'][0]['id'] + '/status', json=status_body(before, 'addressed', 'Updated'))
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=2) as pool:
        controller.scalar(select(Workspace).where(Workspace.id == UUID(c['bw'].split('/')[-1])).with_for_update())
        blocker = controller.scalar(text('SELECT pg_backend_pid()'))
        submit = pool.submit(write, True)
        try:
            assert wait_for_blocker(database, blocker)
            status = pool.submit(write, False)
            deadline = time.monotonic() + 6
            queued = False
            while time.monotonic() < deadline:
                with database.engine.connect() as observer:
                    queued = observer.scalar(text('''WITH RECURSIVE waits AS (
                        SELECT pid, pg_blocking_pids(pid) AS blockers FROM pg_stat_activity
                    ), chain AS (
                        SELECT pid FROM waits WHERE :pid = ANY(blockers)
                        UNION SELECT waits.pid FROM waits JOIN chain ON chain.pid = ANY(waits.blockers)
                    ) SELECT count(*) >= 2 FROM chain'''), {'pid': blocker})
                if queued:
                    break
                time.sleep(.02)
            assert queued
        finally:
            controller.commit()
        t = ok(submit.result(timeout=10))
        error(status.result(timeout=10), 409, 'feedback_locked')
    old = ok(client.get(creator))
    assert not old['can_write'] and old['items'][0]['events'] == []
    assert ok(client.get(feedback_bases(c, t)[0]))['items'] == []


def test_event_keeps_actor_identity_in_storage_not_public_dto(client, page, database):
    from app.models import SubmissionFeedback
    c = page
    t = ok(send(client, c, prepared(client, c)))
    creator, brand = feedback_bases(c, t)
    auth(client, c['bt'])
    w = ok(client.post(brand, json=create_body(ok(client.get(brand)))))
    auth(client, c['ct'])
    w = ok(client.get(creator))
    w = ok(client.post(creator + '/' + w['items'][0]['id'] + '/status', json=status_body(w, 'addressed', 'Updated')))
    assert 'actor_id' not in w['items'][0]['events'][0]
    with database.sessions() as db:
        event = db.get(SubmissionFeedback, UUID(w['items'][0]['id'])).events[0]
        assert event['actor_id'] == c['creator']['id']


@pytest.mark.parametrize('state', ['accepted', 'archived', 'completed', 'cancelled', 'brand_archived'])
def test_locked_feedback_reads_and_authorized_replay_but_no_new_writes(client, page, database, state):
    from app.models import Brand, BrandProject, BrandTask, now
    c = page
    t = ok(send(client, c, prepared(client, c)))
    creator, brand = feedback_bases(c, t)
    body = create_body(ok(client.get(creator)))
    w = ok(client.post(creator, json=body))
    if state == 'accepted':
        ok(review(client, c, t, 'accepted'))
    else:
        with database.sessions() as db:
            project = db.get(BrandProject, UUID(c['p'].split('/')[-1]))
            if state == 'archived':
                project.status = 'archived'
            elif state == 'completed':
                project.creator_completed_at = now()
            elif state == 'cancelled':
                db.get(BrandTask, UUID(t['brand_task_id'])).status = 'cancelled'
            else:
                db.get(Brand, project.brand_id).archived = True
            db.commit()
    for token, base in ((c['ct'], creator), (c['bt'], brand)):
        auth(client, token)
        locked = ok(client.get(base))
        assert not locked['can_write'] and len(locked['items']) == 1
        assert all(not locked['items'][0][key] for key in ('can_address', 'can_resolve', 'can_reopen'))
        error(client.post(base, json=create_body(locked)), 409, 'feedback_locked')
        error(client.post(base + '/' + locked['items'][0]['id'] + '/status', json=status_body(locked, 'resolved')), 409, 'feedback_locked')
    auth(client, c['ct'])
    assert ok(client.post(creator, json=body)) == ok(client.get(creator))


def test_source_version_not_feedback_gate_but_project_counter_invalidates_old_page_save(client, page, database):
    from app.models import BrandProject
    from test_detail_pages import command, content
    c = page
    t = ok(send(client, c, prepared(client, c)))
    ok(review(client, c, t, 'changes_requested', 'Revise'))
    creator = feedback_bases(c, t)[0]
    old = command(client, c)
    with database.sessions() as db:
        db.get(BrandProject, UUID(c['p'].split('/')[-1])).source_version += 1
        db.commit()
    w = ok(client.get(creator))
    assert w['can_write'], 'Feedback on latest returned version does not pretend to acknowledge new sources'
    ok(client.post(creator, json=create_body(w)))
    error(client.post(c['page'] + '/draft', json={**old, 'content': content(c)}), 409, 'page_version_conflict')


def test_0017_revision_body_roundtrip_preserves_every_existing_row_and_only_adds_one_table(client, page, database):
    from _migration_head import run_revision
    from sqlalchemy import inspect
    c = page
    ok(send(client, c, prepared(client, c)))
    with database.engine.begin() as conn:
        tables = set(inspect(conn).get_table_names()) - {'submission_feedback', 'alembic_version'}
        def snapshot():
            return {name: sorted((dict(row) for row in conn.execute(text(f'SELECT * FROM "{name}"')).mappings()), key=repr)
                    for name in tables}
        before = snapshot()
        run_revision(conn, '0017_submission_feedback', 'downgrade')
        assert set(inspect(conn).get_table_names()) == tables | {'alembic_version'}
        assert snapshot() == before
        run_revision(conn, '0017_submission_feedback', 'upgrade')
        assert set(inspect(conn).get_table_names()) == tables | {'submission_feedback', 'alembic_version'}
        assert snapshot() == before


def test_database_rejects_invalid_feedback_target_history_and_state(client, page, database):
    from sqlalchemy.exc import IntegrityError
    from app.models import BrandSubmission, SubmissionFeedback
    c = page
    t = ok(send(client, c, prepared(client, c)))
    with database.sessions() as db:
        formal = db.get(BrandSubmission, UUID(t['submissions'][0]['id']))
        valid = dict(project_id=formal.project_id, task_id=formal.task_id, submission_id=formal.id,
            author_workspace_id=UUID(c['cw'].split('/')[-1]), author_id=UUID(c['creator']['id']),
            author_name='Creator', author_side='creator', target={'kind': 'block', 'block_id': str(uuid4())},
            comment='Valid', request_id=uuid4(), request_payload={})
        image = {'kind': 'image', 'resource_id': str(uuid4()), 'x': 0, 'y': 0, 'width': 1, 'height': 1}
        for change in ({'target': {}}, {'target': {'kind': 'block', 'block_id': None}},
                       {'target': {**image, 'x': True}}, {'target': {**image, 'x': 'NaN'}},
                       {'target': {**image, 'height': 0}}, {'target': {**image, 'x': 0.1}},
                       {'target': {**image, 'extra': 1}}, {'events': [{}] * 51},
                       {'comment': ' '}, {'comment': 'x' * 2001}, {'status': 'accepted'}, {'version': 0}):
            with pytest.raises(IntegrityError), db.begin_nested():
                db.add(SubmissionFeedback(**{**valid, **change, 'request_id': uuid4()}))
                db.flush()


def test_malformed_frozen_manifest_is_a_domain_error_not_internal_error(client, page, database):
    from app.models import PageArtifact
    c = page
    t = ok(send(client, c, prepared(client, c)))
    base = feedback_bases(c, t)[0]
    w = ok(client.get(base))
    with database.sessions() as db:
        artifact = db.get(PageArtifact, UUID(t['submissions'][0]['artifact']['id']))
        broken = dict(artifact.manifest[0])
        del broken['kind']
        artifact.manifest = [broken]
        db.commit()
    error(client.get(base + '/images/' + w['images'][0]['id']), 409, 'page_reference_invalid')


def test_targets_feedback_and_real_formal_ids_do_not_cross_tasks_or_orders(client, page, database):
    from test_brand import brief_data
    from test_cooperations import confirm, submitted
    from test_creator_production import save as image_save, send as image_send
    c = page
    first = ok(send(client, c, prepared(client, c)))
    first_base = feedback_bases(c, first)[0]
    first_w = ok(client.get(first_base))
    first_w = ok(client.post(first_base, json=create_body(first_w)))
    same = dict(c)
    second = task(client, c)
    same.update(tid=second['id'], page=c['p'] + '/tasks/' + second['id'] + '/page')
    second = ok(send(client, same, prepared(client, same)))
    same_base = feedback_bases(same, second)[0]
    same_w = ok(client.get(same_base))
    assert first_w['images'][0]['id'] != same_w['images'][0]['id']
    error(client.post(same_base, json=create_body(same_w, target=first_w['items'][0]['target'])), 404, 'feedback_not_found')
    error(client.post(same_base + '/' + first_w['items'][0]['id'] + '/status', json={
        **counts(same_w), 'version': 1, 'status': 'resolved', 'note': ''}), 404, 'feedback_not_found')
    error(client.get(same_base.replace(second['submissions'][0]['id'], first['submissions'][0]['id'])), 404, 'feedback_not_found')
    # A separate, genuinely confirmed order, not a random UUID or a fake database row.
    auth(client, c['bt'])
    brand = ok(client.get(c['cb'] + '/brands'))['items'][0]
    brief = ok(client.post(c['base'] + '/briefs', json=brief_data(brand)), 201)
    bp = c['base'] + '/briefs/' + brief['id']
    brief = ok(client.patch(bp, json={'version': brief['version'], 'status': 'ready'}))
    data = {**c['data'], 'brief_id': brief['id'], 'brief_version': brief['version'], 'shared_media_ids': []}
    row = ok(client.post(c['bw'] + '/cooperations', json=data), 201)
    other = dict(c, brief=brief, bp=bp, row=row, data=data)
    confirmed = ok(confirm(client, other, submitted(client, other)))
    other.update(p=c['production'] + '/' + confirmed['project_id'], pp=c['base'] + '/projects/' + confirmed['project_id'])
    auth(client, c['ct'])
    third = task(client, other)
    private = ok(picture(client, other), 201)
    third = ok(image_send(client, other, ok(image_save(client, other, third, [private]))))
    other['tid'] = third['id']
    other_base = feedback_bases(other, third)[0]
    w = ok(client.get(other_base))
    target = {'kind': 'image', 'resource_id': first_w['images'][0]['id'], 'x': 0, 'y': 0, 'width': 1, 'height': 1}
    error(client.post(other_base, json=create_body(w, target=target)), 404, 'feedback_not_found')
    error(client.get(other_base + '/images/' + target['resource_id']), 404, 'feedback_not_found')
    error(client.get(other_base.replace(third['submissions'][0]['id'], first['submissions'][0]['id'])), 404, 'feedback_not_found')
    assert ok(client.get(other_base))['items'] == []


def test_lost_commit_reply_replays_original_uuid_without_extra_count_or_audit(client, page, database, monkeypatch):
    from psycopg import OperationalError
    c = page
    t = ok(send(client, c, prepared(client, c)))
    creator = feedback_bases(c, t)[0]
    before = ok(client.get(creator))
    body = create_body(before)
    commit = database.engine.dialect.do_commit
    lost = []
    def committed_but_reply_lost(connection):
        commit(connection)
        if not lost:
            lost.append(True)
            raise OperationalError('Injected COMMIT reply loss')
    with monkeypatch.context() as fault:
        fault.setattr(database.engine.dialect, 'do_commit', committed_but_reply_lost)
        error(client.post(creator, json=body), 503, 'database_unavailable')
    result = ok(client.post(creator, json=body))
    assert result['task_version'] == before['task_version'] + 1
    assert result['project_version'] == before['project_version'] + 1
    assert len(result['items']) == 1 and result['items'][0]['events'] == []
    assert ok(client.post(creator, json=body)) == result
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM submission_feedback')) == 1
        assert conn.scalar(text("SELECT count(*) FROM audit_events WHERE action = 'submission.feedback.create'")) == 1


def test_page_feedback_image_names_do_not_disclose_private_upload_reference_ids(client, page):
    c = page
    private = ok(picture(client, c), 201)
    value = {'title': 'Uploaded picture', 'blocks': [{'id': str(uuid4()), 'type': 'image',
        'kind': 'upload', 'media_id': private['id'], 'alt': 'Picture', 'caption': ''}]}
    t = ok(send(client, c, prepared(client, c, value)))
    creator, brand = feedback_bases(c, t)
    for token, base in ((c['ct'], creator), (c['bt'], brand)):
        auth(client, token)
        w = ok(client.get(base))
        assert private['id'] not in __import__('json').dumps(w)
        assert client.get(base + '/images/' + w['images'][0]['id']).status_code == 200


@pytest.mark.parametrize('mutation', ['demote', 'remove'])
def test_committed_request_replay_cannot_bypass_current_membership(client, page, register, mutation):
    c = page
    t = ok(send(client, c, prepared(client, c)))
    base = feedback_bases(c, t)[0]
    _, token, membership = join(client, register, c['cw'] + '/catalog', c['ct'], 'member', 'replay-' + mutation + '@example.com')
    auth(client, token)
    body = create_body(ok(client.get(base)))
    committed = ok(client.post(base, json=body))
    auth(client, c['ct'])
    member_path = c['cw'] + '/members/' + membership['id']
    if mutation == 'demote':
        ok(client.patch(member_path, json={'role': 'viewer'}))
    else:
        ok(client.delete(member_path))
    auth(client, token)
    error(client.post(base, json=body), 403 if mutation == 'demote' else 404,
          'forbidden' if mutation == 'demote' else 'feedback_not_found')
    auth(client, c['ct'])
    current = ok(client.get(base))
    assert counts(current) == counts(committed) and len(current['items']) == 1
