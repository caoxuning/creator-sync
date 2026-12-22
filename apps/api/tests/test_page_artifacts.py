from uuid import UUID, uuid4
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier, Event
from io import BytesIO
import hashlib
import json
import zipfile
import time
from pathlib import Path

import pytest
from sqlalchemy import select, text, func

from test_brand import brand_api
from test_catalog import auth, catalog, error, join, ok
from test_cooperations import cooperation
from test_creator_production import production, task, picture, review
from test_detail_pages import page, content, view, command, save, snapshot


def prepared(client, c, value=None):
    ok(save(client, c, value))
    return ok(snapshot(client, c))['versions'][0]['id']


def send(client, c, vid, data=None):
    return client.post(c['page'] + '/versions/' + vid + '/submit', json=data or {
        **command(client, c), 'request_id': str(uuid4()), 'note': 'Formal page',
    })


def bases(c, t):
    sid = t['submissions'][-1]['id']
    return (c['p'] + '/tasks/' + c['tid'] + '/submissions/' + sid + '/artifact',
            c['pp'] + '/tasks/' + t['brand_task_id'] + '/submissions/' + sid + '/artifact')


def test_formal_page_freezes_typed_artifact_and_counts_one_only_on_acceptance(client, page):
    c = page
    vid = prepared(client, c)
    before = command(client, c)
    t = ok(send(client, c, vid))
    assert t['status'] == 'submitted'
    formal = t['submissions'][0]
    a = formal['artifact']
    assert formal['media'] == [] and formal['declared_quantity'] == 1
    assert set(a) == {'id', 'kind', 'title', 'version_id', 'version_sequence', 'source_version',
                      'content', 'manifest', 'content_sha256', 'created_at'}
    assert a['kind'] == 'detail_page' and a['version_id'] == vid and a['version_sequence'] == 1
    assert len(a['content_sha256']) == 64 and a['title'] == a['content']['title']
    assert len(a['manifest']) == 1
    assert set(a['manifest'][0]) == {'kind', 'id', 'name', 'mime_type', 'size', 'sha256'}
    after = command(client, c)
    assert all(after[k] == before[k] + 1 for k in ('version', 'task_version', 'project_version'))
    assert ok(client.get(c['p']))['deliverables'][0]['accepted_quantity'] == 0
    result = ok(review(client, c, t, 'accepted'))
    assert result['artifact'] == a
    assert ok(client.get(c['p']))['deliverables'][0]['accepted_quantity'] == 1


@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_submit_capability_and_manager_authority(client, page, register, role):
    c = page
    vid = prepared(client, c)
    token = c['ct'] if role == 'owner' else join(client, register, c['cw'] + '/catalog', c['ct'], role, role + '-artifact@example.com')[1]
    auth(client, token)
    assert view(client, c)['can_submit'] == (role in {'owner', 'admin'})
    response = send(client, c, vid)
    assert response.status_code == (200 if role in {'owner', 'admin'} else 403)


def test_versions_source_assignee_cross_task_and_strict_input(client, page, database):
    from app.models import BrandProject, CreatorProductionTask, Membership
    c = page
    vid = prepared(client, c)
    data = {**command(client, c), 'request_id': str(uuid4())}
    for field in ('version', 'task_version', 'project_version'):
        error(send(client, c, vid, {**data, field: 999}), 409, 'page_version_conflict')
    error(send(client, c, vid, {**data, 'source_version': 999}), 409, 'page_source_conflict')
    for field, value in [('declared_quantity', 20), ('artifact_id', str(uuid4())), ('version', True), ('note', 'x' * 4001)]:
        error(send(client, c, vid, {**data, field: value}), 422, 'invalid_input')
    error(send(client, c, str(uuid4()), data), 404, 'page_not_found')
    other = task(client, c)
    foreign = dict(c, tid=other['id'], page=c['p'] + '/tasks/' + other['id'] + '/page')
    error(send(client, foreign, vid), 404, 'page_not_found')
    with database.sessions() as db:
        db.get(CreatorProductionTask, UUID(c['tid'])).assignee_id = None
        db.commit()
    error(send(client, c, vid), 409, 'assignee_ineligible')
    with database.sessions() as db:
        db.get(CreatorProductionTask, UUID(c['tid'])).assignee_id = UUID(c['creator']['id'])
        db.get(BrandProject, UUID(view(client, c)['project_id'])).source_version += 1
        db.commit()
    error(send(client, c, vid), 409, 'page_source_conflict')


@pytest.mark.parametrize('same_key', [True, False])
def test_concurrent_submit_replay_full_body_and_version_id(client, page, database, same_key):
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.models import BrandSubmission, CreatorProductionSubmission
    c = page
    vid = prepared(client, c)
    data = {**command(client, c), 'request_id': str(uuid4()), 'note': 'Exactly this'}
    barrier = Barrier(2)
    def write(index):
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, c['ct'])
            barrier.wait(timeout=10)
            return send(other, c, vid, {**data, 'request_id': data['request_id'] if same_key or index == 0 else str(uuid4())})
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(write, range(2)))
    assert sorted(r.status_code for r in responses) == ([200, 200] if same_key else [200, 409])
    t = next(r.json() for r in responses if r.status_code == 200)
    assert len(t['submissions']) == 1
    if same_key:
        assert responses[0].json() == responses[1].json()
        for state in ('changes_requested', 'accepted'):
            with database.sessions() as db:
                from app.models import CreatorProductionTask
                db.get(CreatorProductionTask, UUID(c['tid'])).status = state
                db.commit()
            assert ok(send(client, c, vid, data))['submissions'] == t['submissions']
        error(send(client, c, vid, {**data, 'note': 'Changed'}), 409, 'page_request_conflict')
        error(send(client, c, str(uuid4()), data), 409, 'page_request_conflict')
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(BrandSubmission)) == 1
        assert db.scalar(select(func.count()).select_from(CreatorProductionSubmission)) == 1


def test_copied_resources_survive_private_source_loss_and_immutable_resubmit(client, page, database):
    from app.models import CreatorProductionUpload, BrandSubmissionMedia, Media, Cooperation
    from app.services.catalog_media import path_for
    c = page
    upload = ok(picture(client, c), 201)
    value = content(c)
    value['blocks'].extend([{**value['blocks'][2], 'id': str(uuid4()), 'kind': 'upload', 'media_id': upload['id']},
                            {**value['blocks'][2], 'id': str(uuid4())}])
    vid = prepared(client, c, value)
    t = ok(send(client, c, vid))
    a = t['submissions'][0]['artifact']
    assert len(a['manifest']) == 2
    creator_base, brand_base = bases(c, t)
    root = client.app.state.settings.catalog_storage_dir
    with database.sessions() as db:
        image = db.get(CreatorProductionUpload, UUID(upload['id']))
        source_bytes = path_for(root, image.storage_key).read_bytes()
        assert image.published_media_id is None
        mids = list(db.scalars(select(BrandSubmissionMedia.media_id)))
        assert len(mids) == 2 and UUID(c['images'][0]['id']) not in mids
        path_for(root, image.storage_key).unlink()
        db.delete(image)
        db.get(Cooperation, UUID(c['row']['id'])).shared_media_snapshot = []
        db.commit()
    for token, base in [(c['ct'], creator_base), (c['bt'], brand_base)]:
        auth(client, token)
        for kind in ('html', 'zip'):
            response = client.get(base + '/export/' + kind)
            assert response.status_code == 200 and 'attachment;' in response.headers['content-disposition']
            assert response.headers['x-content-type-options'] == 'nosniff'
            assert 'sandbox' in response.headers['content-security-policy']
            assert 'no-store' in response.headers['cache-control']
            if kind == 'zip':
                with zipfile.ZipFile(BytesIO(response.content)) as archive:
                    assert json.loads(archive.read('manifest.json')) == a['manifest']
                    for item in a['manifest']:
                        blob = archive.read('assets/' + item['name'])
                        assert hashlib.sha256(blob).hexdigest() == item['sha256']
                        if item['kind'] == 'upload':
                            assert blob == source_bytes
        for item in a['manifest']:
            response = client.get(base + '/images/' + item['kind'] + '/' + item['id'])
            assert response.status_code == 200
            assert hashlib.sha256(response.content).hexdigest() == item['sha256']
        error(client.get(base + '/images/shared/' + str(uuid4())), 404, 'page_not_found')
    auth(client, c['ct'])
    ok(review(client, c, t, 'changes_requested', 'New text'))
    error(send(client, c, vid), 409, 'page_reference_invalid')
    new_vid = prepared(client, c, {'title': 'Text only', 'blocks': [{'id': str(uuid4()), 'type': 'text', 'text': 'Final'}]})
    t = ok(send(client, c, new_vid))
    assert [x['sequence'] for x in t['submissions']] == [1, 2]
    assert t['submissions'][0]['artifact'] == a
    assert t['submissions'][1]['artifact']['manifest'] == []


@pytest.mark.parametrize('damage', ['missing', 'bytes', 'digest', 'binding'])
def test_export_rejects_missing_or_tampered_frozen_resources(client, page, database, damage):
    from app.models import BrandSubmissionMedia, Media
    from app.services.catalog_media import path_for
    c = page
    t = ok(send(client, c, prepared(client, c)))
    base = bases(c, t)[0]
    item = t['submissions'][0]['artifact']['manifest'][0]
    with database.sessions() as db:
        link = db.scalar(select(BrandSubmissionMedia))
        image = db.get(Media, link.media_id)
        path = path_for(client.app.state.settings.catalog_storage_dir, image.storage_key)
        if damage == 'missing':
            path.unlink()
        elif damage == 'bytes':
            path.write_bytes(b'x' * image.size)
        elif damage == 'digest':
            db.execute(text("UPDATE page_artifacts SET content_sha256 = :digest"), {'digest': '0' * 64})
        else:
            db.delete(link)
        db.commit()
    for suffix in ('/export/html', '/export/zip', '/images/' + item['kind'] + '/' + item['id']):
        response = client.get(base + suffix)
        assert response.status_code in {409, 503}
        assert 'content-disposition' not in response.headers


def test_database_failure_rolls_back_formal_records_and_only_new_files(client, page, database):
    c = page
    vid = prepared(client, c)
    root = client.app.state.settings.catalog_storage_dir
    original = {p.name: p.read_bytes() for p in root.iterdir()}
    before = view(client, c)
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_artifact_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_artifact_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = 'production.page.submit') EXECUTE FUNCTION reject_artifact_audit()"))
    error(send(client, c, vid), 503, 'database_unavailable')
    assert view(client, c) == before
    assert {p.name: p.read_bytes() for p in root.iterdir()} == original
    assert ok(client.get(c['p']))['tasks'][0]['submissions'] == []


def test_twenty_resources_are_one_set_and_image_empty_payload_cannot_bypass(client, page):
    from test_creator_production import send as image_send, save as image_save
    c = page
    uploads = [ok(picture(client, c), 201) for _ in range(20)]
    value = {'title': 'Twenty resources', 'blocks': [{'id': str(uuid4()), 'type': 'image', 'kind': 'upload',
             'media_id': upload['id'], 'alt': '', 'caption': ''} for upload in uploads]}
    vid = prepared(client, c, value)
    current = ok(client.get(c['p']))['tasks'][0]
    error(image_send(client, c, current), 409, 'delivery_media_required')
    error(client.post(c['p'] + '/tasks/' + c['tid'] + '/submit', json={'version': current['version'], 'artifact_id': vid}), 422, 'invalid_input')
    t = ok(send(client, c, vid))
    assert len(t['submissions'][0]['artifact']['manifest']) == 20
    assert t['submissions'][0]['declared_quantity'] == 1


def test_lost_success_response_replay_keeps_committed_copies(client, page, database, monkeypatch):
    from app.services import creator_production_common as common
    from app.errors import ApiError
    from app.models import PageArtifact, AuditEvent
    c = page
    vid = prepared(client, c)
    data = {**command(client, c), 'request_id': str(uuid4()), 'note': 'Lost response'}
    original = common.finish
    def lost(*args, **kwargs):
        original(*args, **kwargs)
        raise ApiError(503, 'response_unavailable', 'Committed response unavailable')
    with monkeypatch.context() as fault:
        fault.setattr(common, 'finish', lost)
        error(send(client, c, vid, data), 503, 'response_unavailable')
    t = ok(send(client, c, vid, data))
    assert client.get(bases(c, t)[0] + '/export/zip').status_code == 200
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(PageArtifact)) == 1
        assert db.scalar(select(func.count()).select_from(AuditEvent).where(AuditEvent.action == 'production.page.submit')) == 1


@pytest.mark.parametrize('ownership_read_available', [True, False])
def test_dbapi_commit_reply_loss_preserves_committed_copies(client, page, database, monkeypatch, ownership_read_available):
    from psycopg import OperationalError
    from sqlalchemy.exc import SQLAlchemyError
    from sqlalchemy.orm import Session
    from app.models import PageArtifact, Media, MediaCleanup, BrandSubmissionMedia
    from app.services import creator_production_common as common
    from app.services.catalog_media import path_for
    c = page
    vid = prepared(client, c)
    data = {**command(client, c), 'request_id': str(uuid4()), 'note': 'COMMIT reply lost'}
    root = client.app.state.settings.catalog_storage_dir
    state = {}
    finish, commit, execute, rollback = common.finish, database.engine.dialect.do_commit, Session.execute, Session.rollback
    def capture(db, *args, **kwargs):
        state['session'] = db
        return finish(db, *args, **kwargs)
    def commit_then_lose_reply(connection):
        commit(connection)  # Real PostgreSQL COMMIT, below SQLAlchemy's state transition.
        if 'session' in state and not state.get('lost'):
            state['lost'] = True
            state['transaction_present_at_loss'] = state['session'].in_transaction()
            raise OperationalError('Injected lost COMMIT reply')
    def unavailable_read(db, statement, *args, **kwargs):
        if not ownership_read_available and state.get('lost') and db is not state['session']:
            raise SQLAlchemyError('Injected authoritative-read outage')
        return execute(db, statement, *args, **kwargs)
    def capture_compensation_state(db):
        if state.get('lost') and db is state['session']:
            state['transaction_present_at_compensation'] = db.in_transaction()
        return rollback(db)
    with monkeypatch.context() as fault:
        fault.setattr(common, 'finish', capture)
        fault.setattr(database.engine.dialect, 'do_commit', commit_then_lose_reply)
        fault.setattr(Session, 'execute', unavailable_read)
        fault.setattr(Session, 'rollback', capture_compensation_state)
        error(send(client, c, vid, data), 503, 'database_unavailable')
    assert state['transaction_present_at_loss'] is True
    assert state['transaction_present_at_compensation'] is True
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(PageArtifact)) == 1
        copied = list(db.scalars(select(Media).join(BrandSubmissionMedia, BrandSubmissionMedia.media_id == Media.id)))
        assert len(copied) == 1
        for image in copied:
            path = path_for(root, image.storage_key)
            assert path.is_file(), 'A durable COMMIT must never lose its referenced resource to compensation'
            assert hashlib.sha256(path.read_bytes()).hexdigest() == db.scalar(select(PageArtifact)).manifest[0]['sha256']
        assert db.scalar(select(func.count()).select_from(MediaCleanup)) == 0
    assert not (root / '.cleanup-journal.json').exists()
    t = ok(send(client, c, vid, data))
    assert len(t['submissions']) == 1
    for token, base in [(c['ct'], bases(c, t)[0]), (c['bt'], bases(c, t)[1])]:
        auth(client, token)
        assert client.get(base + '/export/zip').status_code == 200
        image = t['submissions'][0]['artifact']['manifest'][0]
        assert client.get(base + '/images/' + image['kind'] + '/' + image['id']).status_code == 200


def test_precommit_failure_with_unknown_ownership_preserves_without_cleanup_queue(client, page, database, monkeypatch):
    from sqlalchemy.exc import SQLAlchemyError
    from sqlalchemy.orm import Session
    from app.models import MediaCleanup, PageArtifact
    c = page
    upload = ok(picture(client, c), 201)
    value = content(c)
    value['blocks'].append({**value['blocks'][2], 'id': str(uuid4()), 'kind': 'upload', 'media_id': upload['id']})
    vid = prepared(client, c, value)
    root = client.app.state.settings.catalog_storage_dir
    before = {p.name: p.read_bytes() for p in root.iterdir()}
    original_open, rollback, execute = Path.open, Session.rollback, Session.execute
    state = {'copies': 0}
    def broken_open(path, mode='r', *args, **kwargs):
        if path.parent == root and mode == 'xb':
            state['copies'] += 1
            if state['copies'] == 2:
                raise OSError('Injected copy failure')
        return original_open(path, mode, *args, **kwargs)
    def capture_rollback(db):
        state['failed_session'] = db
        return rollback(db)
    def unknown(db, statement, *args, **kwargs):
        if 'failed_session' in state and db is not state['failed_session']:
            raise SQLAlchemyError('Authoritative ownership unavailable')
        return execute(db, statement, *args, **kwargs)
    with monkeypatch.context() as fault:
        fault.setattr(Path, 'open', broken_open)
        fault.setattr(Session, 'rollback', capture_rollback)
        fault.setattr(Session, 'execute', unknown)
        error(send(client, c, vid), 503, 'storage_unavailable')
    after = {p.name: p.read_bytes() for p in root.iterdir()}
    assert len(after.keys() - before.keys()) == 1, 'Unknown ownership must retain the unpublished copy for reconciliation'
    assert all(after[name] == blob for name, blob in before.items())
    assert not (root / '.cleanup-journal.json').exists()
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(PageArtifact)) == 0
        assert db.scalar(select(func.count()).select_from(MediaCleanup)) == 0


@pytest.mark.parametrize('resolution', ['commit_after_wait', 'lock_timeout'])
def test_compensation_waits_for_pending_project_owner_before_proving_absence(client, page, database, monkeypatch, resolution):
    from fastapi.testclient import TestClient
    from sqlalchemy.orm import Session
    from app.main import create_app
    from app.models import BrandProject, Media, MediaCleanup
    c = page
    vid = prepared(client, c)
    data = {**command(client, c), 'request_id': str(uuid4())}
    pid = UUID(view(client, c)['project_id'])
    root = client.app.state.settings.catalog_storage_dir
    before = set(root.iterdir())
    with database.sessions() as db:
        source = db.get(Media, UUID(c['images'][0]['id']))
        attributes = {field: getattr(source, field) for field in ('workspace_id', 'brand_id', 'uploaded_by', 'mime_type', 'size', 'width', 'height')}
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_pending_owner() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_pending_owner BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = 'production.page.submit') EXECUTE FUNCTION reject_pending_owner()"))
    rollback = Session.rollback
    ready, state = Event(), {}
    def install_pending_owner(db):
        result = rollback(db)
        if not state:
            # A real uncommitted owner holds the project barrier while compensation
            # runs. This models an ownership decision that has not finished yet.
            owner = database.sessions()
            state['owner'] = owner
            state['pid'] = owner.scalar(text('SELECT pg_backend_pid()'))
            owner.scalar(select(BrandProject).where(BrandProject.id == pid).with_for_update())
            state['path'] = next(iter(set(root.iterdir()) - before))
            owner.add(Media(**attributes, filename='pending.png', storage_key=state['path'].name))
            owner.flush()
            ready.set()
        return result
    def submit():
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, c['ct'])
            return send(other, c, vid, data)
    blocked = False
    with monkeypatch.context() as fault:
        fault.setattr(Session, 'rollback', install_pending_owner)
        with ThreadPoolExecutor(max_workers=1) as pool:
            pending = pool.submit(submit)
            try:
                assert ready.wait(timeout=10)
                deadline = time.monotonic() + 5
                while time.monotonic() < deadline and not pending.done():
                    with database.engine.connect() as observer:
                        blocked = observer.scalar(text('SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE :owner = ANY(pg_blocking_pids(pid)))'), {'owner': state['pid']})
                    if blocked:
                        break
                    time.sleep(.02)
                if resolution == 'lock_timeout':
                    response = pending.result(timeout=8)
            finally:
                if 'owner' in state:
                    state['owner'].commit()
                    state['owner'].close()
            if resolution == 'commit_after_wait':
                response = pending.result(timeout=10)
    assert blocked, 'Ownership absence cannot be decided before the pending project transaction ends'
    error(response, 503, 'database_unavailable')
    assert state['path'].is_file()
    with database.sessions() as db:
        assert db.scalar(select(Media.id).where(Media.storage_key == state['path'].name)) is not None
        assert db.scalar(select(func.count()).select_from(MediaCleanup)) == 0
    assert not (root / '.cleanup-journal.json').exists()


@pytest.mark.parametrize('artifact_only_owner', [False, True])
def test_compensation_checks_each_key_against_media_and_artifact_owners(client, page, database, artifact_only_owner):
    from app.models import Media, MediaCleanup, BrandSubmissionMedia
    from app.services import creator_production_media as media, page_artifacts as service
    from app.services.catalog_media import path_for
    c = page
    t = ok(send(client, c, prepared(client, c)))
    root = client.app.state.settings.catalog_storage_dir
    pid = UUID(view(client, c)['project_id'])
    with database.sessions() as db:
        link = db.scalar(select(BrandSubmissionMedia))
        image = db.get(Media, link.media_id)
        image_id = image.id
        owned = path_for(root, image.storage_key)
        original = owned.read_bytes()
        if artifact_only_owner:
            db.delete(link)
            db.flush()
            db.delete(image)
            db.commit()
    created = []
    key = media.store(root, original, 'png', created)
    orphan = created[0]
    with database.sessions() as db:
        service.cleanup_failed_submission(db, pid, [owned, orphan], {owned.name: image_id, key: uuid4()})
    assert owned.read_bytes() == original
    assert not orphan.exists()
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(MediaCleanup)) == 0
    assert not (root / '.cleanup-journal.json').exists()


@pytest.mark.parametrize('mutation', ['demote', 'remove', 'assignee'])
def test_submit_rechecks_authority_after_workspace_lock_wait(client, page, register, database, mutation):
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.models import Membership, Workspace, CreatorProductionTask
    c = page
    user, token, member = join(client, register, c['cw'] + '/catalog', c['ct'], 'admin', 'waiting-artifact@example.com')
    auth(client, c['ct'])
    vid = prepared(client, c)
    data = {**command(client, c), 'request_id': str(uuid4())}
    def submit():
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, token)
            return send(other, c, vid, data)
    with database.sessions() as blocker:
        blocker_pid = blocker.scalar(text('SELECT pg_backend_pid()'))
        blocker.scalar(select(Workspace).where(Workspace.id == UUID(c['cw'].split('/')[-1])).with_for_update())
        with ThreadPoolExecutor(max_workers=1) as pool:
            pending = pool.submit(submit)
            waiting = False
            try:
                deadline = time.monotonic() + 10
                while time.monotonic() < deadline:
                    with database.engine.connect() as observer:
                        waiting = observer.scalar(text('SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE :blocker = ANY(pg_blocking_pids(pid)))'), {'blocker': blocker_pid})
                    if waiting:
                        break
                    time.sleep(.05)
                if mutation == 'assignee':
                    blocker.get(CreatorProductionTask, UUID(c['tid'])).assignee_id = None
                else:
                    row = blocker.get(Membership, UUID(member['id']))
                    if mutation == 'remove':
                        blocker.delete(row)
                    else:
                        row.role = 'member'
            finally:
                blocker.commit()
            assert waiting, 'The submit must genuinely wait for the held workspace lock'
            response = pending.result(timeout=15)
    if mutation == 'assignee':
        error(response, 409, 'assignee_ineligible')
    else:
        assert response.status_code == (404 if mutation == 'remove' else 403)


@pytest.mark.parametrize('side', ['brand', 'creator'])
@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_formal_download_membership_scope_and_no_private_version_leak(client, page, register, side, role):
    c = page
    t = ok(send(client, c, prepared(client, c)))
    base = bases(c, t)[0 if side == 'creator' else 1]
    wid, owner_token = (c['cw'], c['ct']) if side == 'creator' else (c['bw'], c['bt'])
    token = owner_token if role == 'owner' else join(client, register, wid + '/catalog', owner_token, role, side + role + '-download@example.com')[1]
    auth(client, token)
    response = client.get(base + '/export/html')
    assert response.status_code == 200 and '<script' not in response.text
    item = t['submissions'][0]['artifact']['manifest'][0]
    assert client.get(base + '/images/' + item['kind'] + '/' + item['id']).status_code == 200
    assert client.get(base.replace(t['submissions'][0]['id'], str(uuid4())) + '/export/zip').status_code == 404
    foreign_task = str(uuid4())
    target_task = c['tid'] if side == 'creator' else t['brand_task_id']
    assert client.get(base.replace(target_task, foreign_task) + '/export/html').status_code == 404
    # The other party's valid session still cannot use this team's route.
    auth(client, c['bt'] if side == 'creator' else c['ct'])
    assert client.get(base + '/export/html').status_code == 404
    _, outsider = register(side + role + '-outsider@example.com')
    assert client.get(base + '/export/zip').status_code == 404
    client.cookies.clear()
    assert client.get(base + '/export/zip').status_code == 401


@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_brand_roles_cannot_submit_private_page(client, page, register, role):
    c = page
    vid = prepared(client, c)
    data = {**command(client, c), 'request_id': str(uuid4())}
    token = c['bt'] if role == 'owner' else join(client, register, c['bw'] + '/catalog', c['bt'], role, 'brand' + role + '-submit@example.com')[1]
    auth(client, token)
    assert send(client, c, vid, data).status_code == 404
    assert send(client, dict(c, page=c['page'].replace(c['cw'], c['bw'])), vid, data).status_code in {403, 404}


def test_migration_0016_revision_body_empty_old_image_and_loss_refusal(client, page, database):
    from _migration_head import current_head, run_revision
    from sqlalchemy import inspect
    from test_creator_production import save as image_save, send as image_send
    c = page
    with database.engine.begin() as conn:
        run_revision(conn, '0016_page_artifacts', 'downgrade')
        assert 'page_artifacts' not in inspect(conn).get_table_names()
        run_revision(conn, '0016_page_artifacts', 'upgrade')
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()
    t = ok(client.get(c['p']))['tasks'][0]
    t = ok(image_send(client, c, ok(image_save(client, c, t, [ok(picture(client, c), 201)], 1))))
    assert t['submissions'][0]['artifact'] is None
    with database.engine.begin() as conn:
        run_revision(conn, '0016_page_artifacts', 'downgrade')
        assert 'page_artifacts' not in inspect(conn).get_table_names()
        run_revision(conn, '0016_page_artifacts', 'upgrade')
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()
    ok(review(client, c, t, 'changes_requested', 'Use a page'))
    t = ok(send(client, c, prepared(client, c)))
    with database.engine.begin() as conn:
        with pytest.raises(RuntimeError, match='Page artifact data exists'), conn.begin_nested():
            run_revision(conn, '0016_page_artifacts', 'downgrade')
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()
    assert client.get(bases(c, t)[0] + '/export/zip').status_code == 200


@pytest.mark.parametrize('journal', [False, True])
def test_copy_failure_cleanup_outbox_or_journal_recovers_only_new_files(client, page, database, monkeypatch, journal):
    from sqlalchemy.exc import SQLAlchemyError
    from sqlalchemy.orm import Session
    from app.models import MediaCleanup, PageArtifact
    from app.services.catalog_media import retry_cleanup_best_effort
    c = page
    upload = ok(picture(client, c), 201)
    value = content(c)
    value['blocks'].append({**value['blocks'][2], 'id': str(uuid4()), 'kind': 'upload', 'media_id': upload['id']})
    vid = prepared(client, c, value)
    root = client.app.state.settings.catalog_storage_dir
    before = {p.name: p.read_bytes() for p in root.iterdir()}
    original_open, original_unlink, original_execute = Path.open, Path.unlink, Session.execute
    copies = 0
    def broken_open(path, mode='r', *args, **kwargs):
        nonlocal copies
        if path.parent == root and mode == 'xb':
            copies += 1
            if copies == 2:
                raise OSError('Injected second copy failure')
        return original_open(path, mode, *args, **kwargs)
    def broken_unlink(path, *args, **kwargs):
        if path.parent == root and path.name not in before:
            raise OSError('Injected unlink failure')
        return original_unlink(path, *args, **kwargs)
    def broken_execute(db, statement, *args, **kwargs):
        if journal and getattr(getattr(statement, 'table', None), 'name', None) == 'media_cleanup':
            raise SQLAlchemyError('Injected cleanup outbox failure')
        return original_execute(db, statement, *args, **kwargs)
    with monkeypatch.context() as fault:
        fault.setattr(Path, 'open', broken_open)
        fault.setattr(Path, 'unlink', broken_unlink)
        fault.setattr(Session, 'execute', broken_execute)
        error(send(client, c, vid), 503, 'storage_unavailable')
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(PageArtifact)) == 0
        assert db.scalar(select(func.count()).select_from(MediaCleanup)) == (0 if journal else 1)
    if journal:
        assert (root / '.cleanup-journal.json').exists()
    with database.sessions() as db:
        assert retry_cleanup_best_effort(db, root) == {'processed': 1, 'completed': 1, 'pending': 0}
    assert {p.name: p.read_bytes() for p in root.iterdir() if p.name != '.cleanup-journal.lock'} == before
    assert not (root / '.cleanup-journal.json').exists()


def test_two_text_pages_one_set_each_close_and_preserve_archived_history(client, page, database):
    from app.models import BrandDeliverable
    c = page
    with database.sessions() as db:
        db.scalar(select(BrandDeliverable)).required_quantity = 2
        db.commit()
    value = {'title': 'First formal page', 'blocks': [{'id': str(uuid4()), 'type': 'text', 'text': 'First'}]}
    vid = prepared(client, c, value)
    data = {**command(client, c), 'request_id': str(uuid4())}
    first = ok(send(client, c, vid, data))
    old = first['submissions'][0]['artifact']
    ok(review(client, c, first, 'changes_requested', 'Revise title'))
    value['title'] = 'Revised page'
    first = ok(send(client, c, prepared(client, c, value)))
    assert first['submissions'][0]['artifact'] == old
    ok(review(client, c, first, 'accepted'))
    other_task = task(client, c)
    other = dict(c, tid=other_task['id'], page=c['p'] + '/tasks/' + other_task['id'] + '/page')
    second = ok(send(client, other, prepared(client, other, value)))
    ok(review(client, other, second, 'accepted'))
    p = ok(client.get(c['p']))
    assert p['deliverables'][0]['accepted_quantity'] == 2
    ok(client.post(c['p'] + '/complete', json={'version': p['version']}))
    error(send(client, c, vid, data), 409, 'project_locked')
    auth(client, c['bt'])
    bp = ok(client.get(c['pp']))
    ok(client.post(c['pp'] + '/archive', json={'version': bp['version']}))
    for token, base in [(c['ct'], bases(c, first)[0]), (c['bt'], bases(c, first)[1])]:
        auth(client, token)
        assert client.get(base + '/export/zip').status_code == 200
    auth(client, c['ct'])
    assert not view(client, c)['can_submit']


@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_review_keeps_existing_brand_manager_authority(client, page, register, role):
    c = page
    t = ok(send(client, c, prepared(client, c)))
    token = c['bt'] if role == 'owner' else join(client, register, c['bw'] + '/catalog', c['bt'], role, 'review' + role + '-artifact@example.com')[1]
    auth(client, token)
    bt = next(x for x in ok(client.get(c['pp'] + '/tasks'))['items'] if x['id'] == t['brand_task_id'])
    path = bases(c, t)[1].removesuffix('/artifact') + '/review'
    result = client.post(path, json={'version': bt['version'], 'decision': 'accepted', 'comment': ''})
    assert result.status_code == (200 if role in {'owner', 'admin'} else 403)


def test_stale_source_review_requires_new_formal_version_and_acknowledges_mirror(client, page, database):
    from app.models import BrandProject, BrandTask
    c = page
    t = ok(send(client, c, prepared(client, c)))
    with database.sessions() as db:
        db.get(BrandProject, UUID(view(client, c)['project_id'])).source_version += 1
        db.commit()
    error(review(client, c, t, 'accepted'), 409, 'source_ack_required')
    ok(review(client, c, t, 'changes_requested', 'Use current source'))
    t = ok(send(client, c, prepared(client, c)))
    with database.sessions() as db:
        assert db.get(BrandTask, UUID(t['brand_task_id'])).acknowledged_source_version == 2
    ok(review(client, c, t, 'accepted'))


def test_concurrent_reviews_serialize_one_remaining_set(client, page, database):
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.models import BrandDeliverable
    c = page
    with database.sessions() as db:
        db.scalar(select(BrandDeliverable)).required_quantity = 1
        db.commit()
    first = ok(send(client, c, prepared(client, c)))
    other_task = task(client, c)
    other = dict(c, tid=other_task['id'], page=c['p'] + '/tasks/' + other_task['id'] + '/page')
    second = ok(send(client, other, prepared(client, other)))
    auth(client, c['bt'])
    versions = {t['id']: t['version'] for t in ok(client.get(c['pp'] + '/tasks'))['items']}
    barrier = Barrier(2)
    def accept(t):
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as reviewer:
            auth(reviewer, c['bt'])
            barrier.wait(timeout=10)
            return reviewer.post(bases(c, t)[1].removesuffix('/artifact') + '/review', json={
                'version': versions[t['brand_task_id']], 'decision': 'accepted', 'comment': ''})
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(accept, [first, second]))
    assert sorted(r.status_code for r in responses) == [200, 409]
    error(next(r for r in responses if r.status_code == 409), 409, 'delivery_quantity_exceeded')
    auth(client, c['ct'])
    assert ok(client.get(c['p']))['deliverables'][0]['accepted_quantity'] == 1


@pytest.mark.parametrize('state', ['task', 'project', 'completed', 'brand', 'delivery'])
def test_new_submit_readonly_and_delivery_guards(client, page, database, state):
    from app.models import Brand, BrandProject, CreatorProductionTask, BrandDeliverable, now
    c = page
    vid = prepared(client, c)
    data = {**command(client, c), 'request_id': str(uuid4())}
    with database.sessions() as db:
        project = db.get(BrandProject, UUID(view(client, c)['project_id']))
        if state == 'task':
            db.get(CreatorProductionTask, UUID(c['tid'])).status = 'cancelled'
        elif state == 'project':
            project.status = 'archived'
        elif state == 'completed':
            project.creator_completed_at = now()
        elif state == 'brand':
            db.get(Brand, project.brand_id).archived = True
        else:
            db.scalar(select(BrandDeliverable)).content_type = 'image'
        db.commit()
    error(send(client, c, vid, data), 409, 'task_locked' if state == 'task' else 'page_delivery_required' if state == 'delivery' else 'project_locked')


def test_submit_origin_session_and_saved_manifest_preflight(client, page, database):
    from app.models import Media, PageArtifact
    from app.services.catalog_media import path_for
    c = page
    vid = prepared(client, c)
    data = {**command(client, c), 'request_id': str(uuid4())}
    path = c['page'] + '/versions/' + vid + '/submit'
    error(client.post(path, json=data, headers={'Origin': 'https://untrusted.invalid'}), 403, 'origin_forbidden')
    with database.sessions() as db:
        row = db.get(Media, UUID(c['images'][0]['id']))
        file = path_for(client.app.state.settings.catalog_storage_dir, row.storage_key)
        original = file.read_bytes()
        file.write_bytes(bytes([original[0] ^ 1]) + original[1:])
    error(send(client, c, vid, data), 409, 'page_reference_invalid')
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(PageArtifact)) == 0
    client.cookies.clear()
    error(client.post(path, json=data), 401, 'unauthenticated')


def test_one_image_route_reads_its_own_copy_but_export_requires_every_copy(client, page, database):
    from app.models import Media, BrandSubmissionMedia
    from app.services.catalog_media import path_for
    c = page
    upload = ok(picture(client, c), 201)
    value = content(c)
    value['blocks'].append({**value['blocks'][2], 'id': str(uuid4()), 'kind': 'upload', 'media_id': upload['id']})
    t = ok(send(client, c, prepared(client, c, value)))
    a = t['submissions'][0]['artifact']
    with database.sessions() as db:
        mid = db.scalar(select(BrandSubmissionMedia.media_id).where(BrandSubmissionMedia.position == 1))
        image = db.get(Media, mid)
        path_for(client.app.state.settings.catalog_storage_dir, image.storage_key).unlink()
    base = bases(c, t)[0]
    item = a['manifest'][0]
    response = client.get(base + '/images/' + item['kind'] + '/' + item['id'])
    assert response.status_code == 200
    assert hashlib.sha256(response.content).hexdigest() == item['sha256']
    error(client.get(base + '/export/zip'), 503, 'storage_unavailable')


def test_formal_resource_24mib_boundary_and_metadata_preflight(client, page, database):
    from app.models import CreatorProductionUpload
    from app.services.catalog_media import path_for
    c = page
    uploads = [ok(picture(client, c), 201) for _ in range(3)]
    value = {'title': '24 MiB formal page', 'blocks': [dict(content(c)['blocks'][2], id=str(uuid4()), kind='upload', media_id=u['id']) for u in uploads]}
    ok(save(client, c, value))
    size = 8 * 1024 * 1024
    root = client.app.state.settings.catalog_storage_dir
    with database.sessions() as db:
        for u in uploads:
            row = db.get(CreatorProductionUpload, UUID(u['id']))
            path = path_for(root, row.storage_key)
            original = path.read_bytes()
            path.write_bytes(original + b'\0' * (size - len(original)))
            row.size = size
        db.commit()
    vid = ok(snapshot(client, c))['versions'][0]['id']
    before = set(root.iterdir())
    with database.sessions() as db:
        row = db.get(CreatorProductionUpload, UUID(uploads[0]['id']))
        row.size += 1
        db.commit()
    error(send(client, c, vid), 409, 'page_export_limit')
    assert set(root.iterdir()) == before
    with database.sessions() as db:
        db.get(CreatorProductionUpload, UUID(uploads[0]['id'])).size -= 1
        db.commit()
    t = ok(send(client, c, vid))
    assert sum(m['size'] for m in t['submissions'][0]['artifact']['manifest']) == 24 * 1024 * 1024
    assert client.get(bases(c, t)[0] + '/export/zip').status_code == 200
    assert client.get(bases(c, t)[0] + '/export/html').status_code == 200


def test_old_image_delivery_preserves_null_artifact_and_no_fake_exports(client, production):
    from test_creator_production import save as image_save, send as image_send
    c = production
    t = task(client, c)
    c['tid'] = t['id']
    images = [ok(picture(client, c), 201) for _ in range(3)]
    t = ok(image_send(client, c, ok(image_save(client, c, t, images))))
    assert t['submissions'][0]['artifact'] is None
    assert len(t['submissions'][0]['media']) == 3 and t['submissions'][0]['declared_quantity'] == 3
    for token, base in [(c['ct'], bases(c, t)[0]), (c['bt'], bases(c, t)[1])]:
        auth(client, token)
        error(client.get(base + '/export/html'), 404, 'page_not_found')
        error(client.get(base + '/export/zip'), 404, 'page_not_found')
    auth(client, c['ct'])
    result = ok(review(client, c, t, 'accepted'))
    assert result['artifact'] is None and result['declared_quantity'] == 3
    assert ok(client.get(c['p']))['deliverables'][0]['accepted_quantity'] == 3
