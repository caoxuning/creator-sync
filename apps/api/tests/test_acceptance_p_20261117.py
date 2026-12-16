"""Current-period reporting acceptance, including terminated execution."""
from datetime import datetime
from zoneinfo import ZoneInfo
from sqlalchemy import text
from test_creative_planning import production, cooperation, brand_api, catalog, auth, ok, task


def test_terminated_order_is_not_current_overdue_work(client, production, database):
    c = production
    t = task(client, c)
    with database.engine.begin() as conn:
        conn.execute(text("UPDATE creator_production_tasks SET due_date='2020-01-01' WHERE id=:id"), {'id': t['id']})
    day = datetime.now(ZoneInfo('Asia/Shanghai')).date().isoformat()
    report = c['cw'] + '/reports/overview'
    period = {'start_date': day, 'end_date': day}
    assert ok(client.get(report, params=period))['workload']['overdue_current'] == 1
    auth(client, c['bt'])
    project = ok(client.get(c['pp']))
    terminal = c['bw'] + '/cooperations/' + c['row']['id'] + '/termination'
    proposal = ok(client.post(terminal, json={'base_terms_version': project['terms_version'], 'reason': 'P统计核对：双方终止未履行工作'}), 201)
    first = ok(client.post(terminal + '/confirm', json={'version': proposal['version']}))
    auth(client, c['ct'])
    assert ok(client.get(report, params=period))['workload']['overdue_current'] == 1
    second = ok(client.post(c['cw'] + '/cooperations/' + c['row']['id'] + '/termination/confirm', json={'version': first['version']}))
    assert second['status'] == 'terminated'
    assert ok(client.get(c['p']))['read_only'] is True
    assert ok(client.get(report, params=period))['workload']['overdue_current'] == 0
    assert ok(client.get(report, params=period))['workload']['created_tasks'] == 1
    assert ok(client.get(c['p']))['tasks'][0]['id'] == t['id']


def test_current_overdue_retains_pending_and_withdrawn_termination(client, production, database):
    c = production
    own = task(client, c)
    with database.engine.begin() as conn:
        conn.execute(text("UPDATE creator_production_tasks SET due_date='2020-01-01' WHERE id=:id"), {'id': own['id']})
    auth(client, c['bt'])
    project = ok(client.get(c['pp']))
    day = datetime.now(ZoneInfo('Asia/Shanghai')).date().isoformat()
    auth(client, c['ct'])
    report = c['cw'] + '/reports/overview'
    period = {'start_date': day, 'end_date': day}
    assert ok(client.get(report, params=period))['workload']['overdue_current'] == 1
    terminal = c['cw'] + '/cooperations/' + c['row']['id'] + '/termination'
    proposal = ok(client.post(terminal, json={'base_terms_version': project['terms_version'], 'reason': 'Do not hide pending work'}), 201)
    assert ok(client.get(report, params=period))['workload']['overdue_current'] == 1
    proposal = ok(client.post(terminal + '/withdraw', json={'version': proposal['version']}))
    assert ok(client.get(report, params=period))['workload']['overdue_current'] == 1
    proposal = ok(client.post(terminal, json={'version': proposal['version'], 'base_terms_version': project['terms_version'], 'reason': 'Mutual termination'}), 201)
    first = ok(client.post(terminal + '/confirm', json={'version': proposal['version']}))
    auth(client, c['bt'])
    ok(client.post(c['bw'] + '/cooperations/' + c['row']['id'] + '/termination/confirm', json={'version': first['version']}))
    auth(client, c['ct'])
    final = ok(client.get(report, params=period))
    assert final['workload']['overdue_current'] == 0
    assert final['workload']['created_tasks'] == 1
    assert ok(client.get(c['p']))['tasks'][0]['id'] == own['id']
