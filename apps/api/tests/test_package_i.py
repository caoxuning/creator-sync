"""Package I acceptance on disposable PostgreSQL schemas, never public data."""
from copy import deepcopy
from uuid import uuid4

from test_creative_planning import (
    auth, brand_api, catalog, cooperation, content, error, join, link, ok,
    production, review, save, submit, task, versions, view,
)


def test_i_order_reference_confirmation_to_existing_h_task(client, production):
    c = production
    original = content(c)
    second = {**original['shots'][0], 'id': str(uuid4()), 'title': 'Detail shot'}
    original['shots'] = [second, original['shots'][0]]
    saved = ok(save(client, c, original))
    assert saved['draft']['shots'] == original['shots']
    media = client.get(c['cw'] + '/cooperations/' + c['row']['id'] + '/media/' + c['images'][0]['id'])
    assert media.status_code == 200 and media.headers['content-type'].startswith('image/')
    pending = ok(submit(client, c))
    rid = pending['revisions'][0]['id']
    assert pending['tasks'] == [] and pending['confirmed_revision_id'] is None
    confirmed = ok(review(client, c))
    assert confirmed['confirmed_revision_id'] == rid
    assert confirmed['tasks'] == []
    t = task(client, c, title='Produce confirmed detail shot')
    current = view(client, c)
    linked = ok(link(client, c, current, t['id'], item=second['id']))
    assert linked['task_links'] == [{'revision_id': rid, 'item_id': second['id'], 'task_id': t['id']}]
    newer = deepcopy(original)
    newer['title'] = 'Unconfirmed second draft'
    newer['shots'].reverse()
    ok(save(client, c, newer))
    pending = ok(submit(client, c))
    assert pending['confirmed_revision_id'] == rid
    assert pending['revisions'][0]['status'] == 'pending'
    assert pending['revisions'][1]['content'] == original
    assert pending['task_links'] == linked['task_links']
    auth(client, c['bt'])
    brand = view(client, c, True)
    assert brand['draft'] is None and brand['tasks'] == brand['task_links'] == []
    assert brand['revisions'][1]['content']['shots'] == original['shots']
    auth(client, c['ct'])
    project = ok(client.get(c['p']))
    assert project['tasks'][0]['status'] == 'todo'
    assert project['deliverables'][0]['accepted_quantity'] == 0


def test_i_current_brand_manager_only_and_pending_version_explicit(client, production, register):
    c = production
    ok(save(client, c))
    first = ok(submit(client, c))['revisions'][0]
    second = ok(submit(client, c))['revisions'][0]
    error(review(client, c, rid=first['id']), 409, 'creative_state_conflict')
    auth(client, c['bt'])
    _, token, member = join(client, register, c['bw'] + '/catalog', c['bt'], 'admin', 'i-reviewer@example.com')
    auth(client, token)
    row = view(client, c, True)
    assert row['can_review']
    auth(client, c['bt'])
    ok(client.delete(c['bw'] + '/members/' + member['id']))
    auth(client, token)
    assert client.post(c['pp'] + '/creative/revisions/' + second['id'] + '/review',
                       json={**versions(row), 'decision': 'confirmed', 'note': ''}).status_code == 404
    auth(client, c['ct'])
    assert view(client, c)['confirmed_revision_id'] is None
    assert ok(review(client, c, rid=second['id']))['confirmed_revision_id'] == second['id']
