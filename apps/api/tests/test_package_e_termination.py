from uuid import UUID, uuid4

from sqlalchemy import select
import pytest

from test_brand import brand_api
from test_catalog import auth, catalog, error, join, ok
from test_multi_cooperation import multi, invite, quote, execution, deliver
from test_cooperations import confirm
from test_creator_production import picture, task, save, send
from test_cooperation_changes import proposal as change_proposal, changes


def endpoint(c, side='brand'):
    return c['bw' if side == 'brand' else 'cw'] + '/cooperations/' + c['row']['id'] + '/termination'


def test_bilateral_termination_releases_only_unfulfilled_and_other_order_continues(client, multi, register, database):
    a, b = [invite(client, multi, register, name) for name in ['TerminateA', 'ContinueB']]
    pa = ok(confirm(client, a, quote(client, a, 2)))['project_id']
    pb = ok(confirm(client, b, quote(client, b, 3)))['project_id']
    from test_finance import add, settlement
    auth(client, a['bt'])
    finance = a['bw'] + '/finance'
    finance_project = finance + '/projects/' + pa
    entry = add(client, finance_project)
    ledger_before = ok(client.post(finance + '/entries/' + entry['id'] + '/settlements', json=settlement()), 201)
    deliver(client, a, pa, 1)
    from app.models import BrandSubmission, OrderAllocation, BrandProject
    with database.sessions() as db:
        accepted = [(r.id, r.declared_quantity, r.decision) for r in db.scalars(select(BrandSubmission).where(BrandSubmission.project_id == UUID(pa)))]
        project = db.get(BrandProject, UUID(pa))
        original = (project.amount_minor, project.current_scope, project.scope_snapshot, project.terms_version)
    auth(client, a['bt'])
    assert ok(client.get(endpoint(a)))['record'] is None
    row = ok(client.post(endpoint(a), json={'base_terms_version': 1, 'reason': 'Stop remaining work by agreement'}), 201)
    assert row['status'] == 'pending'
    first = ok(client.post(endpoint(a) + '/confirm', json={'version': 1}))
    assert first['status'] == 'pending'
    assert execution(client, multi)['allocated_quantity'] == 5
    auth(client, a['ct'])
    error(client.post(endpoint(a, 'creator') + '/confirm', json={'version': 1}), 409, 'version_conflict')
    terminal = ok(client.post(endpoint(a, 'creator') + '/confirm', json={'version': first['version']}))
    assert terminal['status'] == 'terminated' and terminal['released_quantity'] == 1
    assert ok(client.post(endpoint(a, 'creator') + '/confirm', json={'version': first['version']})) == terminal
    auth(client, a['bt'])
    assert ok(client.post(endpoint(a) + '/confirm', json={'version': 1})) == terminal
    progress = execution(client, multi)
    assert (progress['allocated_quantity'], progress['unallocated_quantity'], progress['accepted_quantity']) == (4, 1, 1)
    assert progress['execution_status'] == 'partially_fulfilled' and progress['order_count'] == 2
    deliver(client, b, pb, 3)
    assert execution(client, multi)['execution_status'] == 'partially_fulfilled'
    assert execution(client, multi)['accepted_quantity'] == 4
    with database.sessions() as db:
        assert accepted == [(r.id, r.declared_quantity, r.decision) for r in db.scalars(select(BrandSubmission).where(BrandSubmission.project_id == UUID(pa)))]
        assert db.scalar(select(OrderAllocation.quantity).where(OrderAllocation.project_id == UUID(pa))) == 2
        project = db.get(BrandProject, UUID(pa))
        assert original == (project.amount_minor, project.current_scope, project.scope_snapshot, project.terms_version)
    auth(client, a['ct'])
    project = ok(client.get(a['cw'] + '/production/projects/' + pa))
    assert project['termination_status'] == 'terminated' and project['read_only'] is True
    error(client.post(a['cw'] + '/production/projects/' + pa + '/complete', json={'version': project['version']}), 409, 'cooperation_terminated')
    auth(client, a['bt'])
    assert ok(client.get(finance_project)) == ledger_before
    replacement = invite(client, multi, register, 'Replacement')
    pc = ok(confirm(client, replacement, quote(client, replacement, 1)))['project_id']
    assert execution(client, multi)['allocated_quantity'] == 5
    deliver(client, replacement, pc, 1)
    assert execution(client, multi)['execution_status'] == 'fulfilled'


def confirmed(client, multi, register):
    a = invite(client, multi, register, 'Termination')
    pid = ok(confirm(client, a, quote(client, a, 2)))['project_id']
    return {**a, 'p': a['cw'] + '/production/projects/' + pid, 'pp': a['base'] + '/projects/' + pid}


@pytest.mark.parametrize('side', ['brand', 'creator'])
@pytest.mark.parametrize('role', ['admin', 'member', 'viewer'])
def test_termination_current_roles(client, multi, register, side, role):
    c = confirmed(client, multi, register)
    prefix, owner = (c['bw'], c['bt']) if side == 'brand' else (c['cw'], c['ct'])
    _, token, _ = join(client, register, prefix + '/catalog', owner, role, f'{side}-{role}@example.com')
    auth(client, token)
    assert ok(client.get(endpoint(c, side)))['record'] is None
    response = client.post(endpoint(c, side), json={'base_terms_version': 1, 'reason': 'Explicit bilateral stop'})
    if role == 'admin':
        row = ok(response, 201)
        assert ok(client.post(endpoint(c, side) + '/confirm', json={'version': row['version']}))['status'] == 'pending'
    else:
        error(response, 403, 'forbidden')


def test_pending_submission_blocks_both_proposal_and_second_signature(client, multi, register):
    c = confirmed(client, multi, register)
    auth(client, c['ct'])
    t = task(client, c)
    image = ok(picture(client, c), 201)
    t = ok(send(client, c, ok(save(client, c, t, [image]))))
    error(client.post(endpoint(c, 'creator'), json={'base_terms_version': 1, 'reason': 'Stop'}), 409, 'termination_pending_work')
    from test_creator_production import review
    ok(review(client, c, t, 'changes_requested', 'Please revise before delivery'))
    auth(client, c['ct'])
    row = ok(client.post(endpoint(c, 'creator'), json={'base_terms_version': 1, 'reason': 'Stop'}), 201)
    first = ok(client.post(endpoint(c, 'creator') + '/confirm', json={'version': row['version']}))
    t = ok(client.get(c['p']))['tasks'][0]
    ok(send(client, c, t))
    auth(client, c['bt'])
    error(client.post(endpoint(c) + '/confirm', json={'version': first['version']}), 409, 'termination_pending_work')
    assert execution(client, multi)['allocated_quantity'] == 2


def test_pending_changes_and_stale_terms_withdraw_repropose_preserves_history(client, multi, register, database):
    c = confirmed(client, multi, register)
    auth(client, c['ct'])
    change = ok(change_proposal(client, c), 201)
    error(client.post(endpoint(c, 'creator'), json={'base_terms_version': 1, 'reason': 'Stop'}), 409, 'termination_pending_work')
    ok(client.post(changes(c) + '/' + change['id'] + '/withdraw', json={'version': change['version']}))
    row = ok(client.post(endpoint(c, 'creator'), json={'base_terms_version': 1, 'reason': 'Stop'}), 201)
    assert ok(client.post(endpoint(c, 'creator'), json={'base_terms_version': 1, 'reason': 'Stop'}), 201) == row
    first = ok(client.post(endpoint(c, 'creator') + '/confirm', json={'version': row['version']}))
    withdrawn = ok(client.post(endpoint(c, 'creator') + '/withdraw', json={'version': first['version']}))
    error(client.post(endpoint(c, 'creator') + '/confirm', json={'version': withdrawn['version']}), 409, 'termination_withdrawn')
    fresh = ok(client.post(endpoint(c, 'creator'), json={'version': withdrawn['version'], 'base_terms_version': 1, 'reason': 'Revised stop'}), 201)
    assert fresh['id'] == row['id'] and fresh['creator_confirmed_at'] is None
    from app.cooperation_termination_models import CooperationTermination
    with database.sessions() as db:
        record = db.get(CooperationTermination, UUID(row['id']))
        assert len(record.attempts) == 1 and record.attempts[0]['creator_confirmed_at']
    error(client.post(endpoint(c, 'creator') + '/confirm', json={'version': first['version']}), 409, 'version_conflict')


def test_removed_member_and_unrelated_creator_cannot_sign(client, multi, register):
    c = confirmed(client, multi, register)
    _, token, member = join(client, register, c['cw'] + '/catalog', c['ct'], 'admin', 'removed@example.com')
    auth(client, c['ct'])
    row = ok(client.post(endpoint(c, 'creator'), json={'base_terms_version': 1, 'reason': 'Stop'}), 201)
    ok(client.delete(c['cw'] + '/members/' + member['id']))
    auth(client, token)
    error(client.post(endpoint(c, 'creator') + '/confirm', json={'version': row['version']}), 404, 'workspace_not_found')
    b = invite(client, multi, register, 'Unrelated')
    auth(client, b['ct'])
    error(client.get(endpoint(c, 'creator')), 404, 'workspace_not_found')
    error(client.get(b['cw'] + '/cooperations/' + c['row']['id'] + '/termination'), 404, 'cooperation_not_found')


def test_zero_accepted_terminal_order_is_not_in_production_or_complete(client, multi, register):
    c = confirmed(client, multi, register)
    auth(client, c['ct'])
    row = ok(client.post(endpoint(c, 'creator'), json={'base_terms_version': 1, 'reason': 'Stop'}), 201)
    row = ok(client.post(endpoint(c, 'creator') + '/confirm', json={'version': row['version']}))
    auth(client, c['bt'])
    terminal = ok(client.post(endpoint(c) + '/confirm', json={'version': row['version']}))
    assert terminal['released_quantity'] == 2
    progress = execution(client, multi)
    assert progress['execution_status'] == 'awaiting_project' and progress['unallocated_quantity'] == 5
    assert ok(client.get(changes(c, 'brand')))['locked'] is True
    p = ok(client.get(c['pp']))
    assert p['read_only'] is True and p['termination_status'] == 'terminated'
    error(client.post(c['pp'] + '/archive', json={'version': p['version']}), 409, 'cooperation_terminated')
    auth(client, c['ct'])
    creative_path = c['p'] + '/creative'
    creative = ok(client.get(creative_path))
    assert creative['locked'] is True
    assert all(creative[key] is False for key in ['can_edit', 'can_submit', 'can_review', 'can_link'])
    versions = {key: creative[key] for key in ['version', 'project_version', 'source_version']}
    error(client.post(creative_path + '/draft', json={**versions,
        'content': {'title': 'No write after termination', 'concept': 'Keep history', 'sections': [], 'shots': []}}), 409, 'project_locked')
    error(client.post(creative_path + '/submit', json={**versions, 'request_id': str(uuid4())}), 409, 'project_locked')
    assert ok(client.get(creative_path)) == creative


@pytest.mark.parametrize('mutation', ['remove', 'demote'])
def test_first_signer_must_still_be_manager_before_application(client, multi, register, database, mutation):
    c = confirmed(client, multi, register)
    _, token, member = join(client, register, c['cw'] + '/catalog', c['ct'], 'admin', 'first-signature@example.com')
    auth(client, token)
    row = ok(client.post(endpoint(c, 'creator'), json={'base_terms_version': 1, 'reason': 'Stop'}), 201)
    row = ok(client.post(endpoint(c, 'creator') + '/confirm', json={'version': row['version']}))
    from app.models import Membership
    with database.sessions() as db:
        membership = db.get(Membership, UUID(member['id']))
        if mutation == 'remove':
            db.delete(membership)
        else:
            membership.role = 'member'
        db.commit()
    auth(client, c['bt'])
    error(client.post(endpoint(c) + '/confirm', json={'version': row['version']}), 409, 'termination_signer_ineligible')
    assert execution(client, multi)['allocated_quantity'] == 2
    assert ok(client.get(endpoint(c)))['record']['brand_confirmed_at'] is None


@pytest.mark.parametrize('side', ['brand', 'creator'])
def test_active_bookings_must_be_cancelled_before_second_signature(client, multi, register, side):
    from test_resource_scheduling import resource, booking
    c = confirmed(client, multi, register)
    auth(client, c['ct'])
    row = ok(client.post(endpoint(c, 'creator'), json={'base_terms_version': 1, 'reason': 'Stop'}), 201)
    row = ok(client.post(endpoint(c, 'creator') + '/confirm', json={'version': row['version']}))
    prefix, token = (c['bw'], c['bt']) if side == 'brand' else (c['cw'], c['ct'])
    auth(client, token)
    equipment = resource(client, prefix)
    project = ok(client.get(c['pp'] if side == 'brand' else c['p']))
    reserved = ok(client.post(prefix + '/resource-bookings', json=booking([equipment], project_id=project['id'], project_version=project['version'])))
    auth(client, c['bt'])
    error(client.post(endpoint(c) + '/confirm', json={'version': row['version']}), 409, 'termination_active_bookings')
    assert execution(client, multi)['allocated_quantity'] == 2
    auth(client, token)
    cancelled = ok(client.post(prefix + '/resource-bookings/' + reserved['id'] + '/cancel', json={'version': reserved['version'], 'reason': 'Resolve booking before termination'}))
    assert cancelled['state'] == 'cancelled'
    auth(client, c['bt'])
    assert ok(client.post(endpoint(c) + '/confirm', json={'version': row['version']}))['status'] == 'terminated'


def test_changed_terms_invalidate_old_termination_signatures(client, multi, register):
    from test_cooperation_changes import decide
    c = confirmed(client, multi, register)
    auth(client, c['ct'])
    row = ok(client.post(endpoint(c, 'creator'), json={'base_terms_version': 1, 'reason': 'Stop'}), 201)
    row = ok(client.post(endpoint(c, 'creator') + '/confirm', json={'version': row['version']}))
    change = ok(change_proposal(client, c), 201)
    change = ok(decide(client, c, change, 'creator'))
    ok(decide(client, c, change, 'brand'))
    error(client.post(endpoint(c) + '/confirm', json={'version': row['version']}), 409, 'change_outdated')
    assert execution(client, multi)['allocated_quantity'] == 2


@pytest.mark.parametrize('reason', ['', ' ', '\u0000', 'x' * 4001])
def test_termination_reason_validation(client, multi, register, reason):
    c = confirmed(client, multi, register)
    auth(client, c['ct'])
    error(client.post(endpoint(c, 'creator'), json={'base_terms_version': 1, 'reason': reason}), 422, 'invalid_input')
