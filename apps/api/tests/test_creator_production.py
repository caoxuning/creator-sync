from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
from threading import Barrier
import time
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, text

from test_brand import brand_api
from test_catalog import auth, catalog, error, join, ok
from test_catalog_media import image_bytes
from test_cooperations import cooperation, confirm, submitted


@pytest.fixture
def production(client, cooperation):
    c = cooperation
    row = ok(confirm(client, c, submitted(client, c)))
    c['pp'] = c['base'] + '/projects/' + row['project_id']
    c['production'] = c['cw'] + '/production/projects'
    c['p'] = c['production'] + '/' + row['project_id']
    auth(client, c['ct'])
    return c


def task(client, c, **changes):
    p = ok(client.get(c['p']))
    return ok(client.post(c['p'] + '/tasks', json={
        'project_version': p['version'], 'title': 'Private task', 'specification': 'Private specification',
        'assignee_id': c['creator']['id'], 'due_date': '2028-03-30',
        'deliverable_id': p['deliverables'][0]['id'], **changes,
    }), 201)


def picture(client, c, content=None):
    return client.post(c['p'] + '/uploads', files={'file': ('../../photo.png', image_bytes() if content is None else content, 'image/png')})


def save(client, c, t, media, quantity=None):
    return client.post(c['p'] + '/tasks/' + t['id'] + '/draft', json={
        'version': t['version'], 'note': 'Private note', 'declared_quantity': quantity if quantity is not None else max(1, len(media)), 'media_ids': [m['id'] for m in media],
    })


def send(client, c, t):
    return client.post(c['p'] + '/tasks/' + t['id'] + '/submit', json={'version': t['version']})


def review(client, c, t, decision, comment=''):
    auth(client, c['bt'])
    path = c['pp'] + '/tasks/' + t['brand_task_id']
    bt = next(x for x in ok(client.get(c['pp'] + '/tasks'))['items'] if x['id'] == t['brand_task_id'])
    result = client.post(path + '/submissions/' + t['submissions'][-1]['id'] + '/review', json={'version': bt['version'], 'decision': decision, 'comment': comment})
    auth(client, c['ct'])
    return result


def test_projection_private_drafts_and_formal_review_closeout(client, production):
    c = production
    p = ok(client.get(c['p']))
    assert set(p) == {'id', 'cooperation_id', 'title', 'brand_name', 'creator_name', 'status', 'version', 'due_date', 'amount_minor', 'task_count', 'pending_review_count', 'changes_requested_count', 'creator_completed_at', 'scope', 'revision_limit', 'source_version', 'shared_brief', 'shared_media', 'deliverables', 'archive_blockers', 'members', 'tasks', 'termination_status', 'read_only'}
    assert not any(word in str(p) for word in ['storage_key', 'source_snapshot', 'scope_snapshot', 'guidelines', 'email'])
    assert p['shared_brief']['product_facts'] is None
    t = task(client, c)
    images = [ok(picture(client, c), 201) for _ in range(3)]
    assert set(images[0]) == {'id', 'filename', 'mime_type', 'width', 'height', 'size'}
    assert images[0]['filename'] == 'photo.png'
    t = ok(save(client, c, t, images))
    assert t['brand_task_id'] is None and not t['submissions']
    auth(client, c['bt'])
    assert ok(client.get(c['pp'] + '/tasks'))['total'] == 0
    assert client.get(c['p']).status_code == 404
    auth(client, c['ct'])
    assert client.get(c['p'] + '/uploads/' + images[0]['id']).status_code == 200
    t = ok(send(client, c, t))
    error(send(client, c, t), 409, 'task_locked')
    error(save(client, c, t, images), 409, 'task_locked')
    ok(review(client, c, t, 'changes_requested', 'Revise lighting'))
    p = ok(client.get(c['p']))
    t = p['tasks'][0]
    assert t['status'] == 'changes_requested' and t['submissions'][0]['review_comment'] == 'Revise lighting'
    t = ok(send(client, c, ok(save(client, c, t, images))))
    assert [s['sequence'] for s in t['submissions']] == [1, 2]
    ok(review(client, c, t, 'accepted'))
    p = ok(client.get(c['p']))
    assert p['tasks'][0]['status'] == 'accepted'
    assert p['deliverables'][0]['remaining_quantity'] == 0
    auth(client, c['bt'])
    bp = ok(client.get(c['pp']))
    error(client.post(c['pp'] + '/archive', json={'version': bp['version']}), 409, 'project_incomplete')
    auth(client, c['ct'])
    p = ok(client.post(c['p'] + '/complete', json={'version': p['version']}))
    assert p['creator_completed_at'] and not p['archive_blockers']
    auth(client, c['bt'])
    bp = ok(client.get(c['pp']))
    ok(client.post(c['pp'] + '/archive', json={'version': bp['version']}))
    auth(client, c['ct'])
    assert ok(client.get(c['production'] + '?status=archived'))['total'] == 1


@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_roles_assignment_and_current_membership(client, production, register, role):
    c = production
    user, token, member = (c['creator'], c['ct'], None) if role == 'owner' else join(client, register, c['cw'] + '/catalog', c['ct'], role, role + '-production@example.com')
    auth(client, c['ct'])
    t = task(client, c, assignee_id=user['id'] if role != 'viewer' else c['creator']['id'])
    auth(client, token)
    ok(client.get(c['p']))
    p = ok(client.get(c['p']))
    r = client.post(c['p'] + '/tasks', json={'project_version': p['version'], 'title': 'Second', 'assignee_id': user['id'], 'due_date': '2028-03-30', 'deliverable_id': p['deliverables'][0]['id']})
    assert r.status_code == (201 if role in {'owner', 'admin'} else 403)
    r = client.patch(c['p'] + '/tasks/' + t['id'], json={'version': t['version'], 'status': 'in_progress'})
    assert r.status_code == (403 if role == 'viewer' else 200)
    if role == 'viewer':
        assert picture(client, c).status_code == 403
        assert save(client, c, t, []).status_code == 403
        assert send(client, c, t).status_code == 403
        return
    t = ok(r)
    m = ok(picture(client, c), 201)
    t = ok(save(client, c, t, [m]))
    if role == 'member':
        assert send(client, c, t).status_code == 403
        assert client.patch(c['p'] + '/tasks/' + t['id'], json={'version': t['version'], 'title': 'Illegal'}).status_code == 403
        auth(client, c['ct'])
        ok(client.patch(c['cw'] + '/members/' + member['id'], json={'role': 'viewer'}))
        auth(client, token)
        assert picture(client, c).status_code == 403
        assert save(client, c, t, [m]).status_code == 403
        auth(client, c['ct'])
        error(send(client, c, t), 409, 'assignee_ineligible')
        t = ok(client.patch(c['p'] + '/tasks/' + t['id'], json={'version': t['version'], 'assignee_id': c['creator']['id']}))
    ok(send(client, c, t))


def test_scoping_versions_validation_and_mirror_guards(client, production, register):
    c = production
    t = task(client, c)
    error(client.patch(c['p'] + '/tasks/' + t['id'], json={'version': 999, 'status': 'in_progress'}), 409, 'version_conflict')
    assert picture(client, c, b'not an image').status_code == 422
    assert client.get(c['production'] + '/' + str(uuid4())).status_code == 404
    assert client.get(c['p'] + '/uploads/' + str(uuid4())).status_code == 404
    m = ok(picture(client, c), 201)
    t = ok(send(client, c, ok(save(client, c, t, [m]))))
    auth(client, c['bt'])
    bt = ok(client.get(c['pp'] + '/tasks'))['items'][0]
    path = c['pp'] + '/tasks/' + bt['id']
    error(client.patch(path, json={'version': bt['version'], 'status': 'cancelled'}), 409, 'external_task_read_only')
    error(client.post(path + '/submissions', json={'version': bt['version'], 'media_ids': [c['images'][0]['id']]}), 409, 'external_task_read_only')
    error(client.post(path + '/acknowledge-sources', json={'version': bt['version'], 'source_version': bt['acknowledged_source_version']}), 409, 'external_task_read_only')
    auth(client, c['ct'])
    _, outsider = register('outsider-production@example.com')
    assert client.get(c['p']).status_code == 404
    assert client.get(c['p'] + '/uploads/' + m['id']).status_code == 404


def test_quantity_remaining_reused_upload_identity_and_pending_review(client, production, database):
    c = production
    image = ok(picture(client, c), 201)
    first = ok(send(client, c, ok(save(client, c, task(client, c), [image]))))
    second = ok(send(client, c, ok(save(client, c, task(client, c), [image]))))
    from app.models import BrandSubmissionMedia, CreatorProductionUpload
    with database.sessions() as db:
        image_row = db.get(CreatorProductionUpload, UUID(image['id']))
        ids = list(db.scalars(select(BrandSubmissionMedia.media_id).where(BrandSubmissionMedia.submission_id.in_([UUID(first['submissions'][0]['id']), UUID(second['submissions'][0]['id'])]))))
        assert ids == [image_row.published_media_id] * 2
    ok(review(client, c, first, 'accepted'))
    error(review(client, c, second, 'accepted'), 409, 'delivery_media_reused')
    ok(review(client, c, second, 'changes_requested', 'Duplicate proof'))
    second = next(t for t in ok(client.get(c['p']))['tasks'] if t['id'] == second['id'])
    error(send(client, c, second), 409, 'delivery_media_reused')
    more = [ok(picture(client, c), 201) for _ in range(3)]
    second = ok(save(client, c, second, more))
    error(send(client, c, second), 409, 'delivery_quantity_exceeded')
    second = ok(save(client, c, second, more[:2], quantity=1))
    error(send(client, c, second), 409, 'delivery_quantity_invalid')
    second = ok(send(client, c, ok(save(client, c, second, more[:2]))))
    ok(review(client, c, second, 'accepted'))
    p = ok(client.get(c['p']))
    assert p['deliverables'][0]['accepted_quantity'] == 3 and p['deliverables'][0]['remaining_quantity'] == 0
    third = ok(save(client, c, task(client, c), [more[2]]))
    error(send(client, c, third), 409, 'delivery_quantity_exceeded')


def test_versions_old_review_and_pending_draft_immutable(client, production):
    c = production
    p = ok(client.get(c['p']))
    t = task(client, c)
    error(client.post(c['p'] + '/complete', json={'version': p['version']}), 409, 'version_conflict')
    t = ok(save(client, c, t, []))
    error(send(client, c, t), 409, 'delivery_media_required')
    m = ok(picture(client, c), 201)
    t = ok(send(client, c, ok(save(client, c, t, [m]))))
    for updates in [{'assignee_id': None}, {'status': 'cancelled'}, {'title': 'Changed while pending'}]:
        error(client.patch(c['p'] + '/tasks/' + t['id'], json={'version': t['version'], **updates}), 409, 'task_locked')
    error(review(client, c, t, 'changes_requested', ' '), 422, 'invalid_input')
    ok(review(client, c, t, 'changes_requested', 'Revise'))
    latest = ok(client.get(c['p']))['tasks'][0]
    assert latest['version'] > t['version']
    error(save(client, c, t, [m]), 409, 'version_conflict')
    t = ok(send(client, c, latest))
    auth(client, c['bt'])
    bt = ok(client.get(c['pp'] + '/tasks'))['items'][0]
    old = t['submissions'][0]['id']
    error(client.post(c['pp'] + '/tasks/' + bt['id'] + '/submissions/' + old + '/review', json={'version': bt['version'], 'decision': 'accepted'}), 409, 'submission_not_reviewable')
    auth(client, c['ct'])
    assert ok(client.get(c['p']))['tasks'][0]['status'] == 'submitted'


def test_unassigned_members_removed_members_and_manager_reassignment(client, production, register):
    c = production
    user, token, member = join(client, register, c['cw'] + '/catalog', c['ct'], 'member', 'assigned-production@example.com')
    auth(client, c['ct'])
    t = task(client, c)
    auth(client, token)
    assert ok(client.get(c['production'] + '?mine=true'))['total'] == 0
    assert picture(client, c).status_code == 403
    assert save(client, c, t, []).status_code == 403
    auth(client, c['ct'])
    t = ok(client.patch(c['p'] + '/tasks/' + t['id'], json={'version': t['version'], 'assignee_id': user['id']}))
    auth(client, token)
    assert ok(client.get(c['production'] + '?mine=true'))['total'] == 1
    m = ok(picture(client, c), 201)
    t = ok(save(client, c, t, [m]))
    auth(client, c['ct'])
    ok(client.delete(c['cw'] + '/members/' + member['id']))
    auth(client, token)
    assert client.get(c['p']).status_code == 404
    assert picture(client, c).status_code == 404
    assert save(client, c, t, [m]).status_code == 404
    auth(client, c['ct'])
    error(send(client, c, t), 409, 'assignee_ineligible')
    t = ok(client.patch(c['p'] + '/tasks/' + t['id'], json={'version': t['version'], 'assignee_id': c['creator']['id']}))
    ok(send(client, c, t))


def test_deadline_delivery_id_and_business_terms_cannot_drift(client, production):
    c = production
    p = ok(client.get(c['p']))
    for changes, code in [({'due_date': '2028-04-01'}, 'project_dates_conflict'), ({'deliverable_id': str(uuid4())}, 'deliverable_not_found')]:
        response = client.post(c['p'] + '/tasks', json={'project_version': p['version'], 'title': 'Invalid', 'due_date': '2028-03-30', 'assignee_id': c['creator']['id'], 'deliverable_id': p['deliverables'][0]['id'], **changes})
        error(response, 404 if code == 'deliverable_not_found' else 409, code)
    t = task(client, c)
    error(client.patch(c['p'] + '/tasks/' + t['id'], json={'version': t['version'], 'deliverable_id': str(uuid4())}), 422, 'invalid_input')
    auth(client, c['bt'])
    bp = ok(client.get(c['pp']))
    error(client.post(c['pp'] + '/changes', json={'project_version': bp['version'], 'title': 'Unilateral', 'reason': 'No', 'scope': 'No', 'delta_amount_minor': 1}), 409, 'bilateral_change_required')
    error(client.post(c['pp'] + '/sources', json={'version': bp['version'], 'reason': 'No', 'reference_media_ids': []}), 409, 'bilateral_change_required')


@pytest.mark.parametrize('case', ['bytes', 'pixels', 'metadata', 'filename'])
def test_upload_limits_and_sanitization(client, production, case):
    c = production
    if case == 'bytes':
        error(picture(client, c, b'x' * (10 * 1024 * 1024 + 1)), 413, 'image_too_large')
    elif case == 'pixels':
        error(picture(client, c, image_bytes(size=(4000, 3001))), 413, 'image_too_large')
    elif case == 'metadata':
        m = ok(picture(client, c), 201)
        response = client.get(c['p'] + '/uploads/' + m['id'])
        assert b'private-image-metadata' not in response.content
        assert {'private', 'no-store'} <= set(response.headers['cache-control'].split(', '))
        assert set(response.headers['x-content-type-options'].split(', ')) == {'nosniff'}
    else:
        error(client.post(c['p'] + '/uploads', files={'file': ('bad%00.png', image_bytes(), 'image/png')}), 422, 'invalid_input')


def test_cross_project_upload_and_delivery_scope(client, production, register):
    c = production
    image = ok(picture(client, c), 201)
    # An unrelated confirmed production cannot borrow this upload, even in the same team.
    from test_brand import brief_data, partner_data
    auth(client, c['bt'])
    brief = ok(client.post(c['base'] + '/briefs', json=brief_data({'id': c['brief']['brand_id']}, title='Second project')), 201)
    brief = ok(client.patch(c['base'] + '/briefs/' + brief['id'], json={'version': brief['version'], 'status': 'ready'}))
    row = ok(client.post(c['bw'] + '/cooperations', json={**c['data'], 'brief_id': brief['id'], 'brief_version': brief['version'], 'shared_media_ids': []}), 201)
    other = {**c, 'brief': brief, 'row': row}
    row = ok(confirm(client, other, submitted(client, other)))
    other['p'] = other['production'] + '/' + row['project_id']
    auth(client, c['ct'])
    assert client.get(other['p'] + '/uploads/' + image['id']).status_code == 404
    t = task(client, other)
    assert save(client, other, t, [image]).status_code == 404


@pytest.mark.parametrize('failure', ['copy', 'audit', 'upload_audit'])
def test_file_and_database_failure_leave_no_half_publication(client, production, database, monkeypatch, failure):
    c = production
    t = task(client, c)
    images = [ok(picture(client, c), 201) for _ in range(2)]
    t = ok(save(client, c, t, images))
    root = client.app.state.settings.catalog_storage_dir
    before = set(root.iterdir())
    if failure == 'copy':
        original = Path.open
        count = 0

        def broken_open(path, mode='r', *args, **kwargs):
            nonlocal count
            if mode == 'xb':
                count += 1
                if count == 2:
                    raise OSError('Injected copy failure')
            return original(path, mode, *args, **kwargs)

        monkeypatch.setattr(Path, 'open', broken_open)
    else:
        action = 'production.upload' if failure == 'upload_audit' else 'production.task.submit'
        with database.engine.begin() as conn:
            conn.execute(text("CREATE FUNCTION reject_production_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
            conn.execute(text(f"CREATE TRIGGER reject_production_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = '{action}') EXECUTE FUNCTION reject_production_audit()"))
    response = picture(client, c) if failure == 'upload_audit' else send(client, c, t)
    assert response.status_code == 503, response.text
    assert set(root.iterdir()) == before
    from app.models import BrandSubmission, BrandTask, CreatorProductionSubmission, CreatorProductionUpload
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(BrandTask)) == 0
        assert db.scalar(select(func.count()).select_from(BrandSubmission)) == 0
        assert db.scalar(select(func.count()).select_from(CreatorProductionSubmission)) == 0
        assert db.scalar(select(func.count()).select_from(CreatorProductionUpload).where(CreatorProductionUpload.published_media_id.is_not(None))) == 0
    current = ok(client.get(c['p']))['tasks'][0]
    assert current['version'] == t['version'] and current['brand_task_id'] is None and not current['submissions']


@pytest.mark.parametrize('failure', ['copy', 'upload'])
def test_failed_rollback_unlink_persists_outbox_until_recovery(client, production, database, monkeypatch, failure):
    from app.models import BrandSubmission, BrandTask, CreatorProductionUpload, MediaCleanup
    from app.services.catalog_media import retry_cleanup

    c = production
    images = []
    if failure == 'copy':
        t = task(client, c)
        images = [ok(picture(client, c), 201) for _ in range(2)]
        t = ok(save(client, c, t, images))
    else:
        with database.engine.begin() as conn:
            conn.execute(text("CREATE FUNCTION reject_production_upload() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
            conn.execute(text("CREATE TRIGGER reject_production_upload BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = 'production.upload') EXECUTE FUNCTION reject_production_upload()"))

    root = client.app.state.settings.catalog_storage_dir
    before = set(root.iterdir())
    original_open, original_unlink = Path.open, Path.unlink
    copies = 0
    unlink_failures = 0

    def broken_open(path, mode='r', *args, **kwargs):
        nonlocal copies
        if mode == 'xb' and path.parent == root:
            copies += 1
            if copies == 2:
                raise OSError('Injected copy failure at ' + str(path))
        return original_open(path, mode, *args, **kwargs)

    def broken_unlink(path, *args, **kwargs):
        nonlocal unlink_failures
        if path.parent == root and path not in before and unlink_failures == 0:
            unlink_failures += 1
            raise OSError('Injected unlink failure at ' + str(path))
        return original_unlink(path, *args, **kwargs)

    with monkeypatch.context() as failure_patch:
        failure_patch.setattr(Path, 'unlink', broken_unlink)
        if failure == 'copy':
            failure_patch.setattr(Path, 'open', broken_open)
        response = send(client, c, t) if failure == 'copy' else picture(client, c)
    error(response, 503, 'storage_unavailable')
    assert unlink_failures == 1
    remaining = set(root.iterdir()) - before
    assert len(remaining) == 1
    orphan = remaining.pop()
    assert str(root) not in response.text and orphan.name not in response.text

    # A fresh session must see the retry after the failed request has rolled back.
    with database.sessions() as db:
        retries = list(db.scalars(select(MediaCleanup)))
        assert len(retries) == 1
        assert retries[0].storage_key == orphan.name
        assert retries[0].attempts == 1 and retries[0].last_error == 'storage_unavailable'
        assert db.scalar(select(func.count()).select_from(BrandTask)) == 0
        assert db.scalar(select(func.count()).select_from(BrandSubmission)) == 0
        assert db.scalar(select(func.count()).select_from(CreatorProductionUpload)) == len(images)
        assert db.scalar(select(func.count()).select_from(CreatorProductionUpload).where(CreatorProductionUpload.published_media_id.is_not(None))) == 0
    with database.sessions() as db:
        assert retry_cleanup(db, root) == {'processed': 1, 'completed': 1, 'pending': 0}
    assert set(root.iterdir()) == before
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(MediaCleanup)) == 0
    for image in images:
        assert client.get(c['p'] + '/uploads/' + image['id']).status_code == 200


@pytest.mark.parametrize('failure', ['copy', 'upload'])
@pytest.mark.parametrize('outbox_failure', ['execute', 'commit'])
def test_cleanup_journal_survives_outbox_failure_and_recovers(client, production, database, monkeypatch, failure, outbox_failure):
    from sqlalchemy.exc import SQLAlchemyError
    from sqlalchemy.orm import Session
    from app.models import BrandSubmission, CreatorProductionUpload, MediaCleanup
    from app.services.catalog_media import retry_cleanup_best_effort

    c = production
    images = []
    if failure == 'copy':
        t = task(client, c)
        images = [ok(picture(client, c), 201) for _ in range(2)]
        t = ok(save(client, c, t, images))
    else:
        with database.engine.begin() as conn:
            conn.execute(text("CREATE FUNCTION reject_journal_upload() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
            conn.execute(text("CREATE TRIGGER reject_journal_upload BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = 'production.upload') EXECUTE FUNCTION reject_journal_upload()"))
    root = client.app.state.settings.catalog_storage_dir
    before = set(root.iterdir())
    original_open, original_unlink = Path.open, Path.unlink
    original_execute, original_commit = Session.execute, Session.commit
    copies = 0
    unlink_failures = 0

    def broken_open(path, mode='r', *args, **kwargs):
        nonlocal copies
        if mode == 'xb' and path.parent == root:
            copies += 1
            if copies == 2:
                raise OSError('Copy unavailable at ' + str(path))
        return original_open(path, mode, *args, **kwargs)

    def broken_unlink(path, *args, **kwargs):
        nonlocal unlink_failures
        if path.parent == root and path not in before and unlink_failures == 0:
            unlink_failures += 1
            raise OSError('Unlink unavailable at ' + str(path))
        return original_unlink(path, *args, **kwargs)

    def broken_execute(db, statement, *args, **kwargs):
        table = getattr(statement, 'table', None)
        if table is not None and table.name == MediaCleanup.__tablename__:
            if outbox_failure == 'execute':
                raise SQLAlchemyError('Outbox unavailable; private payload must not be logged')
            db.info['reject_cleanup_commit'] = True
        return original_execute(db, statement, *args, **kwargs)

    def broken_commit(db):
        if db.info.pop('reject_cleanup_commit', False):
            raise SQLAlchemyError('Outbox commit unavailable; private payload must not be logged')
        return original_commit(db)

    journal = root / '.cleanup-journal.json'
    with monkeypatch.context() as failures:
        failures.setattr(Path, 'unlink', broken_unlink)
        if failure == 'copy':
            failures.setattr(Path, 'open', broken_open)
        failures.setattr(Session, 'execute', broken_execute)
        failures.setattr(Session, 'commit', broken_commit)
        response = send(client, c, t) if failure == 'copy' else picture(client, c)
        error(response, 503, 'storage_unavailable')
        assert response.json()['error']['message'] == 'Image storage is unavailable'
        assert journal.is_file(), 'Failed DB compensation must retain a filesystem retry journal'
        payload = json.loads(journal.read_bytes())
        assert set(payload) == {'version', 'keys'} and payload['version'] == 1
        assert len(payload['keys']) == 1 and journal.stat().st_size <= 65536
        orphan = root / payload['keys'][0]
        assert orphan.is_file() and orphan not in before and '/' not in payload['keys'][0] and '\\' not in payload['keys'][0]
        with database.sessions() as db:
            assert db.scalar(select(func.count()).select_from(MediaCleanup)) == 0
            assert db.scalar(select(func.count()).select_from(BrandSubmission)) == 0
            assert db.scalar(select(func.count()).select_from(CreatorProductionUpload)) == len(images)
        with database.sessions() as db:
            assert retry_cleanup_best_effort(db, root) is None
        assert json.loads(journal.read_bytes()) == payload and orphan.is_file()
    with database.sessions() as db:
        assert retry_cleanup_best_effort(db, root) == {'processed': 1, 'completed': 1, 'pending': 0}
    assert not journal.exists() and not orphan.exists()
    assert all(path.is_file() for path in before)
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(MediaCleanup)) == 0


def test_concurrent_submit_serializes_versions_without_duplicate_publication(client, production, database):
    c = production
    t = ok(save(client, c, task(client, c), [ok(picture(client, c), 201)]))
    barrier = Barrier(2)

    def submit(_):
        from app.main import create_app
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, c['ct'])
            barrier.wait(timeout=10)
            return send(other, c, t).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(submit, range(2))) == [200, 409]
    t = ok(client.get(c['p']))['tasks'][0]
    assert len(t['submissions']) == 1 and t['status'] == 'submitted'


@pytest.mark.parametrize(('body', 'content_type'), [
    (b'bad', 'multipart/form-data'),
    (b'--x\r\ninvalid-header\r\n\r\ncontent\r\n--x--\r\n', 'multipart/form-data; boundary=x'),
])
def test_malformed_production_multipart_is_redacted(client, production, body, content_type):
    response = client.post(production['p'] + '/uploads', content=body, headers={'Content-Type': content_type})
    error(response, 422, 'invalid_input')


def test_upload_storage_key_tampering_does_not_escape_root(client, production, database):
    from app.models import CreatorProductionUpload
    c = production
    image = ok(picture(client, c), 201)
    with database.sessions() as db:
        row = db.get(CreatorProductionUpload, UUID(image['id']))
        row.storage_key = '../../outside.png'
        db.commit()
    error(client.get(c['p'] + '/uploads/' + image['id']), 503, 'storage_unavailable')
    t = ok(save(client, c, task(client, c), [image]))
    error(send(client, c, t), 503, 'storage_unavailable')
    assert not ok(client.get(c['p']))['tasks'][0]['submissions']


def test_private_unfinished_tasks_block_completion_and_cancel_is_not_delivery(client, production):
    c = production
    unfinished = task(client, c, title='Private leftover')
    delivered = task(client, c, title='Formal work')
    images = [ok(picture(client, c), 201) for _ in range(3)]
    delivered = ok(send(client, c, ok(save(client, c, delivered, images))))
    ok(review(client, c, delivered, 'accepted'))
    p = ok(client.get(c['p']))
    assert 'creator_tasks_incomplete' in p['archive_blockers']
    error(client.post(c['p'] + '/complete', json={'version': p['version']}), 409, 'project_incomplete')
    unfinished = ok(client.patch(c['p'] + '/tasks/' + unfinished['id'], json={'version': unfinished['version'], 'status': 'cancelled'}))
    assert unfinished['brand_task_id'] is None
    p = ok(client.get(c['p']))
    p = ok(client.post(c['p'] + '/complete', json={'version': p['version']}))
    assert p['creator_completed_at'] and p['deliverables'][0]['accepted_quantity'] == 3
    error(client.patch(c['p'] + '/tasks/' + unfinished['id'], json={'version': unfinished['version'], 'status': 'todo'}), 409, 'project_locked')
    error(picture(client, c), 409, 'project_locked')


@pytest.mark.parametrize('mutation', ['demote', 'remove'])
def test_production_rechecks_membership_after_waiting_for_locks(client, production, register, database, mutation):
    from app.main import create_app
    from app.models import Membership, Workspace
    c = production
    user, token, member = join(client, register, c['cw'] + '/catalog', c['ct'], 'admin', 'waiting-manager@example.com')
    auth(client, c['ct'])
    t = task(client, c, assignee_id=user['id'])
    t = ok(save(client, c, t, [ok(picture(client, c), 201)]))

    def submit():
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, token)
            return send(other, c, t)

    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        controller.scalar(select(Workspace).where(Workspace.id == UUID(c['cw'].split('/')[4])).with_for_update())
        blocker = controller.scalar(text('SELECT pg_backend_pid()'))
        membership = controller.get(Membership, UUID(member['id']))
        if mutation == 'demote':
            membership.role = 'viewer'
        else:
            controller.delete(membership)
        controller.flush()
        future = pool.submit(submit)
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
        assert blocked, 'Production must serialize with membership changes'
        error(future.result(timeout=10), 403 if mutation == 'demote' else 404, 'forbidden' if mutation == 'demote' else 'workspace_not_found')
    auth(client, c['ct'])
    assert ok(client.get(c['p']))['tasks'][0]['status'] == 'todo'


def test_pending_formal_submission_survives_assignee_removal_unchanged(client, production, register):
    c = production
    user, _, member = join(client, register, c['cw'] + '/catalog', c['ct'], 'member', 'pending-assignee@example.com')
    auth(client, c['ct'])
    t = task(client, c, assignee_id=user['id'])
    t = ok(send(client, c, ok(save(client, c, t, [ok(picture(client, c), 201)]))))
    ok(client.delete(c['cw'] + '/members/' + member['id']))
    current = ok(client.get(c['p']))['tasks'][0]
    assert current == t
    error(client.patch(c['p'] + '/tasks/' + t['id'], json={'version': t['version'], 'assignee_id': c['creator']['id']}), 409, 'task_locked')
    ok(review(client, c, t, 'changes_requested', 'New assignee needed'))
    current = ok(client.get(c['p']))['tasks'][0]
    error(send(client, c, current), 409, 'assignee_ineligible')
    ok(client.patch(c['p'] + '/tasks/' + t['id'], json={'version': current['version'], 'assignee_id': c['creator']['id']}))


def test_brand_cannot_create_internal_tasks_for_confirmed_external_project(client, production):
    c = production
    auth(client, c['bt'])
    p = ok(client.get(c['pp']))
    error(client.post(c['pp'] + '/tasks', json={'title': 'Impersonating creator', 'due_date': '2028-03-30', 'deliverable_id': p['deliverables'][0]['id']}), 409, 'external_project_read_only')
    assert ok(client.get(c['pp'] + '/tasks'))['total'] == 0
