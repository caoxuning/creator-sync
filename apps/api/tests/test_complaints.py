from concurrent.futures import ThreadPoolExecutor
from uuid import UUID, uuid4

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import inspect, select, text

from app.models import Base, PlatformAdministrator, Workspace
from test_catalog import auth, ok
from test_marketplace import market, listing, publish, ready_brief
from test_multi_cooperation import migration_config
from test_platform_accounts import platform
from test_platform_accounts_schema import rows
from test_resource_scheduling import parallel_request, wait_for_blocker

BASE = '/api/v1/complaints'
ADMIN = '/api/v1/platform/complaints'
TABLES = {'content_complaints', 'content_complaint_actions'}


def body(row, **changes):
    return dict(request_id=str(uuid4()), listing_id=row['id'], published_version=row['published_version'],
                category='misleading', description='Public evidence', **changes)


def action(**changes):
    return {'request_id': str(uuid4()), 'version': 1, 'status': 'reviewing', 'reason': 'Review evidence', **changes}


def test_schema_only_two_tables_metadata_and_conservation(client, market, database):
    path, row = listing(client, market)
    publish(client, path, row)
    assert TABLES <= set(Base.metadata.tables)
    with database.engine.begin() as conn:
        assert conn.scalar(text('SELECT current_schema()')).startswith('test_')
        assert compare_metadata(MigrationContext.configure(conn, opts={'compare_type': True}), Base.metadata) == []
        command.downgrade(migration_config(conn), '0025_public_governance')
        old = set(inspect(conn).get_table_names())
        before = rows(conn, old)
        command.upgrade(migration_config(conn), '0026_complaints')
        assert set(inspect(conn).get_table_names()) == old | TABLES
        assert rows(conn, old) == before
        assert all(conn.scalar(text(f'SELECT count(*) FROM {t}')) == 0 for t in TABLES)
        command.downgrade(migration_config(conn), '0025_public_governance')
        assert rows(conn, old) == before
        command.upgrade(migration_config(conn), '0026_complaints')


def test_lifecycle_contract_raw_replay_pure_reads_and_safe_snapshot(client, market, platform, database):
    path, row = listing(client, market)
    row = publish(client, path, row)
    original = body(row)
    original['request_id'] = original['request_id'].upper()
    complaint = ok(client.post(BASE, json=original))
    assert set(complaint) == {'id','listing_id','published_version','public_snapshot','category','description','status','version','created_at'}
    assert complaint['status'] == 'submitted' and complaint['version'] == 1
    assert complaint['public_snapshot'] == ok(client.get('/api/v1/marketplace/listings/'+row['id']))
    url = ADMIN+'/'+complaint['id']
    auth(client, platform[1])
    assert client.post(url+'/actions', json=action(status='resolved')).json()['error']['code'] == 'complaint_transition_invalid'
    first_body = action()
    first = ok(client.post(url+'/actions', json=first_body))
    assert set(first) == {'complaint','operation'}
    assert set(first['operation']) == {'id','complaint_id','actor_id','request_id','status','reason','created_at'}
    final = ok(client.post(url+'/actions', json=action(version=2,status='resolved')))
    replay = ok(client.post(url+'/actions', json=first_body))
    assert replay == {'complaint': final['complaint'], 'operation': first['operation']}
    assert client.post(url+'/actions', json=action(version=3)).json()['error']['code'] == 'complaint_transition_invalid'
    assert client.post(url+'/actions', json={**first_body,'reason':'changed'}).json()['error']['code'] == 'complaint_request_conflict'
    auth(client, market['ct'])
    ok(client.post(path+'/unpublish', json={'version':row['version']}))
    assert ok(client.post(BASE,json=original)) == final['complaint']
    assert client.post(BASE,json={**original,'request_id':original['request_id'].lower()}).json()['error']['code'] == 'complaint_request_conflict'
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT request_payload FROM content_complaints')) == original
        before = rows(conn, set(inspect(conn).get_table_names()))
    for base, token in ((BASE,market['ct']),(ADMIN,platform[1])):
        auth(client,token)
        assert ok(client.get(base+'?status=resolved&limit=1&offset=1')) == {'items':[],'total':1}
        assert ok(client.get(base+'?status=submitted'))['total'] == 0
        assert ok(client.get(base+'/'+complaint['id'])) == final['complaint']
        assert ok(client.get(base+'/'+complaint['id']+'/actions?limit=1&offset=1'))['total'] == 2
    with database.engine.connect() as conn:
        assert rows(conn,before) == before
        from _migration_head import run_revision
        with pytest.raises(RuntimeError,match='Complaint data exists'), conn.begin_nested():
            run_revision(conn, '0026_complaints', 'downgrade')


@pytest.mark.parametrize('kind',['work','service','demand'])
def test_public_eligibility_duplicate_version_and_rejection(client, market, platform, kind):
    brief = ready_brief(client,market) if kind == 'demand' else None
    path,row = listing(client,market,kind,**({'brief_id':brief['id']} if brief else {}))
    assert client.post(BASE,json=body({**row,'published_version':1})).status_code == 404
    if kind == 'work':
        from test_catalog_media import image_bytes
        from test_marketplace import payload
        media = ok(client.post(market['cw']+'/marketplace/uploads',files={'file':('public.png',image_bytes(),'image/png')}),201)
        row = ok(client.patch(path,json={'version':row['version'],'payload':{**payload(),'media_ids':[media['id']]}}))
    row = publish(client,path,row)
    assert client.post(BASE,json={**body(row),'published_version':row['published_version']+1}).json()['error']['code'] == 'complaint_version_conflict'
    first = ok(client.post(BASE,json=body(row)))
    assert client.post(BASE,json=body(row)).json()['error']['code'] == 'complaint_duplicate'
    auth(client,platform[1])
    url = ADMIN+'/'+first['id']+'/actions'
    ok(client.post(url,json=action()))
    assert client.post(url,json=action(version=1,status='rejected')).json()['error']['code'] == 'complaint_version_conflict'
    ok(client.post(url,json=action(version=2,status='rejected')))
    assert client.get('/api/v1/marketplace/listings/'+row['id']).status_code == 200
    from test_public_governance import restrict
    ok(restrict(client,row))
    assert client.post(BASE,json=body(row)).status_code == 404


def test_scopes_all_roles_and_anonymous(client, market, platform, database):
    path,row = listing(client,market)
    row = publish(client,path,row)
    first = ok(client.post(BASE,json=body(row)))
    for token in (market['bt'],platform[3]):
        auth(client,token)
        assert ok(client.get(BASE))['total'] == 0
        for suffix in ('','/actions'):
            assert client.get(BASE+'/'+first['id']+suffix).json()['error']['code'] == 'complaint_not_found'
    for token in (market['bt'],market['ct']):
        auth(client,token)
        for role in ('owner','admin','member','viewer'):
            with database.engine.begin() as conn:
                conn.execute(text('UPDATE memberships SET role=:role'),{'role':role})
            for suffix in ('','/'+first['id'],'/'+first['id']+'/actions'):
                assert client.get(ADMIN+suffix).status_code == 403
            assert client.post(ADMIN+'/'+first['id']+'/actions',json=action()).status_code == 403
    client.cookies.clear()
    assert client.post(BASE,json=body(row)).status_code == 401
    assert client.get(BASE).status_code == 401


@pytest.mark.parametrize('mutation',[{'category':'invalid'},{'description':''},{'description':' '},{'description':'x'*2001},{'description':'\x00'},{'published_version':True},{'published_version':1.0},{'extra':1}])
def test_strict_submission(client, market, mutation):
    path,row = listing(client,market)
    row = publish(client,path,row)
    assert client.post(BASE,json={**body(row),**mutation}).status_code == 422


@pytest.mark.parametrize('stage',['submit','action'])
def test_audit_failure_atomic_rollback(client, market, platform, database, stage):
    path,row = listing(client,market)
    row = publish(client,path,row)
    complaint = ok(client.post(BASE,json=body(row))) if stage == 'action' else None
    auth(client,platform[1])
    with database.engine.begin() as conn:
        before = rows(conn,TABLES)
        conn.execute(text("CREATE FUNCTION reject_complaint() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'reject'; END $$"))
        conn.execute(text('CREATE TRIGGER reject_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_complaint()'))
    response = client.post(ADMIN+'/'+complaint['id']+'/actions',json=action()) if complaint else client.post(BASE,json=body(row))
    assert response.status_code == 503
    with database.engine.connect() as conn:
        assert rows(conn,TABLES) == before


def test_concurrent_replay_and_duplicate(client, market, database):
    path,row = listing(client,market)
    row = publish(client,path,row)
    raw = body(row)
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(parallel_request,database,market['ct'],BASE,raw) for _ in range(2)]
        assert ok(futures[0].result(timeout=15)) == ok(futures[1].result(timeout=15))
        futures = [pool.submit(parallel_request,database,market['bt'],BASE,body(row)) for _ in range(2)]
        assert sorted(f.result(timeout=15).status_code for f in futures) == [200,409]


@pytest.mark.parametrize('change',['version','suspend'])
def test_waiting_submit_rechecks_without_user_lock(client, market, database, change):
    path,row = listing(client,market)
    row = publish(client,path,row)
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        controller.scalar(select(Workspace).where(Workspace.id == UUID(row['workspace_id'])).with_for_update())
        pid = controller.scalar(text('SELECT pg_backend_pid()'))
        future = pool.submit(parallel_request,database,market['ct'],BASE,body(row))
        try:
            assert wait_for_blocker(database,pid)
            controller.execute(text('SELECT id FROM users FOR UPDATE NOWAIT'))
            if change == 'version':
                controller.execute(text('UPDATE market_listings SET published_version=published_version+1 WHERE id=:id'),{'id':UUID(row['id'])})
            else:
                controller.execute(text("INSERT INTO platform_account_statuses(user_id,suspended,version) SELECT id,true,1 FROM users WHERE email='market-creator@example.com'"))
        finally:
            controller.commit()
        assert future.result(timeout=15).status_code == (409 if change == 'version' else 403)


def test_waiting_action_rechecks_grant(client, market, platform, database):
    path,row = listing(client,market)
    row = publish(client,path,row)
    complaint = ok(client.post(BASE,json=body(row)))
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        grant = controller.scalar(select(PlatformAdministrator).where(PlatformAdministrator.user_id == UUID(platform[0]['id'])).with_for_update())
        pid = controller.scalar(text('SELECT pg_backend_pid()'))
        future = pool.submit(parallel_request,database,platform[1],ADMIN+'/'+complaint['id']+'/actions',action())
        try:
            assert wait_for_blocker(database,pid)
            grant.active = False
        finally:
            controller.commit()
        assert future.result(timeout=15).status_code == 403


@pytest.mark.parametrize('mutation',[{'reason':''},{'reason':' '},{'reason':'x'*1001},{'reason':'\x00'},{'version':True},{'version':1.0},{'version':0},{'status':'submitted'},{'extra':1}])
def test_strict_action_and_query_inputs(client, market, platform, mutation):
    path,row = listing(client,market)
    row = publish(client,path,row)
    complaint = ok(client.post(BASE,json=body(row)))
    auth(client,platform[1])
    assert client.post(ADMIN+'/'+complaint['id']+'/actions',json=action(**mutation)).status_code == 422
    for base in (BASE,ADMIN):
        for query in ('limit=0','limit=101','offset=-1','status=invalid'):
            assert client.get(base+'?'+query).status_code == 422
        assert client.get(base+'/'+str(uuid4())).json()['error']['code'] == 'complaint_not_found'


def test_concurrent_actions_replay_and_stale_version(client, market, platform, database):
    path,row = listing(client,market)
    row = publish(client,path,row)
    complaint = ok(client.post(BASE,json=body(row)))
    url = ADMIN+'/'+complaint['id']+'/actions'
    raw = action()
    raw['request_id'] = raw['request_id'].upper()
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(parallel_request,database,platform[1],url,raw) for _ in range(2)]
        assert ok(futures[0].result(timeout=15)) == ok(futures[1].result(timeout=15))
        futures = [pool.submit(parallel_request,database,platform[1],url,action(version=2,status=status)) for status in ('resolved','rejected')]
        assert sorted(f.result(timeout=15).status_code for f in futures) == [200,409]
    auth(client,platform[1])
    assert client.post(url,json={**raw,'request_id':raw['request_id'].lower()}).json()['error']['code'] == 'complaint_request_conflict'
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM content_complaint_actions')) == 2
        audit = conn.execute(text("SELECT details FROM audit_events WHERE action LIKE '%complaint%'")).scalars().all()
        assert all('Public evidence' not in str(x) and 'Review evidence' not in str(x) and 'request_payload' not in x for x in audit)


def test_waiting_action_rechecks_version_and_actor_status(client, market, platform, database):
    from app.models import ContentComplaint
    path,row = listing(client,market)
    row = publish(client,path,row)
    complaint = ok(client.post(BASE,json=body(row)))
    url = ADMIN+'/'+complaint['id']+'/actions'
    for change in ('version','suspend'):
        with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
            locked = controller.scalar(select(ContentComplaint).where(ContentComplaint.id == UUID(complaint['id'])).with_for_update())
            pid = controller.scalar(text('SELECT pg_backend_pid()'))
            future = pool.submit(parallel_request,database,platform[1],url,action())
            try:
                assert wait_for_blocker(database,pid)
                controller.execute(text('SELECT id FROM users FOR UPDATE NOWAIT'))
                if change == 'version':
                    locked.version += 1
                else:
                    controller.execute(text('INSERT INTO platform_account_statuses(user_id,suspended,version) VALUES (:id,true,1)'),{'id':UUID(platform[0]['id'])})
            finally:
                controller.commit()
            assert future.result(timeout=15).status_code == (409 if change == 'version' else 403)


def test_request_key_conflicts_across_targets_and_current_actor_on_replay(client, market, platform, database):
    path,row = listing(client,market)
    row = publish(client,path,row)
    path2,row2 = listing(client,market)
    row2 = publish(client,path2,row2)
    raw = body(row)
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(parallel_request,database,market['ct'],BASE,b) for b in (raw,{**raw,'listing_id':row2['id']})]
        results = [f.result(timeout=15) for f in futures]
        assert sorted(r.status_code for r in results) == [200,409]
        assert next(r for r in results if r.status_code == 409).json()['error']['code'] == 'complaint_request_conflict'
    first = next(r.json() for r in results if r.status_code == 200)
    other = row if first['listing_id'] == row2['id'] else row2
    second = ok(client.post(BASE,json=body(other)))
    auth(client,platform[1])
    raw_action = action()
    ok(client.post(ADMIN+'/'+first['id']+'/actions',json=raw_action))
    assert client.post(ADMIN+'/'+second['id']+'/actions',json=raw_action).json()['error']['code'] == 'complaint_request_conflict'
    with database.engine.begin() as conn:
        conn.execute(text("INSERT INTO platform_account_statuses(user_id,suspended,version) SELECT id,true,1 FROM users WHERE email='market-creator@example.com'"))
    auth(client,market['ct'])
    assert client.post(BASE,json=raw).status_code == 403


@pytest.mark.parametrize('mutation',[
    {'version':0},{'published_version':0},{'category':'invalid'},{'status':'invalid'},
    {'description':''},{'description':' '},{'description':'x'*2001},
    {'public_snapshot':[]},{'request_payload':[]},{'reporter_id':uuid4()},{'listing_id':uuid4()},
])
def test_database_complaint_constraints(client, market, database, mutation):
    from app.models import ContentComplaint
    from sqlalchemy.exc import IntegrityError
    path,row = listing(client,market)
    row = publish(client,path,row)
    with database.sessions() as db:
        uid = db.scalar(text("SELECT id FROM users WHERE email='market-creator@example.com'"))
        values = dict(reporter_id=uid,listing_id=UUID(row['id']),published_version=row['published_version'],
            public_snapshot={},request_id=uuid4(),request_payload={},category='other',description='Evidence',status='submitted',version=1)
        with pytest.raises(IntegrityError), db.begin_nested():
            db.add(ContentComplaint(**{**values,**mutation}))
            db.flush()


def test_missing_complaint_table_fails_closed(client, market, database):
    path,row = listing(client,market)
    row = publish(client,path,row)
    with database.engine.begin() as conn:
        conn.execute(text('DROP TABLE content_complaint_actions; DROP TABLE content_complaints'))
    assert client.get(BASE).status_code == 503
    assert client.post(BASE,json=body(row)).status_code == 503


def test_database_action_constraints_and_unique_keys(client, market, platform, database):
    from app.models import ContentComplaint, ContentComplaintAction
    from sqlalchemy.exc import IntegrityError
    path,row = listing(client,market)
    row = publish(client,path,row)
    raw = body(row)
    complaint = ok(client.post(BASE,json=raw))
    with database.sessions() as db:
        values = dict(complaint_id=UUID(complaint['id']),actor_id=UUID(platform[0]['id']),
                      request_id=uuid4(),request_payload={},status='reviewing',reason='Review')
        for mutation in ({'status':'submitted'},{'reason':''},{'reason':' '},{'reason':'x'*1001},
                         {'request_payload':[]},{'complaint_id':uuid4()},{'actor_id':uuid4()}):
            with pytest.raises(IntegrityError), db.begin_nested():
                db.add(ContentComplaintAction(**{**values,**mutation}))
                db.flush()
        db.add(ContentComplaintAction(**values))
        db.flush()
        with pytest.raises(IntegrityError), db.begin_nested():
            db.add(ContentComplaintAction(**values))
            db.flush()
        original = db.get(ContentComplaint,UUID(complaint['id']))
        values = {column.name:getattr(original,column.name) for column in ContentComplaint.__table__.columns if column.name not in ('id','created_at')}
        for mutation in ({'request_id':uuid4()},{'listing_id':uuid4()}):
            with pytest.raises(IntegrityError), db.begin_nested():
                db.add(ContentComplaint(**{**values,**mutation}))
                db.flush()


def test_republish_accepts_new_version_and_old_evidence_stays_text_only(client, market):
    from test_marketplace import payload
    path,row = listing(client,market)
    row = publish(client,path,row)
    raw = body(row)
    first = ok(client.post(BASE,json=raw))
    row = ok(client.patch(path,json={'version':row['version'],'payload':{**payload(),'title':'Next public title'}}))
    assert ok(client.post(BASE,json=raw)) == first
    row = publish(client,path,row)
    second = ok(client.post(BASE,json=body(row)))
    assert second['published_version'] > first['published_version']
    assert second['public_snapshot']['payload']['title'] == 'Next public title'
    assert ok(client.get(BASE+'/'+first['id']))['public_snapshot']['payload']['title'] == 'Public title'
    assert client.get(BASE+'/'+first['id']+'/media/'+str(uuid4())).status_code == 404


def test_registered_openapi_contract():
    from app.main import app
    api = app.openapi()
    paths = {path: value for path,value in api['paths'].items() if 'complaints' in path}
    assert len(paths) == 6
    assert sum(len(value) for value in paths.values()) == 8
    schemas = api['components']['schemas']
    assert set(schemas['ComplaintOut']['properties']) == {'id','listing_id','published_version','public_snapshot','category','description','status','version','created_at'}
    assert set(schemas['ComplaintActionOut']['properties']) == {'id','complaint_id','actor_id','request_id','status','reason','created_at'}
    assert set(schemas['ComplaintResult']['properties']) == {'complaint','operation'}
    assert set(schemas['ComplaintPage']['properties']) == {'items','total'}
    assert set(schemas['ComplaintActionPage']['properties']) == {'items','total'}
