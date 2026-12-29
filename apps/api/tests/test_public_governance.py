from uuid import UUID, uuid4

import pytest
from sqlalchemy import select, text

from app.models import PlatformAdministrator
from test_catalog import auth, ok
from test_marketplace import market, listing, publish, payload, ready_brief
from test_catalog_media import image_bytes
from test_platform_accounts import platform
from test_platform_accounts_schema import rows

BASE = '/api/v1/platform/content'
PUBLIC = '/api/v1/marketplace/listings'


def command(row, **kw):
    return dict(request_id=str(uuid4()), version=0, published_version=row['published_version'], blocked=True, reason='Public review', **kw)


def restrict(client, row, body=None):
    return client.post(BASE + '/' + row['id'] + '/restriction', json=body or command(row))


def test_safe_dto_history_release_raw_replay_conserves_business(client, market, platform, database):
    path, row = listing(client, market)
    row = publish(client, path, row)
    row = ok(client.patch(path,json={'version':row['version'],'payload':{**payload(),'title':'New private draft secret'}}))
    auth(client, platform[1])
    url = BASE + '/' + row['id']
    out = ok(client.get(url))
    assert set(out) == {'id','workspace_id','kind','title','publisher_name','published_version','publication_status','blocked','restriction_version','public_snapshot','public_available'}
    assert out['title'] == 'Public title' and out['restriction_version'] == 0
    assert 'New private draft secret' not in str(out)
    with database.engine.connect() as conn:
        before = rows(conn, {'market_listings', 'market_consultations', 'market_applications', 'cooperations', 'brand_briefs', 'order_allocations'})
    body = command(row)
    first = ok(restrict(client, row, body))
    assert first['content']['blocked'] and not first['content']['public_available']
    assert set(first['operation']) == {'id','actor_id','listing_id','request_id','blocked','reason','published_version','created_at'}
    with database.engine.connect() as conn:
        assert rows(conn, before) == before
        assert conn.scalar(text('SELECT request_payload FROM public_content_actions')) == body
    auth(client, market['ct'])
    row = ok(client.post(path + '/unpublish', json={'version': row['version']}))
    auth(client, platform[1])
    release = {**command(row), 'version': 1, 'blocked': False}
    released = ok(restrict(client, row, release))
    assert not released['content']['public_available']
    assert released['content']['published_version'] is None
    assert released['content']['public_snapshot']['payload']['title'] == 'Public title'
    replay = ok(restrict(client, row, body))
    assert replay['operation'] == first['operation'] and replay['content'] == released['content']
    assert restrict(client, row, {**body,'reason':'Changed'}).json()['error']['code'] == 'governance_request_conflict'
    assert ok(client.get(url + '/actions?limit=1'))['total'] == 2
    assert ok(client.get(url))['title'] == 'Public title'
    assert ok(client.get(BASE+'?q=Public'))['items'][0]['title'] == 'Public title'
    assert ok(client.get(BASE+'?q=secret'))['total'] == 0


def test_restriction_emits_minimal_security_event_and_replay_does_not_duplicate(client, market, platform):
    path, row = listing(client, market)
    row = publish(client, path, row)
    auth(client, platform[1])
    body = command(row)
    first = ok(restrict(client, row, body))
    ok(restrict(client, row, body))
    page = ok(client.get('/api/v1/platform/operations/security-events?action=platform.content.restriction'))
    assert page['total'] == 1 and page['retention_days'] == 90
    event = page['items'][0]
    assert set(event) == {'id', 'created_at', 'action', 'effect', 'actor_id', 'target_id', 'operation_id'}
    assert (event['action'], event['effect'], event['actor_id'], event['target_id'], event['operation_id']) == (
        'platform.content.restriction', 'restricted', platform[0]['id'], row['id'], first['operation']['id'])
    assert 'Public review' not in str(page) and 'reason' not in str(page)
    release = {**command(row), 'version': 1, 'blocked': False}
    released = ok(restrict(client, row, release))
    assert released['operation']['id'] != first['operation']['id']
    page = ok(client.get('/api/v1/platform/operations/security-events?action=platform.content.restriction'))
    assert [item['effect'] for item in page['items']] == ['restored', 'restricted']
    assert page['total'] == 2
    assert 'Public review' not in str(page)


def test_private_draft_not_enumerated_and_public_search_sql_pagination(client, market, platform):
    _, draft = listing(client, market, payload={**payload(), 'title':'Never private secret'})
    path, public = listing(client, market)
    public = publish(client, path, public)
    auth(client, platform[1])
    assert ok(client.get(BASE))['total'] == 1
    assert client.get(BASE + '/' + draft['id']).json()['error']['code'] == 'governance_not_found'
    assert restrict(client, draft).status_code == 404
    assert client.get(BASE + '/' + draft['id'] + '/actions').status_code == 404
    assert ok(client.get(BASE + '?q=secret'))['total'] == 0
    assert ok(client.get(BASE + '?q=%25'))['total'] == 0
    assert ok(client.get(BASE + '?q=PUBLIC&limit=1&offset=1')) == {'items': [], 'total': 1}
    assert ok(client.get(BASE + '?blocked=true'))['total'] == 0
    ok(restrict(client, public))
    assert ok(client.get(BASE + '?blocked=true&kind=service'))['total'] == 1
    for query in ('limit=0','limit=101','offset=-1','kind=private','blocked=maybe','q='+'x'*121):
        assert client.get(BASE+'?'+query).status_code == 422


@pytest.mark.parametrize('mutation', [{'version':True},{'version':1.0},{'published_version':True},{'blocked':1},{'reason':''},{'reason':' '},{'reason':'x'*1001},{'reason':'\x00'},{'extra':True}])
def test_strict_input(client, market, platform, mutation):
    path,row = listing(client, market)
    row = publish(client,path,row)
    auth(client,platform[1])
    assert restrict(client,row,{**command(row),**mutation}).status_code == 422


def test_current_grant_and_all_team_roles_denied(client, market, platform, database):
    path,row = listing(client,market)
    row = publish(client,path,row)
    for token in (market['ct'],market['bt']):
        auth(client,token)
        for role in ('owner','admin','member','viewer'):
            with database.engine.begin() as conn:
                conn.execute(text('UPDATE memberships SET role=:role'), {'role':role})
            assert client.get(BASE).status_code == 403
            assert restrict(client,row).status_code == 403
    auth(client,platform[1])
    with database.sessions() as db:
        db.get(PlatformAdministrator,UUID(platform[0]['id'])).active = False
        db.commit()
    assert restrict(client,row).status_code == 403
    client.cookies.clear()
    assert client.get(BASE).status_code == 401


def test_versions_unchanged_and_current_public_media_only(client, market, platform):
    path,row = listing(client,market,'work')
    media = ok(client.post(market['cw']+'/marketplace/uploads',files={'file':('proof.png',image_bytes(),'image/png')}),201)
    hidden = ok(client.post(market['cw']+'/marketplace/uploads',files={'file':('hidden.png',image_bytes(),'image/png')}),201)
    row = ok(client.patch(path,json={'version':row['version'],'payload':{**payload(),'media_ids':[media['id']]}}))
    row = publish(client,path,row)
    original = client.get(PUBLIC+'/'+row['id']+'/media/'+media['id']).content
    auth(client,platform[1])
    assert restrict(client,row,{**command(row),'published_version':1}).json()['error']['code'] == 'governance_version_conflict'
    ok(restrict(client,row))
    assert restrict(client,row,{**command(row),'version':1}).json()['error']['code'] == 'governance_unchanged'
    preview = BASE+'/'+row['id']+'/media/'
    assert client.get(preview+media['id']).content == original
    assert client.get(preview+hidden['id']).status_code == 404
    assert client.get(PUBLIC+'/'+row['id']+'/media/'+media['id']).status_code == 404
    auth(client,market['ct'])
    assert client.get(preview+media['id']).status_code == 403
    ok(client.post(path+'/unpublish',json={'version':row['version']}))
    auth(client,platform[1])
    assert client.get(preview+media['id']).status_code == 404


def test_public_paths_republish_hold_release_and_no_resurrection(client, market, platform):
    path,row = listing(client,market)
    row = publish(client,path,row)
    auth(client,platform[1])
    ok(restrict(client,row))
    assert client.get(PUBLIC+'/'+row['id']).status_code == 404
    assert ok(client.get(PUBLIC)) == {'items':[],'total':0}
    auth(client,market['ct'])
    row = publish(client,path,row)
    assert client.get(PUBLIC+'/'+row['id']).status_code == 404
    auth(client,platform[1])
    ok(restrict(client,row,{**command(row),'version':1,'blocked':False}))
    assert client.get(PUBLIC+'/'+row['id']).status_code == 200


def test_audit_failure_rolls_back_restriction_and_receipt(client, market, platform, database):
    path,row = listing(client,market)
    row = publish(client,path,row)
    auth(client,platform[1])
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_governance() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'reject'; END $$"))
        conn.execute(text('CREATE TRIGGER reject_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_governance()'))
    assert restrict(client,row).status_code == 503
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM public_content_actions')) == 0
        assert conn.scalar(text('SELECT count(*) FROM public_content_restrictions')) == 0


@pytest.mark.parametrize('kind', ['service', 'demand'])
def test_restricted_new_commands_rejected_historical_business_retained(client, market, platform, database, kind):
    brief = ready_brief(client, market) if kind == 'demand' else None
    path, row = listing(client, market, kind, **({'brief_id':brief['id']} if brief else {}))
    row = publish(client, path, row)
    if kind == 'service':
        auth(client, market['bt'])
        url = market['bw']+'/marketplace/consultations'
        body = dict(service_id=row['id'], service_version=row['published_version'], brand_id=market['brand']['id'],
                    title='Private inquiry', requirements='Private requirements', due_date='2028-03-31', option_keys=[], request_id=str(uuid4()))
        old = ok(client.post(url,json=body),201)
        new = {**body,'request_id':str(uuid4())}
    else:
        auth(client, market['ct'])
        url = market['cw']+'/marketplace/applications'
        body = dict(listing_id=row['id'], listing_version=row['published_version'], message='Private offer', quantity=1)
        old = ok(client.post(url,json=body),201)
        ok(client.post('/api/v1/auth/register', json={'email':'new-applicant@example.com','name':'Other','password':'Private-password-234'}))
        token = client.cookies.get('bcp_session')
        other_ws = ok(client.post('/api/v1/workspaces',json={'name':'Other studio','kind':'creator'}))
        new_url = '/api/v1/workspaces/'+other_ws['id']+'/marketplace/applications'
        new = body
    tables = {'market_consultations','market_applications','brand_briefs','brand_partners','cooperations','order_allocations'}
    with database.engine.connect() as conn:
        before = rows(conn,tables)
    auth(client,platform[1])
    ok(restrict(client,row))
    assert ok(client.get(PUBLIC+'?kind='+kind)) == {'items':[],'total':0}
    assert client.get(PUBLIC+'/'+row['id']).status_code == 404
    auth(client,market['bt'] if kind == 'service' else token)
    assert client.post(url if kind == 'service' else new_url,json=new).status_code == 404
    auth(client,market['bt'] if kind == 'service' else market['ct'])
    assert ok(client.get(url))['items'][0]['id'] == old['id']
    assert ok(client.post(url,json=body),201)['id'] == old['id']
    with database.engine.connect() as conn:
        assert rows(conn,tables) == before


def test_waiting_governance_rechecks_published_version_without_locking_user(client, market, platform, database):
    from concurrent.futures import ThreadPoolExecutor
    from app.models import Workspace
    from test_resource_scheduling import parallel_request, wait_for_blocker
    from app.services import marketplace
    from app.marketplace_schemas import MarketPublishInput
    from app.models import User
    path,row = listing(client,market)
    row = publish(client,path,row)
    with database.sessions() as publisher, ThreadPoolExecutor(max_workers=1) as pool:
        publisher.scalar(select(Workspace).where(Workspace.id == UUID(row['workspace_id'])).with_for_update())
        pid = publisher.scalar(text('SELECT pg_backend_pid()'))
        pending = pool.submit(parallel_request,database,platform[1],BASE+'/'+row['id']+'/restriction',command(row))
        try:
            assert wait_for_blocker(database,pid)
            # Governance must not hold the target User lock while waiting on Workspace.
            with database.engine.begin() as observer:
                observer.execute(text('SELECT id FROM users FOR UPDATE NOWAIT'))
            actor = publisher.scalar(select(User).where(User.email == 'market-creator@example.com'))
            marketplace.change_listing(publisher,actor,UUID(row['workspace_id']),UUID(row['id']),
                MarketPublishInput(version=row['version'],rights_confirmed=True),'publish')
        finally:
            publisher.commit()
        response = pending.result(timeout=15)
        assert response.status_code == 409 and response.json()['error']['code'] == 'governance_version_conflict'
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM public_content_actions')) == 0


def test_waiting_governance_rechecks_current_grant(client, market, platform, database):
    from concurrent.futures import ThreadPoolExecutor
    from test_resource_scheduling import parallel_request, wait_for_blocker
    path,row = listing(client,market)
    row = publish(client,path,row)
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        grant = controller.scalar(select(PlatformAdministrator).where(PlatformAdministrator.user_id == UUID(platform[0]['id'])).with_for_update())
        pid = controller.scalar(text('SELECT pg_backend_pid()'))
        future = pool.submit(parallel_request,database,platform[1],BASE+'/'+row['id']+'/restriction',command(row))
        try:
            assert wait_for_blocker(database,pid)
            grant.active = False
        finally:
            controller.commit()
        assert future.result(timeout=15).status_code == 403


@pytest.mark.parametrize('next_command', ['publish','consultation','application'])
def test_governance_lock_serializes_publish_and_new_public_commands(client, market, platform, database, monkeypatch, next_command):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Event
    from app.services import public_governance
    from test_resource_scheduling import parallel_request, wait_for_blocker
    brief = ready_brief(client,market) if next_command == 'application' else None
    path,row = listing(client,market,'demand' if brief else 'service',**({'brief_id':brief['id']} if brief else {}))
    row = publish(client,path,row)
    ready, release = Event(), Event()
    pids = []
    original = public_governance.audit
    def held_audit(db,*args,**kwargs):
        original(db,*args,**kwargs)
        pids.append(db.scalar(text('SELECT pg_backend_pid()')))
        ready.set()
        assert release.wait(timeout=12)
    monkeypatch.setattr(public_governance,'audit',held_audit)
    if next_command == 'publish':
        next_url, token = path+'/publish', market['ct']
        body = {'version':row['version'],'rights_confirmed':True}
    elif next_command == 'consultation':
        next_url, token = market['bw']+'/marketplace/consultations', market['bt']
        body = dict(service_id=row['id'],service_version=row['published_version'],brand_id=market['brand']['id'],title='Inquiry',requirements='',due_date='2028-03-31',option_keys=[],request_id=str(uuid4()))
    else:
        next_url, token = market['cw']+'/marketplace/applications', market['ct']
        body = dict(listing_id=row['id'],listing_version=row['published_version'],message='Offer',quantity=1)
    with ThreadPoolExecutor(max_workers=2) as pool:
        governed = pool.submit(parallel_request,database,platform[1],BASE+'/'+row['id']+'/restriction',command(row))
        assert ready.wait(timeout=6)
        waiting = pool.submit(parallel_request,database,token,next_url,body)
        try:
            assert wait_for_blocker(database,pids[0])
        finally:
            release.set()
        assert governed.result(timeout=15).status_code == 200
        assert waiting.result(timeout=15).status_code == (200 if next_command == 'publish' else 404)
    assert client.get(PUBLIC+'/'+row['id']).status_code == 404


def test_concurrent_identical_requests_one_receipt_and_raw_body_not_normalized(client, market, platform, database):
    from concurrent.futures import ThreadPoolExecutor
    from test_resource_scheduling import parallel_request
    path,row = listing(client,market)
    row = publish(client,path,row)
    body = command(row)
    body['request_id'] = body['request_id'].upper()
    url = BASE+'/'+row['id']+'/restriction'
    with ThreadPoolExecutor(max_workers=2) as pool:
        pending = [pool.submit(parallel_request,database,platform[1],url,body) for _ in range(2)]
        results = [ok(p.result(timeout=15)) for p in pending]
    assert results[0] == results[1]
    auth(client,platform[1])
    assert client.post(url,json={**body,'request_id':body['request_id'].lower()}).json()['error']['code'] == 'governance_request_conflict'
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM public_content_actions')) == 1
        assert conn.scalar(text('SELECT request_payload FROM public_content_actions')) == body


def test_missing_restriction_table_fails_closed(client, market, platform, database):
    path,row = listing(client,market)
    row = publish(client,path,row)
    with database.engine.begin() as conn:
        conn.execute(text('DROP TABLE public_content_restrictions'))
    assert client.get(PUBLIC).status_code == 503
    assert client.get(PUBLIC+'/'+row['id']).status_code == 503
    auth(client,platform[1])
    assert client.get(BASE).status_code == 503
    assert restrict(client,row).status_code == 503


def test_public_filter_precedes_count_offset_limit_and_gets_are_pure(client, market, platform, database):
    path,allowed = listing(client,market)
    allowed = publish(client,path,allowed)
    for _ in range(3):
        path,row = listing(client,market)
        row = publish(client,path,row)
        auth(client,platform[1])
        ok(restrict(client,row))
    with database.engine.connect() as conn:
        before = rows(conn, {'audit_events','public_content_actions','public_content_restrictions'})
    client.cookies.clear()
    page = ok(client.get(PUBLIC+'?limit=1'))
    assert page['total'] == 1 and page['items'][0]['id'] == allowed['id']
    assert ok(client.get(PUBLIC+'?limit=1&offset=1')) == {'items':[],'total':1}
    auth(client,platform[1])
    assert ok(client.get(BASE+'?limit=1&blocked=true'))['total'] == 3
    assert ok(client.get(BASE+'/'+row['id']+'/actions'))['total'] == 1
    with database.engine.connect() as conn:
        assert rows(conn,before) == before


@pytest.mark.parametrize('invalid', ['expired','archived','changed','unready'])
def test_release_rechecks_demand_eligibility(client, market, platform, database, invalid):
    brief = ready_brief(client,market)
    path,row = listing(client,market,'demand',brief_id=brief['id'])
    row = publish(client,path,row)
    auth(client,platform[1])
    ok(restrict(client,row))
    with database.engine.begin() as conn:
        if invalid == 'expired':
            conn.execute(text("UPDATE brand_briefs SET due_date='2020-01-01'"))
        elif invalid == 'archived':
            conn.execute(text('UPDATE catalog_brands SET archived=true'))
        elif invalid == 'changed':
            conn.execute(text('UPDATE brand_briefs SET demand_version=demand_version+1'))
        else:
            conn.execute(text("UPDATE brand_briefs SET status='draft'"))
    result = ok(restrict(client,row,{**command(row),'version':1,'blocked':False}))
    assert not result['content']['blocked'] and not result['content']['public_available']
    assert client.get(PUBLIC+'/'+row['id']).status_code == 404
    assert ok(client.get(PUBLIC)) == {'items':[],'total':0}
