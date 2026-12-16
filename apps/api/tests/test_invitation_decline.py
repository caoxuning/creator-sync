from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path
import time
from uuid import UUID

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError

from app.main import create_app
from app.models import AuditEvent, Invitation, Membership, User, Workspace
from app.security import token_digest
from test_integration import auth, invite


def decline(client, issued):
    return client.post('/api/v1/invitations/decline', json={'token': issued['token']})


def error(response, status, code):
    assert response.status_code == status, response.text
    assert response.json()['error']['code'] == code


def test_decline_terminal_no_membership_safe_audit_and_reinvite(client, workspace, register, database):
    ws, _, owner_token = workspace
    issued = invite(client, ws['id'], ' RECIPIENT@EXAMPLE.COM ')
    recipient, _ = register(' Recipient@Example.com ')
    assert client.get('/api/v1/workspaces').json() == {'items': []}
    response = decline(client, issued)
    assert response.status_code == 200, response.text
    assert response.json() == {**issued['invitation'], 'status': 'declined'}
    error(decline(client, issued), 409, 'invitation_declined')
    error(client.post('/api/v1/invitations/accept', json={'token': issued['token']}), 409, 'invitation_declined')
    assert client.post('/api/v1/invitations/preview', json={'token': issued['token']}).json()['status'] == 'declined'
    assert client.get('/api/v1/workspaces').json() == {'items': []}
    with database.sessions() as db:
        row = db.get(Invitation, UUID(issued['invitation']['id']))
        assert row.status == 'declined'
        assert row.token_hash == token_digest(issued['token']) != issued['token']
        assert db.scalar(select(Membership).where(Membership.user_id == UUID(recipient['id']))) is None
        events = db.scalars(select(AuditEvent).where(AuditEvent.action == 'invitation.decline')).all()
        assert len(events) == 1
        assert str(events[0].actor_id) == recipient['id']
        assert str(events[0].workspace_id) == ws['id']
        assert events[0].details == {'invitation_id': issued['invitation']['id']}
        audit_text = str([e.details for e in db.scalars(select(AuditEvent))])
        for secret in (issued['token'], row.token_hash, recipient['email']):
            assert secret not in audit_text
    auth(client, owner_token)
    error(client.post(f"/api/v1/workspaces/{ws['id']}/invitations/{issued['invitation']['id']}/revoke"), 409, 'invitation_declined')
    assert client.get(f"/api/v1/workspaces/{ws['id']}/invitations").json()['items'][0]['status'] == 'declined'
    replacement = invite(client, ws['id'], recipient['email'])
    assert replacement['token'] != issued['token']


def test_decline_requires_auth_origin_exact_recipient_and_valid_token(client, workspace, register, database):
    ws, _, _ = workspace
    issued = invite(client, ws['id'])
    error(decline(client, issued), 403, 'invitation_email_mismatch')
    _, session = register('member@example.com')
    client.cookies.clear()
    assert decline(client, issued).status_code == 401
    auth(client, session)
    for headers in ({'Origin': 'https://foreign.example'}, {'Origin': ''}):
        assert client.post('/api/v1/invitations/decline', json={'token': issued['token']}, headers=headers).status_code == 403
    request = client.build_request('POST', '/api/v1/invitations/decline', json={'token': issued['token']})
    del request.headers['Origin']
    assert client.send(request).status_code == 403
    assert client.post('/api/v1/invitations/decline', json={'token': 'short'}).status_code == 422
    error(client.post('/api/v1/invitations/decline', json={'token': 'x' * 43}), 404, 'invitation_not_found')
    with database.sessions() as db:
        assert db.get(Invitation, UUID(issued['invitation']['id'])).status == 'pending'
        assert db.scalar(select(AuditEvent).where(AuditEvent.action == 'invitation.decline')) is None
    assert decline(client, issued).status_code == 200


@pytest.mark.parametrize('state,expected', [('accepted', 409), ('revoked', 410), ('expired', 410)])
def test_decline_does_not_overwrite_other_terminal_states(client, workspace, register, database, state, expected):
    ws, _, _ = workspace
    issued = invite(client, ws['id'])
    if state == 'revoked':
        assert client.post(f"/api/v1/workspaces/{ws['id']}/invitations/{issued['invitation']['id']}/revoke").status_code == 200
    if state == 'expired':
        with database.sessions.begin() as db:
            db.get(Invitation, UUID(issued['invitation']['id'])).expires_at = datetime.now(UTC) - timedelta(seconds=1)
    recipient, _ = register('member@example.com')
    if state == 'accepted':
        assert client.post('/api/v1/invitations/accept', json={'token': issued['token']}).status_code == 200
    error(decline(client, issued), expected, f'invitation_{state}')
    with database.sessions() as db:
        assert db.get(Invitation, UUID(issued['invitation']['id'])).status == ('pending' if state == 'expired' else state)
        assert (db.scalar(select(Membership).where(Membership.user_id == UUID(recipient['id']))) is not None) == (state == 'accepted')
        assert db.scalar(select(AuditEvent).where(AuditEvent.action == 'invitation.decline')) is None


@pytest.mark.parametrize('mutation', ['demote', 'remove'])
def test_decline_allowed_when_inviter_can_no_longer_grant(client, workspace, register, mutation):
    ws, _, owner_token = workspace
    admin_inv = invite(client, ws['id'], 'admin@example.com', 'admin')
    admin, _ = register('admin@example.com')
    assert client.post('/api/v1/invitations/accept', json={'token': admin_inv['token']}).status_code == 200
    issued = invite(client, ws['id'])
    auth(client, owner_token)
    mid = next(m['id'] for m in client.get(f"/api/v1/workspaces/{ws['id']}/members").json()['items'] if m['user_id'] == admin['id'])
    path = f"/api/v1/workspaces/{ws['id']}/members/{mid}"
    result = client.delete(path) if mutation == 'remove' else client.patch(path, json={'role': 'member'})
    assert result.status_code == 200
    register('member@example.com')
    error(client.post('/api/v1/invitations/accept', json={'token': issued['token']}), 403, 'inviter_permission_changed')
    assert decline(client, issued).status_code == 200


def test_decline_token_only_targets_its_workspace(client, workspace, register, database):
    ws, _, _ = workspace
    first = invite(client, ws['id'])
    other = client.post('/api/v1/workspaces', json={'name': 'Other', 'kind': 'creator'}).json()
    second = invite(client, other['id'])
    register('member@example.com')
    assert decline(client, first).status_code == 200
    with database.sessions() as db:
        assert db.get(Invitation, UUID(second['invitation']['id'])).status == 'pending'
        assert len(db.scalars(select(Membership)).all()) == 2
    assert client.post('/api/v1/invitations/accept', json={'token': second['token']}).json()['id'] == other['id']


@pytest.mark.parametrize('winner,loser,expected,code', [
    ('decline', 'accept', 409, 'invitation_declined'),
    ('accept', 'decline', 409, 'invitation_accepted'),
    ('decline', 'revoke', 409, 'invitation_declined'),
    ('revoke', 'decline', 410, 'invitation_revoked'),
    ('decline', 'decline', 409, 'invitation_declined'),
])
def test_serialized_terminal_races_refresh_stale_invitation(client, workspace, register, database, winner, loser, expected, code):
    from app.services import invitations

    ws, owner, owner_token = workspace
    issued = invite(client, ws['id'])
    recipient, recipient_token = register('member@example.com')

    def waiting_request():
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            other.cookies.set('bcp_session', owner_token if loser == 'revoke' else recipient_token)
            if loser == 'revoke':
                return other.post(f"/api/v1/workspaces/{ws['id']}/invitations/{issued['invitation']['id']}/revoke")
            return other.post(f'/api/v1/invitations/{loser}', json={'token': issued['token']})

    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        controller.scalar(select(Workspace).where(Workspace.id == UUID(ws['id'])).with_for_update())
        pid = controller.scalar(text('SELECT pg_backend_pid()'))
        future = pool.submit(waiting_request)
        blocked = False
        try:
            deadline = time.monotonic() + 10
            while time.monotonic() < deadline:
                with database.engine.connect() as observer:
                    blocked = observer.scalar(text('SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE :pid = ANY(pg_blocking_pids(pid)))'), {'pid': pid})
                if blocked:
                    break
                time.sleep(0.02)
            assert blocked, 'Competing transition did not wait on workspace lock'
            actor = controller.get(User, UUID(owner['id'] if winner == 'revoke' else recipient['id']))
            if winner == 'revoke':
                invitations.revoke(controller, actor, UUID(ws['id']), UUID(issued['invitation']['id']))
            else:
                getattr(invitations, winner)(controller, actor, issued['token'])
        finally:
            controller.rollback()
        error(future.result(timeout=15), expected, code)
    with database.sessions() as db:
        assert db.get(Invitation, UUID(issued['invitation']['id'])).status == {'decline': 'declined', 'accept': 'accepted', 'revoke': 'revoked'}[winner]
        assert (db.scalar(select(Membership).where(Membership.user_id == UUID(recipient['id']))) is not None) == (winner == 'accept')
        events = db.scalars(select(AuditEvent).where(AuditEvent.action.in_(['invitation.accept', 'invitation.decline', 'invitation.revoke']))).all()
        assert [e.action for e in events] == [f'invitation.{winner}']


def migration_config(connection):
    config = Config(str(Path(__file__).parents[1] / 'alembic.ini'))
    config.set_main_option('script_location', str(Path(__file__).parents[1] / 'migrations'))
    config.attributes['connection'] = connection
    return config


def test_migration_preserves_rows_and_refuses_lossy_downgrade(client, workspace, register, database):
    ws, _, owner_token = workspace
    issued = invite(client, ws['id'])
    with database.engine.begin() as conn:
        command.downgrade(migration_config(conn), '0026_complaints')
        before = conn.execute(text('SELECT * FROM invitations ORDER BY id')).mappings().all()
        command.upgrade(migration_config(conn), 'head')
        assert conn.execute(text('SELECT * FROM invitations ORDER BY id')).mappings().all() == before
        from _migration_head import current_head
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()
    register('member@example.com')
    assert decline(client, issued).status_code == 200
    with database.engine.connect() as conn:
        before_decline = conn.execute(text('SELECT * FROM invitations ORDER BY id')).mappings().all()
        conn.rollback()
        with pytest.raises(RuntimeError, match='declined'):
            with conn.begin():
                command.downgrade(migration_config(conn), '0026_complaints')
        assert conn.execute(text('SELECT * FROM invitations ORDER BY id')).mappings().all() == before_decline
        from _migration_head import current_head
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()
    auth(client, owner_token)
    invite(client, ws['id'])
    with database.engine.begin() as conn:
        with pytest.raises(IntegrityError):
            with conn.begin_nested():
                conn.execute(text("UPDATE invitations SET status = 'unknown'"))


def test_migration_downgrade_without_declines_preserves_existing_states(client, workspace, database):
    ws, _, _ = workspace
    for index, state in enumerate(['pending', 'accepted', 'revoked', 'expired']):
        issued = invite(client, ws['id'], f'person{index}@example.com')
        with database.sessions.begin() as db:
            db.get(Invitation, UUID(issued['invitation']['id'])).status = state
    with database.engine.begin() as conn:
        before = conn.execute(text('SELECT * FROM invitations ORDER BY id')).mappings().all()
        command.downgrade(migration_config(conn), '0026_complaints')
        assert conn.execute(text('SELECT * FROM invitations ORDER BY id')).mappings().all() == before
        with pytest.raises(IntegrityError):
            with conn.begin_nested():
                conn.execute(text("UPDATE invitations SET status = 'declined'"))
        command.upgrade(migration_config(conn), 'head')
        assert conn.execute(text('SELECT * FROM invitations ORDER BY id')).mappings().all() == before
