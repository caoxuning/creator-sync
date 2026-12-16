import csv
import io
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo
from uuid import UUID, uuid4

import pytest
from sqlalchemy import inspect, select, text

from test_brand import brand_api, project_api, task_create
from test_catalog import auth, catalog, error, join, ok
from test_cooperations import cooperation
from test_creator_production import production, task, picture, save, send, review
from test_finance import add, settlement

PERIOD = {'start_date': '2024-02-01', 'end_date': '2024-02-29'}
STAMP = datetime(2024, 2, 15, tzinfo=timezone.utc)


def reports(base):
    return base.removesuffix('/brand') + '/reports'


def snapshot(database):
    with database.engine.connect() as conn:
        return {name: sorted([dict(r) for r in conn.execute(text(f'SELECT * FROM "{name}"')).mappings()], key=repr)
                for name in inspect(conn).get_table_names()}


def test_reporting_nullable_fields_are_required_contract():
    from app.main import create_app
    dto = create_app().openapi()['components']['schemas']['ReportingRecordOut']
    assert {'assignee_name', 'amount_minor', 'direction'} <= set(dto['required'])


@pytest.mark.parametrize('prefix', ['=', '+', '-', '@', '\t', '\r', '\n', '  =', ' \tx', ' \rx', ' \nx'])
def test_reporting_csv_formula_guard(prefix):
    from app.services.reporting import safe_cell
    assert safe_cell(prefix + 'value') == "'" + prefix + 'value'
    assert safe_cell(123) == 123


def test_reporting_contextual_chinese_status_labels():
    from app.services.reporting import record
    args = (uuid4(), 'title', '/app/source', date(2024, 2, 1))
    assert record('cooperation', *args, 'accepted').status_label == '合作已接受'
    assert record('task', *args, 'accepted').status_label == '已验收'
    assert record('task', *args, 'todo').status_label == '待制作'
    assert record('submission', *args, 'pending').status_label == '待审阅'
    assert record('entry', *args, 'active').status_label == '有效'


@pytest.mark.parametrize('kind', ['client', 'creator'])
@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_reporting_eight_roles_and_nonmember(client, workspace, register, kind, role, database):
    from app.models import Workspace
    w, _, owner = workspace
    with database.sessions.begin() as db:
        db.get(Workspace, UUID(w['id'])).kind = kind
    base = '/api/v1/workspaces/' + w['id']
    token = owner if role == 'owner' else join(client, register, base + '/catalog', owner, role)[1]
    auth(client, token)
    for endpoint in ('overview', 'records', 'export'):
        response = client.get(base + '/reports/' + endpoint, params={**PERIOD, 'category': 'cooperation'})
        if role in ('owner', 'admin'):
            assert response.status_code == 200, response.text
        else:
            error(response, 403, 'forbidden')
    register('outsider-report@example.com')
    error(client.get(base + '/reports/overview', params=PERIOD), 404, 'reports_not_found')


@pytest.mark.parametrize('params', [
    {}, {'start_date': '20240201'}, {'start_date': '2024-02-30'},
    {'start_date': '2024-02-01T00:00:00'}, {'start_date': '2024-03-01'},
    {'start_date': '2023-02-28'}, {'end_date': '9999-12-31'},
])
def test_reporting_strict_dates(client, workspace, params):
    p = {} if not params else {**PERIOD, **params}
    error(client.get('/api/v1/workspaces/' + workspace[0]['id'] + '/reports/overview', params=p), 422, 'invalid_input')


def test_reporting_cooperation_shanghai_page_csv_and_no_writes(client, production, database):
    from app.models import Cooperation
    c = production
    with database.sessions.begin() as db:
        row = db.get(Cooperation, UUID(c['row']['id']))
        row.created_at = datetime(2024, 1, 31, 16, tzinfo=timezone.utc)
        row.title = '  =SUM(1,2)'
    auth(client, c['ct'])
    base = c['cw'] + '/reports'
    before = snapshot(database)
    summary = ok(client.get(base + '/overview', params=PERIOD))
    assert summary['workspace_kind'] == 'creator' and summary['timezone'] == 'Asia/Shanghai'
    assert summary['cooperation']['created_total'] == 1
    assert {r['status']: r['count'] for r in summary['cooperation']['by_status']}['confirmed'] == 1
    page = ok(client.get(base + '/records', params={**PERIOD, 'category': 'cooperation', 'limit': 1, 'offset': 1}))
    assert page['total'] == 1 and page['items'] == []
    response = client.get(base + '/export', params={**PERIOD, 'category': 'cooperation'})
    assert response.status_code == 200 and response.content.startswith(b'\xef\xbb\xbf')
    assert response.headers['cache-control'] == 'no-store'
    rows = list(csv.DictReader(io.StringIO(response.content.decode('utf-8-sig'))))
    assert len(rows) == 1 and rows[0]['title'] == "'  =SUM(1,2)"
    assert rows[0]['occurred_on'] == '2024-02-01'
    assert rows[0]['source_href'] == '/app/' + c['cw'].split('/')[-1] + '/cooperations/' + c['row']['id']
    assert snapshot(database) == before
    for params in ({'category': 'bad'}, {'category': 'finance', 'limit': 0}, {'category': 'finance', 'limit': 101}, {'category': 'finance', 'offset': -1}):
        error(client.get(base + '/records', params={**PERIOD, **params}), 422, 'invalid_input')
    with database.sessions.begin() as db:
        db.get(Cooperation, UUID(c['row']['id'])).created_at = datetime(2024, 2, 29, 16, tzinfo=timezone.utc)
    assert ok(client.get(base + '/overview', params=PERIOD))['cooperation']['created_total'] == 0
    assert ok(client.get(base + '/overview', params={'start_date': '2023-03-01', 'end_date': '2024-02-29'}))


def test_reporting_formal_events_mirrors_cross_period_and_broken_mapping(client, production, database):
    from app.models import BrandSubmission, CreatorProductionSubmission, CreatorProductionTask
    c = production
    t = task(client, c)
    # Private draft task is workload, never a formal submission.
    base = c['cw'] + '/reports'
    from app.models import now
    today = now().astimezone(ZoneInfo('Asia/Shanghai')).date().isoformat()
    current = {'start_date': today, 'end_date': today}
    assert ok(client.get(base + '/overview', params=current))['delivery']['submitted_versions'] == 0
    t = ok(send(client, c, ok(save(client, c, t, [ok(picture(client, c), 201)]))))
    ok(review(client, c, t, 'accepted'))
    sid = UUID(t['submissions'][0]['id'])
    with database.sessions.begin() as db:
        formal = db.get(BrandSubmission, sid)
        formal.created_at = datetime(2024, 1, 31, 15, 59, 59, tzinfo=timezone.utc)
        formal.reviewed_at = STAMP
        db.get(CreatorProductionTask, UUID(t['id'])).created_at = STAMP
    summary = ok(client.get(base + '/overview', params=PERIOD))
    assert summary['delivery'] == {'submitted_versions': 0, 'accepted_versions': 1, 'returned_versions': 0}
    rows = ok(client.get(base + '/records', params={**PERIOD, 'category': 'delivery'}))['items']
    assert len(rows) == 1 and rows[0]['id'] == 'review:' + str(sid)
    assert rows[0]['source_href'].endswith('?task=' + t['id'])
    assert summary['workload']['created_tasks'] == 1
    auth(client, c['bt'])
    assert ok(client.get(c['bw'] + '/reports/overview', params=current))['workload']['created_tasks'] == 0
    with database.sessions.begin() as db:
        db.get(BrandSubmission, sid).created_at = STAMP
    auth(client, c['ct'])
    assert ok(client.get(base + '/records', params={**PERIOD, 'category': 'delivery'}))['total'] == 2
    with database.sessions.begin() as db:
        db.get(CreatorProductionTask, UUID(t['id'])).brand_task_id = None
    assert ok(client.get(base + '/records', params={**PERIOD, 'category': 'delivery'}))['total'] == 0


def test_reporting_own_finance_paid_on_void_and_cross_period(client, production, database):
    from app.models import FinanceEntry, FinanceSettlement
    c = production
    pid = c['p'].split('/')[-1]
    ep = c['cw'] + '/finance/projects/' + pid
    own = add(client, ep, kind='receivable')
    paid = ok(client.post(c['cw'] + '/finance/entries/' + own['id'] + '/settlements', json=settlement(paid_on='2024-02-20')), 201)['entries'][0]
    auth(client, c['bt'])
    add(client, c['bw'] + '/finance/projects/' + pid, amount_minor=777)
    with database.sessions.begin() as db:
        db.get(FinanceEntry, UUID(own['id'])).created_at = datetime(2024, 1, 1, tzinfo=timezone.utc)
    auth(client, c['ct'])
    base = c['cw'] + '/reports'
    assert ok(client.get(base + '/overview', params=PERIOD))['finance'] == {
        'currency': 'CNY', 'receivable_created_minor': 0, 'payable_created_minor': 0, 'received_minor': 4000, 'paid_minor': 0}
    page = ok(client.get(base + '/records', params={**PERIOD, 'category': 'finance'}))
    assert page['total'] == 1 and page['items'][0]['kind'] == 'settlement'
    assert not any(k in str(page) for k in ('reference', 'counterparty', 'notes', 'request_payload'))
    with database.sessions.begin() as db:
        row = db.get(FinanceSettlement, UUID(paid['settlements'][0]['id']))
        row.voided, row.void_reason = True, 'Wrong'
    assert ok(client.get(base + '/overview', params=PERIOD))['finance']['received_minor'] == 0
    with database.sessions.begin() as db:
        row = db.get(FinanceEntry, UUID(own['id']))
        row.created_at, row.voided, row.void_reason = STAMP, True, 'Wrong'
    assert ok(client.get(base + '/records', params={**PERIOD, 'category': 'finance'}))['total'] == 0


def test_reporting_internal_workload_overdue_archive_and_full_csv(client, project_api, database):
    from app.models import BrandProject, BrandTask
    base, path, project, *_ = project_api
    t = task_create(client, path)
    with database.sessions.begin() as db:
        row = db.get(BrandTask, UUID(t['id']))
        row.created_at, row.due_date = STAMP, date(2024, 1, 1)
    url = reports(base)
    assert ok(client.get(url + '/overview', params=PERIOD))['workload']['overdue_current'] == 1
    with database.sessions.begin() as db:
        db.get(BrandProject, UUID(project['id'])).status = 'archived'
    overview = ok(client.get(url + '/overview', params=PERIOD))
    assert overview['workload']['created_tasks'] == 1 and overview['workload']['overdue_current'] == 0
    with database.sessions.begin() as db:
        original = db.get(BrandTask, UUID(t['id']))
        db.add_all([BrandTask(workspace_id=original.workspace_id, brand_id=original.brand_id, project_id=original.project_id,
            title='row ' + str(i), due_date=date(2024, 1, 1), created_at=STAMP) for i in range(100)])
    page = ok(client.get(url + '/records', params={**PERIOD, 'category': 'workload', 'limit': 1}))
    assert page['total'] == 101 and len(page['items']) == 1
    response = client.get(url + '/export', params={**PERIOD, 'category': 'workload'})
    assert len(list(csv.DictReader(io.StringIO(response.content.decode('utf-8-sig'))))) == 101


def test_reporting_csv_real_pg_upper_bound(client, project_api, database):
    from app.models import BrandTask
    base, _, p, *_ = project_api
    with database.sessions.begin() as db:
        db.add_all([BrandTask(workspace_id=UUID(base.split('/')[4]), brand_id=UUID(p['brand_id']), project_id=UUID(p['id']),
            title='row ' + str(i), due_date=date(2024, 2, 1), created_at=STAMP) for i in range(10001)])
    error(client.get(reports(base) + '/export', params={**PERIOD, 'category': 'workload'}), 422, 'report_too_large')


@pytest.mark.parametrize('endpoint', ['overview', 'records', 'export'])
def test_reporting_lock_wait_rechecks_demotion(client, workspace, database, register, endpoint):
    from concurrent.futures import ThreadPoolExecutor
    import time
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.models import Membership, Workspace
    w, _, owner = workspace
    base = '/api/v1/workspaces/' + w['id']
    user, token, _ = join(client, register, base + '/catalog', owner, 'admin')

    def read():
        with TestClient(create_app(database=database)) as other:
            auth(other, token)
            return other.get(base + '/reports/' + endpoint, params={**PERIOD, 'category': 'workload'})

    with database.sessions() as locker, ThreadPoolExecutor(max_workers=1) as pool:
        locker.scalar(select(Workspace).where(Workspace.id == UUID(w['id'])).with_for_update())
        future = pool.submit(read)
        deadline = time.monotonic() + 10
        waiting = False
        while time.monotonic() < deadline:
            with database.engine.connect() as conn:
                waiting = conn.scalar(text("SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE pid != pg_backend_pid() AND wait_event_type='Lock' AND query LIKE '%workspaces%FOR UPDATE%')"))
            if waiting:
                break
            time.sleep(.05)
        assert waiting, 'read did not reach PostgreSQL workspace lock'
        member = locker.scalar(select(Membership).where(Membership.workspace_id == UUID(w['id']), Membership.user_id == UUID(user['id'])))
        member.role = 'viewer'
        locker.commit()
        error(future.result(timeout=15), 403, 'forbidden')


def test_reporting_all_populated_gets_conserve_rows(client, production, database):
    c = production
    t = task(client, c)
    ok(send(client, c, ok(save(client, c, t, [ok(picture(client, c), 201)]))))
    add(client, c['cw'] + '/finance/projects/' + c['p'].split('/')[-1])
    from app.models import now
    today = now().astimezone(ZoneInfo('Asia/Shanghai')).date().isoformat()
    params = {'start_date': today, 'end_date': today}
    before = snapshot(database)
    for base, token in ((c['cw'], c['ct']), (c['bw'], c['bt'])):
        auth(client, token)
        ok(client.get(base + '/reports/overview', params=params))
        for category in ('cooperation', 'delivery', 'finance', 'workload'):
            ok(client.get(base + '/reports/records', params={**params, 'category': category}))
            assert client.get(base + '/reports/export', params={**params, 'category': category}).status_code == 200
    assert snapshot(database) == before


def test_reporting_third_workspace_cannot_influence_counts(client, production, database):
    from app.models import FinanceEntry, Workspace
    c = production
    with database.sessions.begin() as db:
        third = Workspace(name='Third', kind='creator', description='')
        db.add(third)
        db.flush()
        db.add(FinanceEntry(workspace_id=third.id, project_id=UUID(c['p'].split('/')[-1]), request_id=uuid4(),
            request_payload={}, created_by=UUID(c['creator']['id']), amount_minor=99999, notes='private',
            title='secret', kind='receivable', category='other', due_date=date(2024, 2, 1),
            counterparty='secret', created_at=STAMP))
    for base, token in ((c['cw'], c['ct']), (c['bw'], c['bt'])):
        auth(client, token)
        assert ok(client.get(base + '/reports/records', params={**PERIOD, 'category': 'finance'}))['total'] == 0


def test_reporting_creator_mismatched_formal_deliverable_fails_closed(client, production, database):
    from app.models import BrandSubmission
    c = production
    t = task(client, c)
    t = ok(send(client, c, ok(save(client, c, t, [ok(picture(client, c), 201)]))))
    with database.sessions.begin() as db:
        formal = db.get(BrandSubmission, UUID(t['submissions'][0]['id']))
        formal.created_at, formal.deliverable_id = STAMP, None
    assert ok(client.get(c['cw'] + '/reports/records', params={**PERIOD, 'category': 'delivery'}))['total'] == 0


def test_reporting_internal_delivery_versions_and_stable_page(client, project_api, database):
    from app.models import BrandSubmission, BrandTask, User
    base, path, _, *_ = project_api
    t = task_create(client, path)
    with database.sessions.begin() as db:
        task_row = db.get(BrandTask, UUID(t['id']))
        user = db.scalar(select(User))
        for sequence, decision in ((1, 'changes_requested'), (2, 'accepted')):
            db.add(BrandSubmission(workspace_id=task_row.workspace_id, brand_id=task_row.brand_id,
                project_id=task_row.project_id, task_id=task_row.id, sequence=sequence, created_by=user.id,
                created_by_name=user.name, created_at=STAMP, decision=decision, reviewed_at=STAMP,
                reviewed_by=user.id, deliverable_id=task_row.deliverable_id))
    url = reports(base)
    assert ok(client.get(url + '/overview', params=PERIOD))['delivery'] == {
        'submitted_versions': 2, 'accepted_versions': 1, 'returned_versions': 1}
    all_rows = ok(client.get(url + '/records', params={**PERIOD, 'category': 'delivery'}))
    assert all_rows['total'] == 4
    assert [r['id'] for r in all_rows['items']] == sorted(r['id'] for r in all_rows['items'])
    assert all(r['source_href'].endswith('?task=' + t['id']) for r in all_rows['items'])
    page = ok(client.get(url + '/records', params={**PERIOD, 'category': 'delivery', 'offset': 1, 'limit': 2}))
    assert page['total'] == 4 and page['items'] == all_rows['items'][1:3]


def test_reporting_all_task_statuses_and_due_today(client, project_api, database):
    from app.models import BrandTask, now
    base, path, _, *_ = project_api
    t = task_create(client, path)
    for status in ('todo', 'in_progress', 'submitted', 'changes_requested', 'accepted', 'cancelled'):
        with database.sessions.begin() as db:
            row = db.get(BrandTask, UUID(t['id']))
            row.created_at, row.due_date, row.status = STAMP, date(2024, 1, 1), status
        summary = ok(client.get(reports(base) + '/overview', params=PERIOD))['workload']
        assert summary['created_tasks'] == 1
        assert summary['overdue_current'] == int(status not in ('accepted', 'cancelled'))
        assert {r['status']: r['count'] for r in summary['by_status']}[status] == 1
    with database.sessions.begin() as db:
        row = db.get(BrandTask, UUID(t['id']))
        row.status, row.due_date = 'todo', now().astimezone(ZoneInfo('Asia/Shanghai')).date()
    assert ok(client.get(reports(base) + '/overview', params=PERIOD))['workload']['overdue_current'] == 0


def test_reporting_created_money_and_future_paid_on(client, project_api, database):
    from app.models import FinanceEntry, FinanceSettlement
    base, _, p, *_ = project_api
    f = base.removesuffix('/brand') + '/finance'
    for direction, amount in (('receivable', 12345), ('payable', 6789)):
        row = add(client, f + '/projects/' + p['id'], kind=direction, amount_minor=amount)
        ok(client.post(f + '/entries/' + row['id'] + '/settlements', json=settlement(amount_minor=100, paid_on='2024-02-05')), 201)
        ok(client.post(f + '/entries/' + row['id'] + '/settlements', json=settlement(2, amount_minor=200, paid_on='2099-01-01')), 201)
    with database.sessions.begin() as db:
        for row in db.scalars(select(FinanceEntry)):
            row.created_at = STAMP
    assert ok(client.get(reports(base) + '/overview', params=PERIOD))['finance'] == {
        'currency': 'CNY', 'receivable_created_minor': 12345, 'payable_created_minor': 6789, 'received_minor': 100, 'paid_minor': 100}
    with database.sessions.begin() as db:
        row = db.scalar(select(FinanceEntry).where(FinanceEntry.kind == 'receivable'))
        row.voided, row.void_reason = True, 'Wrong'
    # Even an inconsistent old valid settlement cannot revive a voided original entry.
    assert ok(client.get(reports(base) + '/overview', params=PERIOD))['finance']['received_minor'] == 0
