'use client';

import { useRouter } from 'next/navigation';
import { LogOut, Save } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, errorMessage } from '@/lib/api';
import { kindLabels, roleLabels } from '@/lib/domain';
import type { Workspace } from '@/lib/types';
import { useWorkspace } from './shell';
import { ConfirmDialog, DateText, Feedback } from './ui';

export function WorkspaceSettings() {
  const {workspace, updateWorkspace} = useWorkspace();
  const router = useRouter();
  const manage = workspace.role === 'owner' || workspace.role === 'admin';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const leaveLifecycle = useRef<{active: boolean} | null>(null);
  useEffect(() => {
    const lifecycle = {active:true};
    leaveLifecycle.current = lifecycle;
    setConfirm(false);
    setLeaveBusy(false);
    setLeaveError(null);
    return () => { lifecycle.active = false; };
  }, [workspace.id]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !manage) return;
    const data = new FormData(event.currentTarget);
    setBusy(true); setError(null); setSuccess(null);
    try {
      updateWorkspace(await api<Workspace>(`/workspaces/${workspace.id}`, {method:'PATCH', body:{name:String(data.get('name')).trim(), description:String(data.get('description')).trim()}}));
      setSuccess('工作区信息已保存。');
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }
  async function leave() {
    const lifecycle = leaveLifecycle.current;
    if (leaveBusy || !lifecycle?.active) return;
    setLeaveBusy(true); setLeaveError(null);
    try {
      await api(`/workspaces/${workspace.id}/leave`, {method:'POST'});
      if (lifecycle.active) router.replace('/workspaces');
    } catch (reason) {
      if (lifecycle.active) { setLeaveError(errorMessage(reason)); setLeaveBusy(false); }
    }
  }
  return <><div className="page-heading"><div><span className="eyebrow">{workspace.name}</span><h1>工作区设置</h1></div><span className="badge neutral">{roleLabels[workspace.role]}</span></div>
    <section className="settings-section"><div className="section-label"><h2>基本信息</h2></div>
      <form className="form-stack settings-form" onSubmit={save}><Feedback error={error} success={success} />
        <div className="field"><label htmlFor="settings-workspace-name">工作区名称</label><input id="settings-workspace-name" name="name" defaultValue={workspace.name} required maxLength={100} disabled={!manage || busy} /></div>
        <div className="field"><label htmlFor="settings-description">描述</label><textarea id="settings-description" name="description" defaultValue={workspace.description ?? ''} rows={4} maxLength={500} disabled={!manage || busy} /></div>
        <dl className="detail-list"><div><dt>工作区类型</dt><dd>{kindLabels[workspace.kind]}</dd></div><div><dt>创建时间</dt><dd><DateText value={workspace.created_at} /></dd></div></dl>
        {manage ? <div><button className="button primary" type="submit" disabled={busy}><Save size={16} aria-hidden="true" />{busy ? '正在保存...' : '保存更改'}</button></div> : null}
      </form>
    </section>
    {workspace.role !== 'owner' ? <section className="settings-section leave-section"><div className="section-label"><h2>退出工作区</h2></div><div><button className="button danger-outline" onClick={() => {setLeaveError(null); setConfirm(true);}}><LogOut size={16} aria-hidden="true" />退出工作区</button></div></section> : null}
    <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="退出工作区？" description={`退出「${workspace.name}」后，你将失去该工作区的访问权限。重新加入需要新的邀请。`} confirmLabel="确认退出" busy={leaveBusy} error={leaveError} onConfirm={leave} />
  </>;
}
