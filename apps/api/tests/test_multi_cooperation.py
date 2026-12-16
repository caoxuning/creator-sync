from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
from threading import Barrier
from uuid import UUID, uuid4

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError

from app.main import create_app
from test_brand import brand_api, brief_data, partner_data, project_api, task_create
from test_catalog import auth, catalog, error, join, ok
from test_catalog_media import upload
from test_content_plans import item_data, plan_data
from test_cooperations import action, confirm
from test_creator_production import picture, review, save, send, task
from test_cooperation_changes import decide, proposal as change_proposal


@pytest.fixture
def multi(client, brand_api):
    base, cb, brand, _, _, owner, token = brand_api
    plans = cb.removesuffix('/catalog') + '/content-plans'
    plan = ok(client.post(plans, json=plan_data(brand)), 201)
    plan_path = plans + '/' + plan['id']
    item = ok(client.post(plan_path + '/items', json=item_data(quantity=5, purpose='Launch', specification='Five images')), 201)
    ok(client.patch(plan_path, json={'version': 2, 'status': 'active'}))
    brief = ok(client.post(base + '/briefs/from-plan-item', json={'item_id': item['id']}))
    bp = base + '/briefs/' + brief['id']
    brief = ok(client.patch(bp, json={'version': brief['version'], 'status': 'ready'}))
    return {'base': base, 'cb': cb, 'brand': brand, 'bt': token, 'owner': owner,
            'bw': base.removesuffix('/brand'), 'brief': brief, 'bp': bp,
            'plan_path': plan_path, 'item': item}


def invite(client, c, register, label):
    creator, token = register(label + '@example.com', label)
    ws = ok(client.post('/api/v1/workspaces', json={'name': label, 'kind': 'creator'}))
    auth(client, c['bt'])
    partner = ok(client.post(c['base'] + '/partners', json=partner_data(name=label)), 201)
    brief = ok(client.get(c['bp']))
    row = ok(client.post(c['bw'] + '/cooperations', json={
        'brief_id': brief['id'], 'brief_version': brief['version'], 'partner_id': partner['id'],
        'creator_workspace_id': ws['id'], 'share_product_facts': False, 'shared_media_ids': [],
    }), 201)
    return {**c, 'row': row, 'ct': token, 'creator': creator, 'cw': '/api/v1/workspaces/' + ws['id'],
            'brief': {**brief, 'version': row['brief_version']}}


def quote(client, c, quantity):
    ok(action(client, c, '/respond', decision='accepted'))
    row = ok(action(client, c, '/quotes', amount_minor=12345, due_date='2028-03-31',
                    scope='Allocated images', revision_limit=2, notes='', quantity=quantity))
    assert row['quotes'][-1]['quantity'] == quantity
    return ok(action(client, c, '/quotes/' + row['quotes'][-1]['id'] + '/submit'))


def execution(client, c):
    auth(client, c['bt'])
    return ok(client.get(c['plan_path'] + '/items'))['items'][0]


def deliver(client, c, project_id, quantity, delivery_id=None):
    c = {**c, 'pp': c['base'] + '/projects/' + project_id,
         'p': c['cw'] + '/production/projects/' + project_id}
    auth(client, c['ct'])
    t = task(client, c, **({'deliverable_id': delivery_id} if delivery_id else {}))
    media = [ok(picture(client, c), 201) for _ in range(quantity)]
    t = ok(send(client, c, ok(save(client, c, t, media))))
    ok(review(client, c, t, 'accepted'))
    return c


def test_five_images_split_two_three_independent_archive_and_plan_projection(client, multi, register, database):
    c = multi
    a, b = invite(client, c, register, 'StudioA'), invite(client, c, register, 'StudioB')
    qa, qb = quote(client, a, 2), quote(client, b, 3)
    pa = ok(confirm(client, a, qa))['project_id']
    # A lifecycle edit must not invalidate B's unmodified demand snapshot.
    auth(client, c['bt'])
    after_a = ok(client.get(c['bp']))
    assert after_a['demand_version'] == c['brief']['demand_version']
    assert (after_a['allocated_quantity'], after_a['unallocated_quantity']) == (2, 3)
    assert after_a['status'] == 'ready'
    assert ok(client.get(b['bw'] + '/cooperations/' + b['row']['id']))['status'] == 'accepted'
    pb = ok(confirm(client, b, qb))['project_id']
    assert ok(confirm(client, a, qa))['project_id'] == pa
    assert ok(confirm(client, b, qb))['project_id'] == pb
    brief = ok(client.get(c['bp']))
    assert brief['project_id'] is None and len(brief['orders']) == 2
    assert sorted(o['quantity'] for o in brief['orders']) == [2, 3]
    assert all(o['reconciled'] for o in brief['orders'])
    assert all(set(o) == {'project_id', 'proposal_id', 'title', 'partner_name', 'status', 'quantity', 'accepted_quantity', 'reconciled'} for o in brief['orders'])
    assert (brief['allocated_quantity'], brief['unallocated_quantity'], brief['accepted_quantity']) == (5, 0, 0)
    for pid, quantity in [(pa, 2), (pb, 3)]:
        p = ok(client.get(c['base'] + '/projects/' + pid))
        assert p['allocated_quantity'] == quantity and p['engagement_id'] == brief['engagement_id']
        assert p['deliverables'][0]['required_quantity'] == quantity
        assert p['scope_snapshot']['brief']['quantity'] == 5
        assert p['scope_snapshot']['external_quote']['quantity'] == quantity
    aa = deliver(client, a, pa, 2)
    p = ok(client.get(aa['p']))
    ok(client.post(aa['p'] + '/complete', json={'version': p['version']}))
    auth(client, c['bt'])
    pp = aa['pp']
    p = ok(client.get(pp))
    ok(client.post(pp + '/archive', json={'version': p['version']}))
    item = execution(client, c)
    assert item['execution_status'] == 'partially_fulfilled' and item['accepted_quantity'] == 2
    assert item['status'] == 'planned' and item['order_count'] == 2 and item['project_id'] is None
    bb = deliver(client, b, pb, 3)
    assert execution(client, c)['execution_status'] == 'fulfilled'
    auth(client, b['ct'])
    p = ok(client.get(bb['p']))
    ok(client.post(bb['p'] + '/complete', json={'version': p['version']}))
    auth(client, c['bt'])
    p = ok(client.get(bb['pp']))
    ok(client.post(bb['pp'] + '/archive', json={'version': p['version']}))
    assert execution(client, c)['execution_status'] == 'archived'
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM order_allocations')) == 2


def test_plan_execution_reports_current_brief_demand_definition_without_rewriting_plan(client, multi):
    c = multi
    current = execution(client, c)
    brief = ok(client.patch(c['bp'], json={'version': c['brief']['version'], 'quantity': 3, 'content_type': 'article'}))
    partner = ok(client.post(c['base'] + '/partners', json=partner_data(name='Article studio')), 201)
    proposal = ok(client.post(c['bp'] + '/proposals', json={'partner_id': partner['id'], 'amount_minor': 100, 'due_date': '2028-03-31'}), 201)
    project = ok(client.post(c['bp'] + '/start-project', json={'version': brief['version'], 'proposal_id': proposal['id'], 'proposal_version': 1}))
    pp = c['base'] + '/projects/' + project['id']
    t = task_create(client, pp)
    proof = ok(upload(client, c['cb'], c['brand']), 201)
    submission = ok(client.post(pp + '/tasks/' + t['id'] + '/submissions', json={'version': 1, 'media_ids': [proof['id']], 'declared_quantity': 3}), 201)
    ok(client.post(pp + '/tasks/' + t['id'] + '/submissions/' + submission['id'] + '/review', json={'version': 2, 'decision': 'accepted'}))
    item = execution(client, c)
    calendar = ok(client.get(c['bw'] + '/content-plans/calendar', params={'from_date': '2028-02-29', 'to_date': '2028-02-29'}))['items'][0]
    for row in [item, calendar]:
        assert (row['quantity'], row['content_type']) == (5, 'image')
        assert (row['allocated_quantity'], row['unallocated_quantity'], row['accepted_quantity'], row['order_count']) == (3, 0, 3, 1)
        assert row['execution_status'] == 'fulfilled' and row['project_id'] == project['id']
        assert (row.get('demand_quantity'), row.get('demand_content_type')) == (3, 'article')
    assert (current['demand_quantity'], current['demand_content_type']) == (5, 'image')
    assert item['status'] == 'planned' and item['version'] == c['item']['version']


def test_order_projection_identifies_confirmed_proposals_by_id_not_duplicate_names(client, multi):
    c = multi
    partners = [ok(client.post(c['base'] + '/partners', json=partner_data(name='Same studio name')), 201) for _ in range(2)]
    proposals = [ok(client.post(c['bp'] + '/proposals', json={'partner_id': p['id'], 'amount_minor': 100, 'due_date': '2028-03-31', 'quantity': q}), 201) for p, q in [(partners[0], 2), (partners[0], 1), (partners[1], 3)]]
    expected = {}
    for proposal in [proposals[0], proposals[2]]:
        brief = ok(client.get(c['bp']))
        project = ok(client.post(c['bp'] + '/start-project', json={'version': brief['version'], 'proposal_id': proposal['id'], 'proposal_version': 1}))
        expected[project['id']] = proposal['id']
        partial = ok(client.get(c['bp']))
        assert {o['project_id']: o.get('proposal_id') for o in partial['orders']} == expected
    brief = ok(client.get(c['bp']))
    item = execution(client, c)
    calendar = ok(client.get(c['bw'] + '/content-plans/calendar', params={'from_date': '2028-02-29', 'to_date': '2028-02-29'}))['items'][0]
    detail = ok(client.get(c['base'] + '/engagements/' + brief['engagement_id']))
    for row in [brief, item, calendar, detail['briefs'][0]]:
        assert {o['project_id']: o['proposal_id'] for o in row['orders']} == expected
        assert all(set(o) == {'project_id', 'proposal_id', 'title', 'partner_name', 'status', 'quantity', 'accepted_quantity', 'reconciled'} for o in row['orders'])
        assert {o['partner_name'] for o in row['orders']} == {'Same studio name'}
        assert proposals[1]['id'] not in {o['proposal_id'] for o in row['orders']}
        assert (row['allocated_quantity'], row['unallocated_quantity'], row['accepted_quantity']) == (5, 0, 0)


@pytest.mark.parametrize('quantities,expected', [((2, 3), [200, 200]), ((3, 3), [200, 409])])
def test_concurrent_allocations_fit_or_conflict_without_revoking_sibling(client, multi, register, database, quantities, expected):
    c = multi
    parties = [invite(client, c, register, 'ConcurrentA'), invite(client, c, register, 'ConcurrentB')]
    rows = [quote(client, party, quantity) for party, quantity in zip(parties, quantities)]
    barrier = Barrier(2)

    def run(pair):
        party, row = pair
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as http:
            http.cookies.set('bcp_session', c['bt'])
            q = row['quotes'][-1]
            barrier.wait(timeout=10)
            return http.post(c['bw'] + '/cooperations/' + row['id'] + '/quotes/' + q['id'] + '/confirm',
                             json={'version': row['version'], 'brief_version': row['brief_version'], 'quote_version': q['version']}).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(run, zip(parties, rows))) == expected
    auth(client, c['bt'])
    brief = ok(client.get(c['bp']))
    assert brief['allocated_quantity'] == (5 if expected == [200, 200] else 3)
    for row in rows:
        current = ok(client.get(c['bw'] + '/cooperations/' + row['id']))
        assert current['status'] in {'confirmed', 'accepted'}
        assert not any(e['action'] == 'revoked.project_confirmed' for e in current['events'])


def test_demand_real_changes_stale_invitation_and_allocated_freeze(client, multi, register):
    c = multi
    a = invite(client, c, register, 'Stale')
    qa = quote(client, a, 2)
    auth(client, c['bt'])
    unchanged = ok(client.patch(c['bp'], json={'version': c['brief']['version'], 'title': c['brief']['title']}))
    assert unchanged['demand_version'] == c['brief']['demand_version']
    changed = ok(client.patch(c['bp'], json={'version': unchanged['version'], 'requirements': 'New real demand'}))
    assert changed['demand_version'] == c['brief']['demand_version'] + 1
    assert confirm(client, a, qa).status_code == 409
    b = invite(client, c, register, 'Fresh')
    ok(confirm(client, b, quote(client, b, 2)))
    auth(client, c['bt'])
    current = ok(client.get(c['bp']))
    for patch in [{'quantity': 6}, {'requirements': 'Rewrite'}, {'reference_media_ids': [str(uuid4())]}, {'status': 'archived'}]:
        assert client.patch(c['bp'], json={'version': current['version'], **patch}).status_code == 409
    same = ok(client.patch(c['bp'], json={'version': current['version'], 'quantity': 5, 'requirements': current['requirements']}))
    assert same['demand_version'] == current['demand_version']
    ip = c['plan_path'] + '/items/' + c['item']['id']
    assert client.patch(ip, json={'version': 1, 'quantity': 6}).status_code == 409
    assert client.patch(ip, json={'version': 1, 'title': 'Unseen definition'}).status_code == 409
    item = ok(client.patch(ip, json={'version': 1, 'quantity': 5, 'title': c['item']['title']}))
    item = ok(client.patch(ip, json={'version': item['version'], 'status': 'cancelled'}))
    assert item['allocated_quantity'] == 2 and item['status'] == 'cancelled'


def test_engagement_contract_permissions_brand_scope_and_no_crossparty_leaks(client, multi, register):
    c = multi
    auth(client, c['bt'])
    path = c['base'] + '/engagements'
    e = ok(client.get(path + '/' + c['brief']['engagement_id']))
    assert set(e) == {'id', 'workspace_id', 'brand_id', 'title', 'description', 'version', 'created_at', 'updated_at', 'brief_count', 'order_count', 'briefs', 'orders'}
    assert e['brief_count'] == 1 and e['order_count'] == 0
    created = ok(client.post(path, json={'brand_id': c['brand']['id'], 'title': 'Explicit group', 'description': 'Brand private'}), 201)
    attached = ok(client.post(c['base'] + '/briefs', json=brief_data(c['brand'], engagement_id=created['id'])), 201)
    assert attached['engagement_id'] == created['id']
    assert ok(client.get(path, params={'q': 'Explicit', 'brand_id': c['brand']['id'], 'limit': 1}))['total'] == 1
    assert ok(client.get(path, params={'q': 'Explicit', 'offset': 1}))['items'] == []
    other_brand = ok(client.post(c['cb'] + '/brands', json={'name': 'Other'}), 201)
    assert client.post(c['base'] + '/briefs', json=brief_data(other_brand, engagement_id=created['id'])).status_code == 404
    a, b = invite(client, c, register, 'PrivateA'), invite(client, c, register, 'PrivateB')
    pa = ok(confirm(client, a, quote(client, a, 2)))['project_id']
    pb = ok(confirm(client, b, quote(client, b, 3)))['project_id']
    auth(client, a['ct'])
    assert client.get(path + '/' + e['id']).status_code == 404
    assert client.get(a['cw'] + '/brand/engagements').status_code == 403
    assert client.get(a['cw'] + '/production/projects/' + pb).status_code == 404
    own = ok(client.get(a['cw'] + '/production/projects/' + pa))
    assert b['row']['id'] not in str(own) and pb not in str(own) and 'PrivateB' not in str(own)
    _, viewer, _ = join(client, register, c['cb'], c['bt'], 'viewer', 'group-viewer@example.com')
    auth(client, viewer)
    assert ok(client.get(path + '/' + e['id']))['order_count'] == 2
    assert client.post(path, json={'brand_id': c['brand']['id'], 'title': 'No'}).status_code == 403


def test_internal_split_uses_same_capacity_and_immutable_allocation(client, multi, database):
    c = multi
    projects = []
    for name, quantity in [('InternalA', 2), ('InternalB', 3)]:
        partner = ok(client.post(c['base'] + '/partners', json=partner_data(name=name)), 201)
        proposal = ok(client.post(c['bp'] + '/proposals', json={'partner_id': partner['id'], 'amount_minor': 99, 'due_date': '2028-03-31', 'quantity': quantity}), 201)
        brief = ok(client.get(c['bp']))
        request = {'version': brief['version'], 'proposal_id': proposal['id'], 'proposal_version': proposal['version']}
        project = ok(client.post(c['bp'] + '/start-project', json=request))
        assert ok(client.post(c['bp'] + '/start-project', json=request))['id'] == project['id']
        projects.append(project)
    assert [p['allocated_quantity'] for p in projects] == [2, 3]
    with database.engine.begin() as conn:
        for sql in ['UPDATE order_allocations SET quantity=1', 'DELETE FROM order_allocations']:
            with pytest.raises(IntegrityError), conn.begin_nested():
                conn.execute(text(sql))


def test_k_additional_deliveries_never_credit_procurement_baseline(client, multi, register):
    c = invite(client, multi, register, 'ExtraScope')
    pid = ok(confirm(client, c, quote(client, c, 2)))['project_id']
    c = {**c, 'pp': c['base'] + '/projects/' + pid, 'p': c['cw'] + '/production/projects/' + pid}
    auth(client, c['ct'])
    change = ok(change_proposal(client, c, deliverables=[{'title': 'Extra K images', 'content_type': 'image', 'required_quantity': 5}]), 201)
    change = ok(decide(client, c, change, 'brand'))
    ok(decide(client, c, change, 'creator'))
    auth(client, c['ct'])
    p = ok(client.get(c['p']))
    extra = next(d for d in p['deliverables'] if d['title'] == 'Extra K images')
    deliver(client, c, pid, 5, extra['id'])
    item = execution(client, c)
    assert item['accepted_quantity'] == 0 and item['allocated_quantity'] == 2 and item['unallocated_quantity'] == 3
    assert item['execution_status'] == 'in_production'
    deliver(client, c, pid, 2)
    assert execution(client, c)['accepted_quantity'] == 2


def test_internal_and_external_orders_share_capacity_and_default_is_full_not_remaining(client, multi, register):
    c = multi
    a = invite(client, c, register, 'External')
    qa = quote(client, a, 3)
    auth(client, c['bt'])
    partner = ok(client.post(c['base'] + '/partners', json=partner_data(name='Internal')), 201)
    q = ok(client.post(c['bp'] + '/proposals', json={'partner_id': partner['id'], 'amount_minor': 50, 'quantity': 2, 'due_date': '2028-03-31'}), 201)
    p = ok(client.post(c['bp'] + '/start-project', json={'version': c['brief']['version'], 'proposal_id': q['id'], 'proposal_version': 1}))
    assert p['allocated_quantity'] == 2
    other = ok(client.post(c['base'] + '/partners', json=partner_data(name='Full default')), 201)
    default = ok(client.post(c['bp'] + '/proposals', json={'partner_id': other['id'], 'amount_minor': 1, 'due_date': '2028-03-31'}), 201)
    assert default['quantity'] == 5
    current = ok(client.get(c['bp']))
    error(client.post(c['bp'] + '/start-project', json={'version': current['version'], 'proposal_id': default['id'], 'proposal_version': 1}), 409, 'allocation_capacity_exceeded')
    assert ok(confirm(client, a, qa))['project_id'] != p['id']
    assert ok(client.get(c['bp']))['allocated_quantity'] == 5


@pytest.mark.parametrize('quantity', [0, -1, 1000, 1.5, '2', True, None])
def test_quantities_are_strict_positive_integers(client, multi, register, quantity):
    c = invite(client, multi, register, 'Validation')
    ok(action(client, c, '/respond', decision='accepted'))
    response = action(client, c, '/quotes', amount_minor=1, due_date='2028-03-31', scope='Valid', revision_limit=0, notes='', quantity=quantity)
    error(response, 422, 'invalid_input')
    auth(client, c['bt'])
    partner = ok(client.post(c['base'] + '/partners', json=partner_data(name='Validation internal')), 201)
    error(client.post(c['bp'] + '/proposals', json={'partner_id': partner['id'], 'amount_minor': 1, 'due_date': '2028-03-31', 'quantity': quantity}), 422, 'invalid_input')


def test_one_proof_cannot_satisfy_two_allocations_of_same_demand(client, multi):
    c = multi
    projects = []
    for quantity, label in [(2, 'ProofA'), (3, 'ProofB')]:
        partner = ok(client.post(c['base'] + '/partners', json=partner_data(name=label)), 201)
        q = ok(client.post(c['bp'] + '/proposals', json={'partner_id': partner['id'], 'amount_minor': 10, 'due_date': '2028-03-31', 'quantity': quantity}), 201)
        brief = ok(client.get(c['bp']))
        projects.append(ok(client.post(c['bp'] + '/start-project', json={'version': brief['version'], 'proposal_id': q['id'], 'proposal_version': 1})))
    images = [ok(upload(client, c['cb'], c['brand']), 201)['id'] for _ in range(4)]
    for index, ids in enumerate([images[:2], images[1:]]):
        pp = c['base'] + '/projects/' + projects[index]['id']
        t = task_create(client, pp)
        response = client.post(pp + '/tasks/' + t['id'] + '/submissions', json={'version': 1, 'media_ids': ids})
        if index:
            error(response, 409, 'delivery_media_reused')
        else:
            s = ok(response, 201)
            ok(client.post(pp + '/tasks/' + t['id'] + '/submissions/' + s['id'] + '/review', json={'version': 2, 'decision': 'accepted'}))
    assert execution(client, c)['accepted_quantity'] == 2


def test_partner_notes_do_not_revise_a_confirmed_partial_proposal(client, multi):
    c = multi
    partner = ok(client.post(c['base'] + '/partners', json=partner_data(name='Frozen quote')), 201)
    proposal = ok(client.post(c['bp'] + '/proposals', json={'partner_id': partner['id'], 'quantity': 2, 'amount_minor': 10, 'due_date': '2028-03-31'}), 201)
    p = ok(client.post(c['bp'] + '/start-project', json={'version': c['brief']['version'], 'proposal_id': proposal['id'], 'proposal_version': 1}))
    ok(client.patch(c['base'] + '/partners/' + partner['id'], json={'version': partner['version'], 'notes': 'Later partner notes'}))
    stored = ok(client.get(c['bp'] + '/proposals'))['items'][0]
    assert stored == proposal
    assert ok(client.get(c['base'] + '/projects/' + p['id']))['scope_snapshot'] == p['scope_snapshot']


def test_proven_same_creator_cannot_bypass_single_order_with_internal_partner_alias(client, multi, register):
    c = invite(client, multi, register, 'OneCreator')
    ok(confirm(client, c, quote(client, c, 2)))
    auth(client, c['bt'])
    alias = ok(client.post(c['base'] + '/partners', json=partner_data(name='Same creator alias')), 201)
    other = ok(client.post(c['base'] + '/briefs', json=brief_data(c['brand'])), 201)
    other = ok(client.patch(c['base'] + '/briefs/' + other['id'], json={'version': 1, 'status': 'ready'}))
    link = ok(client.post(c['bw'] + '/cooperations', json={'brief_id': other['id'], 'brief_version': other['version'], 'partner_id': alias['id'],
        'creator_workspace_id': c['cw'].split('/')[4], 'share_product_facts': False, 'shared_media_ids': []}), 201)
    alias_c = {**c, 'row': link}
    ok(action(client, alias_c, '/respond', decision='accepted'))
    auth(client, c['bt'])
    proposal = ok(client.post(c['bp'] + '/proposals', json={'partner_id': alias['id'], 'quantity': 3, 'amount_minor': 10, 'due_date': '2028-03-31'}), 201)
    current = ok(client.get(c['bp']))
    error(client.post(c['bp'] + '/start-project', json={'version': current['version'], 'proposal_id': proposal['id'], 'proposal_version': 1}), 409, 'project_already_started')
    assert ok(client.get(c['bp']))['allocated_quantity'] == 2


def migration_config(conn):
    config = Config(str(Path(__file__).parents[1] / 'alembic.ini'))
    config.set_main_option('script_location', str(Path(__file__).parents[1] / 'migrations'))
    config.attributes['connection'] = conn
    return config


def test_migration_tables_backfill_exact_snapshot_and_unknown_is_not_accepted(client, project_api, database):
    _, _, project, bp, brief, *_ = project_api
    with database.engine.begin() as conn:
        assert {'engagements', 'order_allocations'} <= set(inspect(conn).get_table_names())
        config = migration_config(conn)
        command.downgrade(config, '0010_cooperation_changes')
        before = dict(conn.execute(text('SELECT * FROM brand_projects')).mappings().one())
        # A historical project with no initial-delivery provenance must reserve demand,
        # but a later/manual baseline cannot be fabricated into original acceptance.
        conn.execute(text('DELETE FROM brand_source_media'))
        conn.execute(text('DELETE FROM brand_source_versions'))
        command.upgrade(config, 'head')
        after = dict(conn.execute(text('SELECT * FROM brand_projects')).mappings().one())
        assert after == before
        allocation = conn.execute(text('SELECT * FROM order_allocations')).mappings().one()
        assert allocation['quantity'] == 3 and allocation['reconciled'] is False and allocation['deliverable_id'] is None
    out = ok(client.get(bp))
    assert out['allocated_quantity'] == 3 and out['accepted_quantity'] == 0
    assert out['orders'][0]['reconciled'] is False


def test_migration_proves_original_delivery_and_does_not_pick_later_k_item(client, project_api, database):
    _, pp, project, bp, *_ = project_api
    original = project['deliverables'][0]['id']
    change = ok(client.post(pp + '/changes', json={'project_version': 1, 'title': 'K addition', 'reason': 'Later', 'scope': 'Extra', 'delta_amount_minor': 0,
        'deliverables': [{'title': project['title'], 'content_type': 'image', 'required_quantity': 3}]}), 201)
    ok(client.post(pp + '/changes/' + change['id'] + '/review', json={'version': 1, 'decision': 'approved'}))
    with database.engine.begin() as conn:
        config = migration_config(conn)
        command.downgrade(config, '0010_cooperation_changes')
        before = dict(conn.execute(text('SELECT * FROM brand_projects')).mappings().one())
        command.upgrade(config, 'head')
        allocation = conn.execute(text('SELECT * FROM order_allocations')).mappings().one()
        assert allocation['reconciled'] is True and str(allocation['deliverable_id']) == original
        assert allocation['quantity'] == 3
        assert dict(conn.execute(text('SELECT * FROM brand_projects')).mappings().one()) == before
    assert ok(client.get(bp))['accepted_quantity'] == 0


@pytest.mark.parametrize('snapshot', [{'brief': None}, {'brief': []}, {}, {'brief': {'quantity': '3'}}, {'brief': {'quantity': True}}, {'brief': {'quantity': 3.0}}])
def test_unknown_legacy_snapshot_is_reserved_without_invented_mapping(client, project_api, database, snapshot):
    _, _, project, bp, *_ = project_api
    with database.engine.begin() as conn:
        config = migration_config(conn)
        command.downgrade(config, '0010_cooperation_changes')
        conn.execute(text('UPDATE brand_projects SET scope_snapshot=CAST(:snapshot AS jsonb)'), {'snapshot': json.dumps(snapshot)})
        command.upgrade(config, 'head')
        allocation = conn.execute(text('SELECT * FROM order_allocations')).mappings().one()
        assert allocation['quantity'] == 3 and allocation['reconciled'] is False and allocation['deliverable_id'] is None
        assert conn.scalar(text('SELECT scope_snapshot FROM brand_projects')) == snapshot
    assert ok(client.get(bp))['accepted_quantity'] == 0


def test_downgrade_refuses_multi_order_loss_without_mutating_business(client, multi, register, database):
    from _migration_head import run_revision
    a, b = invite(client, multi, register, 'DownA'), invite(client, multi, register, 'DownB')
    ok(confirm(client, a, quote(client, a, 2)))
    ok(confirm(client, b, quote(client, b, 3)))
    with database.engine.begin() as conn:
        with pytest.raises(RuntimeError, match='multi|allocation|engagement'), conn.begin_nested():
            run_revision(conn, '0011_multi_cooperation', 'downgrade')
        assert conn.scalar(text('SELECT count(*) FROM brand_projects')) == 2
        assert conn.scalar(text('SELECT sum(quantity) FROM order_allocations')) == 5


@pytest.mark.parametrize('title,description', [
    ('Independent engagement title', ''),
    ('Campaign', 'Independent engagement description'),
    ('Independent engagement title', 'Independent engagement description'),
    ('Campaign', '  '),
])
def test_downgrade_refuses_unreconstructable_single_brief_engagement_metadata(client, brand_api, database, title, description):
    base, _, brand, *_ = brand_api
    engagement = ok(client.post(base + '/engagements', json={'brand_id': brand['id'], 'title': title, 'description': description}), 201)
    brief = ok(client.post(base + '/briefs', json=brief_data(brand, engagement_id=engagement['id'])), 201)
    with database.engine.begin() as conn:
        before_engagement = dict(conn.execute(text('SELECT * FROM engagements')).mappings().one())
        before_brief = dict(conn.execute(text('SELECT * FROM brand_briefs')).mappings().one())
        before_tables = set(inspect(conn).get_table_names())
        from alembic.script import ScriptDirectory
        current_head = ScriptDirectory.from_config(migration_config(conn)).get_current_head()
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head
        assert before_brief['engagement_id'] == before_engagement['id']
        assert str(before_brief['id']) == brief['id']
        assert conn.scalar(text('SELECT count(*) FROM brand_projects')) == 0
        with pytest.raises(RuntimeError, match='engagement'), conn.begin_nested():
            command.downgrade(migration_config(conn), '0010_cooperation_changes')
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head
        assert set(inspect(conn).get_table_names()) == before_tables
        assert dict(conn.execute(text('SELECT * FROM engagements')).mappings().one()) == before_engagement
        assert dict(conn.execute(text('SELECT * FROM brand_briefs')).mappings().one()) == before_brief


def test_reconstructable_single_brief_engagement_metadata_roundtrip(client, brand_api, database):
    base, _, brand, *_ = brand_api
    engagement = ok(client.post(base + '/engagements', json={'brand_id': brand['id'], 'title': 'Campaign', 'description': ''}), 201)
    brief = ok(client.post(base + '/briefs', json=brief_data(brand, engagement_id=engagement['id'])), 201)
    with database.engine.begin() as conn:
        before_brief = dict(conn.execute(text('SELECT * FROM brand_briefs')).mappings().one())
        config = migration_config(conn)
        command.downgrade(config, '0010_cooperation_changes')
        assert 'engagements' not in inspect(conn).get_table_names()
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == '0010_cooperation_changes'
        after_downgrade = dict(conn.execute(text('SELECT * FROM brand_briefs')).mappings().one())
        assert after_downgrade == {k: v for k, v in before_brief.items() if k not in {'engagement_id', 'demand_version'}}
        command.upgrade(config, 'head')
        restored = conn.execute(text('SELECT * FROM engagements')).mappings().one()
        assert (restored['title'], restored['description']) == ('Campaign', '')
        assert conn.scalar(text('SELECT id FROM brand_briefs')) == UUID(brief['id'])
