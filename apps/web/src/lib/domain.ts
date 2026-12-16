import type { Role } from './types.ts';

export const roleLabels: Record<Role, string> = { owner: '所有者', admin: '管理员', member: '成员', viewer: '只读成员' };
export const kindLabels = { client: '品牌方', creator: '创作者' };
export const invitationLabels = { pending: '待接受', accepted: '已接受', declined: '已拒绝', revoked: '已撤销', expired: '已过期' };

export function canManageMember(actor: Role, target: Role, isSelf: boolean): boolean {
  if (isSelf || target === 'owner') return false;
  return actor === 'owner' || (actor === 'admin' && (target === 'member' || target === 'viewer'));
}

export function inviteRoles(role: Role): Exclude<Role, 'owner'>[] {
  return role === 'owner' ? ['admin', 'member', 'viewer'] : role === 'admin' ? ['member', 'viewer'] : [];
}

export function invitationState(invitation: { status: string; expires_at: string }, now = Date.now()): keyof typeof invitationLabels {
  if (invitation.status === 'revoked' || invitation.status === 'accepted' || invitation.status === 'declined' || invitation.status === 'expired') return invitation.status;
  const expires = Date.parse(invitation.expires_at);
  return invitation.status === 'pending' && Number.isFinite(expires) && expires > now ? 'pending' : 'expired';
}

export function invitationUrl(origin: string, token: string): string {
  return `${origin}/invite#${encodeURIComponent(token)}`;
}

type TokenStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const invitationKey = 'bcp.pending-invitation';

export function captureInvitation(hash: string, storage?: TokenStorage | null): string | null {
  let token: string | null = null;
  if (hash.length > 1) {
    try { token = decodeURIComponent(hash.slice(1)); } catch { return null; }
    try { storage?.setItem(invitationKey, token); } catch { /* Memory preview remains available when storage is disabled. */ }
    return token;
  }
  try { return storage?.getItem(invitationKey) ?? null; } catch { return null; }
}

export function clearInvitation(storage?: TokenStorage | null): void {
  try { storage?.removeItem(invitationKey); } catch { /* No credentials are stored here. */ }
}

export function authenticationDestination(storage?: TokenStorage | null): '/invite' | '/workspaces' {
  return captureInvitation('', storage) ? '/invite' : '/workspaces';
}

export function invitationStorage(): Storage | null {
  try { return window.sessionStorage; } catch { return null; }
}

export function localDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '日期不可用' : date.toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  });
}
