from uuid import uuid4

import pytest

from test_brand import brand_api, project_api
from test_catalog import auth, catalog, error, join, ok
from test_cooperations import cooperation
from test_creator_production import production


def test_finance_openapi_project_names_do_not_rename_brand_contract():
    from app.main import create_app
    schema = create_app().openapi()
    definitions = schema['components']['schemas']
    assert {'ProjectOut', 'ProjectPage', 'FinanceProjectOut', 'FinanceProjectPage'} <= set(definitions)
    assert set(definitions['FinanceProjectOut']['properties']) == {'id', 'title', 'status'}
    assert set(definitions['FinanceProjectPage']['properties']) == {'items', 'total'}
    assert definitions['FinanceWorkspace']['properties']['project']['$ref'] == '#/components/schemas/FinanceProjectOut'


@pytest.fixture
def ledger(project_api):
    base, _, project, *_ = project_api
    f = base.removesuffix('/brand') + '/finance'
    return f, f + '/projects/' + project['id']


def entry(**changes):
    return {'request_id': str(uuid4()), 'kind': 'payable', 'category': 'production', 'title': 'Photo work',
            'amount_minor': 10000, 'due_date': '2028-03-01', 'counterparty': 'Studio', 'notes': '', **changes}


def settlement(version=1, **changes):
    return {'request_id': str(uuid4()), 'entry_version': version, 'amount_minor': 4000,
            'paid_on': '2028-03-01', 'reference': 'receipt', 'notes': '', **changes}


def add(client, p, **changes):
    return ok(client.post(p + '/entries', json=entry(**changes)), 201)['entries'][-1]


def test_finance_endpoint_real_pg(client, project_api):
    base, _, project, *_ = project_api
    finance = base.removesuffix('/brand') + '/finance'
    response = client.get(finance + '/projects/' + project['id'])
    assert response.status_code == 200, response.text
    assert set(response.json()) == {'project', 'budget', 'entries', 'summary'}


def test_budget_and_fixed_dto(client, ledger, database):
    from sqlalchemy import func, select
    from app.models import FinanceBudget
    f, p = ledger
    initial = ok(client.get(p))
    assert set(initial['budget']) == {'version', 'categories', 'notes'}
    assert initial['budget']['version'] == 0
    assert initial['entries'] == [] and set(initial['project']) == {'id', 'title', 'status'}
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(FinanceBudget)) == 0
    data = {'version': 0, 'categories': {'outsourcing': 100, 'production': 200, 'licensing': 0, 'other': 0}, 'notes': 'Private'}
    result = ok(client.put(p + '/budget', json=data))
    assert result['budget'] == {**data, 'version': 1}
    assert result['summary']['budget_minor'] == 300
    error(client.put(p + '/budget', json=data), 409, 'finance_version_conflict')
    assert ok(client.get(f + '/projects'))['total'] == 1
    assert ok(client.get(f + '/projects?offset=1'))['items'] == []


@pytest.mark.parametrize('amount', [True, False, 1.0, 1.5, '100', 0, -1, 1000000000001])
def test_exact_money(client, ledger, amount):
    _, p = ledger
    data = entry()
    data['amount_minor'] = amount
    error(client.post(p + '/entries', json=data), 422, 'invalid_input')
    data = {'version': 0, 'categories': dict.fromkeys(['outsourcing', 'production', 'licensing', 'other'], 0), 'notes': ''}
    data['categories']['other'] = amount if amount != 0 else True
    error(client.put(p + '/budget', json=data), 422, 'invalid_input')


def test_settle_void_replay_and_summary(client, ledger):
    f, p = ledger
    body = entry()
    row = ok(client.post(p + '/entries', json=body), 201)['entries'][0]
    assert set(row) == {'id','version','kind','category','title','amount_minor','due_date','counterparty','notes','voided','void_reason','created_at','settled_minor','remaining_minor','settlements'}
    ep = f + '/entries/' + row['id']
    data = settlement()
    current = ok(client.post(ep + '/settlements', json=data), 201)
    row = current['entries'][0]
    assert row['version'] == 2 and row['remaining_minor'] == 6000
    assert current['summary'] == {'budget_minor': 0, 'receivable_minor': 0, 'payable_minor': 10000,
                                  'received_minor': 0, 'paid_minor': 4000, 'remaining_receivable_minor': 0, 'remaining_payable_minor': 6000}
    assert ok(client.post(ep + '/settlements', json=data), 201) == current
    error(client.post(ep + '/settlements', json={**data, 'notes': 'changed'}), 409, 'finance_request_conflict')
    error(client.post(ep + '/settlements', json=settlement(1)), 409, 'finance_version_conflict')
    error(client.post(ep + '/settlements', json=settlement(2, amount_minor=6001)), 409, 'finance_overpayment')
    error(client.post(ep + '/void', json={'entry_version': 2, 'reason': 'Wrong'}), 409, 'finance_has_settlements')
    sid = row['settlements'][0]['id']
    assert set(row['settlements'][0]) == {'id','amount_minor','paid_on','reference','notes','voided','void_reason','created_at'}
    current = ok(client.post(ep + '/settlements/' + sid + '/void', json={'entry_version': 2, 'reason': 'Wrong'}))
    assert current['entries'][0]['remaining_minor'] == 10000 and current['summary']['paid_minor'] == 0
    error(client.post(ep + '/settlements/' + sid + '/void', json={'entry_version': 3, 'reason': 'Wrong'}), 409, 'finance_locked')
    current = ok(client.post(ep + '/void', json={'entry_version': 3, 'reason': 'Wrong'}))
    assert current['summary']['payable_minor'] == 0 and current['entries'][0]['remaining_minor'] == 0
    assert ok(client.post(p + '/entries', json=body), 201) == current
    assert ok(client.post(ep + '/settlements', json=data), 201) == current
    error(client.post(ep + '/settlements', json=settlement(4)), 409, 'finance_locked')


@pytest.mark.parametrize('role', ['admin', 'member', 'viewer'])
def test_brand_roles(client, ledger, brand_api, register, role):
    f, p = ledger
    user, token, _ = join(client, register, f, brand_api[-1], role)
    auth(client, token)
    if role == 'admin':
        add(client, p)
        ok(client.get(p))
    else:
        for response in (client.get(p), client.get(f + '/projects'), client.get(p + '/export'), client.post(p + '/entries', json=entry())):
            error(response, 403, 'forbidden')


def test_bilateral_ledgers_are_private_and_archived_writable(client, production, database):
    from app.models import BrandProject
    from uuid import UUID
    c = production
    pid = c['p'].split('/')[-1]
    cp = c['cw'] + '/finance/projects/' + pid
    bp = c['bw'] + '/finance/projects/' + pid
    own = add(client, cp)
    auth(client, c['bt'])
    assert ok(client.get(bp))['entries'] == []
    other = add(client, bp)
    error(client.post(c['bw'] + '/finance/entries/' + own['id'] + '/void', json={'entry_version': 1, 'reason': 'x'}), 404, 'finance_not_found')
    auth(client, c['ct'])
    assert [e['id'] for e in ok(client.get(cp))['entries']] == [own['id']]
    error(client.get(c['cw'] + '/finance/projects/' + str(uuid4())), 404, 'finance_not_found')
    with database.sessions.begin() as db:
        db.get(BrandProject, UUID(pid)).status = 'archived'
    add(client, cp)
    assert ok(client.get(c['cw'] + '/finance/projects'))['items'][0]['status'] == 'archived'


def test_csv_safe_and_quoted(client, ledger):
    import csv
    import io
    _, p = ledger
    body = entry()
    body.update(title='=SUM(1,2)', notes='line1\n"line2"', counterparty='@studio')
    ok(client.post(p + '/entries', json=body), 201)
    response = client.get(p + '/export')
    assert response.status_code == 200
    assert response.content.startswith(b'\xef\xbb\xbf')
    assert response.headers['content-disposition'] == 'attachment; filename="finance-ledger.csv"'
    rows = list(csv.DictReader(io.StringIO(response.content.decode('utf-8-sig'))))
    assert rows[0]['title'] == "'=SUM(1,2)" and rows[0]['counterparty'] == "'@studio"
    assert rows[0]['notes'] == body['notes']


@pytest.mark.parametrize('role', ['admin', 'member', 'viewer'])
def test_creator_roles(client, production, register, role):
    c = production
    f = c['cw'] + '/finance'
    p = f + '/projects/' + c['p'].split('/')[-1]
    _, token, _ = join(client, register, f, c['ct'], role)
    auth(client, token)
    if role == 'admin':
        add(client, p)
    else:
        for response in (client.get(p), client.get(f + '/projects'), client.get(p + '/export'), client.post(p + '/entries', json=entry())):
            error(response, 403, 'forbidden')


def test_actor_key_and_scope_conflicts(client, ledger, brand_api, register):
    f, p = ledger
    body = entry()
    ok(client.post(p + '/entries', json=body), 201)
    _, token, _ = join(client, register, f, brand_api[-1], 'admin')
    auth(client, token)
    error(client.post(p + '/entries', json=body), 409, 'finance_request_conflict')
    auth(client, brand_api[-1])
    error(client.post(p + '/entries', json={**body, 'amount_minor': 1}), 409, 'finance_request_conflict')
    # A nonmember and random project UUID cannot probe private costs.
    register('outsider@example.com')
    error(client.get(p), 404, 'finance_not_found')


def test_raw_input_replay_does_not_collapse_whitespace(client, ledger):
    _, p = ledger
    body = entry(title='Photo work')
    ok(client.post(p + '/entries', json=body), 201)
    error(client.post(p + '/entries', json={**body, 'title': ' Photo work '}), 409, 'finance_request_conflict')


def test_concurrent_settlements_serialize(client, ledger, database, brand_api):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from fastapi.testclient import TestClient
    from app.main import create_app
    f, p = ledger
    row = add(client, p)
    gate = Barrier(2)

    def pay():
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, brand_api[-1])
            gate.wait(timeout=10)
            return other.post(f + '/entries/' + row['id'] + '/settlements', json=settlement(amount_minor=7000))

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _: pay(), range(2)))
    assert sorted(r.status_code for r in responses) == [201, 409]
    denied = next(r for r in responses if r.status_code == 409)
    assert denied.json()['error']['code'] == 'finance_version_conflict'
    current = ok(client.get(p))['entries'][0]
    assert current['settled_minor'] == 7000 and current['remaining_minor'] == 3000 and current['version'] == 2


def test_audit_failure_rolls_back_entire_write(client, ledger, database):
    from sqlalchemy import func, select, text
    from app.models import AuditEvent, FinanceEntry
    _, p = ledger
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_finance_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'audit unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_finance_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action LIKE 'finance.%') EXECUTE FUNCTION reject_finance_audit()"))
    body = entry()
    error(client.post(p + '/entries', json=body), 503, 'database_unavailable')
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(FinanceEntry)) == 0
        assert db.scalar(select(func.count()).select_from(AuditEvent).where(AuditEvent.action.like('finance.%'))) == 0
    with database.engine.begin() as conn:
        conn.execute(text('DROP TRIGGER reject_finance_audit ON audit_events'))
    ok(client.post(p + '/entries', json=body), 201)
    ok(client.post(p + '/entries', json=body), 201)
    with database.sessions() as db:
        events = list(db.scalars(select(AuditEvent).where(AuditEvent.action.like('finance.%'))))
        assert len(events) == 1 and set(events[0].details) == {'project_id', 'record_id'}


def test_lock_wait_rechecks_demotion(client, ledger, database, brand_api, register):
    from concurrent.futures import ThreadPoolExecutor
    import time
    from uuid import UUID
    from sqlalchemy import select, text
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.models import Membership, Workspace
    f, p = ledger
    user, token, _ = join(client, register, f, brand_api[-1], 'admin')
    wid = UUID(f.split('/')[4])

    def write():
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, token)
            return other.post(p + '/entries', json=entry())

    with database.sessions() as locker, ThreadPoolExecutor(max_workers=1) as pool:
        locker.scalar(select(Workspace).where(Workspace.id == wid).with_for_update())
        future = pool.submit(write)
        deadline = time.monotonic() + 10
        waiting = False
        while time.monotonic() < deadline:
            with database.engine.connect() as conn:
                waiting = bool(conn.scalar(text("SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE pid != pg_backend_pid() AND wait_event_type='Lock' AND query LIKE '%workspaces%FOR UPDATE%')")))
            if waiting:
                break
            time.sleep(.05)
        assert waiting, 'write did not reach the actual PostgreSQL workspace lock'
        member = locker.scalar(select(Membership).where(Membership.workspace_id == wid, Membership.user_id == UUID(user['id'])))
        member.role = 'viewer'
        locker.commit()
        error(future.result(timeout=15), 403, 'forbidden')
    auth(client, brand_api[-1])
    assert ok(client.get(p))['entries'] == []


def test_finance_migration_roundtrip_and_data_guard(client, ledger, database):
    from alembic import command
    from sqlalchemy import inspect, text
    from test_multi_cooperation import migration_config
    _, p = ledger
    with database.engine.begin() as conn:
        command.downgrade(migration_config(conn), '0019_finance_ledger')
        assert {'finance_budgets', 'finance_entries', 'finance_settlements'} <= set(inspect(conn).get_table_names())
        command.downgrade(migration_config(conn), '0018_resource_scheduling')
        assert 'finance_entries' not in inspect(conn).get_table_names()
        tables = set(inspect(conn).get_table_names()) - {'alembic_version'}
        def snapshot():
            return {name: sorted((dict(row) for row in conn.execute(text(f'SELECT * FROM "{name}"')).mappings()), key=repr) for name in tables}
        before = snapshot()
        extensions = list(conn.execute(text('SELECT extname, extversion FROM pg_extension ORDER BY extname')))
        command.upgrade(migration_config(conn), '0019_finance_ledger')
        assert snapshot() == before
        assert set(inspect(conn).get_table_names()) == tables | {'alembic_version', 'finance_budgets', 'finance_entries', 'finance_settlements'}
        assert list(conn.execute(text('SELECT extname, extversion FROM pg_extension ORDER BY extname'))) == extensions
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == '0019_finance_ledger'
        command.upgrade(migration_config(conn), 'head')
    add(client, p)
    with database.engine.begin() as conn:
        from _migration_head import current_head, run_revision
        with pytest.raises(RuntimeError, match='Finance data exists'), conn.begin_nested():
            run_revision(conn, '0019_finance_ledger', 'downgrade')
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()
        assert conn.scalar(text('SELECT count(*) FROM finance_entries')) == 1


@pytest.mark.parametrize('field,value', [('title', ''), ('title', ' '), ('title', 'x'*121), ('notes', 'x'*2001),
    ('counterparty', '\0'), ('due_date', 'bad'), ('kind', 'income'), ('category', 'unknown'), ('extra', 1)])
def test_entry_validation(client, ledger, field, value):
    _, p = ledger
    error(client.post(p + '/entries', json=entry(**{field: value})), 422, 'invalid_input')


def test_receivable_and_budget_input_contract(client, ledger):
    f, p = ledger
    data = {'version': 0, 'categories': dict.fromkeys(['outsourcing', 'production', 'licensing', 'other'], 0), 'notes': ''}
    for categories in ({'other': 0}, {**data['categories'], 'extra': 0}, {**data['categories'], 'other': True}):
        error(client.put(p + '/budget', json={**data, 'categories': categories}), 422, 'invalid_input')
    row = add(client, p, kind='receivable', amount_minor=1000000000000)
    ep = f + '/entries/' + row['id']
    for amount in [True, 1.0, '1', 0, 1000000000001]:
        error(client.post(ep + '/settlements', json=settlement(amount_minor=amount)), 422, 'invalid_input')
    result = ok(client.post(ep + '/settlements', json=settlement(amount_minor=1000000000000)), 201)
    assert result['summary']['received_minor'] == 1000000000000 and result['summary']['remaining_receivable_minor'] == 0


def test_caps_include_voided_history(client, ledger, database, brand_api):
    from datetime import date
    from uuid import UUID
    from app.models import FinanceEntry, FinanceSettlement
    f, p = ledger
    wid, pid = UUID(f.split('/')[4]), UUID(p.split('/')[-1])
    uid = UUID(brand_api[-2]['id'])
    with database.sessions.begin() as db:
        entries = [FinanceEntry(workspace_id=wid, project_id=pid, created_by=uid, request_id=uuid4(), request_payload={},
            kind='payable', category='other', title='History', amount_minor=10000, due_date=date(2028, 1, 1), counterparty='Studio', notes='',
            voided=index > 0, void_reason='Historical' if index > 0 else '') for index in range(500)]
        db.add_all(entries)
        db.flush()
        eid = entries[0].id
        db.add_all([FinanceSettlement(workspace_id=wid, entry_id=eid, created_by=uid, request_id=uuid4(), request_payload={},
            amount_minor=1, paid_on=date(2028, 1, 1), reference='', notes='', voided=True, void_reason='Historical') for _ in range(100)])
    error(client.post(p + '/entries', json=entry()), 409, 'finance_limit')
    error(client.post(f + '/entries/' + str(eid) + '/settlements', json=settlement()), 409, 'finance_limit')
    result = ok(client.get(p))
    assert len(result['entries']) == 500
    assert len(next(e for e in result['entries'] if e['id'] == str(eid))['settlements']) == 100


def test_database_checks_and_scoped_settlement_fk(client, ledger, database):
    from sqlalchemy import text
    from sqlalchemy.exc import IntegrityError, DataError
    _, p = ledger
    row = add(client, p)
    data = {'version': 0, 'categories': dict.fromkeys(['outsourcing', 'production', 'licensing', 'other'], 0), 'notes': ''}
    ok(client.put(p + '/budget', json=data))
    with database.engine.begin() as conn:
        for sql in ("UPDATE finance_entries SET amount_minor=1000000000001", "UPDATE finance_entries SET kind='wrong'",
                    "UPDATE finance_entries SET title=''", "UPDATE finance_entries SET version=0",
                    "UPDATE finance_budgets SET categories='{}'::jsonb", "UPDATE finance_budgets SET categories='[]'::jsonb",
                    "UPDATE finance_budgets SET categories=jsonb_set(categories,'{other}','true'::jsonb)",
                    "UPDATE finance_budgets SET categories=jsonb_set(categories,'{other}','1.5'::jsonb)",
                    "UPDATE finance_entries SET voided=true"):
            with pytest.raises((IntegrityError, DataError)), conn.begin_nested():
                conn.execute(text(sql))


@pytest.mark.parametrize('export', [False, True])
def test_projection_holds_workspace_lock_through_all_selects(client, ledger, database, brand_api, export):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Event
    import csv
    import io
    import time
    from sqlalchemy import event, text
    from fastapi.testclient import TestClient
    from app.main import create_app
    f, p = ledger
    row = add(client, p)
    entries_read, resume = Event(), Event()
    reader_pid = []

    def pause_entries(conn, cursor, statement, parameters, context, many):
        if 'FROM finance_entries' in statement and 'ORDER BY finance_entries.created_at' in statement and not entries_read.is_set():
            reader_pid.append(cursor.connection.info.backend_pid)
            entries_read.set()
            assert resume.wait(15), 'reader pause timed out'

    def request(method, path, **kwargs):
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, brand_api[-1])
            return getattr(other, method)(path, **kwargs)

    event.listen(database.engine, 'after_cursor_execute', pause_entries)
    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            reader = pool.submit(request, 'get', p + ('/export' if export else ''))
            assert entries_read.wait(10), 'reader did not reach entries SELECT'
            writer = pool.submit(request, 'post', f + '/entries/' + row['id'] + '/settlements', json=settlement())
            blocked = False
            deadline = time.monotonic() + 10
            try:
                while time.monotonic() < deadline:
                    with database.engine.connect() as conn:
                        blocked = bool(conn.scalar(text('SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE :reader = ANY(pg_blocking_pids(pid)))'), {'reader': reader_pid[0]}))
                    if blocked:
                        break
                    time.sleep(.05)
            finally:
                resume.set()
            response = reader.result(timeout=15)
            written = writer.result(timeout=15)
            assert blocked, 'finance writer was not blocked by the projection workspace lock'
            assert response.status_code == 200
            if export:
                output = list(csv.DictReader(io.StringIO(response.content.decode('utf-8-sig'))))[0]
                assert output['settled_minor'] == '0' and output['remaining_minor'] == '10000'
            else:
                output = response.json()['entries'][0]
                assert output['version'] == 1 and output['settled_minor'] == 0
            assert written.status_code == 201
    finally:
        resume.set()
        event.remove(database.engine, 'after_cursor_execute', pause_entries)
    current = ok(client.get(p))['entries'][0]
    assert current['version'] == 2 and current['settled_minor'] == 4000


@pytest.mark.parametrize('action', ['budget', 'settlement_create', 'settlement_void', 'entry_void'])
def test_mutation_audit_failure_is_atomic(client, ledger, database, action):
    from sqlalchemy import text
    f, p = ledger
    row = add(client, p)
    ep = f + '/entries/' + row['id']
    if action == 'settlement_void':
        row = ok(client.post(ep + '/settlements', json=settlement()), 201)['entries'][0]
    before = ok(client.get(p))
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_finance_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'audit unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_finance_mutation BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action LIKE 'finance.%') EXECUTE FUNCTION reject_finance_mutation()"))
    if action == 'budget':
        response = client.put(p + '/budget', json={'version': 0, 'categories': dict.fromkeys(['outsourcing','production','licensing','other'], 1), 'notes': ''})
    elif action == 'settlement_create':
        response = client.post(ep + '/settlements', json=settlement())
    else:
        path = ep + ('/settlements/' + row['settlements'][0]['id'] if action == 'settlement_void' else '') + '/void'
        response = client.post(path, json={'entry_version': row['version'], 'reason': 'Wrong'})
    error(response, 503, 'database_unavailable')
    assert ok(client.get(p)) == before


def test_unknown_creation_response_replays_original(client, ledger, database, monkeypatch):
    from sqlalchemy import func, select
    from app.models import FinanceEntry
    _, p = ledger
    body = entry()
    original = database.sessions.class_.commit

    def lost_reply(session):
        original(session)
        raise RuntimeError('reply lost after commit')

    with monkeypatch.context() as patch:
        patch.setattr(database.sessions.class_, 'commit', lost_reply)
        error(client.post(p + '/entries', json=body), 500, 'internal_error')
    result = ok(client.post(p + '/entries', json=body), 201)
    assert len(result['entries']) == 1
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(FinanceEntry)) == 1


def test_cross_project_and_entry_request_keys_and_settlement_scope(client, ledger, production):
    c = production
    f, internal = ledger
    external = c['bw'] + '/finance/projects/' + c['p'].split('/')[-1]
    # This creator is confirmed only on external, not the existing internal project.
    error(client.get(c['cw'] + '/finance/projects/' + internal.split('/')[-1]), 404, 'finance_not_found')
    auth(client, c['bt'])
    body = entry()
    first = ok(client.post(internal + '/entries', json=body), 201)['entries'][0]
    error(client.post(external + '/entries', json=body), 409, 'finance_request_conflict')
    second = add(client, external)
    ep = f + '/entries/' + first['id']
    other = f + '/entries/' + second['id']
    data = settlement()
    result = ok(client.post(ep + '/settlements', json=data), 201)
    sid = result['entries'][0]['settlements'][0]['id']
    error(client.post(other + '/settlements', json=data), 409, 'finance_request_conflict')
    error(client.post(other + '/settlements/' + sid + '/void', json={'entry_version': 1, 'reason': 'Wrong entry'}), 404, 'finance_not_found')


@pytest.mark.parametrize('prefix', ['=', '+', '-', '@', '\t', '\r'])
def test_csv_user_text_prefixes_and_settlement_history(client, ledger, prefix):
    import csv
    import io
    f, p = ledger
    row = add(client, p, notes=prefix + 'private')
    ep = f + '/entries/' + row['id']
    data = settlement(reference=prefix + 'receipt', notes='quoted,"note"\nnext')
    row = ok(client.post(ep + '/settlements', json=data), 201)['entries'][0]
    ok(client.post(ep + '/settlements/' + row['settlements'][0]['id'] + '/void', json={'entry_version': 2, 'reason': prefix + 'reason'}))
    response = client.get(p + '/export')
    rows = list(csv.DictReader(io.StringIO(response.content.decode('utf-8-sig'))))
    assert len(rows) == 2
    assert rows[0]['notes'] == "'" + prefix + 'private'
    assert rows[1]['reference'] == "'" + prefix + 'receipt'
    assert rows[1]['status'] == 'voided' and rows[1]['notes'] == data['notes']
