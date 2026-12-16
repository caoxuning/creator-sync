from pathlib import Path
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select

from test_brand import brand_api, brief_data, partner_data, project_api
from test_catalog import auth, catalog, error, join, ok
from test_catalog_media import upload


def task(client, pp, **extra):
    project = ok(client.get(pp))
    return ok(client.post(pp + '/tasks', json={
        'title': 'Delivery', 'due_date': '2028-03-01',
        'deliverable_id': project['deliverables'][0]['id'], **extra,
    }), 201)


def submit(client, pp, row, images, **extra):
    tp = pp + '/tasks/' + row['id']
    sub = ok(client.post(tp + '/submissions', json={
        'version': row['version'], 'media_ids': [i['id'] for i in images], **extra,
    }), 201)
    return tp, sub


def accept(client, pp, row, images, **extra):
    tp, sub = submit(client, pp, row, images, **extra)
    return ok(client.post(tp + '/submissions/' + sub['id'] + '/review', json={
        'version': row['version'] + 1, 'decision': 'accepted',
    }))


def proposal(client, pp, **extra):
    current = ok(client.get(pp))
    return ok(client.post(pp + '/changes', json={
        'project_version': current['version'], 'terms_version': current['terms_version'],
        'title': 'Extra work', 'reason': 'Additional channel', 'scope': 'Updated scope',
        'delta_amount_minor': 100, **extra,
    }), 201)


def sources(client, pp, **extra):
    current = ok(client.get(pp))
    return ok(client.post(pp + '/sources', json={
        'version': current['version'], 'reason': 'Correct product facts',
        'product_id': None, 'sku_id': None, 'reference_media_ids': [], **extra,
    }))


def test_quantity_gate_does_not_equate_one_task_with_three_images(client, project_api):
    _, pp, project, *_, cb, brand = project_api
    delivery = project['deliverables'][0]
    assert delivery['required_quantity'] == 3 and delivery['unit'] == '张'
    assert delivery['accepted_quantity'] == 0 and project['delivery_baseline_established']
    image = ok(upload(client, cb, brand), 201)
    accept(client, pp, task(client, pp), [image])
    current = ok(client.get(pp))
    assert current['deliverables'][0]['accepted_quantity'] == 1
    assert 'deliveries_incomplete' in current['archive_blockers']
    error(client.post(pp + '/archive', json={'version': current['version']}), 409, 'project_incomplete')
    more = [ok(upload(client, cb, brand), 201) for _ in range(2)]
    accept(client, pp, task(client, pp), more)
    current = ok(client.get(pp))
    assert current['deliverables'][0]['remaining_quantity'] == 0
    assert current['archive_blockers'] == []
    assert ok(client.post(pp + '/archive', json={'version': current['version']}))['status'] == 'archived'
    exported = ok(client.get(pp + '/export'))
    assert exported['project']['deliverables'] == current['deliverables']
    assert sorted(s['declared_quantity'] for s in exported['submissions']) == [1, 2]


def test_link_and_declared_image_quantity_are_authoritative(client, project_api):
    _, pp, *_, cb, brand = project_api
    error(client.post(pp + '/tasks', json={'title': 'Unlinked', 'due_date': '2028-03-01'}), 409, 'deliverable_required')
    error(client.post(pp + '/tasks', json={'title': 'Foreign', 'due_date': '2028-03-01', 'deliverable_id': str(uuid4())}), 404, 'deliverable_not_found')
    row = task(client, pp)
    image = ok(upload(client, cb, brand), 201)
    error(client.post(pp + '/tasks/' + row['id'] + '/submissions', json={'version': 1, 'media_ids': [image['id']], 'declared_quantity': 3}), 409, 'delivery_quantity_invalid')
    images = [ok(upload(client, cb, brand), 201) for _ in range(4)]
    error(client.post(pp + '/tasks/' + row['id'] + '/submissions', json={'version': 1, 'media_ids': [i['id'] for i in images]}), 409, 'delivery_quantity_exceeded')


@pytest.mark.parametrize(('kind', 'unit'), [('detail_page', '套'), ('short_video', '条'), ('article', '篇')])
def test_non_image_declares_business_units_not_proof_count(client, brand_api, kind, unit):
    base, cb, brand, *_ = brand_api
    brief = ok(client.post(base + '/briefs', json=brief_data(brand, content_type=kind, quantity=2)), 201)
    bp = base + '/briefs/' + brief['id']
    brief = ok(client.patch(bp, json={'version': 1, 'status': 'ready'}))
    partner = ok(client.post(base + '/partners', json=partner_data()), 201)
    quote = ok(client.post(bp + '/proposals', json={'partner_id': partner['id'], 'amount_minor': 100, 'due_date': '2028-03-31'}), 201)
    project = ok(client.post(bp + '/start-project', json={'version': brief['version'], 'proposal_id': quote['id'], 'proposal_version': 1}))
    pp = base + '/projects/' + project['id']
    assert project['deliverables'][0]['unit'] == unit
    image = ok(upload(client, cb, brand), 201)
    sub = accept(client, pp, task(client, pp), [image], declared_quantity=2)
    assert sub['declared_quantity'] == 2
    assert ok(client.get(pp))['deliverables'][0]['accepted_quantity'] == 2


def test_execution_does_not_invalidate_terms_but_approval_does(client, project_api):
    _, pp, *_, cb, brand = project_api
    first = proposal(client, pp, deliverables=[{'title': 'Article', 'content_type': 'article', 'required_quantity': 2}])
    second = proposal(client, pp)
    row = task(client, pp)
    image = ok(upload(client, cb, brand), 201)
    accept(client, pp, row, [image])
    assert not ok(client.get(pp + '/changes'))['items'][0]['outdated']
    ok(client.post(pp + '/changes/' + first['id'] + '/review', json={'version': 1, 'decision': 'approved'}))
    current = ok(client.get(pp))
    assert current['terms_version'] == 2 and len(current['deliverables']) == 2
    assert current['deliverables'][1]['accepted_quantity'] == 0
    error(client.post(pp + '/changes/' + second['id'] + '/review', json={'version': 1, 'decision': 'approved'}), 409, 'change_outdated')
    ok(client.post(pp + '/changes/' + second['id'] + '/review', json={'version': 1, 'decision': 'rejected'}))


def test_sources_are_versioned_protected_and_require_task_ack(client, project_api, database):
    from app.models import BrandProject
    _, pp, original, *_, cb, brand = project_api
    row = task(client, pp)
    change = proposal(client, pp)
    reference = ok(upload(client, cb, brand), 201)
    current = sources(client, pp, reference_media_ids=[reference['id']])
    assert current['source_version'] == 2 and current['terms_version'] == 2
    assert current['scope_snapshot'] == original['scope_snapshot']
    tp = pp + '/tasks/' + row['id']
    row = ok(client.get(pp + '/tasks'))['items'][0]
    assert row['source_ack_required']
    image = ok(upload(client, cb, brand), 201)
    error(client.post(tp + '/submissions', json={'version': row['version'], 'media_ids': [image['id']]}), 409, 'source_ack_required')
    error(client.post(tp + '/acknowledge-sources', json={'version': row['version'], 'source_version': 1}), 409, 'source_version_conflict')
    row = ok(client.post(tp + '/acknowledge-sources', json={'version': row['version'], 'source_version': 2}))
    accept(client, pp, row, [image])
    sources(client, pp)
    error(client.delete(cb + '/media/' + reference['id']), 409, 'media_in_use')
    history = ok(client.get(pp + '/sources'))
    assert history['total'] == 3 and history['items'][1]['reference_media_ids'] == [reference['id']]
    assert history['items'][1]['snapshot']['media'][0]['id'] == reference['id']
    error(client.post(pp + '/changes/' + change['id'] + '/review', json={'version': 1, 'decision': 'approved'}), 409, 'change_outdated')
    with database.sessions() as db:
        assert db.get(BrandProject, UUID(current['id'])).scope_snapshot == original['scope_snapshot']


def test_pending_submission_cannot_accept_under_new_sources(client, project_api):
    _, pp, *_, cb, brand = project_api
    row = task(client, pp)
    tp, sub = submit(client, pp, row, [ok(upload(client, cb, brand), 201)])
    sources(client, pp)
    row = ok(client.get(pp + '/tasks'))['items'][0]
    error(client.post(tp + '/submissions/' + sub['id'] + '/review', json={'version': row['version'], 'decision': 'accepted'}), 409, 'source_ack_required')
    row = ok(client.post(tp + '/acknowledge-sources', json={'version': row['version'], 'source_version': 2}))
    error(client.post(tp + '/submissions/' + sub['id'] + '/review', json={'version': row['version'], 'decision': 'accepted'}), 409, 'source_ack_required')
    ok(client.post(tp + '/submissions/' + sub['id'] + '/review', json={'version': row['version'], 'decision': 'changes_requested', 'comment': 'New sources require revision'}))
    row = ok(client.get(pp + '/tasks'))['items'][0]
    image = ok(upload(client, cb, brand), 201)
    accepted = accept(client, pp, row, [image])
    assert accepted['source_version'] == 2
    history = ok(client.get(tp + '/submissions'))['items']
    assert len(history) == 2 and history[1]['source_version'] == 1


@pytest.mark.parametrize('action', ['downgrade', 'remove', 'leave'])
def test_membership_loss_requires_explicit_handover_retains_history(client, project_api, brand_api, register, action):
    _, pp, *_, cb, brand = project_api
    owner_token = brand_api[-1]
    member_user, member_token, membership = join(client, register, cb, owner_token, 'member', 'maker@example.com')
    auth(client, owner_token)
    row = task(client, pp, assignee_id=member_user['id'])
    image = ok(upload(client, cb, brand), 201)
    tp, sub = submit(client, pp, row, [image])
    wb = '/api/v1/workspaces/' + cb.split('/')[4]
    if action == 'leave':
        auth(client, member_token)
        ok(client.post(wb + '/leave'))
        auth(client, owner_token)
    elif action == 'remove':
        ok(client.delete(wb + '/members/' + membership['id']))
    else:
        ok(client.patch(wb + '/members/' + membership['id'], json={'role': 'viewer'}))
    row = ok(client.get(pp + '/tasks'))['items'][0]
    assert row['handover_required'] and row['assignee_id'] == member_user['id']
    assert row['previous_assignee_name'] == member_user['name']
    error(client.post(tp + '/submissions/' + sub['id'] + '/review', json={'version': row['version'], 'decision': 'accepted'}), 409, 'handover_required')
    new = ok(client.patch(tp, json={'version': row['version'], 'assignee_id': brand_api[-2]['id']}))
    assert not new['handover_required'] and new['status'] == 'changes_requested'
    old = ok(client.get(tp + '/submissions'))['items'][0]
    assert old['created_by'] == sub['created_by'] and old['media_ids'] == sub['media_ids'] and old['decision'] == 'changes_requested'
    accept(client, pp, new, [image])


def test_viewer_cannot_be_assigned_or_write_sources(client, project_api, brand_api, register):
    _, pp, *_, cb, brand = project_api
    user, token, _ = join(client, register, cb, brand_api[-1], 'viewer', 'reader@example.com')
    auth(client, brand_api[-1])
    delivery = ok(client.get(pp))['deliverables'][0]
    error(client.post(pp + '/tasks', json={'title': 'No', 'due_date': '2028-03-01', 'deliverable_id': delivery['id'], 'assignee_id': user['id']}), 409, 'assignee_ineligible')
    auth(client, token)
    current = ok(client.get(pp))
    error(client.post(pp + '/sources', json={'version': current['version'], 'reason': 'No', 'reference_media_ids': []}), 403, 'forbidden')


def test_cleanup_outbox_persists_after_commit_and_retries(client, catalog, database, monkeypatch, tmp_path):
    base, brand, *_ = catalog
    image = ok(upload(client, base, brand), 201)
    unlink = Path.unlink
    def unavailable(path, *args, **kwargs):
        if path.parent == tmp_path / 'private-images':
            raise PermissionError('locked private file')
        return unlink(path, *args, **kwargs)
    with monkeypatch.context() as patch:
        patch.setattr(Path, 'unlink', unavailable)
        assert ok(client.delete(base + '/media/' + image['id'])) == {'ok': True}
    from app.models import MediaCleanup
    from app.services.catalog_media import retry_cleanup
    with database.sessions() as db:
        record = db.scalar(select(MediaCleanup))
        assert record is not None and record.attempts == 1
        assert record.last_error == 'storage_unavailable'
        retry_cleanup(db, tmp_path / 'private-images')
        assert db.scalar(select(MediaCleanup)) is None
        retry_cleanup(db, tmp_path / 'private-images')
    assert list((tmp_path / 'private-images').iterdir()) == []
    assert client.get(image['content_url']).status_code == 404


def test_image_media_uniqueness_checked_at_submission_and_acceptance(client, project_api):
    _, pp, *_, cb, brand = project_api
    image = ok(upload(client, cb, brand), 201)
    one = task(client, pp)
    two = task(client, pp)
    tp1, sub1 = submit(client, pp, one, [image])
    tp2, sub2 = submit(client, pp, two, [image])
    ok(client.post(tp1 + '/submissions/' + sub1['id'] + '/review', json={'version': 2, 'decision': 'accepted'}))
    error(client.post(tp2 + '/submissions/' + sub2['id'] + '/review', json={'version': 2, 'decision': 'accepted'}), 409, 'delivery_media_reused')
    three = task(client, pp)
    error(client.post(pp + '/tasks/' + three['id'] + '/submissions', json={'version': 1, 'media_ids': [image['id']]}), 409, 'delivery_media_reused')
    assert ok(client.get(pp))['deliverables'][0]['accepted_quantity'] == 1
    change = proposal(client, pp, deliverables=[{'title': 'Second channel', 'content_type': 'image', 'required_quantity': 1}])
    ok(client.post(pp + '/changes/' + change['id'] + '/review', json={'version': 1, 'decision': 'approved'}))
    second = ok(client.get(pp))['deliverables'][1]
    accept(client, pp, task(client, pp, deliverable_id=second['id']), [image])
    assert ok(client.get(pp))['deliverables'][1]['accepted_quantity'] == 1


def test_plan_execution_is_derived_without_overwriting_plan_item(client, brand_api):
    from test_content_plans import item_data, plan_data
    base, cb, brand, *_ = brand_api
    plans = cb.removesuffix('/catalog') + '/content-plans'
    plan = ok(client.post(plans, json=plan_data(brand)), 201)
    path = plans + '/' + plan['id']
    item = ok(client.post(path + '/items', json=item_data(purpose='Objective', specification='Spec')), 201)
    assert item['execution_status'] == 'not_started' and item['brief_id'] is None
    ok(client.patch(path, json={'version': 2, 'status': 'active'}))
    brief = ok(client.post(base + '/briefs/from-plan-item', json={'item_id': item['id']}))
    fresh = ok(client.get(path + '/items'))['items'][0]
    assert fresh['execution_status'] == 'brief_draft' and fresh['brief_id'] == brief['id']
    bp = base + '/briefs/' + brief['id']
    brief = ok(client.patch(bp, json={'version': 1, 'status': 'ready'}))
    assert ok(client.get(path + '/items'))['items'][0]['execution_status'] == 'awaiting_project'
    partner = ok(client.post(base + '/partners', json=partner_data()), 201)
    quote = ok(client.post(bp + '/proposals', json={'partner_id': partner['id'], 'amount_minor': 0, 'due_date': '2028-03-31'}), 201)
    project = ok(client.post(bp + '/start-project', json={'version': 2, 'proposal_id': quote['id'], 'proposal_version': 1}))
    fresh = ok(client.get(path + '/items'))['items'][0]
    assert fresh['execution_status'] == 'in_production' and fresh['project_id'] == project['id']
    assert fresh['status'] == item['status'] and fresh['version'] == item['version']


def test_legacy_baseline_is_explicit_and_never_credits_old_accepted_tasks(client, project_api, database):
    from sqlalchemy import text
    from alembic import command
    from alembic.config import Config
    _, pp, project, *_, cb, brand = project_api
    # Reconstruct a genuinely pre-0007 project then run the real additive migration.
    config = Config(str(Path(__file__).parents[1] / 'alembic.ini'))
    config.set_main_option('script_location', str(Path(__file__).parents[1] / 'migrations'))
    with database.engine.begin() as conn:
        config.attributes['connection'] = conn
        command.downgrade(config, '0006_brief_sources')
        tid, sid, cid = uuid4(), uuid4(), uuid4()
        values = {'tid': tid, 'sid': sid, 'cid': cid, 'wid': UUID(project['workspace_id']), 'bid': UUID(project['brand_id']), 'pid': UUID(project['id'])}
        uid = conn.scalar(text('SELECT user_id FROM memberships WHERE workspace_id=:wid AND role=\'owner\''), values)
        values['uid'] = uid
        conn.execute(text("INSERT INTO brand_tasks(id,workspace_id,brand_id,project_id,title,due_date,status) VALUES(:tid,:wid,:bid,:pid,'Old task','2028-03-01','accepted')"), values)
        conn.execute(text("INSERT INTO brand_submissions(id,workspace_id,brand_id,project_id,task_id,sequence,created_by,created_by_name,decision,reviewed_by,reviewed_at) VALUES(:sid,:wid,:bid,:pid,:tid,1,:uid,'Owner','accepted',:uid,now())"), values)
        conn.execute(text("INSERT INTO brand_changes(id,workspace_id,brand_id,project_id,title,reason,scope,delta_amount_minor,base_project_version,created_by) VALUES(:cid,:wid,:bid,:pid,'Old pending','Old reason','Old scope',0,1,:uid)"), values)
        command.upgrade(config, 'head')
    current = ok(client.get(pp))
    assert not current['delivery_baseline_established'] and current['deliverables'] == []
    assert current['scope_snapshot'] == project['scope_snapshot']
    assert 'delivery_baseline_required' in current['archive_blockers']
    assert ok(client.get(pp + '/tasks'))['items'][0]['deliverable_id'] is None
    assert ok(client.get(pp + '/tasks/' + str(tid) + '/submissions'))['items'][0]['declared_quantity'] == 0
    error(client.post(pp + '/changes/' + str(cid) + '/review', json={'version': 1, 'decision': 'approved'}), 409, 'change_outdated')
    baseline = ok(client.post(pp + '/delivery-baseline', json={'version': current['version'], 'deliverables': [{'title': 'Verified baseline', 'content_type': 'image', 'required_quantity': 1}]}))
    assert baseline['deliverables'][0]['accepted_quantity'] == 0 and baseline['terms_version'] == 2
    error(client.post(pp + '/delivery-baseline', json={'version': baseline['version'], 'deliverables': [{'title': 'Again', 'content_type': 'image', 'required_quantity': 1}]}), 409, 'delivery_baseline_exists')


def test_source_history_protects_sku_and_database_media_reference(client, project_api, brand_api, database):
    from sqlalchemy import delete
    from sqlalchemy.exc import IntegrityError
    from app.models import Media
    _, pp, *_, cb, brand = project_api
    product, sku = brand_api[3:5]
    image = ok(upload(client, cb, brand, product_id=product['id'], sku_id=sku['id']), 201)
    sources(client, pp, product_id=product['id'], sku_id=sku['id'], reference_media_ids=[image['id']])
    sources(client, pp)
    # Delete the linked media is independently blocked even through SQL.
    with database.sessions() as db:
        with pytest.raises(IntegrityError):
            db.execute(delete(Media).where(Media.id == UUID(image['id'])))
        db.rollback()
    # A source-only SKU, with no media/brief links, must still get an honest domain error.
    sku2 = ok(client.post(cb + '/products/' + product['id'] + '/skus', json={'code': 'source-only', 'name': 'Source only', 'parameters': []}), 201)
    sources(client, pp, product_id=product['id'], sku_id=sku2['id'])
    sources(client, pp)
    error(client.delete(cb + '/products/' + product['id'] + '/skus/' + sku2['id']), 409, 'sku_in_use')


def test_assignment_history_survives_multiple_reassignments(client, project_api, brand_api, register):
    _, pp, *_, cb, brand = project_api
    member, _, _ = join(client, register, cb, brand_api[-1], 'member')
    auth(client, brand_api[-1])
    row = task(client, pp, assignee_id=brand_api[-2]['id'])
    tp = pp + '/tasks/' + row['id']
    row = ok(client.patch(tp, json={'version': row['version'], 'assignee_id': member['id']}))
    row = ok(client.patch(tp, json={'version': row['version'], 'assignee_id': brand_api[-2]['id']}))
    assert [h['assignee_id'] for h in row['assignment_history']] == [brand_api[-2]['id'], member['id'], brand_api[-2]['id']]


def test_cleanup_retries_at_app_startup_and_missing_file_is_success(client, catalog, database, tmp_path):
    from app.models import MediaCleanup
    from app.main import create_app
    from fastapi.testclient import TestClient
    root = tmp_path / 'private-images'
    root.mkdir(exist_ok=True)
    key = uuid4().hex + '.png'
    (root / key).write_bytes(b'private orphan')
    with database.sessions() as db:
        db.add(MediaCleanup(storage_key=key))
        db.add(MediaCleanup(storage_key=uuid4().hex + '.png'))
        db.commit()
    with TestClient(create_app(database=database)) as other:
        assert other.get('/health/live').status_code == 200
    with database.sessions() as db:
        assert db.scalar(select(MediaCleanup)) is None
    assert not (root / key).exists()


def test_concurrent_acceptance_serializes_image_proof_credit(client, project_api, brand_api, database):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from fastapi.testclient import TestClient
    from app.main import create_app
    _, pp, *_, cb, brand = project_api
    image = ok(upload(client, cb, brand), 201)
    pending = [submit(client, pp, task(client, pp), [image]) for _ in range(2)]
    barrier = Barrier(2)
    def review(pair):
        path, submission = pair
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, brand_api[-1])
            barrier.wait(timeout=10)
            return other.post(path + '/submissions/' + submission['id'] + '/review', json={'version': 2, 'decision': 'accepted'})
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(review, pending))
    assert sorted(r.status_code for r in responses) == [200, 409]
    assert next(r for r in responses if r.status_code == 409).json()['error']['code'] == 'delivery_media_reused'
    assert ok(client.get(pp))['deliverables'][0]['accepted_quantity'] == 1


@pytest.mark.parametrize('role', ['admin', 'member', 'viewer'])
def test_source_and_baseline_permissions_keep_existing_team_rules(client, project_api, brand_api, register, role):
    _, pp, *_, cb, brand = project_api
    user, _, _ = join(client, register, cb, brand_api[-1], role, role + '@example.com')
    current = ok(client.get(pp))
    response = client.post(pp + '/sources', json={'version': current['version'], 'reason': 'Team correction', 'reference_media_ids': []})
    if role == 'viewer':
        error(response, 403, 'forbidden')
    else:
        assert ok(response)['source_version'] == 2
    current = ok(client.get(pp))
    response = client.post(pp + '/delivery-baseline', json={'version': current['version'], 'deliverables': [{'title': 'No overwrite', 'content_type': 'image', 'required_quantity': 1}]})
    error(response, 409 if role == 'admin' else 403, 'delivery_baseline_exists' if role == 'admin' else 'forbidden')


@pytest.mark.parametrize('quantity', [0, -1, 1000, True, '2', None])
def test_invalid_quantities_never_mutate_project(client, project_api, quantity):
    _, pp, *_ = project_api
    before = ok(client.get(pp))
    error(client.post(pp + '/changes', json={'project_version': before['version'], 'title': 'No', 'reason': 'Reason', 'scope': 'Scope', 'delta_amount_minor': 0, 'deliverables': [{'title': 'Invalid', 'content_type': 'article', 'required_quantity': quantity}]}), 422, 'invalid_input')
    assert ok(client.get(pp)) == before


def test_sources_validate_scope_and_optimistic_version_without_partial_history(client, project_api, brand_api):
    _, pp, *_, cb, brand = project_api
    product, sku = brand_api[3:5]
    before = ok(client.get(pp))
    error(client.post(pp + '/sources', json={'version': before['version'], 'reason': 'Invalid parents', 'sku_id': sku['id']}), 422, 'invalid_input')
    error(client.post(pp + '/sources', json={'version': before['version'], 'reason': 'Foreign product', 'product_id': str(uuid4())}), 404, 'product_not_found')
    error(client.post(pp + '/sources', json={'version': before['version'] + 1, 'reason': 'Stale'}), 409, 'version_conflict')
    assert ok(client.get(pp)) == before
    assert ok(client.get(pp + '/sources'))['total'] == 1


def test_cleanup_internal_failure_never_relabels_a_committed_delete(client, catalog, database, monkeypatch):
    from app.services import catalog_media
    from app.models import MediaCleanup
    base, brand, *_ = catalog
    image = ok(upload(client, base, brand), 201)
    def interrupted(*args, **kwargs):
        raise RuntimeError('unexpected cleanup failure')
    monkeypatch.setattr(catalog_media, 'retry_cleanup', interrupted)
    assert ok(client.delete(base + '/media/' + image['id'])) == {'ok': True}
    assert client.get(image['content_url']).status_code == 404
    with database.sessions() as db:
        assert db.scalar(select(MediaCleanup)) is not None


def test_approved_added_delivery_blocks_archive_until_explicit_acceptance(client, project_api):
    _, pp, *_, cb, brand = project_api
    images = [ok(upload(client, cb, brand), 201) for _ in range(3)]
    accept(client, pp, task(client, pp), images)
    assert ok(client.get(pp))['archive_blockers'] == []
    change = proposal(client, pp, deliverables=[{'title': 'New article', 'content_type': 'article', 'required_quantity': 2}])
    ok(client.post(pp + '/changes/' + change['id'] + '/review', json={'version': 1, 'decision': 'approved'}))
    current = ok(client.get(pp))
    assert current['archive_blockers'] == ['deliveries_incomplete']
    error(client.post(pp + '/archive', json={'version': current['version']}), 409, 'project_incomplete')
    new = task(client, pp, deliverable_id=current['deliverables'][1]['id'])
    accept(client, pp, new, images[:1], declared_quantity=2)
    current = ok(client.get(pp))
    assert not current['archive_blockers']
    ok(client.post(pp + '/archive', json={'version': current['version']}))


@pytest.mark.parametrize('operation', ['sources', 'approval'])
def test_closure_audit_failure_rolls_back_terms_sources_and_deliveries(client, project_api, database, operation):
    from sqlalchemy import text
    _, pp, *_ = project_api
    change = proposal(client, pp, deliverables=[{'title': 'Not committed', 'content_type': 'article', 'required_quantity': 1}]) if operation == 'approval' else None
    before = ok(client.get(pp))
    history = ok(client.get(pp + '/sources'))
    action = 'brand.change.review' if change else 'brand.project.sources'
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_closure_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text(f"CREATE TRIGGER reject_closure_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = '{action}') EXECUTE FUNCTION reject_closure_audit()"))
    response = client.post(pp + '/changes/' + change['id'] + '/review', json={'version': 1, 'decision': 'approved'}) if change else client.post(pp + '/sources', json={'version': before['version'], 'reason': 'Must rollback'})
    error(response, 503, 'database_unavailable')
    assert ok(client.get(pp)) == before
    assert ok(client.get(pp + '/sources')) == history
    if change:
        assert ok(client.get(pp + '/changes'))['items'] == [change]


def test_captured_terms_are_authoritative_when_only_task_execution_advanced(client, project_api):
    _, pp, project, *_ = project_api
    captured = {'project_version': project['version'], 'terms_version': project['terms_version'],
                'title': 'Previously opened form', 'reason': 'New format', 'scope': 'New scope', 'delta_amount_minor': 0}
    row = task(client, pp)
    ok(client.patch(pp + '/tasks/' + row['id'], json={'version': row['version'], 'status': 'in_progress'}))
    current = ok(client.get(pp))
    assert current['version'] > captured['project_version'] and current['terms_version'] == captured['terms_version']
    change = ok(client.post(pp + '/changes', json=captured), 201)
    assert change['base_terms_version'] == captured['terms_version']
    assert ok(client.get(pp))['version'] == current['version'] + 1
    # Old clients still need a fresh broad revision when they omit terms_version.
    error(client.post(pp + '/changes', json={k: v for k, v in captured.items() if k != 'terms_version'}), 409, 'version_conflict')
    sources(client, pp)
    before = ok(client.get(pp))
    error(client.post(pp + '/changes', json={**captured, 'project_version': before['version']}), 409, 'version_conflict')
    assert ok(client.get(pp)) == before


def test_member_handover_cannot_implicitly_review_a_pending_submission(client, project_api, brand_api, register):
    _, pp, *_, cb, brand = project_api
    maker, _, membership = join(client, register, cb, brand_api[-1], 'member', 'maker@example.com')
    writer, token, _ = join(client, register, cb, brand_api[-1], 'member', 'writer@example.com')
    auth(client, brand_api[-1])
    row = task(client, pp, assignee_id=maker['id'])
    tp, sub = submit(client, pp, row, [ok(upload(client, cb, brand), 201)])
    wb = '/api/v1/workspaces/' + cb.split('/')[4]
    ok(client.patch(wb + '/members/' + membership['id'], json={'role': 'viewer'}))
    before = ok(client.get(pp))
    row = ok(client.get(pp + '/tasks'))['items'][0]
    auth(client, token)
    error(client.patch(tp, json={'version': row['version'], 'assignee_id': writer['id']}), 403, 'forbidden')
    assert ok(client.get(pp)) == before
    assert ok(client.get(tp + '/submissions'))['items'][0]['decision'] == 'pending'
    auth(client, brand_api[-1])
    ok(client.post(tp + '/submissions/' + sub['id'] + '/review', json={'version': row['version'], 'decision': 'changes_requested', 'comment': 'Return for explicit handover'}))
    row = ok(client.get(pp + '/tasks'))['items'][0]
    auth(client, token)
    reassigned = ok(client.patch(tp, json={'version': row['version'], 'assignee_id': writer['id']}))
    assert reassigned['assignee_id'] == writer['id'] and not reassigned['handover_required']


def lose_assignee(client, cb, membership, maker_token, owner_token, action):
    wb = '/api/v1/workspaces/' + cb.split('/')[4]
    if action == 'leave':
        auth(client, maker_token)
        ok(client.post(wb + '/leave'))
        auth(client, owner_token)
    elif action == 'remove':
        ok(client.delete(wb + '/members/' + membership['id']))
    else:
        ok(client.patch(wb + '/members/' + membership['id'], json={'role': 'viewer'}))


@pytest.mark.parametrize('action', ['downgrade', 'remove', 'leave'])
@pytest.mark.parametrize('replace', [False, True], ids=['retain-ineligible', 'replace-eligible'])
def test_cancelled_restore_rechecks_assignee_and_preserves_history(client, project_api, brand_api, register, action, replace):
    _, pp, *_, cb, brand = project_api
    maker, maker_token, membership = join(client, register, cb, brand_api[-1], 'member', 'cancelled-maker@example.com')
    auth(client, brand_api[-1])
    row = task(client, pp, assignee_id=maker['id'])
    tp = pp + '/tasks/' + row['id']
    cancelled = ok(client.patch(tp, json={'version': row['version'], 'status': 'cancelled'}))
    lose_assignee(client, cb, membership, maker_token, brand_api[-1], action)
    assert ok(client.get(pp + '/tasks'))['items'][0] == cancelled
    payload = {'version': cancelled['version'], 'status': 'todo'}
    if replace:
        payload['assignee_id'] = brand_api[-2]['id']
    restored = ok(client.patch(tp, json=payload))
    assert restored['status'] == 'todo' and restored['version'] == cancelled['version'] + 1
    assert restored['previous_assignee_id'] == maker['id']
    assert restored['previous_assignee_name'] == maker['name']
    assert restored['assignment_history'][:-1] == cancelled['assignment_history']
    assert restored['handover_required'] is (not replace)
    if replace:
        assert restored['assignee_id'] == brand_api[-2]['id'] and restored['handover_reason'] == ''
        acknowledged = ok(client.post(tp + '/acknowledge-sources', json={'version': restored['version'], 'source_version': 1}))
        assert acknowledged['assignee_id'] == brand_api[-2]['id']
    else:
        assert restored['assignee_id'] == maker['id'] and restored['assignee_name'] == maker['name']
        assert restored['handover_reason'] == 'assignee_ineligible'
        assert restored['assignment_history'][-1]['reason'] == 'restored_assignee_ineligible'
        assert 'handover_required' in ok(client.get(pp))['archive_blockers']
        before = ok(client.get(pp))
        error(client.post(tp + '/acknowledge-sources', json={'version': restored['version'], 'source_version': 1}), 409, 'handover_required')
        image = ok(upload(client, cb, brand), 201)
        error(client.post(tp + '/submissions', json={'version': restored['version'], 'media_ids': [image['id']]}), 409, 'handover_required')
        assert ok(client.get(pp)) == before
        assert ok(client.get(pp + '/tasks'))['items'][0] == restored


@pytest.mark.parametrize('assigned', [False, True], ids=['unassigned', 'eligible'])
def test_cancelled_restore_preserves_valid_or_null_assignee(client, project_api, brand_api, assigned):
    _, pp, *_ = project_api
    identifier = brand_api[-2]['id'] if assigned else None
    row = task(client, pp, assignee_id=identifier)
    tp = pp + '/tasks/' + row['id']
    cancelled = ok(client.patch(tp, json={'version': row['version'], 'status': 'cancelled'}))
    restored = ok(client.patch(tp, json={'version': cancelled['version'], 'status': 'todo'}))
    assert restored['assignee_id'] == identifier
    assert not restored['handover_required'] and restored['handover_reason'] == ''
    assert restored['assignment_history'] == cancelled['assignment_history']
    assert restored['previous_assignee_id'] == cancelled['previous_assignee_id']
    acknowledged = ok(client.post(tp + '/acknowledge-sources', json={'version': restored['version'], 'source_version': 1}))
    assert acknowledged['assignee_id'] == identifier


@pytest.mark.parametrize('action', ['downgrade', 'remove', 'leave'])
def test_source_ack_rechecks_assignee_when_legacy_handover_flag_is_missing(client, project_api, brand_api, register, database, action):
    from app.models import BrandTask
    _, pp, *_, cb, brand = project_api
    maker, maker_token, membership = join(client, register, cb, brand_api[-1], 'member', 'legacy-maker@example.com')
    auth(client, brand_api[-1])
    row = task(client, pp, assignee_id=maker['id'])
    lose_assignee(client, cb, membership, maker_token, brand_api[-1], action)
    sources(client, pp)
    # Represent already persisted pre-fix/legacy rows without a handover flag.
    with database.sessions() as db:
        stored = db.get(BrandTask, UUID(row['id']))
        stored.handover_required, stored.handover_reason = False, ''
        db.commit()
    before = ok(client.get(pp))
    stored = ok(client.get(pp + '/tasks'))['items'][0]
    assert stored['source_ack_required'] and not stored['handover_required']
    error(client.post(pp + '/tasks/' + row['id'] + '/acknowledge-sources', json={'version': stored['version'], 'source_version': before['source_version']}), 409, 'handover_required')
    assert ok(client.get(pp)) == before
    assert ok(client.get(pp + '/tasks'))['items'][0] == stored
