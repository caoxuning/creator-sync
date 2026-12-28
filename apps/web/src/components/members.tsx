'use client';

import { Copy, LoaderCircle, Mail, Pencil, Plus, RefreshCw, Trash2, UserRoundMinus, UsersRound } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage } from '@/lib/api';
import { canManageMember, invitationLabels, invitationState, invitationUrl, inviteRoles, roleLabels } from '@/lib/domain';
import type { Invitation, InvitationIssued, InvitationList, Member, MemberList, Role } from '@/lib/types';
import { useResource } from '@/lib/use-resource';
import { useSession } from './session';
import { useWorkspace } from './shell';
import { ConfirmDialog, DateText, Empty, Feedback, IconAction, LoadError, Loading, Modal } from './ui';

export function Members() {
  const {workspace} = useWorkspace();
  const {user} = useSession();
  const base = `/workspaces/${workspace.id}`;
  const members = useResource<MemberList>(`${base}/members`);
  const manage = workspace.role === 'owner' || workspace.role === 'admin';
  const invitations = useResource<InvitationList>(manage ? `${base}/invitations` : null);
  const [tab, setTab] = useState<'members' | 'invitations'>('members');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [edit, setEdit] = useState<Member | null>(null);
  const [role, setRole] = useState<Role>('member');
  const [remove, setRemove] = useState<Member | null>(null);
  const [revoke, setRevoke] = useState<Invitation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(timer); }, []);

  async function saveRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!edit || busy) return;
    setBusy(true); setError(null); setSuccess(null);
    try {
      await api<Member>(`${base}/members/${edit.id}`, {method:'PATCH', body:{role}});
      setEdit(null); setSuccess('成员角色已更新。'); members.reload();
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }
  async function removeMember() {
    if (!remove || busy) return;
    setBusy(true); setError(null); setSuccess(null);
    try { await api(`${base}/members/${remove.id}`, {method:'DELETE'}); setRemove(null); setSuccess('成员已移除。'); members.reload(); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }
  async function revokeInvitation() {
    if (!revoke || busy) return;
    setBusy(true); setError(null); setSuccess(null);
    try { await api(`${base}/invitations/${revoke.id}/revoke`, {method:'POST'}); setRevoke(null); setSuccess('邀请已撤销。'); invitations.reload(); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }

  const showInvitations = manage && tab === 'invitations';
  return <><div className="page-heading"><div><span className="eyebrow">{workspace.name}</span><h1>成员与邀请</h1><p className="page-lede">管理团队成员与工作区角色，邀请新成员加入协作。</p></div><div className="toolbar"><IconAction label="刷新列表" disabled={members.loading || invitations.loading} onClick={() => {members.reload(); invitations.reload(); setNow(Date.now());}}><RefreshCw size={17} aria-hidden="true" /></IconAction>{manage ? <button className="button primary" onClick={() => setInviteOpen(true)}><Plus size={17} aria-hidden="true" />邀请成员</button> : null}</div></div>
    <div className="view-tabs" aria-label="成员视图">
      <button className={!showInvitations ? 'view-tab active' : 'view-tab'} aria-pressed={!showInvitations} onClick={() => setTab('members')}><UsersRound size={17} aria-hidden="true" />成员{members.data ? <span className="tab-count">{members.data.items.length}</span> : null}</button>
      {manage ? <button className={showInvitations ? 'view-tab active' : 'view-tab'} aria-pressed={showInvitations} onClick={() => setTab('invitations')}><Mail size={17} aria-hidden="true" />邀请记录</button> : null}
    </div>
    <Feedback success={success} />
    {!showInvitations ? members.loading ? <Loading label="正在加载成员" /> : members.error ? <LoadError message={members.error} retry={members.reload} /> : members.data?.items.length === 0 ? <Empty icon={<UsersRound size={30} aria-hidden="true" />} title="暂无成员" /> :
      <table className="data-table members-table"><caption className="sr-only">工作区成员</caption><thead><tr><th scope="col">成员</th><th scope="col">角色</th><th scope="col">加入时间</th><th scope="col" className="actions-cell">操作</th></tr></thead><tbody>{members.data?.items.map(member => {
        const self = member.user_id === user?.id;
        const canManage = canManageMember(workspace.role, member.role, self);
        return <tr key={member.id}>
          <td data-label="成员"><div className="person-cell"><span className="avatar">{member.name.slice(0,1).toUpperCase()}</span><div><div className="person-name">{member.name}{self ? <span className="self-mark">你</span> : null}</div><span className="person-email">{member.email}</span></div></div></td>
          <td data-label="角色"><span className={`badge ${member.role === 'owner' ? 'green' : 'neutral'}`}>{roleLabels[member.role]}</span></td>
          <td data-label="加入时间" className="date-cell"><DateText value={member.joined_at} /></td>
          <td data-label="操作" className="actions-cell">{canManage ? <div className="row-actions"><IconAction label={`修改 ${member.name} 的角色`} onClick={() => {setError(null); setRole(member.role); setEdit(member);}}><Pencil size={16} aria-hidden="true" /></IconAction><IconAction label={`移除 ${member.name}`} danger onClick={() => {setError(null); setRemove(member);}}><UserRoundMinus size={16} aria-hidden="true" /></IconAction></div> : <span className="muted">{self ? '本人' : member.role === 'owner' ? '所有者' : '无操作'}</span>}</td>
        </tr>;
      })}</tbody></table> : invitations.loading ? <Loading label="正在加载邀请" /> : invitations.error ? <LoadError message={invitations.error} retry={invitations.reload} /> : invitations.data?.items.length === 0 ? <Empty icon={<Mail size={30} aria-hidden="true" />} title="暂无邀请记录" /> :
      <table className="data-table invitations-table"><caption className="sr-only">邀请记录</caption><thead><tr><th scope="col">受邀邮箱</th><th scope="col">角色</th><th scope="col">状态</th><th scope="col">到期时间</th><th scope="col" className="actions-cell">操作</th></tr></thead><tbody>{invitations.data?.items.map(invitation => {
        const status = invitationState(invitation, now);
        const canRevoke = status === 'pending' && (workspace.role === 'owner' || invitation.role !== 'admin');
        return <tr key={invitation.id}><td data-label="受邀邮箱" className="email-cell">{invitation.email}</td><td data-label="角色"><span className="badge neutral">{roleLabels[invitation.role]}</span></td><td data-label="状态"><span className={`badge ${status === 'pending' ? 'amber' : status === 'accepted' ? 'green' : 'neutral'}`}>{invitationLabels[status]}</span></td><td data-label="到期时间" className="date-cell"><DateText value={invitation.expires_at} /></td><td data-label="操作" className="actions-cell">{canRevoke ? <IconAction label={`撤销发送给 ${invitation.email} 的邀请`} danger onClick={() => {setError(null); setRevoke(invitation);}}><Trash2 size={16} aria-hidden="true" /></IconAction> : <span className="muted">无操作</span>}</td></tr>;
      })}</tbody></table>}
    {inviteOpen ? <InvitationDialog base={base} actorRole={workspace.role} onClose={() => setInviteOpen(false)} onCreated={() => {invitations.reload(); setNow(Date.now());}} /> : null}
    <Modal open={Boolean(edit)} onOpenChange={value => {if (!value) setEdit(null);}} title="修改成员角色" description={edit ? `${edit.name} · ${edit.email}` : '成员角色'} busy={busy}>
      <form className="form-stack" onSubmit={saveRole}><Feedback error={error} /><div className="field"><label htmlFor="member-role">角色</label><select id="member-role" value={role} onChange={event => setRole(event.target.value as Role)} disabled={busy}>{inviteRoles(workspace.role).map(value => <option key={value} value={value}>{roleLabels[value]}</option>)}</select></div><div className="dialog-actions"><button className="button secondary" type="button" disabled={busy} onClick={() => setEdit(null)}>取消</button><button className="button primary" type="submit" disabled={busy || role === edit?.role}>{busy ? '正在保存...' : '保存角色'}</button></div></form>
    </Modal>
    <ConfirmDialog open={Boolean(remove)} onOpenChange={value => {if (!value) setRemove(null);}} title="移除成员？" description={`「${remove?.name ?? ''}」将失去此工作区的访问权限。`} confirmLabel="移除成员" busy={busy} error={error} onConfirm={removeMember} />
    <ConfirmDialog open={Boolean(revoke)} onOpenChange={value => {if (!value) setRevoke(null);}} title="撤销邀请？" description={`发送给 ${revoke?.email ?? ''} 的邀请链接将立即失效。`} confirmLabel="撤销邀请" busy={busy} error={error} onConfirm={revokeInvitation} />
  </>;
}

function InvitationDialog({base, actorRole, onClose, onCreated}: {base: string; actorRole: Role; onClose: () => void; onCreated: () => void}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{invitation: Invitation; url: string} | null>(null);
  const [copied, setCopied] = useState(false);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true); setError(null);
    try {
      const value = await api<InvitationIssued>(`${base}/invitations`, {method:'POST', body:{email:String(data.get('email')).trim().toLowerCase(), role:data.get('role')}});
      setCreated({invitation:value.invitation, url:invitationUrl(window.location.origin, value.token)});
      onCreated();
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }
  async function copy() {
    if (!created) return;
    setError(null);
    try { await navigator.clipboard.writeText(created.url); setCopied(true); }
    catch { setError('无法访问剪贴板，请选择链接并手动复制。'); }
  }
  return <Modal open onOpenChange={value => {if (!value) onClose();}} title={created ? '邀请已创建' : '邀请成员'} description={created ? `受邀邮箱：${created.invitation.email}` : '受邀账户需使用相同邮箱接受邀请。'} busy={busy}>
    {created ? <div className="form-stack"><Feedback error={error} success={copied ? '邀请链接已复制。' : null} /><dl className="detail-list"><div><dt>角色</dt><dd>{roleLabels[created.invitation.role]}</dd></div><div><dt>到期时间</dt><dd><DateText value={created.invitation.expires_at} /></dd></div></dl><div className="field"><label htmlFor="invitation-link">邀请链接</label><input data-testid="invitation-link" id="invitation-link" value={created.url} readOnly onFocus={event => event.currentTarget.select()} /></div><p className="notice">关闭后无法再次查看此链接。请妥善保管，仅分享给受邀人。</p><div className="dialog-actions"><button className="button secondary" onClick={onClose}>完成</button><button className="button primary" onClick={copy}><Copy size={16} aria-hidden="true" />{copied ? '再次复制' : '复制链接'}</button></div></div> :
      <form className="form-stack" onSubmit={create}><Feedback error={error} /><div className="field"><label htmlFor="invitation-email">受邀邮箱</label><input data-testid="invitation-email" id="invitation-email" name="email" type="email" autoComplete="off" required maxLength={254} disabled={busy} /></div><div className="field"><label htmlFor="invitation-role">角色</label><select data-testid="invitation-role" id="invitation-role" name="role" defaultValue="member" disabled={busy}>{inviteRoles(actorRole).map(value => <option key={value} value={value}>{roleLabels[value]}</option>)}</select></div><div className="dialog-actions"><button type="button" className="button secondary" onClick={onClose} disabled={busy}>取消</button><button data-testid="invitation-create" type="submit" className="button primary" disabled={busy}>{busy ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}{busy ? '正在创建...' : '创建邀请'}</button></div></form>}
  </Modal>;
}
