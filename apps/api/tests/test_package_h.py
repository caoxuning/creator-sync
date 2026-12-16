"""Original H acceptance against isolated real PostgreSQL schemas."""
import io
import json
import zipfile

from test_brand import brand_api, brief_data
from test_catalog import auth, catalog, error, ok
from test_cooperations import cooperation, confirm
from test_creator_production import production, task, picture, save, send, review
from test_multi_cooperation import multi, invite, quote, deliver
from test_cooperation_changes import proposal, decide
from test_accepted_library import body, request_body, approve


def test_h_one_order_multiple_deliverables_remain_individually_accounted(client, production):
    c = production
    change = ok(proposal(client, c), 201)
    change = ok(decide(client, c, change, side='brand'))
    ok(decide(client, c, change, side='creator'))
    auth(client, c['bt'])
    project = ok(client.get(c['pp']))
    assert len(project['deliverables']) == 2
    assert [d['required_quantity'] for d in project['deliverables']] == [3, 1]
    auth(client, c['ct'])
    for delivery in project['deliverables']:
        row = task(client, c, title=delivery['title'], deliverable_id=delivery['id'])
        images = [ok(picture(client, c), 201) for _ in range(delivery['required_quantity'])]
        row = ok(send(client, c, ok(save(client, c, row, images))))
        before = ok(client.get(c['p']))
        assert next(d for d in before['deliverables'] if d['id'] == delivery['id'])['accepted_quantity'] == 0
        ok(review(client, c, row, 'accepted'))
    project = ok(client.get(c['p']))
    assert len(project['tasks']) == 2
    assert all(d['remaining_quantity'] == 0 for d in project['deliverables'])
    assert ok(client.post(c['p'] + '/complete', json={'version': project['version']}))['creator_completed_at']


def test_h_task_start_draft_and_checkpoint_are_not_acceptance(client, production):
    from test_project_milestones import create, command
    c = production
    row = task(client, c)
    row = ok(client.patch(c['p'] + '/tasks/' + row['id'], json={'version': row['version'], 'status': 'in_progress'}))
    row = ok(save(client, c, row, [ok(picture(client, c), 201)]))
    milestone = ok(create(client, {'p': c['p']}, task_ids=[row['id']]), 201)
    milestone = ok(command(client, {'p': c['p']}, milestone, 'start', ''))
    ok(command(client, {'p': c['p']}, milestone, 'complete', 'Production checkpoint only'))
    project = ok(client.get(c['p']))
    assert project['deliverables'][0]['accepted_quantity'] == 0
    assert project['tasks'][0]['status'] == 'in_progress'
    error(client.patch(c['p'] + '/tasks/' + row['id'], json={'version': row['version'], 'status': 'accepted'}), 422, 'invalid_input')
    error(client.post(c['p'] + '/complete', json={'version': project['version']}), 409, 'project_incomplete')
    mine = ok(client.get(c['production'], params={'mine': True}))
    assert [item['id'] for item in mine['items']] == [project['id']]


def test_h_sibling_independent_closeout_and_authorized_predecessor_result(client, multi, register):
    c = multi
    a, b = invite(client, c, register, 'HPhotoA'), invite(client, c, register, 'HContentB')
    qa, qb = quote(client, a, 2), quote(client, b, 3)
    pa, pb = ok(confirm(client, a, qa))['project_id'], ok(confirm(client, b, qb))['project_id']
    a = deliver(client, a, pa, 2)
    current = ok(client.get(a['p']))
    ok(client.post(a['p'] + '/complete', json={'version': current['version']}))
    auth(client, c['bt'])
    current = ok(client.get(a['pp']))
    assert ok(client.post(a['pp'] + '/archive', json={'version': current['version']}))['status'] == 'archived'
    sibling_path = c['base'] + '/projects/' + pb
    sibling = ok(client.get(sibling_path))
    assert sibling['status'] == 'active' and sibling['deliverables'][0]['accepted_quantity'] == 0
    library = c['bw'] + '/library'
    source = next(s for s in ok(client.get(library + '/sources'))['items'] if s['project_id'] == pa)
    asset = ok(client.post(library + '/assets', json=body(source['submission_id'])), 201)
    target = next(t for t in ok(client.get(library + '/targets?kind=project'))['items'] if t['id'] == pb)
    reuse = ok(client.post(library + '/reuses', json=request_body(asset, target)), 201)
    result_path = library + '/reuses/' + reuse['id'] + '/download'
    error(client.get(result_path), 409, 'library_locked')
    assert not reuse['can_download'] and reuse['target_id'] == pb
    approved = ok(approve(client, library, asset, reuse))
    assert approved['can_download']
    download = client.get(result_path)
    assert download.status_code == 200
    with zipfile.ZipFile(io.BytesIO(download.content)) as archive:
        assert json.loads(archive.read('usage.json'))['reuse_id'] == approved['id']
    assert ok(client.get(sibling_path))['deliverables'] == sibling['deliverables']
    auth(client, b['ct'])
    assert client.get(result_path).status_code in {403, 404}
    assert client.get(b['cw'] + '/library/assets/' + asset['id']).status_code == 404
    # A project association is not a cross-team grant or a duplicate production task.
    own = ok(client.get(b['cw'] + '/production/projects/' + pb))
    assert own['tasks'] == [] and own['deliverables'][0]['accepted_quantity'] == 0


def test_h_photographer_archive_not_blocked_by_sibling_video_order(client, multi, register):
    c = multi
    a = invite(client, c, register, 'HPhotographer')
    pa = ok(confirm(client, a, quote(client, a, 2)))['project_id']
    auth(client, c['bt'])
    video = ok(client.post(c['base'] + '/briefs', json=brief_data(
        c['brand'], title='H unfinished video', content_type='short_video', quantity=1,
        engagement_id=c['brief']['engagement_id'])), 201)
    bp = c['base'] + '/briefs/' + video['id']
    video = ok(client.patch(bp, json={'version': video['version'], 'status': 'ready'}))
    b = invite(client, {**c, 'brief': video, 'bp': bp}, register, 'HVideoTeam')
    pb = ok(confirm(client, b, quote(client, b, 1)))['project_id']
    a = deliver(client, a, pa, 2)
    current = ok(client.get(a['p']))
    ok(client.post(a['p'] + '/complete', json={'version': current['version']}))
    auth(client, c['bt'])
    current = ok(client.get(a['pp']))
    assert ok(client.post(a['pp'] + '/archive', json={'version': current['version']}))['status'] == 'archived'
    sibling = ok(client.get(c['base'] + '/projects/' + pb))
    assert sibling['status'] == 'active'
    assert sibling['deliverables'][0]['content_type'] == 'short_video'
    assert sibling['deliverables'][0]['remaining_quantity'] == 1
    group = ok(client.get(c['base'] + '/engagements/' + c['brief']['engagement_id']))
    assert group['order_count'] == 2

