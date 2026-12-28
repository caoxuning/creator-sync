from uuid import uuid4

import pytest

from test_catalog import auth, error, join, ok
from test_catalog_media import image_bytes
from test_marketplace import listing, market, payload, publish, ready_brief


def filled(title, **changes):
    row = payload()
    row.update(changes)
    row['title'] = title
    return row


def work(client, token, cw, title='Featured work'):
    auth(client, token)
    upload = ok(client.post(cw + '/marketplace/uploads', files={'file': ('work.png', image_bytes(), 'image/png')}), 201)
    path, row = listing(client, {'ct': token, 'cw': cw}, 'work', payload=filled(title, media_ids=[upload['id']]))
    return publish(client, path, row)


def other_creator(client, register, email='second-market-creator@example.com', name='Second studio'):
    _, token = register(email)
    ws = ok(client.post('/api/v1/workspaces', json={'name': name, 'kind': 'creator'}))
    return token, '/api/v1/workspaces/' + ws['id'], ws


def public(client, listing_id):
    return ok(client.get('/api/v1/marketplace/listings/' + listing_id))


def test_demand_heat_counts_live_applications_and_featured_sort_uses_it(client, market):
    m = market
    first_brief = ready_brief(client, m)
    first_path, first = listing(client, m, 'demand', brief_id=first_brief['id'], payload=filled('Older demand'))
    first = publish(client, first_path, first)
    assert public(client, first['id'])['heat'] == 0
    second_brief = ready_brief(client, m)
    second_path, second = listing(client, m, 'demand', brief_id=second_brief['id'], payload=filled('Newer demand'))
    second = publish(client, second_path, second)
    root = '/api/v1/marketplace/listings'
    latest = ok(client.get(root, params={'kind': 'demand'}))
    assert [row['id'] for row in latest['items']] == [second['id'], first['id']]
    assert [row['heat'] for row in latest['items']] == [0, 0]
    auth(client, m['ct'])
    application = ok(client.post(m['cw'] + '/marketplace/applications', json={
        'listing_id': first['id'], 'listing_version': first['published_version'], 'message': 'Interested', 'quantity': 1}), 201)
    assert public(client, first['id'])['heat'] == 1
    featured = ok(client.get(root, params={'kind': 'demand', 'sort': 'featured'}))
    assert [row['id'] for row in featured['items']] == [first['id'], second['id']]
    assert [row['heat'] for row in featured['items']] == [1, 0]
    ok(client.post(m['cw'] + '/marketplace/applications/' + application['id'] + '/withdraw', json={'version': 1}))
    assert public(client, first['id'])['heat'] == 0
    assert [row['id'] for row in ok(client.get(root, params={'kind': 'demand', 'sort': 'featured'}))['items']] == [second['id'], first['id']]
    assert client.get(root, params={'sort': 'unknown'}).status_code == 422


def test_work_heat_counts_creator_invitations_and_service_heat_counts_consultations(client, market, register):
    m = market
    older = work(client, m['ct'], m['cw'], 'Older studio work')
    newer = work(client, m['ct'], m['cw'], 'Newer studio work')
    token, cw, _ = other_creator(client, register)
    invitation = ok(client.post(cw + '/marketplace/creator-invitations', json={
        'listing_id': older['id'], 'listing_version': older['published_version'], 'message': '想一起做项目'}), 201)
    root = '/api/v1/marketplace/listings'
    featured = ok(client.get(root, params={'kind': 'work', 'sort': 'featured'}))
    assert [row['id'] for row in featured['items']] == [older['id'], newer['id']]
    assert [row['heat'] for row in featured['items']] == [1, 0]
    auth(client, token)
    ok(client.post(cw + '/marketplace/creator-invitations/' + invitation['id'] + '/withdraw', json={'version': 1}))
    assert public(client, older['id'])['heat'] == 0
    service_path, service = listing(client, m, 'service', payload=filled('Studio package'))
    service = publish(client, service_path, service)
    assert public(client, service['id'])['heat'] == 0
    auth(client, m['bt'])
    ok(client.post(m['bw'] + '/marketplace/consultations', json={
        'service_id': service['id'], 'service_version': service['published_version'], 'brand_id': m['brand']['id'],
        'title': 'Consultation', 'requirements': 'Public requirements', 'due_date': '2028-03-31', 'option_keys': [],
        'request_id': str(uuid4())}), 201)
    assert public(client, service['id'])['heat'] == 1


def test_creator_invitation_lifecycle_permissions_messaging_and_privacy(client, market, register):
    m = market
    published = work(client, m['ct'], m['cw'], 'Public studio work')
    sender_token, sender_cw, sender_ws = other_creator(client, register, 'invitation-sender@example.com', 'Inviting studio')
    third_token, third_cw, _ = other_creator(client, register, 'invitation-third@example.com', 'Third studio')
    data = {'listing_id': published['id'], 'listing_version': published['published_version'], 'message': '想邀请贵团队共同创作'}
    root = sender_cw + '/marketplace/creator-invitations'
    auth(client, m['bt'])
    error(client.post(m['bw'] + '/marketplace/creator-invitations', json=data), 403, 'forbidden')
    auth(client, m['ct'])
    error(client.post(m['cw'] + '/marketplace/creator-invitations', json=data), 422, 'invalid_input')
    viewer_token = join(client, register, sender_cw, sender_token, 'viewer', 'invitation-viewer@example.com')[1]
    auth(client, sender_token)
    error(client.post(root, json={**data, 'listing_version': published['published_version'] + 1}), 409, 'marketplace_version_conflict')
    error(client.post(root, json={**data, 'listing_id': str(uuid4())}), 404, 'marketplace_not_found')
    auth(client, third_token)
    draft_path, draft = listing(client, {'ct': m['ct'], 'cw': m['cw']}, 'work', payload=filled('Draft work', media_ids=[]))
    auth(client, third_token)
    error(client.post(third_cw + '/marketplace/creator-invitations', json={**data, 'listing_id': draft['id'], 'listing_version': 1}), 404, 'marketplace_not_found')
    auth(client, viewer_token)
    error(client.post(root, json=data), 403, 'forbidden')
    auth(client, sender_token)
    created = ok(client.post(root, json=data), 201)
    assert created['status'] == 'pending' and created['conversation_id'] is None
    assert created['workspace_id'] == sender_ws['id'] and created['target_workspace_id'] == m['creator']['id']
    assert created['sender_name'] == 'Inviting studio' and created['listing_title'] == 'Public studio work'
    assert 'invitation-sender@example.com' not in str(created)
    replay = ok(client.post(root, json=data), 201)
    assert replay['id'] == created['id']
    error(client.post(root, json={**data, 'message': '不同内容的重复邀请'}), 409, 'marketplace_invitation_exists')
    assert ok(client.get(root + '?direction=sent'))['items'][0]['id'] == created['id']
    auth(client, m['ct'])
    received = ok(client.get(m['cw'] + '/marketplace/creator-invitations?direction=received'))
    assert [row['id'] for row in received['items']] == [created['id']]
    assert ok(client.get(m['cw'] + '/marketplace/creator-invitations?direction=sent'))['total'] == 0
    auth(client, third_token)
    assert ok(client.get(third_cw + '/marketplace/creator-invitations?direction=received'))['total'] == 0
    auth(client, viewer_token)
    assert ok(client.get(root + '?direction=received'))['total'] == 0
    auth(client, m['bt'])
    error(client.get(m['bw'] + '/marketplace/creator-invitations'), 403, 'forbidden')
    auth(client, sender_token)
    error(client.post(root + '/' + created['id'] + '/accept', json={'version': 1}), 403, 'forbidden')
    member_token = join(client, register, m['cw'], m['ct'], 'member', 'invitation-target-member@example.com')[1]
    auth(client, member_token)
    assert ok(client.get(m['cw'] + '/marketplace/creator-invitations'))['total'] == 1
    error(client.post(m['cw'] + '/marketplace/creator-invitations/' + created['id'] + '/accept', json={'version': 1}), 403, 'forbidden')
    auth(client, m['ct'])
    accepted = ok(client.post(m['cw'] + '/marketplace/creator-invitations/' + created['id'] + '/accept', json={'version': 1}))
    assert accepted['status'] == 'accepted' and accepted['conversation_id']
    error(client.post(m['cw'] + '/marketplace/creator-invitations/' + created['id'] + '/accept', json={'version': accepted['version']}), 409, 'marketplace_invitation_state')
    conversation = ok(client.get(m['cw'] + '/messaging/conversations/' + accepted['conversation_id']))
    assert conversation['source_kind'] == 'creator_invitation' and conversation['source_id'] == created['id']
    assert conversation['title'] == '协作邀请：Public studio work'
    assert conversation['source_href'] == '/app/' + m['creator']['id'] + '/marketplace?tab=invitations'
    assert conversation['can_manage'] is True
    auth(client, sender_token)
    same = ok(client.post(sender_cw + '/messaging/conversations', json={'source_kind': 'creator_invitation', 'source_id': created['id']}), 201)
    assert same['id'] == accepted['conversation_id']
    sent = ok(client.post(sender_cw + '/messaging/conversations/' + same['id'] + '/messages', json={'request_id': str(uuid4()), 'text': '感谢接受，我们开始对接。'}), 201)
    assert sent['text'] == '感谢接受，我们开始对接。'
    auth(client, third_token)
    error(client.get(third_cw + '/messaging/conversations/' + accepted['conversation_id']), 404, 'messaging_not_found')
    auth(client, sender_token)
    sources = ok(client.get(sender_cw + '/messaging/sources?kind=creator_invitation'))
    assert [row['id'] for row in sources['items']] == [created['id']] and sources['items'][0]['existing_conversation_id'] == accepted['conversation_id']


def test_creator_invitation_decline_and_withdraw_never_open_conversation(client, market, register):
    m = market
    published = work(client, m['ct'], m['cw'], 'Second public work')
    sender_token, sender_cw, _ = other_creator(client, register, 'decline-sender@example.com', 'Decline testing studio')
    root = sender_cw + '/marketplace/creator-invitations'
    auth(client, sender_token)
    declined = ok(client.post(root, json={'listing_id': published['id'], 'listing_version': published['published_version'], 'message': '邀请一'}), 201)
    auth(client, m['ct'])
    out = ok(client.post(m['cw'] + '/marketplace/creator-invitations/' + declined['id'] + '/decline', json={'version': 1}))
    assert out['status'] == 'declined' and out['conversation_id'] is None
    auth(client, sender_token)
    error(client.post(sender_cw + '/messaging/conversations', json={'source_kind': 'creator_invitation', 'source_id': declined['id']}), 409, 'messaging_locked')
    another = work(client, m['ct'], m['cw'], 'Third public work')
    auth(client, sender_token)
    withdrawn = ok(client.post(root, json={'listing_id': another['id'], 'listing_version': another['published_version'], 'message': '邀请二'}), 201)
    out = ok(client.post(root + '/' + withdrawn['id'] + '/withdraw', json={'version': 1}))
    assert out['status'] == 'withdrawn'
    auth(client, m['ct'])
    error(client.post(m['cw'] + '/marketplace/creator-invitations/' + withdrawn['id'] + '/accept', json={'version': out['version']}), 409, 'marketplace_invitation_state')


def test_invitation_rejects_unpublished_or_republished_stale_work(client, market, register):
    m = market
    published = work(client, m['ct'], m['cw'], 'Stale public work')
    token, cw, _ = other_creator(client, register, 'stale-sender@example.com', 'Stale testing studio')
    auth(client, m['ct'])
    path = m['cw'] + '/marketplace/listings/' + published['id']
    unpublished = ok(client.post(path + '/unpublish', json={'version': published['version']}))
    auth(client, token)
    error(client.post(cw + '/marketplace/creator-invitations', json={
        'listing_id': published['id'], 'listing_version': published['published_version'], 'message': '旧版邀请'}), 404, 'marketplace_not_found')
    auth(client, m['ct'])
    republished = ok(client.post(path + '/publish', json={'version': unpublished['version'], 'rights_confirmed': True}))
    assert republished['published_version'] > published['published_version']
    auth(client, token)
    error(client.post(cw + '/marketplace/creator-invitations', json={
        'listing_id': published['id'], 'listing_version': published['published_version'], 'message': '过期版本邀请'}), 409, 'marketplace_version_conflict')
    ok(client.post(cw + '/marketplace/creator-invitations', json={
        'listing_id': published['id'], 'listing_version': republished['published_version'], 'message': '当前版本邀请'}), 201)
