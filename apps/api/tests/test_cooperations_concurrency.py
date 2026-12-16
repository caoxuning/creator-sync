from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import time
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, text

from app.main import create_app
from app.models import BrandBrief, BrandProject, BrandProposal, Cooperation, Membership, Workspace
from test_brand import brand_api, partner_data
from test_catalog import auth, catalog, error, join, ok
from test_cooperations import action, confirm, cooperation, submitted


@pytest.mark.parametrize('same', [True, False])
def test_concurrent_confirmation_never_creates_mismatched_or_duplicate_project(client, cooperation, database, register, same):
    c = cooperation
    first = submitted(client, c)
    candidates = [first, first]
    if not same:
        _, token = register('another-creator@example.com')
        creator = ok(client.post('/api/v1/workspaces', json={'name': 'Second studio', 'kind': 'creator'}))
        auth(client, c['bt'])
        partner = ok(client.post(c['base'] + '/partners', json=partner_data(name='Second partner')), 201)
        second = ok(client.post(c['bw'] + '/cooperations', json={**c['data'], 'partner_id': partner['id'], 'creator_workspace_id': creator['id']}), 201)
        other = {**c, 'cw': '/api/v1/workspaces/' + creator['id'], 'ct': token, 'row': second}
        candidates[1] = submitted(client, other)
    barrier = Barrier(2)

    def confirm(row):
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            other.cookies.set('bcp_session', c['bt'])
            quote = row['quotes'][-1]
            barrier.wait(timeout=10)
            response = other.post(c['bw'] + '/cooperations/' + row['id'] + '/quotes/' + quote['id'] + '/confirm', json={'version': row['version'], 'brief_version': row['brief_version'], 'quote_version': quote['version']})
            return response.status_code, response.json()

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(confirm, candidates))
    assert sorted(status for status, _ in results) == ([200, 200] if same else [200, 409])
    successful = [row for status, row in results if status == 200]
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(BrandProject)) == 1
        assert db.scalar(select(func.count()).select_from(BrandProposal)) == 1
        project = db.scalar(select(BrandProject))
        winner = db.get(Cooperation, UUID(successful[0]['id']))
        quote_id = UUID(successful[0]['quotes'][-1]['id'])
        assert winner.project_id == project.id and winner.confirmed_quote_id == quote_id
        assert db.get(BrandProposal, project.proposal_id).external_quote_id == quote_id
    if not same:
        loser = next(row for row in candidates if row['id'] != successful[0]['id'])
        auth(client, c['bt'])
        terminated = ok(client.get(c['bw'] + '/cooperations/' + loser['id']))
        assert terminated['status'] == 'accepted'
        assert terminated['quotes'][-1]['status'] == 'submitted'
        assert terminated['shared_brief'] is not None
        assert not any(e['action'] == 'revoked.project_confirmed' for e in terminated['events'])
        response = client.post(c['bw'] + '/cooperations/' + loser['id'] + '/quotes/' + loser['quotes'][-1]['id'] + '/confirm', json={'version': loser['version'], 'brief_version': loser['brief_version'], 'quote_version': loser['quotes'][-1]['version']})
        assert response.status_code == 409


@pytest.mark.parametrize('side', ['brand', 'creator'])
@pytest.mark.parametrize('mutation', ['demote', 'remove'])
def test_cross_workspace_write_rechecks_membership_after_waiting_for_locks(client, cooperation, database, register, side, mutation):
    c = cooperation
    wid_path, owner = (c['bw'], c['bt']) if side == 'brand' else (c['cw'], c['ct'])
    user, token, member = join(client, register, wid_path + '/catalog', owner, 'admin', side + '-manager@example.com')
    wid = UUID(wid_path.split('/')[4])
    suffix, payload = ('/revoke', {}) if side == 'brand' else ('/respond', {'decision': 'accepted'})

    def write():
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            other.cookies.set('bcp_session', token)
            return other.post(wid_path + '/cooperations/' + c['row']['id'] + suffix, json={'version': 1, **payload})

    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        controller.scalar(select(Workspace).where(Workspace.id == wid).with_for_update())
        blocker = controller.scalar(text('SELECT pg_backend_pid()'))
        membership = controller.get(Membership, UUID(member['id']))
        if mutation == 'demote':
            membership.role = 'viewer'
        else:
            controller.delete(membership)
        controller.flush()
        future = pool.submit(write)
        blocked = False
        try:
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                with database.engine.connect() as observer:
                    blocked = observer.scalar(text('SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE :pid = ANY(pg_blocking_pids(pid)))'), {'pid': blocker})
                if blocked:
                    break
                time.sleep(0.02)
        finally:
            controller.commit()
        assert blocked, 'Write must serialize with membership changes'
        error(future.result(timeout=10), 403 if mutation == 'demote' else 404, 'forbidden' if mutation == 'demote' else 'workspace_not_found')
    auth(client, c['bt'])
    assert ok(client.get(c['bw'] + '/cooperations/' + c['row']['id']))['status'] == 'pending'


def test_confirmation_audit_failure_rolls_back_proposal_project_and_brief(client, cooperation, database):
    c = cooperation
    row = submitted(client, c)
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_cooperation_confirmation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_cooperation_confirmation BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = 'cooperation.confirmed') EXECUTE FUNCTION reject_cooperation_confirmation()"))
    auth(client, c['bt'])
    quote = row['quotes'][-1]
    response = client.post(c['bw'] + '/cooperations/' + row['id'] + '/quotes/' + quote['id'] + '/confirm', json={'version': row['version'], 'brief_version': row['brief_version'], 'quote_version': quote['version']})
    error(response, 503, 'database_unavailable')
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(BrandProject)) == 0
        assert db.scalar(select(func.count()).select_from(BrandProposal)) == 0
        assert db.get(BrandBrief, UUID(c['brief']['id'])).status == 'ready'
        current = db.get(Cooperation, UUID(row['id']))
        assert current.version == row['version'] and current.status == 'accepted' and current.project_id is None


def test_opposite_side_actions_follow_one_lock_order(client, cooperation, database):
    c = cooperation
    barrier = Barrier(2)

    def act(side):
        path, token = (c['bw'], c['bt']) if side == 'brand' else (c['cw'], c['ct'])
        suffix, payload = ('/revoke', {}) if side == 'brand' else ('/respond', {'decision': 'accepted'})
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            other.cookies.set('bcp_session', token)
            barrier.wait(timeout=10)
            return other.post(path + '/cooperations/' + c['row']['id'] + suffix, json={'version': 1, **payload}).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(act, ['brand', 'creator'])) == [200, 409]


def test_confirmation_preserves_pending_candidate_without_joining_brand(client, cooperation, register):
    c = cooperation
    row = submitted(client, c)
    _, token = register('pending-creator@example.com')
    creator = ok(client.post('/api/v1/workspaces', json={'name': 'Pending studio', 'kind': 'creator'}))
    auth(client, c['bt'])
    partner = ok(client.post(c['base'] + '/partners', json=partner_data(name='Pending partner')), 201)
    pending = ok(client.post(c['bw'] + '/cooperations', json={**c['data'], 'partner_id': partner['id'], 'creator_workspace_id': creator['id']}), 201)
    ok(confirm(client, c, row))
    auth(client, token)
    path = '/api/v1/workspaces/' + creator['id'] + '/cooperations/' + pending['id']
    terminated = ok(client.get(path))
    assert terminated['status'] == 'pending' and terminated['shared_brief'] is not None
    assert not any(e['action'] == 'revoked.project_confirmed' for e in terminated['events'])
    assert client.get(path + '/media/' + c['images'][0]['id']).status_code == 200
    accepted_row = ok(client.post(path + '/respond', json={'version': terminated['version'], 'decision': 'accepted'}))
    assert accepted_row['status'] == 'accepted'
    assert client.get(c['base'] + '/briefs').status_code == 404
