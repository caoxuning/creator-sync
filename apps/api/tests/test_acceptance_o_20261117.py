"""O acceptance: real business actions, no manufactured audit events."""
from sqlalchemy import text
from test_catalog import auth, catalog, ok
from test_brand import brand_api
from test_cooperations import cooperation
from test_messaging import opened, send_text, path_for
from test_creator_production import production, task, picture, save, send, review


def test_o_notification_get_is_persistent_projection_not_another_event(client, cooperation, database):
    c = cooperation
    auth(client, c['ct'])
    path = c['cw'] + '/inbox'
    with database.engine.connect() as conn:
        before = conn.scalar(text('SELECT count(*) FROM audit_events'))
    first = ok(client.get(path + '/notifications?limit=1'))
    assert first['total'] == 1
    for _ in range(3):
        page = ok(client.get(path + '/notifications', params={'as_of': first['as_of'], 'limit': 1}))
        assert page == first
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM audit_events')) == before
    event = first['items'][0]
    assert event['source_href'].endswith('/cooperations/' + c['row']['id'])
    assert ok(client.get(path + '/todos'))['items'][0]['category'] == 'quotation'
    for _ in range(2):
        ok(client.post(path + '/notifications/' + event['id'] + '/read'))
    assert ok(client.get(path + '/unread'))['unread_count'] == 0
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM inbox_read_receipts')) == 1


def test_o_pages_and_unread_only_count_committed_other_party(client, cooperation):
    c = cooperation
    row = opened(client, c)
    bp, cp = path_for(c, row), path_for(c, row, 'cw')
    for n in range(4):
        ok(send_text(client, bp, 'O message ' + str(n)), 201)
    auth(client, c['ct'])
    first = ok(client.get(cp + '/messages?limit=2'))
    previous = ok(client.get(cp + '/messages?before=3&limit=2'))
    assert [m['sequence'] for m in previous['items'] + first['items']] == [1, 2, 3, 4]
    assert ok(client.get(c['cw'] + '/messaging/unread'))['unread_count'] == 4
    ok(client.post(cp + '/read', json={'up_to_sequence': 2}))
    assert ok(client.get(cp + '/messages?after=2'))['items'] == first['items']
    assert ok(client.get(c['cw'] + '/messaging/unread'))['unread_count'] == 2


def test_o_real_review_notification_links_creator_task_and_read_does_not_repeat_event(client, production, database):
    c = production
    t = task(client, c)
    t = ok(send(client, c, ok(save(client, c, t, [ok(picture(client, c), 201)]))))
    ok(review(client, c, t, 'changes_requested', 'O real review update'))
    path = c['cw'] + '/inbox'
    first = ok(client.get(path + '/notifications?category=delivery'))
    events = [item for item in first['items'] if item['title'] == '成果有审阅更新']
    assert len(events) == 1
    event = events[0]
    assert event['source_href'] == '/app/' + c['cw'].split('/')[-1] + '/projects/' + c['p'].split('/')[-1] + '?task=' + t['id']
    assert t['brand_task_id'] not in event['source_href']
    with database.engine.connect() as conn:
        before = conn.scalar(text('SELECT count(*) FROM audit_events'))
    for _ in range(2):
        ok(client.post(path + '/notifications/' + event['id'] + '/read'))
        page = ok(client.get(path + '/notifications', params={'category': 'delivery', 'as_of': first['as_of']}))
        assert [item['id'] for item in page['items']] == [item['id'] for item in first['items']]
        assert next(item for item in page['items'] if item['id'] == event['id'])['read'] is True
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT count(*) FROM audit_events')) == before
        assert conn.scalar(text('SELECT count(*) FROM inbox_read_receipts')) == 1
