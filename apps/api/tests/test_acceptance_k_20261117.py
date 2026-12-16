"""K acceptance retains unmet original requirements as failures."""
from uuid import uuid4
from test_detail_pages import brand_api, catalog, cooperation, production, page
from test_multi_cooperation import multi
from test_catalog import ok, error
from test_creator_production import picture, task, save, send, review
from test_submission_feedback import feedback_bases, create_body
from test_cooperation_changes import (
    test_contract_two_explicit_confirmations_atomic_application_and_retry as test_k_bilateral_terms,
    test_pending_is_the_only_remaining_closeout_blocker_then_withdraw_unblocks as test_k_archive_pending,
)
from test_package_e_termination import test_bilateral_termination_releases_only_unfulfilled_and_other_order_continues as test_k_termination
from test_multi_cooperation import test_five_images_split_two_three_independent_archive_and_plan_projection as test_k_independent_archive
from test_page_artifacts import (
    test_formal_page_freezes_typed_artifact_and_counts_one_only_on_acceptance as test_k_page_formal,
    test_stale_source_review_requires_new_formal_version_and_acknowledges_mirror as test_k_stale_review,
)


def test_k_v2_feedback_does_not_migrate_to_v3(client, production):
    c = production
    image = ok(picture(client, c), 201)
    t = ok(send(client, c, ok(save(client, c, task(client, c), [image]))))
    ok(review(client, c, t, 'changes_requested', 'v1 return'))
    t = ok(client.get(c['p']))['tasks'][0]
    t = ok(send(client, c, ok(save(client, c, t, [image]))))
    c['tid'] = t['id']
    v2 = feedback_bases(c, t)[0]
    w = ok(client.get(v2))
    assert w['submission_sequence'] == 2
    target = dict(kind='image', resource_id=w['images'][0]['id'], x=0.1, y=0.2, width=0.4, height=0.3)
    w = ok(client.post(v2, json=create_body(w, target=target, comment='v2 only')))
    original = w['items'][0]
    ok(review(client, c, t, 'changes_requested', 'v2 return'))
    t = ok(client.get(c['p']))['tasks'][0]
    t = ok(send(client, c, ok(save(client, c, t, [image]))))
    v3 = feedback_bases(c, t)[0]
    old, new = ok(client.get(v2)), ok(client.get(v3))
    assert old['items'][0]['id'] == original['id'] and not old['can_write']
    assert new['submission_sequence'] == 3 and new['items'] == []
    assert new['decision'] == 'pending'
    error(client.post(v3, json=create_body(new, target=target)), 404, 'feedback_not_found')
    assert ok(client.get(c['p']))['deliverables'][0]['accepted_quantity'] == 0


def test_k_video_timepoint_required(client):
    paths = client.get('/openapi.json').json()['paths']
    assert any('timepoint' in p or 'timestamp' in p or 'video' in p for p in paths), 'D04-16 FAIL: no formal video playback/timepoint API'


def test_k_private_dispute_required(client):
    paths = client.get('/openapi.json').json()['paths']
    assert any('cooperations' in p and 'dispute' in p for p in paths), 'D04-15 FAIL: no private cooperation dispute API; public complaints are not equivalent'


def test_k_new_draft_does_not_inherit_accepted_submission(client, production):
    c = production
    image = ok(picture(client, c), 201)
    accepted = ok(send(client, c, ok(save(client, c, task(client, c), [image]))))
    ok(review(client, c, accepted, 'accepted'))
    assert ok(client.get(c['p']))['deliverables'][0]['accepted_quantity'] == 1
    accepted = next(t for t in ok(client.get(c['p']))['tasks'] if t['id'] == accepted['id'])
    error(save(client, c, accepted, [image]), 409, 'task_locked')
    from test_catalog_media import image_bytes
    new_image = ok(picture(client, c, image_bytes(size=(24, 18))), 201)
    fresh = ok(save(client, c, task(client, c), [new_image]))
    assert fresh['submissions'] == [] and fresh['status'] == 'todo'
    fresh = ok(send(client, c, fresh))
    assert fresh['submissions'][0]['decision'] == 'pending'
    assert ok(client.get(c['p']))['deliverables'][0]['accepted_quantity'] == 1
