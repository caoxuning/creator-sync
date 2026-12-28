from concurrent.futures import ThreadPoolExecutor
import asyncio
from threading import Barrier
import time
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text

from app.main import create_app
from test_catalog import auth, error, join, ok
from test_catalog_media import image_bytes


def payload(**changes):
    return dict(title='Public title', description='Explicit public summary', content_type='image',
                quantity=3, amount_minor=10000, delivery_days=7, revision_limit=2,
                due_date=None, options=[], media_ids=[], **changes)


@pytest.fixture
def market(client, register):
    _, bt = register('market-brand@example.com')
    brand_ws = ok(client.post('/api/v1/workspaces', json={'name': 'Market brand', 'kind': 'client'}))
    bw = '/api/v1/workspaces/' + brand_ws['id']
    brand = ok(client.post(bw + '/catalog/brands', json={'name': 'Private brand'}), 201)
    _, ct = register('market-creator@example.com')
    creator = ok(client.post('/api/v1/workspaces', json={'name': 'Public studio', 'kind': 'creator'}))
    cw = '/api/v1/workspaces/' + creator['id']
    return dict(bt=bt, ct=ct, bw=bw, cw=cw, brand=brand, creator=creator)


def listing(client, m, kind='service', **changes):
    auth(client, m['bt'] if kind == 'demand' else m['ct'])
    path = (m['bw'] if kind == 'demand' else m['cw']) + '/marketplace/listings'
    row = ok(client.post(path, json={'kind': kind, 'payload': payload(), **changes}), 201)
    return path + '/' + row['id'], row


def publish(client, path, row):
    return ok(client.post(path + '/publish', json={'version': row['version'], 'rights_confirmed': True}))


def ready_brief(client, m):
    auth(client, m['bt'])
    path = m['bw'] + '/brand/briefs'
    row = ok(client.post(path, json={'brand_id': m['brand']['id'], 'title': 'Private demand',
        'objective': 'Private objective', 'requirements': 'Private requirements', 'channel': 'website', 'content_type': 'image',
        'quantity': 3, 'due_date': '2028-03-31'}), 201)
    return ok(client.patch(path + '/' + row['id'], json={'version': 1, 'status': 'ready'}))


def test_snapshot_edit_unpublish_and_anonymous_isolation(client, market):
    m = market
    path, row = listing(client, m)
    public = '/api/v1/marketplace/listings/' + row['id']
    assert client.get(public).status_code == 404
    row = publish(client, path, row)
    changed = payload()
    changed['title'] = 'Still private edit'
    row = ok(client.patch(path, json={'version': row['version'], 'payload': changed}))
    client.cookies.clear()
    out = ok(client.get(public))
    assert out['payload']['title'] == 'Public title'
    assert set(out) == {'id', 'workspace_id', 'kind', 'publisher_name', 'version', 'payload', 'available_quantity', 'published_at', 'heat'}
    assert 'market-creator@' not in str(out) and 'storage_key' not in str(out)
    assert client.get(path).status_code == 401
    auth(client, m['ct'])
    row = ok(client.post(path + '/unpublish', json={'version': row['version']}))
    response = client.get(public)
    assert response.status_code == 404 and 'no-store' in response.headers['cache-control']
    assert ok(client.get('/api/v1/marketplace/listings')) == {'items': [], 'total': 0}


def test_media_requires_explicit_snapshot_membership_and_strips_metadata(client, market):
    m = market
    path, row = listing(client, m, kind='work')
    assert client.post(path + '/publish', json={'version': 1, 'rights_confirmed': True}).status_code == 422
    media = ok(client.post(m['cw'] + '/marketplace/uploads', files={'file': ('../proof.png', image_bytes(), 'image/png')}), 201)
    assert set(media) == {'id', 'filename', 'width', 'height', 'mime_type'}
    p = payload()
    p['media_ids'] = [media['id']]
    row = ok(client.patch(path, json={'version': 1, 'payload': p}))
    row = publish(client, path, row)
    public = '/api/v1/marketplace/listings/' + row['id'] + '/media/' + media['id']
    client.cookies.clear()
    response = client.get(public)
    assert response.status_code == 200 and b'private-image-metadata' not in response.content
    assert client.get(m['cw'] + '/marketplace/media/' + media['id']).status_code == 401
    auth(client, m['bt'])
    assert client.get(m['bw'] + '/marketplace/media/' + media['id']).status_code == 404
    auth(client, m['ct'])
    p['media_ids'] = []
    row = ok(client.patch(path, json={'version': row['version'], 'payload': p}))
    assert client.get(public).status_code == 200
    ok(client.post(path + '/unpublish', json={'version': row['version']}))
    assert client.get(public).status_code == 404


@pytest.mark.parametrize('field,value', [('title', '\x00x'), ('quantity', True), ('amount_minor', 1.5), ('due_date', 0),
    ('options', [{'key': 'x', 'label': 'x', 'amount_minor': 0}, {'key': 'x', 'label': 'y', 'amount_minor': 1}])])
def test_strict_payload(client, market, field, value):
    m = market
    auth(client, m['ct'])
    data = payload()
    data[field] = value
    assert client.post(m['cw'] + '/marketplace/listings', json={'kind': 'service', 'payload': data}).status_code == 422


def test_consultation_snapshot_idempotence_private_brief_explicit_invite(client, market, database):
    m = market
    p = payload()
    p['options'] = [{'key': 'rush', 'label': 'Rush', 'amount_minor': 500}]
    path, row = listing(client, m, payload=p)
    row = publish(client, path, row)
    auth(client, m['bt'])
    cp = m['bw'] + '/marketplace/consultations'
    data = dict(service_id=row['id'], service_version=row['published_version'], brand_id=m['brand']['id'],
                title='Custom brief', requirements='Private consultation', due_date='2028-03-31',
                option_keys=['rush'], request_id=str(uuid4()))
    consultation = ok(client.post(cp, json=data), 201)
    assert consultation['reference_amount_minor'] == 10500
    assert consultation['cooperation_id'] is None
    assert ok(client.post(cp, json=data), 201)['id'] == consultation['id']
    error(client.post(cp, json={**data, 'requirements': 'Different'}), 409, 'marketplace_request_conflict')
    bp = m['bw'] + '/brand/briefs/' + consultation['brief_id']
    brief = ok(client.get(bp))
    assert brief['status'] == 'draft' and brief['quantity'] == 3 and brief['budget_minor'] == 10500
    auth(client, m['ct'])
    assert client.get(cp).status_code == 404
    assert client.get(bp).status_code == 404
    assert ok(client.get(m['cw'] + '/cooperations'))['total'] == 0
    auth(client, m['bt'])
    brief = ok(client.patch(bp, json={'version': brief['version'], 'status': 'ready'}))
    command = {'version': consultation['version'], 'brief_version': brief['version']}
    result = ok(client.post(cp + '/' + consultation['id'] + '/invite', json=command))
    assert result['cooperation_id']
    assert ok(client.post(cp + '/' + consultation['id'] + '/invite', json=command))['cooperation_id'] == result['cooperation_id']
    coop = ok(client.get(m['bw'] + '/cooperations/' + result['cooperation_id']))
    assert coop['status'] == 'pending' and coop['shared_media'] == [] and coop['shared_brief']['product_facts'] is None
    with database.engine.connect() as conn:
        partner = conn.execute(text('SELECT email, contact FROM brand_partners')).one()
        assert partner == (None, '')
        assert conn.scalar(text('SELECT count(*) FROM order_allocations')) == 0


def test_demand_application_invite_staleness_and_no_reservation(client, market, database):
    m = market
    brief = ready_brief(client, m)
    path, row = listing(client, m, 'demand', brief_id=brief['id'])
    row = publish(client, path, row)
    auth(client, m['ct'])
    ap = m['cw'] + '/marketplace/applications'
    data = {'listing_id': row['id'], 'listing_version': row['published_version'], 'message': 'Can deliver', 'quantity': 2}
    application = ok(client.post(ap, json=data), 201)
    assert application['source_current'] and application['status'] == 'submitted'
    assert ok(client.post(ap, json=data), 201)['id'] == application['id']
    error(client.post(ap, json={**data, 'message': 'Different'}), 409, 'marketplace_application_exists')
    auth(client, m['bt'])
    assert ok(client.get(path + '/applications'))['items'][0]['id'] == application['id']
    ip = m['bw'] + '/marketplace/applications/' + application['id'] + '/invite'
    command = {'version': application['version'], 'brief_version': brief['version']}
    result = ok(client.post(ip, json=command))
    assert result['status'] == 'invited'
    assert ok(client.post(ip, json=command))['cooperation_id'] == result['cooperation_id']
    assert ok(client.get('/api/v1/marketplace/listings/' + row['id']))['available_quantity'] == 3
    bp = m['bw'] + '/brand/briefs/' + brief['id']
    ok(client.patch(bp, json={'version': brief['version'], 'requirements': 'New demand'}))
    assert client.get('/api/v1/marketplace/listings/' + row['id']).status_code == 404
    assert not ok(client.get(path + '/applications'))['items'][0]['source_current']
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM order_allocations')) == 0


def test_consultation_concurrent_request_creates_one_brief(client, market, database):
    m = market
    path, row = listing(client, m)
    row = publish(client, path, row)
    data = dict(service_id=row['id'], service_version=row['published_version'], brand_id=m['brand']['id'],
                title='Concurrent', requirements='', due_date='2028-03-31', option_keys=[], request_id=str(uuid4()))
    barrier = Barrier(2)
    def run(_):
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as http:
            http.cookies.set('bcp_session', m['bt'])
            barrier.wait(timeout=10)
            response = http.post(m['bw'] + '/marketplace/consultations', json=data)
            return ok(response, 201)['id']
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert len(set(pool.map(run, range(2)))) == 1
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM brand_briefs')) == 1


def test_demand_publish_structured_fields_follow_current_private_brief(client, market):
    m = market
    brief = ready_brief(client, m)
    bp = m['bw'] + '/brand/briefs/' + brief['id']
    brief = ok(client.patch(bp, json={'version': brief['version'], 'content_type': 'article', 'quantity': 2,
                                     'budget_minor': 54321, 'due_date': '2028-04-30'}))
    path, row = listing(client, m, 'demand', brief_id=brief['id'])
    out = publish(client, path, row)['published']['payload']
    assert out['title'] == 'Public title' and out['description'] == 'Explicit public summary'
    assert (out['content_type'], out['quantity'], out['amount_minor'], out['due_date']) == ('article', 2, 54321, '2028-04-30')


@pytest.mark.parametrize('role', ['member', 'viewer', 'admin'])
def test_creator_roles_manager_only_service_publish_and_application(client, market, register, role):
    m = market
    _, token, _ = join(client, register, m['cw'], m['ct'], role, role + '-market@example.com')
    auth(client, token)
    root = m['cw'] + '/marketplace'
    response = client.post(root + '/listings', json={'kind': 'work', 'payload': payload()})
    if role == 'viewer':
        assert response.status_code == 403
    else:
        work = ok(response, 201)
        assert client.post(root + '/listings/' + work['id'] + '/publish', json={'version': 1, 'rights_confirmed': True}).status_code == (422 if role == 'admin' else 403)
    assert client.post(root + '/listings', json={'kind': 'service', 'payload': payload()}).status_code == (201 if role == 'admin' else 403)
    assert client.post(root + '/uploads', files={'file': ('proof.png', image_bytes(), 'image/png')}).status_code == (403 if role == 'viewer' else 201)
    assert client.post(root + '/applications', json={'listing_id': str(uuid4()), 'listing_version': 1, 'message': 'Offer', 'quantity': 1}).status_code == (404 if role == 'admin' else 403)


@pytest.mark.parametrize('role', ['member', 'viewer', 'admin'])
def test_brand_roles_publication_and_consultation(client, market, register, role):
    m = market
    brief = ready_brief(client, m)
    _, token, _ = join(client, register, m['bw'], m['bt'], role, role + '-brand-market@example.com')
    auth(client, token)
    root = m['bw'] + '/marketplace'
    response = client.post(root + '/listings', json={'kind': 'demand', 'brief_id': brief['id'], 'payload': payload()})
    if role == 'viewer':
        assert response.status_code == 403
    else:
        row = ok(response, 201)
        assert client.post(root + '/listings/' + row['id'] + '/publish', json={'version': 1, 'rights_confirmed': True}).status_code == (200 if role == 'admin' else 403)
    assert client.post(root + '/consultations', json=dict(service_id=str(uuid4()), service_version=1,
        brand_id=m['brand']['id'], title='Draft', requirements='', due_date='2028-03-31', option_keys=[], request_id=str(uuid4()))).status_code == (403 if role == 'viewer' else 404)


def test_service_current_snapshot_price_stale_version_and_retry_after_unpublish(client, market, database):
    m = market
    path, row = listing(client, m)
    row = publish(client, path, row)
    cp = m['bw'] + '/marketplace/consultations'
    data = dict(service_id=row['id'], service_version=row['published_version'], brand_id=m['brand']['id'],
        title='Custom', requirements='Private', due_date='2028-03-31', option_keys=[], request_id=str(uuid4()))
    auth(client, m['bt'])
    old = ok(client.post(cp, json=data), 201)
    auth(client, m['ct'])
    p = payload()
    p['amount_minor'] = 20000
    row = ok(client.patch(path, json={'version': row['version'], 'payload': p}))
    auth(client, m['bt'])
    assert ok(client.post(cp, json={**data, 'request_id': str(uuid4())}), 201)['reference_amount_minor'] == 10000
    auth(client, m['ct'])
    row = publish(client, path, row)
    auth(client, m['bt'])
    error(client.post(cp, json={**data, 'request_id': str(uuid4())}), 409, 'marketplace_version_conflict')
    brief = ok(client.get(m['bw'] + '/brand/briefs/' + old['brief_id']))
    brief = ok(client.patch(m['bw'] + '/brand/briefs/' + old['brief_id'], json={'version': brief['version'], 'status': 'ready'}))
    error(client.post(cp + '/' + old['id'] + '/invite', json={'version': 1, 'brief_version': brief['version']}), 409, 'marketplace_version_conflict')
    current_data = {**data, 'service_version': row['published_version'], 'request_id': str(uuid4())}
    assert ok(client.post(cp, json=current_data), 201)['reference_amount_minor'] == 20000
    auth(client, m['ct'])
    ok(client.post(path + '/unpublish', json={'version': row['version']}))
    auth(client, m['bt'])
    assert ok(client.post(cp, json=data), 201)['id'] == old['id']
    assert client.post(cp, json={**current_data, 'request_id': str(uuid4())}).status_code == 404
    assert ok(client.get(cp + '/' + old['id']))['service_snapshot']['payload']['amount_minor'] == 10000
    error(client.post(cp + '/' + old['id'] + '/invite', json={
        'version': old['version'], 'brief_version': brief['version']}), 404, 'marketplace_not_found')
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM cooperations')) == 0
        assert conn.scalar(text('SELECT count(*) FROM order_allocations')) == 0


def test_public_search_pagination_only_published_snapshot(client, market):
    m = market
    path, row = listing(client, m)
    row = publish(client, path, row)
    p = payload()
    p['title'] = 'Hidden banana'
    p['content_type'] = 'article'
    ok(client.patch(path, json={'version': row['version'], 'payload': p}))
    root = '/api/v1/marketplace/listings'
    assert ok(client.get(root, params={'q': 'Hidden'}))['total'] == 0
    assert ok(client.get(root, params={'q': 'PUBLIC', 'kind': 'service', 'content_type': 'image', 'limit': 1}))['total'] == 1
    assert ok(client.get(root, params={'offset': 1})) == {'items': [], 'total': 1}
    assert ok(client.get(root, params={'q': '%'}))['total'] == 0
    assert client.get(root, params={'q': '\x00'}).status_code == 422


@pytest.mark.parametrize('path', ['/api/v1/marketplace/listings', '/api/v1/marketplace/profiles'])
def test_marketplace_pagination_rejects_out_of_range_offset_without_database_error(client, path):
    for offset in (100001, 2**63, 10**20):
        error(client.get(path, params={'offset': offset}), 422, 'invalid_input')
    assert ok(client.get(path, params={'offset': 100000}))['total'] == 0
    assert client.get('/api/v1/marketplace/listings', params={'limit': 1}).status_code == 200


@pytest.mark.parametrize('action', ['withdraw', 'decline'])
def test_application_terminal_decisions_cannot_reopen_or_invite(client, market, action):
    m = market
    brief = ready_brief(client, m)
    path, row = listing(client, m, 'demand', brief_id=brief['id'])
    row = publish(client, path, row)
    auth(client, m['ct'])
    data = {'listing_id': row['id'], 'listing_version': row['published_version'], 'message': 'Offer', 'quantity': 1}
    application = ok(client.post(m['cw'] + '/marketplace/applications', json=data), 201)
    side = m['cw'] if action == 'withdraw' else m['bw']
    auth(client, m['ct'] if action == 'withdraw' else m['bt'])
    result = ok(client.post(side + '/marketplace/applications/' + application['id'] + '/' + action, json={'version': 1}))
    assert result['status'] == ('withdrawn' if action == 'withdraw' else 'declined')
    auth(client, m['ct'])
    assert ok(client.post(m['cw'] + '/marketplace/applications', json=data), 201)['status'] == result['status']
    auth(client, m['bt'])
    assert client.post(m['bw'] + '/marketplace/applications/' + result['id'] + '/invite', json={'version': result['version'], 'brief_version': brief['version']}).status_code == 409


def test_demand_republish_requires_fresh_application_no_old_invite(client, market):
    m = market
    brief = ready_brief(client, m)
    path, row = listing(client, m, 'demand', brief_id=brief['id'])
    row = publish(client, path, row)
    auth(client, m['ct'])
    data = {'listing_id': row['id'], 'listing_version': row['published_version'], 'message': 'Offer', 'quantity': 1}
    application = ok(client.post(m['cw'] + '/marketplace/applications', json=data), 201)
    auth(client, m['bt'])
    row = publish(client, path, row)
    assert not ok(client.get(path + '/applications'))['items'][0]['source_current']
    assert client.post(m['bw'] + '/marketplace/applications/' + application['id'] + '/invite', json={'version': 1, 'brief_version': brief['version']}).status_code == 409
    auth(client, m['ct'])
    error(client.post(m['cw'] + '/marketplace/applications', json={**data, 'listing_version': row['published_version']}), 409, 'marketplace_application_exists')


def test_current_remaining_quantity_and_partial_allocation_do_not_stale_demand(client, market):
    m = market
    brief = ready_brief(client, m)
    path, row = listing(client, m, 'demand', brief_id=brief['id'])
    row = publish(client, path, row)
    base = m['bw'] + '/brand'
    partner = ok(client.post(base + '/partners', json={'name': 'Internal', 'kind': 'team'}), 201)
    bp = base + '/briefs/' + brief['id']
    proposal = ok(client.post(bp + '/proposals', json={'partner_id': partner['id'], 'quantity': 1, 'amount_minor': 100, 'due_date': '2028-03-31'}), 201)
    ok(client.post(bp + '/start-project', json={'version': brief['version'], 'proposal_id': proposal['id'], 'proposal_version': 1}))
    public = '/api/v1/marketplace/listings/' + row['id']
    assert ok(client.get(public))['available_quantity'] == 2
    assert ok(client.get(bp))['demand_version'] == brief['demand_version']
    auth(client, m['ct'])
    data = {'listing_id': row['id'], 'listing_version': row['published_version'], 'message': 'Offer', 'quantity': 3}
    assert client.post(m['cw'] + '/marketplace/applications', json=data).status_code == 409
    assert ok(client.post(m['cw'] + '/marketplace/applications', json={**data, 'quantity': 2}), 201)['source_current']
    auth(client, m['bt'])
    second = ok(client.post(base + '/partners', json={'name': 'Internal second', 'kind': 'team'}), 201)
    proposal = ok(client.post(bp + '/proposals', json={'partner_id': second['id'], 'quantity': 2, 'amount_minor': 200, 'due_date': '2028-03-31'}), 201)
    current = ok(client.get(bp))
    ok(client.post(bp + '/start-project', json={'version': current['version'], 'proposal_id': proposal['id'], 'proposal_version': 1}))
    assert client.get(public).status_code == 404
    assert ok(client.get('/api/v1/marketplace/listings', params={'kind': 'demand'})) == {'items': [], 'total': 0}
    assert not ok(client.get(path + '/applications'))['items'][0]['source_current']


@pytest.mark.parametrize('target', ['consultation', 'application'])
def test_invitation_commit_failure_rolls_back_cooperation_partner_link_and_audit(client, market, database, target):
    m = market
    if target == 'consultation':
        path, row = listing(client, m)
        row = publish(client, path, row)
        auth(client, m['bt'])
        root = m['bw'] + '/marketplace/consultations'
        source = ok(client.post(root, json=dict(service_id=row['id'], service_version=row['published_version'],
            brand_id=m['brand']['id'], title='Draft', requirements='Private', due_date='2028-03-31', option_keys=[], request_id=str(uuid4()))), 201)
        bp = m['bw'] + '/brand/briefs/' + source['brief_id']
        brief = ok(client.patch(bp, json={'version': 1, 'status': 'ready'}))
    else:
        brief = ready_brief(client, m)
        path, row = listing(client, m, 'demand', brief_id=brief['id'])
        row = publish(client, path, row)
        auth(client, m['ct'])
        source = ok(client.post(m['cw'] + '/marketplace/applications', json={'listing_id': row['id'], 'listing_version': row['published_version'], 'message': 'Offer', 'quantity': 1}), 201)
        root = m['bw'] + '/marketplace/applications'
    auth(client, m['bt'])
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION fail_market_commit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'commit rejected'; END $$"))
        conn.execute(text("CREATE CONSTRAINT TRIGGER fail_market_commit AFTER INSERT ON cooperation_events DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fail_market_commit()"))
    response = client.post(root + '/' + source['id'] + '/invite', json={'version': 1, 'brief_version': brief['version']})
    assert response.status_code == 503
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM cooperations')) == 0
        assert conn.scalar(text('SELECT count(*) FROM brand_partners')) == 0
        assert conn.scalar(text("SELECT count(*) FROM audit_events WHERE action='cooperation.invited'")) == 0
        table = 'market_consultations' if target == 'consultation' else 'market_applications'
        assert conn.scalar(text(f'SELECT cooperation_id FROM {table}')) is None


def test_market_upload_commit_failure_removes_bytes(client, market, database, tmp_path):
    m = market
    auth(client, m['ct'])
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION fail_media_commit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'commit rejected'; END $$"))
        conn.execute(text('CREATE CONSTRAINT TRIGGER fail_media_commit AFTER INSERT ON marketplace_media DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fail_media_commit()'))
    assert client.post(m['cw'] + '/marketplace/uploads', files={'file': ('proof.png', image_bytes(), 'image/png')}).status_code == 503
    assert list((tmp_path / 'private-images' / 'marketplace').glob('*')) == []
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM marketplace_media')) == 0


def test_new_migration_refuses_data_loss(client, market, database):
    from test_multi_cooperation import migration_config
    from alembic import command
    from alembic.script import ScriptDirectory
    listing(client, market)
    with database.engine.begin() as conn:
        config = migration_config(conn)
        head = ScriptDirectory.from_config(config).get_current_head()
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == head
        before = dict(conn.execute(text('SELECT * FROM market_listings')).mappings().one())
        with pytest.raises(RuntimeError, match='Marketplace data'), conn.begin_nested():
            command.downgrade(config, '0011_multi_cooperation')
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == head
        assert conn.scalar(text('SELECT count(*) FROM market_listings')) == 1
        assert dict(conn.execute(text('SELECT * FROM market_listings')).mappings().one()) == before


@pytest.mark.parametrize('declared', [True, False])
def test_market_upload_limit_precedes_multipart_parser(database, declared):
    app = create_app(database=database)
    received, sent = 0, []
    async def receive():
        nonlocal received
        received += 1
        return {'type': 'http.request', 'body': b'x' * 65536, 'more_body': True}
    async def send(message):
        sent.append(message)
    headers = [(b'origin', b'http://127.0.0.1:3000'), (b'content-type', b'multipart/form-data; boundary=broken')]
    if declared:
        headers.append((b'content-length', str(11 * 1024 * 1024 + 1).encode()))
    scope = {'type': 'http', 'asgi': {'version': '3.0'}, 'http_version': '1.1', 'method': 'POST', 'scheme': 'http',
        'path': '/api/v1/workspaces/' + str(uuid4()) + '/marketplace/uploads', 'raw_path': b'/', 'query_string': b'',
        'headers': headers, 'client': ('127.0.0.1', 1000), 'server': ('testserver', 80)}
    asyncio.run(app(scope, receive, send))
    assert sent[0]['status'] == 413 and b'image_too_large' in sent[-1]['body']
    assert received == (0 if declared else 177)


@pytest.mark.parametrize('case', ['filename_nul', 'invalid_image', 'oversized_image', 'extra_field', 'duplicate_file'])
def test_market_upload_rejects_untrusted_inputs(client, market, case):
    m = market
    auth(client, m['ct'])
    filename = 'bad%00.png' if case == 'filename_nul' else 'proof.png'
    content = b'not an image' if case == 'invalid_image' else b'x' * (10 * 1024 * 1024 + 1) if case == 'oversized_image' else image_bytes()
    files = [('file', (filename, content, 'image/png'))]
    if case == 'duplicate_file':
        files += files
    response = client.post(m['cw'] + '/marketplace/uploads', files=files, data={'unexpected': 'x'} if case == 'extra_field' else {})
    assert response.status_code == (413 if case == 'oversized_image' else 422)


def test_cross_workspace_media_reference_private_and_unknown_public_media(client, market, register):
    m = market
    auth(client, m['ct'])
    media = ok(client.post(m['cw'] + '/marketplace/uploads', files={'file': ('proof.png', image_bytes(), 'image/png')}), 201)
    _, other_token = register('other-market@example.com')
    other = ok(client.post('/api/v1/workspaces', json={'name': 'Other studio', 'kind': 'creator'}))
    root = '/api/v1/workspaces/' + other['id'] + '/marketplace'
    p = payload()
    p['media_ids'] = [media['id']]
    assert client.post(root + '/listings', json={'kind': 'work', 'payload': p}).status_code == 404
    assert client.get(root + '/media/' + media['id']).status_code == 404
    path, row = listing(client, m)
    row = publish(client, path, row)
    client.cookies.clear()
    assert client.get('/api/v1/marketplace/listings/' + row['id'] + '/media/' + media['id']).status_code == 404


def test_demand_disallows_private_media_options_and_foreign_brief(client, market):
    m = market
    brief = ready_brief(client, m)
    root = m['bw'] + '/marketplace/listings'
    for changes in [{'media_ids': [str(uuid4())]}, {'options': [{'key': 'rush', 'label': 'Rush', 'amount_minor': 0}]}]:
        p = {**payload(), **changes}
        assert client.post(root, json={'kind': 'demand', 'brief_id': brief['id'], 'payload': p}).status_code == 422
    assert client.post(root, json={'kind': 'demand', 'brief_id': str(uuid4()), 'payload': payload()}).status_code == 404
    assert client.post(root, json={'kind': 'demand', 'payload': payload()}).status_code == 422


@pytest.mark.parametrize('mutation', ['expired', 'archived_brand', 'changed_brief'])
def test_demand_current_source_invalidates_public_search_and_application_invite(client, market, database, mutation):
    m = market
    brief = ready_brief(client, m)
    path, row = listing(client, m, 'demand', brief_id=brief['id'])
    row = publish(client, path, row)
    auth(client, m['ct'])
    data = {'listing_id': row['id'], 'listing_version': row['published_version'], 'message': 'Offer', 'quantity': 1}
    application = ok(client.post(m['cw'] + '/marketplace/applications', json=data), 201)
    with database.engine.begin() as conn:
        sql = {'expired': "UPDATE brand_briefs SET due_date='2020-01-01'", 'archived_brand': 'UPDATE catalog_brands SET archived=true',
               'changed_brief': 'UPDATE brand_briefs SET demand_version=demand_version+1'}[mutation]
        conn.execute(text(sql))
    assert client.get('/api/v1/marketplace/listings/' + row['id']).status_code == 404
    assert ok(client.get('/api/v1/marketplace/listings', params={'kind': 'demand'})) == {'items': [], 'total': 0}
    assert client.post(m['cw'] + '/marketplace/applications', json={**data, 'message': 'Different'}).status_code == 409
    auth(client, m['bt'])
    assert not ok(client.get(path + '/applications'))['items'][0]['source_current']
    assert client.post(m['bw'] + '/marketplace/applications/' + application['id'] + '/invite', json={'version': 1, 'brief_version': brief['version']}).status_code == 409


def test_application_concurrent_submit_and_invite_are_single_pending_cooperation(client, market, database):
    m = market
    brief = ready_brief(client, m)
    path, row = listing(client, m, 'demand', brief_id=brief['id'])
    row = publish(client, path, row)
    data = {'listing_id': row['id'], 'listing_version': row['published_version'], 'message': 'Offer', 'quantity': 2}
    def race(path, body, token, expected):
        barrier = Barrier(2)
        def run(_):
            with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as http:
                http.cookies.set('bcp_session', token)
                barrier.wait(timeout=10)
                return ok(http.post(path, json=body), expected)
        with ThreadPoolExecutor(max_workers=2) as pool:
            return list(pool.map(run, range(2)))
    submitted = race(m['cw'] + '/marketplace/applications', data, m['ct'], 201)
    assert submitted[0]['id'] == submitted[1]['id']
    invited = race(m['bw'] + '/marketplace/applications/' + submitted[0]['id'] + '/invite',
                   {'version': 1, 'brief_version': brief['version']}, m['bt'], 200)
    assert invited[0]['cooperation_id'] == invited[1]['cooperation_id']
    with database.engine.connect() as conn:
        assert conn.scalar(text("SELECT count(*) FROM cooperations WHERE status='pending'")) == 1
        assert conn.scalar(text('SELECT count(*) FROM order_allocations')) == 0


def test_every_marketplace_write_checks_origin(client, market):
    m = market
    auth(client, m['ct'])
    response = client.post(m['cw'] + '/marketplace/listings', json={'kind': 'service', 'payload': payload()}, headers={'Origin': 'https://untrusted.example'})
    error(response, 403, 'origin_forbidden')


@pytest.mark.parametrize('mutation', ['demote', 'remove'])
def test_application_brand_first_lock_and_membership_recheck_after_wait(client, market, database, register, mutation):
    from app.models import Membership, Workspace
    m = market
    brief = ready_brief(client, m)
    path, row = listing(client, m, 'demand', brief_id=brief['id'])
    row = publish(client, path, row)
    _, token, member = join(client, register, m['cw'], m['ct'], 'admin', 'waiting-market@example.com')
    data = {'listing_id': row['id'], 'listing_version': row['published_version'], 'message': 'Offer', 'quantity': 1}
    def run():
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as http:
            http.cookies.set('bcp_session', token)
            return http.post(m['cw'] + '/marketplace/applications', json=data)
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        controller.scalar(select(Workspace).where(Workspace.id == UUID(m['bw'].split('/')[4])).with_for_update())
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
            assert blocked, 'Application must wait for the brand workspace before locking creator'
            with database.engine.begin() as observer:
                observer.execute(text('SELECT id FROM workspaces WHERE id=:id FOR UPDATE NOWAIT'), {'id': UUID(m['creator']['id'])})
        finally:
            controller.commit()
        error(future.result(timeout=10), 403 if mutation == 'demote' else 404,
              'forbidden' if mutation == 'demote' else 'workspace_not_found')
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM market_applications')) == 0


def test_marketplace_maps_legacy_invite_conflict_without_changing_legacy_endpoint(client, market, database):
    m = market
    brief = ready_brief(client, m)
    path, row = listing(client, m, 'demand', brief_id=brief['id'])
    row = publish(client, path, row)
    auth(client, m['ct'])
    application = ok(client.post(m['cw'] + '/marketplace/applications', json={
        'listing_id': row['id'], 'listing_version': row['published_version'], 'message': 'Offer', 'quantity': 1}), 201)
    auth(client, m['bt'])
    partner = ok(client.post(m['bw'] + '/brand/partners', json={'name': 'Known studio', 'kind': 'team'}), 201)
    command = {'brief_id': brief['id'], 'brief_version': brief['version'], 'partner_id': partner['id'],
               'creator_workspace_id': m['creator']['id'], 'share_product_facts': False, 'shared_media_ids': []}
    ok(client.post(m['bw'] + '/cooperations', json=command), 201)
    error(client.post(m['bw'] + '/cooperations', json=command), 409, 'cooperation_exists')
    error(client.post(m['bw'] + '/marketplace/applications/' + application['id'] + '/invite',
                      json={'version': 1, 'brief_version': brief['version']}), 409, 'marketplace_unavailable')
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM brand_partners')) == 1
        assert conn.scalar(text('SELECT count(*) FROM cooperations')) == 1
        assert conn.scalar(text('SELECT cooperation_id FROM market_applications')) is None
