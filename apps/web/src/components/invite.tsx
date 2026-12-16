'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Layers2, LogOut, Mail, UserRoundX } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, errorMessage } from '@/lib/api';
import { captureInvitation, clearInvitation, invitationLabels, invitationState, invitationStorage, roleLabels } from '@/lib/domain';
import type { Invitation, InvitationPreview, Workspace } from '@/lib/types';
import { useSession } from './session';
import { ConfirmDialog, DateText, Feedback, LoadError, Loading } from './ui';

export function Invite() {
  const router = useRouter();
  const session = useSession();
  const [token, setToken] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);
  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [terminal, setTerminal] = useState(false);
  const [acceptBlocked, setAcceptBlocked] = useState(false);
  const [decision, setDecision] = useState<'accept' | 'decline' | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const hash = window.location.hash;
    const value = captureInvitation(hash, invitationStorage());
    if (hash) window.history.replaceState(window.history.state, '', window.location.pathname);
    setToken(value); setInitialized(true);
    // A new fragment on this route is a different invitation, not the old result.
    const reopen = () => {if (window.location.hash) window.location.reload();};
    window.addEventListener('hashchange', reopen);
    return () => window.removeEventListener('hashchange', reopen);
  }, []);
  useEffect(() => {const timer = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(timer);}, []);
  const load = useCallback(async (signal?: AbortSignal) => {
    if (!token) return;
    setLoading(true); setError(null);
    try {
      const value = await api<InvitationPreview>('/invitations/preview', {method:'POST', body:{token}, signal});
      if (!signal?.aborted) {setPreview(value); setNow(Date.now());}
    } catch (reason) { if (!signal?.aborted) setError(errorMessage(reason)); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [token]);
  useEffect(() => {const controller = new AbortController(); void load(controller.signal); return () => controller.abort();}, [load]);

  async function decide() {
    setNow(Date.now());
    if (!decision || !token || busy || !preview || invitationState(preview) !== 'pending' || terminal || (decision === 'accept' && acceptBlocked)) return;
    setBusy(true); setActionError(null);
    try {
      if (decision === 'decline') {
        const invitation = await api<Invitation>('/invitations/decline', {method:'POST', body:{token}});
        clearInvitation(invitationStorage());
        setPreview({...preview, status: invitation.status});
        setTerminal(true); setDecision(null); setBusy(false);
        setSuccess('已拒绝邀请，你没有加入该工作区。');
        return;
      }
      const workspace = await api<Workspace>('/invitations/accept', {method:'POST', body:{token}});
      clearInvitation(invitationStorage());
      setToken(null);
      setDecision(null);
      router.replace(`/app/${workspace.id}/members`);
    } catch (reason) {
      setActionError(errorMessage(reason));
      if (reason instanceof ApiError && reason.code === 'inviter_permission_changed') setAcceptBlocked(true);
      if (reason instanceof ApiError && (reason.status === 410 || reason.status === 409)) {setTerminal(true); void load();}
      setBusy(false);
    }
  }
  async function switchAccount() {
    if (busy) return;
    setBusy(true); setActionError(null);
    try {await api('/auth/logout', {method:'POST'}); session.setUser(null); router.push('/login');}
    catch (reason) {setActionError(errorMessage(reason)); setBusy(false);}
  }
  const state = preview ? invitationState(preview, now) : null;
  return <div className="auth-page"><Link className="brand auth-brand" href="/workspaces"><Layers2 size={25} aria-hidden="true" /><span>品牌内容工作台</span></Link>
    <main className="invite-main"><span className="invite-icon"><Mail size={26} aria-hidden="true" /></span><span className="eyebrow">工作区邀请</span><h1>{preview?.workspace_name ?? '接受邀请'}</h1>
      {!initialized || loading ? <Loading label="正在验证邀请" /> : !token ? <><Feedback error="未找到邀请链接，请从完整的邀请链接重新打开。" /><Link className="button secondary" href="/workspaces">返回工作区</Link></> : error ? <LoadError message={error} retry={() => void load()} /> : preview ? <>
        <dl className="invite-details detail-list"><div><dt>受邀邮箱</dt><dd>{preview.email_hint}</dd></div><div><dt>加入角色</dt><dd>{roleLabels[preview.role]}</dd></div><div><dt>到期时间</dt><dd><DateText value={preview.expires_at} /></dd></div><div><dt>邀请状态</dt><dd><span className={`badge ${state === 'pending' ? 'amber' : 'neutral'}`}>{state ? invitationLabels[state] : ''}</span></dd></div></dl>
        <Feedback error={decision ? null : actionError} success={success} />
        {state !== 'pending' || terminal ? <>{!success && <Feedback error={state === 'accepted' ? '此邀请已经被接受，不能重复使用。' : state === 'declined' ? '此邀请已被拒绝，如需加入，请联系工作区管理员重新邀请。' : state === 'revoked' ? '此邀请已被撤销，请联系工作区管理员。' : state === 'expired' ? '此邀请已过期，请联系工作区管理员重新邀请。' : '当前邀请无法接受，请联系工作区管理员。'} />}<Link className="button secondary" href="/workspaces">返回工作区</Link></> : session.loading ? <Loading label="正在确认登录状态" /> : session.error ? <LoadError message={session.error} retry={session.refresh} /> : session.user ? <div className="form-stack"><div className="invite-account"><span className="muted">当前账户</span><strong>{session.user.email}</strong></div><button data-testid="invite-accept" className="button primary full" onClick={() => {setActionError(null); setDecision('accept');}} disabled={busy || acceptBlocked}><ArrowRight size={17} aria-hidden="true" />接受邀请</button><button data-testid="invite-decline" className="button secondary full" onClick={() => {setActionError(null); setDecision('decline');}} disabled={busy}><UserRoundX size={17} aria-hidden="true" />拒绝邀请</button><button className="button text full" onClick={switchAccount} disabled={busy}><LogOut size={16} aria-hidden="true" />更换账户</button></div> : <div className="invite-auth-actions"><Link className="button primary" href="/login">登录并继续<ArrowRight size={17} aria-hidden="true" /></Link><Link className="button secondary" href="/register">注册账户</Link></div>}
      </> : null}
    </main><ConfirmDialog open={decision !== null} onOpenChange={open => {if (!open) setDecision(null);}} title={decision === 'decline' ? '拒绝工作区邀请' : '接受工作区邀请'} description={decision === 'decline' ? `确定拒绝「${preview?.workspace_name ?? ''}」的邀请？拒绝后不会加入，该邀请不能再被接受。如需加入，需要管理员重新邀请。` : `将以${preview ? roleLabels[preview.role] : ''}身份加入「${preview?.workspace_name ?? ''}」，获得该角色在工作区内的权限。`} confirmLabel={decision === 'decline' ? '确认拒绝' : '确认加入'} danger={decision === 'decline'} busy={busy} error={actionError} confirmDisabled={terminal || state !== 'pending' || (decision === 'accept' && acceptBlocked)} onConfirm={() => void decide()} /><footer className="auth-footer">品牌内容工作台 · 账户与协作</footer>
  </div>;
}
