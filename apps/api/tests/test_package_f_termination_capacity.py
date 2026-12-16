import pytest

from test_brand import brand_api
from test_catalog import auth, catalog, ok
from test_cooperations import confirm
from test_marketplace import payload
from test_multi_cooperation import multi, invite, quote, deliver


@pytest.mark.parametrize('retained', [0, 1])
def test_public_demand_reopens_after_bilateral_termination_and_accepts_replacement_application(client, multi, register, retained):
    auth(client, multi['bt'])
    path = multi['bw'] + '/marketplace/listings'
    listing = ok(client.post(path, json={'kind': 'demand', 'brief_id': multi['brief']['id'], 'payload': payload()}), 201)
    listing = ok(client.post(path + '/' + listing['id'] + '/publish', json={'version': listing['version'], 'rights_confirmed': True}))
    public = '/api/v1/marketplace/listings/' + listing['id']
    query = '/api/v1/marketplace/listings?kind=demand&workspace_id=' + multi['bw'].split('/')[-1]
    assert ok(client.get(query))['total'] == 1
    a = invite(client, multi, register, 'CapacityTerminate')
    b = invite(client, multi, register, 'CapacityContinue')
    project = ok(confirm(client, a, quote(client, a, 2)))['project_id']
    ok(confirm(client, b, quote(client, b, 3)))
    assert client.get(public).status_code == 404
    assert ok(client.get(query)) == {'items': [], 'total': 0}
    if retained:
        deliver(client, a, project, retained)
    auth(client, a['bt'])
    termination = a['bw'] + '/cooperations/' + a['row']['id'] + '/termination'
    record = ok(client.post(termination, json={'base_terms_version': 1, 'reason': 'Release only unfinished work'}), 201)
    record = ok(client.post(termination + '/confirm', json={'version': record['version']}))
    assert record['status'] == 'pending'
    assert client.get(public).status_code == 404
    assert ok(client.get(query)) == {'items': [], 'total': 0}
    auth(client, a['ct'])
    creator_termination = a['cw'] + '/cooperations/' + a['row']['id'] + '/termination'
    record = ok(client.post(creator_termination + '/confirm', json={'version': record['version']}))
    assert record['retained_quantity'] == retained
    assert record['released_quantity'] == 2 - retained
    page = ok(client.get(query))
    assert page['total'] == 1
    detail = ok(client.get(public))
    assert detail['available_quantity'] == 2 - retained
    assert detail['version'] == listing['published_version']
    assert [item['id'] for item in page['items']] == [listing['id']]
    assert page['items'][0]['available_quantity'] == detail['available_quantity']
    _, replacement_token = register('replacement-capacity@example.com')
    replacement = ok(client.post('/api/v1/workspaces', json={'name': 'Replacement capacity', 'kind': 'creator'}))
    auth(client, replacement_token)
    application_path = '/api/v1/workspaces/' + replacement['id'] + '/marketplace/applications'
    data = {'listing_id': listing['id'], 'listing_version': detail['version'], 'quantity': 2 - retained, 'message': 'Apply for released work'}
    assert client.post(application_path, json={**data, 'quantity': 3 - retained}).status_code == 409
    application = ok(client.post(application_path, json=data), 201)
    assert application['status'] == 'submitted' and application['cooperation_id'] is None
    assert ok(client.get(public))['available_quantity'] == 2 - retained
    auth(client, multi['bt'])
    brief = ok(client.get(multi['bp']))
    assert brief['status'] == 'converted'
    assert brief['demand_version'] == multi['brief']['demand_version']
    invited = ok(client.post(multi['bw'] + '/marketplace/applications/' + application['id'] + '/invite',
        json={'version': application['version'], 'brief_version': brief['version']}))
    cooperation = ok(client.get(multi['bw'] + '/cooperations/' + invited['cooperation_id']))
    assert cooperation['status'] == 'pending' and cooperation['project_id'] is None
    assert ok(client.get(public))['available_quantity'] == 2 - retained
