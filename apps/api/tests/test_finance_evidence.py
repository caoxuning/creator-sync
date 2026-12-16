import io
from uuid import uuid4

import pytest
from PIL import Image

from test_finance import ledger, entry, settlement, add
from test_brand import brand_api, project_api
from test_catalog import catalog, auth, error, ok, join
from test_cooperations import cooperation
from test_creator_production import production


def image():
    out = io.BytesIO()
    Image.new('RGB', (12, 8), 'red').save(out, format='PNG')
    return out.getvalue()


def receipt_path(client, ledger):
    f, p = ledger
    row = add(client, p)
    row = ok(client.post(f + '/entries/' + row['id'] + '/settlements', json=settlement()), 201)['entries'][0]
    return f + '/entries/' + row['id'] + '/settlements/' + row['settlements'][0]['id'] + '/receipts'


def test_minimal_missing_candidates(client, ledger):
    _, p = ledger
    assert ok(client.get(p + '/change-candidates')) == {'items': [], 'total': 0}


def test_minimal_receipt_roundtrip(client, ledger):
    path = receipt_path(client, ledger)
    assert ok(client.get(path)) == {'items': []}
    body = {'request_id': str(uuid4()), 'entry_version': '2', 'notes': 'original'}
    response = ok(client.post(path, data=body, files={'file': ('proof.png', image(), 'image/png')}), 201)
    assert response['entry_version'] == 3
    receipt = response['receipt']
    assert 'storage_key' not in receipt
    content = client.get(receipt['content_url'])
    assert content.status_code == 200
    assert content.headers['cache-control'] == 'no-store'
    assert Image.open(io.BytesIO(content.content)).size == (12, 8)
    assert ok(client.post(path, data=body, files={'file': ('proof.png', image(), 'image/png')}), 201) == response
    assert len(ok(client.get(path))['items']) == 1


@pytest.mark.parametrize('delta', [2500, -2500])
def test_internal_change_import(client, ledger, project_api, delta):
    _, p = ledger
    pp = project_api[0] + '/projects/' + p.split('/')[-1]
    current = ok(client.get(pp))
    source = ok(client.post(pp + '/changes', json={'project_version': current['version'],
        'title': 'Adjustment', 'reason': 'Reason', 'scope': 'Scope', 'delta_amount_minor': delta,
        'deliverables': []}), 201)
    error(client.post(p + '/change-entries', json=change_body(source)), 409, 'finance_source_conflict')
    source = ok(client.post(pp + '/changes/' + source['id'] + '/review', json={'version': source['version'], 'decision': 'approved'}))
    body = change_body(source)
    result = ok(client.post(p + '/change-entries', json=body), 201)
    row = result['entries'][0]
    assert row['amount_minor'] == abs(delta)
    assert row['kind'] == ('payable' if delta > 0 else 'receivable')
    assert ok(client.post(p + '/change-entries', json=body), 201) == result
    error(client.post(p + '/change-entries', json={**body, 'request_id': str(uuid4())}), 409, 'finance_source_conflict')
    error(client.post(p + '/change-entries', json={**body, 'counterparty': ' Studio '}), 409, 'finance_request_conflict')
    candidate = ok(client.get(p + '/change-candidates'))['items'][0]
    assert candidate['entry_id'] == row['id']


def change_body(source, **extra):
    return dict(request_id=str(uuid4()), source_kind='internal', source_id=source['id'],
        source_version=source['version'], category='other', due_date='2028-03-01', counterparty='Studio', notes='', **extra)


def upload(client, path, version=2, body=None, raw=None, filename='proof.png'):
    body = body or {'request_id': str(uuid4()), 'entry_version': str(version), 'notes': ''}
    return client.post(path, data=body, files={'file': (filename, image() if raw is None else raw, 'image/png')})


@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
@pytest.mark.parametrize('side', ['brand', 'creator'])
def test_receipt_roles(client, production, register, role, side):
    c = production
    f = c['bw' if side == 'brand' else 'cw'] + '/finance'
    token = c['bt' if side == 'brand' else 'ct']
    auth(client, token)
    path = receipt_path(client, (f, f + '/projects/' + c['p'].split('/')[-1]))
    receipt = ok(upload(client, path), 201)['receipt']
    if role != 'owner':
        _, token, _ = join(client, register, f, token, role)
        auth(client, token)
    expected = 200 if role in ('owner', 'admin') else 403
    assert client.get(path).status_code == expected
    assert client.get(receipt['content_url']).status_code == expected
    assert upload(client, path, 3).status_code == (201 if expected == 200 else 403)


def test_receipt_void_replay_identity_and_scope(client, ledger, database):
    from sqlalchemy import select
    from app.models import FinanceReceipt
    path = receipt_path(client, ledger)
    body = {'request_id': str(uuid4()), 'entry_version': '2', 'notes': 'raw'}
    receipt = ok(upload(client, path, body=body), 201)['receipt']
    for change in ({'notes': ' raw '}, {'entry_version': '3'}):
        error(upload(client, path, body={**body, **change}), 409, 'finance_request_conflict')
    error(upload(client, path, body=body, filename='different.png'), 409, 'finance_request_conflict')
    error(upload(client, path, body=body, raw=image() + b'x'), 409, 'finance_request_conflict')
    ok(client.post(path.removesuffix('/receipts') + '/void', json={'entry_version': 3, 'reason': 'wrong'}))
    assert ok(upload(client, path, body=body), 201)['receipt'] == receipt
    error(upload(client, path, 4), 409, 'finance_locked')
    assert client.get(receipt['content_url']).status_code == 200
    error(client.get(path.replace(path.split('/')[7], str(uuid4()))), 404, 'finance_not_found')
    with database.sessions() as db:
        stored = db.scalar(select(FinanceReceipt))
        root = client.app.state.settings.catalog_storage_dir / 'finance-receipts'
        (root / stored.storage_key).write_bytes(b'X' * stored.size)
    error(client.get(receipt['content_url']), 503, 'finance_storage_unavailable')


@pytest.mark.parametrize('body', [
    {'entry_version': '02'}, {'entry_version': '+2'}, {'entry_version': ' 2'},
    {'request_id': 'not-uuid'}, {'notes': 'x'*1001}, {'notes': '\0'}, {'extra': 'no'},
])
def test_receipt_strict_form(client, ledger, body):
    path = receipt_path(client, ledger)
    error(upload(client, path, body={'request_id': str(uuid4()), 'entry_version': '2', 'notes': '', **body}), 422, 'finance_invalid_receipt')
    assert not (client.app.state.settings.catalog_storage_dir / 'finance-receipts').exists()


def test_receipt_duplicate_fields_and_oversized_body(client, ledger):
    path = receipt_path(client, ledger)
    files = [('file', ('p.png', image(), 'image/png')), ('notes', (None, '')), ('notes', (None, '')),
        ('request_id', (None, str(uuid4()))), ('entry_version', (None, '2'))]
    error(client.post(path, files=files), 422, 'finance_invalid_receipt')
    error(client.post(path, content=b'x'*(11*1024*1024+1), headers={'Content-Type': 'multipart/form-data; boundary=X'}), 413, 'finance_receipt_too_large')


@pytest.mark.parametrize('case', ['bytes', 'pixels', 'pdf', 'invalid'])
def test_receipt_image_limits(client, ledger, case):
    path = receipt_path(client, ledger)
    if case == 'bytes':
        raw = b'x'*(5*1024*1024+1)
    elif case == 'pixels':
        stream = io.BytesIO()
        Image.new('RGB', (4001,3000)).save(stream, format='PNG')
        raw = stream.getvalue()
    else:
        raw = b'%PDF-1.4' if case == 'pdf' else b'not-image'
    error(upload(client, path, raw=raw), 413 if case in ('bytes','pixels') else 422,
        'finance_receipt_too_large' if case in ('bytes','pixels') else 'finance_invalid_receipt')
    assert not (client.app.state.settings.catalog_storage_dir / 'finance-receipts').exists()


def test_receipt_unknown_commit_and_audit_failure(client, ledger, database, monkeypatch):
    from sqlalchemy import text
    path = receipt_path(client, ledger)
    body = {'request_id': str(uuid4()), 'entry_version': '2', 'notes': ''}
    original = database.sessions.class_.commit
    def lost(session):
        original(session)
        raise RuntimeError('lost reply')
    with monkeypatch.context() as patch:
        patch.setattr(database.sessions.class_, 'commit', lost)
        error(upload(client, path, body=body), 500, 'internal_error')
    receipt = ok(upload(client, path, body=body), 201)['receipt']
    assert client.get(receipt['content_url']).status_code == 200
    root = client.app.state.settings.catalog_storage_dir / 'finance-receipts'
    assert len(list(root.iterdir())) == 1
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_evidence_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_evidence_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = 'finance.receipt_create') EXECUTE FUNCTION reject_evidence_audit()"))
    error(upload(client, path, 3), 503, 'database_unavailable')
    assert len(ok(client.get(path))['items']) == 1
    assert len(list(root.iterdir())) == 2  # Private retained file, never served without a DB row.


@pytest.mark.parametrize('delta', [3000, -3000])
def test_bilateral_direction_and_separate_sources(client, production, delta):
    from test_cooperation_changes import proposal, decide
    c = production
    auth(client, c['ct'])
    source = ok(proposal(client, c, delta_amount_minor=delta), 201)
    source = ok(decide(client, c, source, 'brand'))
    source = ok(decide(client, c, source, 'creator'))
    for side, expected in [('brand', 'payable' if delta > 0 else 'receivable'), ('creator', 'receivable' if delta > 0 else 'payable')]:
        auth(client, c['bt' if side == 'brand' else 'ct'])
        p = c['bw' if side == 'brand' else 'cw'] + '/finance/projects/' + c['p'].split('/')[-1]
        body = {**change_body(source), 'source_kind': 'bilateral'}
        error(client.post(p + '/change-entries', json={**body, 'source_version': 1}), 409, 'finance_source_conflict')
        row = ok(client.post(p + '/change-entries', json=body), 201)['entries'][0]
        assert row['kind'] == expected and row['amount_minor'] == abs(delta)
        assert ok(client.get(p + '/change-candidates'))['total'] == 1


def test_evidence_migration_preserves_old_rows(client, ledger, database):
    from alembic import command
    from sqlalchemy import inspect, text
    from test_multi_cooperation import migration_config
    add(client, ledger[1])
    with database.engine.begin() as conn:
        command.downgrade(migration_config(conn), '0019_finance_ledger')
        tables = set(inspect(conn).get_table_names()) - {'alembic_version'}
        def snapshot():
            return {name: list(conn.execute(text(f'SELECT * FROM "{name}" ORDER BY id')).mappings()) for name in tables if 'id' in {col['name'] for col in inspect(conn).get_columns(name)}}
        before = snapshot()
        command.upgrade(migration_config(conn), '0020_finance_evidence')
        assert snapshot() == before
        assert set(inspect(conn).get_table_names()) == tables | {'alembic_version','finance_receipts','finance_change_links'}
        command.upgrade(migration_config(conn), 'head')


def test_finance_evidence_openapi_keeps_old_project_names():
    from app.main import create_app
    definitions = create_app().openapi()['components']['schemas']
    assert {'ProjectOut', 'ProjectPage', 'FinanceReceiptOut', 'FinanceChangeCandidateOut'} <= set(definitions)
    assert definitions['FinanceWorkspace']['properties']['project']['$ref'] == '#/components/schemas/FinanceProjectOut'


def test_concurrent_receipts_serialize_last_slot(client, ledger, database, brand_api):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from fastapi.testclient import TestClient
    from app.main import create_app
    path = receipt_path(client, ledger)
    for version in range(2, 11):
        ok(upload(client, path, version), 201)
    gate = Barrier(2)
    def send(_):
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, brand_api[-1])
            gate.wait(10)
            return upload(other, path, 11)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(send, range(2)))
    assert sorted(r.status_code for r in results) == [201, 409]
    assert len(ok(client.get(path))['items']) == 10
    error(upload(client, path, 12), 409, 'finance_limit')


def test_receipt_demotion_waits_then_rechecks(client, ledger, database, brand_api, register):
    from concurrent.futures import ThreadPoolExecutor
    import time
    from uuid import UUID
    from sqlalchemy import select, text
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.models import Membership, Workspace
    path = receipt_path(client, ledger)
    user, token, _ = join(client, register, ledger[0], brand_api[-1], 'admin')
    wid = UUID(ledger[0].split('/')[4])
    def send():
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, token)
            return upload(other, path)
    with database.sessions() as locker, ThreadPoolExecutor(max_workers=1) as pool:
        locker.scalar(select(Workspace).where(Workspace.id == wid).with_for_update())
        future = pool.submit(send)
        deadline = time.monotonic() + 10
        waiting = False
        while time.monotonic() < deadline:
            with database.engine.connect() as conn:
                waiting = bool(conn.scalar(text("SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE pid != pg_backend_pid() AND wait_event_type='Lock' AND query LIKE '%workspaces%FOR UPDATE%')")))
            if waiting:
                break
            time.sleep(.05)
        assert waiting
        member = locker.scalar(select(Membership).where(Membership.workspace_id == wid, Membership.user_id == UUID(user['id'])))
        member.role = 'viewer'
        locker.commit()
        error(future.result(15), 403, 'forbidden')
    assert not (client.app.state.settings.catalog_storage_dir / 'finance-receipts').exists()


def test_receipt_scoped_foreign_key_and_downgrade_guard(client, ledger, database):
    from alembic import command
    from sqlalchemy import text
    from sqlalchemy.exc import IntegrityError
    from test_multi_cooperation import migration_config
    path = receipt_path(client, ledger)
    ok(upload(client, path), 201)
    other = add(client, ledger[1])
    with database.engine.begin() as conn:
        with pytest.raises(IntegrityError), conn.begin_nested():
            conn.execute(text('UPDATE finance_receipts SET entry_id=:id'), {'id': other['id']})
        with pytest.raises(RuntimeError, match='Finance evidence exists'), conn.begin_nested():
            command.downgrade(migration_config(conn), '0019_finance_ledger')
        assert conn.scalar(text('SELECT count(*) FROM finance_receipts')) == 1


def test_empty_evidence_migration(database):
    from alembic import command
    from sqlalchemy import inspect, text
    from test_multi_cooperation import migration_config
    with database.engine.begin() as conn:
        command.downgrade(migration_config(conn), '0019_finance_ledger')
        assert 'finance_receipts' not in inspect(conn).get_table_names()
        command.upgrade(migration_config(conn), 'head')
        from _migration_head import current_head
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()


def test_receipt_metadata_cleaned_and_invalid_storage_key(client, ledger, database):
    from PIL.PngImagePlugin import PngInfo
    from sqlalchemy import select
    from app.models import FinanceReceipt
    path = receipt_path(client, ledger)
    stream = io.BytesIO()
    meta = PngInfo()
    meta.add_text('secret', 'must not persist')
    Image.new('RGB', (10,10)).save(stream, format='PNG', pnginfo=meta)
    receipt = ok(upload(client, path, raw=stream.getvalue()), 201)['receipt']
    assert Image.open(io.BytesIO(client.get(receipt['content_url']).content)).info == {}
    with database.sessions.begin() as db:
        db.scalar(select(FinanceReceipt)).storage_key = '../outside.png'
    error(client.get(receipt['content_url']), 503, 'finance_storage_unavailable')


def test_change_replay_after_void_and_no_source_mutation(client, ledger, project_api, database, monkeypatch):
    from sqlalchemy import text
    from test_brand_internal import proposal
    _, p = ledger
    pp = project_api[0] + '/projects/' + p.split('/')[-1]
    source = proposal(client, pp, delta_amount_minor=-100)
    source = ok(client.post(pp + '/changes/' + source['id'] + '/review', json={'version': source['version'], 'decision': 'approved'}))
    before = ok(client.get(pp))
    body = change_body(source)
    original = database.sessions.class_.commit
    def lost(session):
        original(session)
        raise RuntimeError('unknown commit')
    with monkeypatch.context() as patch:
        patch.setattr(database.sessions.class_, 'commit', lost)
        error(client.post(p + '/change-entries', json=body), 500, 'internal_error')
    row = ok(client.post(p + '/change-entries', json=body), 201)['entries'][0]
    ok(client.post(ledger[0] + '/entries/' + row['id'] + '/void', json={'entry_version': 1, 'reason': 'Wrong'}))
    assert ok(client.post(p + '/change-entries', json=body), 201)['entries'][0]['voided']
    error(client.post(p + '/change-entries', json={**body, 'request_id': str(uuid4())}), 409, 'finance_source_conflict')
    assert ok(client.get(p + '/change-candidates'))['items'][0]['entry_voided']
    assert ok(client.get(pp)) == before
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM finance_change_links')) == 1


@pytest.mark.parametrize('declared', [True, False])
def test_receipt_request_bound_before_parser(database, declared):
    import asyncio
    from app.main import create_app
    app = create_app(database=database)
    sent = []
    received = 0
    async def receive():
        nonlocal received
        received += 1
        return {'type': 'http.request', 'body': b'x'*65536, 'more_body': True}
    async def send(message):
        sent.append(message)
    headers = [(b'origin', b'http://127.0.0.1:3000'), (b'content-type', b'multipart/form-data; boundary=broken')]
    if declared:
        headers.append((b'content-length', str(11*1024*1024+1).encode()))
    scope = {'type':'http', 'asgi':{'version':'3.0'}, 'http_version':'1.1', 'method':'POST', 'scheme':'http',
        'path':f'/api/v1/workspaces/{uuid4()}/finance/entries/{uuid4()}/settlements/{uuid4()}/receipts',
        'raw_path':b'/', 'query_string':b'', 'headers':headers, 'client':('127.0.0.1',1000), 'server':('testserver',80)}
    asyncio.run(app(scope, receive, send))
    assert sent[0]['status'] == 413 and b'finance_receipt_too_large' in sent[-1]['body']
    assert received == (0 if declared else 177)


@pytest.mark.parametrize('link_type', ['is_symlink', 'is_junction'])
@pytest.mark.parametrize('target', ['root', 'directory', 'file'])
def test_receipt_rejects_link_storage(client, ledger, database, monkeypatch, link_type, target):
    from pathlib import Path
    from sqlalchemy import select
    from app.models import FinanceReceipt
    path = receipt_path(client, ledger)
    receipt = ok(upload(client, path), 201)['receipt']
    root = client.app.state.settings.catalog_storage_dir
    with database.sessions() as db:
        key = db.scalar(select(FinanceReceipt)).storage_key
    linked = {'root': root, 'directory':root/'finance-receipts', 'file':root/'finance-receipts'/key}[target]
    original = getattr(Path, link_type)
    monkeypatch.setattr(Path, link_type, lambda self: self == linked or original(self))
    error(client.get(receipt['content_url']), 503, 'finance_storage_unavailable')


def test_receipt_cross_party_and_settlement_scope(client, ledger, production):
    c = production
    auth(client, c['bt'])
    f = c['bw'] + '/finance'
    path = receipt_path(client, (f, f+'/projects/'+c['p'].split('/')[-1]))
    receipt = ok(upload(client, path), 201)['receipt']
    auth(client, c['ct'])
    error(client.get(receipt['content_url']), 404, 'finance_not_found')
    error(client.get(receipt['content_url'].replace(c['bw'].split('/')[-1], c['cw'].split('/')[-1])), 404, 'finance_not_found')
    auth(client, c['bt'])
    wrong = path.replace(path.split('/')[9], str(uuid4()))
    error(client.get(wrong), 404, 'finance_not_found')
    error(upload(client, wrong), 404, 'finance_not_found')


def test_change_audit_failure_rolls_back_entry_and_link(client, ledger, project_api, database):
    from sqlalchemy import text
    from test_brand_internal import proposal
    p = ledger[1]
    pp = project_api[0] + '/projects/' + p.split('/')[-1]
    source = proposal(client, pp)
    source = ok(client.post(pp+'/changes/'+source['id']+'/review', json={'version':source['version'], 'decision':'approved'}))
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_link_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_link_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = 'finance.change_entry_create') EXECUTE FUNCTION reject_link_audit()"))
    error(client.post(p+'/change-entries', json=change_body(source)), 503, 'database_unavailable')
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM finance_entries')) == 0
        assert conn.scalar(text('SELECT count(*) FROM finance_change_links')) == 0


@pytest.mark.parametrize('delta,decision', [(0,'approved'), (100,'rejected'), (100,None)])
def test_internal_noneligible_source(client, ledger, project_api, delta, decision):
    from test_brand_internal import proposal
    p = ledger[1]
    pp = project_api[0] + '/projects/' + p.split('/')[-1]
    source = proposal(client, pp, delta_amount_minor=delta)
    if decision:
        source = ok(client.post(pp+'/changes/'+source['id']+'/review', json={'version':source['version'], 'decision':decision}))
    assert ok(client.get(p+'/change-candidates')) == {'items':[], 'total':0}
    error(client.post(p+'/change-entries', json=change_body(source)), 409, 'finance_source_conflict')


@pytest.mark.parametrize('decision', ['pending', 'rejected', 'withdrawn'])
def test_bilateral_noneligible_source(client, production, decision):
    from test_cooperation_changes import proposal, decide
    c = production
    auth(client, c['ct'])
    source = ok(proposal(client,c),201)
    if decision != 'pending':
        source = ok(decide(client,c,source,'creator', 'reject' if decision == 'rejected' else 'withdraw', **({'comment':'No'} if decision == 'rejected' else {})))
    p = c['cw']+'/finance/projects/'+c['p'].split('/')[-1]
    assert ok(client.get(p+'/change-candidates')) == {'items':[], 'total':0}
    error(client.post(p+'/change-entries', json={**change_body(source),'source_kind':'bilateral'}), 409, 'finance_source_conflict')


def test_concurrent_same_source_only_one_link(client, ledger, project_api, database, brand_api):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from fastapi.testclient import TestClient
    from app.main import create_app
    from test_brand_internal import proposal
    p = ledger[1]
    pp = project_api[0] + '/projects/' + p.split('/')[-1]
    source = proposal(client, pp)
    source = ok(client.post(pp+'/changes/'+source['id']+'/review', json={'version':source['version'], 'decision':'approved'}))
    gate = Barrier(2)
    def send(_):
        with TestClient(create_app(database=database), headers={'Origin':'http://127.0.0.1:3000'}) as other:
            auth(other, brand_api[-1])
            gate.wait(10)
            return other.post(p+'/change-entries', json=change_body(source))
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(send,range(2)))
    assert sorted(r.status_code for r in responses) == [201,409]
    assert len(ok(client.get(p))['entries']) == 1


@pytest.mark.parametrize('body,content_type', [
    (b'bad','multipart/form-data'),
    (b'--x\r\ninvalid-header\r\n\r\ncontent\r\n--x--\r\n','multipart/form-data; boundary=x'),
])
def test_receipt_malformed_form(client, ledger, body, content_type):
    path = receipt_path(client, ledger)
    error(client.post(path,content=body,headers={'Content-Type':content_type}),422,'finance_invalid_receipt')


def test_receipt_rejects_other_windows_reparse_point(client, ledger, monkeypatch):
    import stat
    from pathlib import Path
    from types import SimpleNamespace
    path = receipt_path(client, ledger)
    receipt = ok(upload(client,path),201)['receipt']
    root = client.app.state.settings.catalog_storage_dir
    original = Path.lstat
    def lstat(self, *args, **kwargs):
        result = original(self,*args,**kwargs)
        if self == root:
            return SimpleNamespace(st_mode=result.st_mode, st_file_attributes=stat.FILE_ATTRIBUTE_REPARSE_POINT)
        return result
    monkeypatch.setattr(Path,'lstat',lstat)
    error(client.get(receipt['content_url']),503,'finance_storage_unavailable')


@pytest.mark.parametrize('operation', ['upload', 'read'])
@pytest.mark.parametrize('link_type', ['is_symlink', 'is_junction', 'reparse'])
@pytest.mark.parametrize('target', ['root', 'ancestor'])
def test_settings_preexisting_link_rejected_through_finance_routes(
        client, ledger, database, brand_api, monkeypatch, tmp_path, operation, link_type, target):
    import stat
    from pathlib import Path
    from types import SimpleNamespace
    from fastapi.testclient import TestClient
    from app.config import Settings
    from app.main import create_app

    path = receipt_path(client, ledger)
    receipt = ok(upload(client, path), 201)['receipt']
    real_root = client.app.state.settings.catalog_storage_dir
    configured = tmp_path / 'startup-link' / 'storage'
    linked = configured if target == 'root' else configured.parent
    resolve = Path.resolve
    def resolve_alias(self, *args, **kwargs):
        if self == configured or configured in self.parents:
            return real_root / self.relative_to(configured)
        return resolve(self, *args, **kwargs)
    monkeypatch.setattr(Path, 'resolve', resolve_alias)
    if link_type == 'reparse':
        lstat = Path.lstat
        def linked_lstat(self, *args, **kwargs):
            if self == linked:
                return SimpleNamespace(st_mode=stat.S_IFDIR, st_file_attributes=stat.FILE_ATTRIBUTE_REPARSE_POINT)
            return lstat(self, *args, **kwargs)
        monkeypatch.setattr(Path, 'lstat', linked_lstat)
    else:
        original = getattr(Path, link_type)
        monkeypatch.setattr(Path, link_type, lambda self: self == linked or original(self))
    # Both the resolution alias and link flag exist before this app's Settings.
    monkeypatch.setenv('CATALOG_STORAGE_DIR', str(configured))
    settings = Settings()
    assert settings.catalog_storage_dir == real_root  # Existing catalog behavior stays resolved.
    with TestClient(create_app(settings=settings, database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
        auth(other, brand_api[-1])
        response = upload(other, path, 3) if operation == 'upload' else other.get(receipt['content_url'])
        error(response, 503, 'finance_storage_unavailable')
    assert len(ok(client.get(path))['items']) == 1
    assert len(list((real_root / 'finance-receipts').iterdir())) == 1
