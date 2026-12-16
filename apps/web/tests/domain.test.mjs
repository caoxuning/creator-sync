import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canManageMember, invitationState, inviteRoles, invitationUrl,
  captureInvitation, clearInvitation, authenticationDestination,
} from '../src/lib/domain.ts';

test('owner manages others except owner; admin only manages members and viewers', () => {
  assert.equal(canManageMember('owner', 'admin', false), true);
  assert.equal(canManageMember('owner', 'owner', false), false);
  assert.equal(canManageMember('admin', 'admin', false), false);
  assert.equal(canManageMember('admin', 'member', false), true);
  assert.equal(canManageMember('admin', 'viewer', false), true);
  assert.equal(canManageMember('member', 'viewer', false), false);
  assert.equal(canManageMember('viewer', 'member', false), false);
  assert.equal(canManageMember('owner', 'member', true), false);
  assert.deepEqual(inviteRoles('owner'), ['admin', 'member', 'viewer']);
  assert.deepEqual(inviteRoles('admin'), ['member', 'viewer']);
  assert.deepEqual(inviteRoles('member'), []);
});

test('invitation status never treats expired, revoked or accepted links as pending', () => {
  const now = Date.parse('2026-10-26T00:00:00Z');
  assert.equal(invitationState({status:'pending', expires_at:'2026-10-25T00:00:00Z'}, now), 'expired');
  assert.equal(invitationState({status:'revoked', expires_at:'2026-10-30T00:00:00Z'}, now), 'revoked');
  assert.equal(invitationState({status:'accepted', expires_at:'2026-10-30T00:00:00Z'}, now), 'accepted');
  assert.equal(invitationState({status:'pending', expires_at:'2026-10-30T00:00:00Z'}, now), 'pending');
  assert.equal(invitationState({status:'pending', expires_at:'invalid'}, now), 'expired');
  assert.equal(invitationState({status:'declined', expires_at:'2026-10-30T00:00:00Z'}, now), 'declined');
  assert.equal(invitationState({status:'declined', expires_at:'2026-10-25T00:00:00Z'}, now), 'declined');
});

test('new invitation links use fragment, never path or query', () => {
  const url = new URL(invitationUrl('http://127.0.0.1:3000', 'secret_123'));
  assert.equal(url.pathname, '/invite');
  assert.equal(url.search, '');
  assert.equal(url.hash, '#secret_123');
});

test('invitation survives authentication in session storage and clears after acceptance', () => {
  const values = new Map();
  const storage = {getItem: k => values.get(k) ?? null, setItem: (k,v) => values.set(k,v), removeItem: k => values.delete(k)};
  assert.equal(captureInvitation('#secret_123', storage), 'secret_123');
  assert.equal(captureInvitation('', storage), 'secret_123');
  assert.equal(authenticationDestination(storage), '/invite');
  assert.equal(captureInvitation('#new_secret', storage), 'new_secret');
  clearInvitation(storage);
  assert.equal(captureInvitation('', storage), null);
  assert.equal(authenticationDestination(storage), '/workspaces');
});

test('storage failure does not crash fragment preview', () => {
  const storage = {getItem(){throw Error('denied');}, setItem(){throw Error('denied');}, removeItem(){throw Error('denied');}};
  assert.equal(captureInvitation('#secret', storage), 'secret');
  assert.equal(captureInvitation('', storage), null);
  assert.doesNotThrow(() => clearInvitation(storage));
});
