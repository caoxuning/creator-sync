"""L acceptance, original scope; existing real-PG fixtures and assertions only."""
import pytest
from test_catalog import catalog, ok
from test_brand import brand_api, project_api
from test_cooperations import cooperation
from test_creator_production import production
from test_resource_scheduling import resource, booking
from test_resource_scheduling import (
    test_atomic_half_open_booking_replay_reschedule_cancel as test_L_atomic_boundaries_release,
    test_eight_roles_manager_and_self_availability as test_L_roles_self_unavailability,
    test_unavailability_conflicts_bounds_and_atomic_multiresource as test_L_unavailable_atomic,
    test_internal_targets_deadlines_current_warnings_and_no_business_mutation as test_L_task_impacts,
    test_bilateral_targets_are_side_private_and_creator_plain_project_fk as test_L_bilateral_private,
    test_real_concurrent_bookings_and_unavailable_only_one_wins as test_L_concurrent,
    test_person_removed_readonly_archive_history_and_scope as test_L_person_lifecycle,
    test_validation_timezones_bounds_and_exact_original_replay as test_L_validation,
)


@pytest.mark.parametrize('kind', ['person', 'equipment', 'venue'])
def test_L_each_kind_half_open_and_unavailable(client, workspace, kind):
    base = '/api/v1/workspaces/' + workspace[0]['id']
    extra = {'user_id': workspace[1]['id']} if kind == 'person' else {}
    r = resource(client, base, kind=kind, skills=['photography'], **extra)
    path = base + '/resource-bookings'
    first = ok(client.post(path, json=booking([r])))
    assert client.post(path, json=booking([r])).status_code == 409
    adjacent = ok(client.post(path, json=booking([r], starts_at=first['ends_at'],
        ends_at='2028-03-01T03:00:00Z')))
    assert adjacent['state'] == 'confirmed'
    ok(client.post(path + '/' + first['id'] + '/cancel', json={'version': 1, 'reason': 'Release'}))
    check = {k: booking([r])[k] for k in ('resources', 'starts_at', 'ends_at')}
    assert ok(client.post(path + '/check', json=check))['available']
    u = ok(client.post(base + '/resources/' + r['id'] + '/unavailability', json={
        'request_id': booking([r])['request_id'], 'resource_version': 1,
        'starts_at': check['starts_at'], 'ends_at': check['ends_at'], 'reason': 'Maintenance'}))
    blocked = ok(client.post(path + '/check', json=check))
    assert not blocked['available'] and blocked['conflicts'][0]['id'] == u['id']
