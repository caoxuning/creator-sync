'use client';

import { useRouter } from 'next/navigation';
import { LockKeyhole, LogOut, RotateCcw, Save, ShieldCheck } from 'lucide-react';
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
  const [name, setName] = useState(workspace.name);
  const [description, setDescription] = useState(workspace.description ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const leaveLifecycle = useRef<{active: boolean} | null>(null);
  const dirty = manage && (name.trim() !== workspace.name || description.trim() !== (workspace.description ?? ''));
  const glyph = workspace.name.trim().slice(0, 1) || '工';

  useEffect(() => {
    setName(workspace.name);
    setDescription(workspace.description ?? '');
  }, [workspace.id, workspace.name, workspace.description]);

  useEffect(() => {
    const lifecycle = {active:true};
    leaveLifecycle.current = lifecycle;
    setConfirm(false);
    setLeaveBusy(false);
    setLeaveError(null);
    return () => { lifecycle.active = false; };
  }, [workspace.id]);

  function edit(next: {name?: string; description?: string}) {
    if (next.name !== undefined) setName(next.name);
    if (next.description !== undefined) setDescription(next.description);
    if (success) setSuccess(null);
  }

  function reset() {
    if (busy) return;
    setName(workspace.name);
    setDescription(workspace.description ?? '');
    setError(null);
    setSuccess(null);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !manage) return;
    setBusy(true); setError(null); setSuccess(null);
    try {
      const updated = await api<Workspace>(`/workspaces/${workspace.id}`, {method:'PATCH', body:{name:name.trim(), description:description.trim()}});
      updateWorkspace(updated);
      setName(updated.name);
      setDescription(updated.description ?? '');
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

  return <div className="workspace-settings-page">
    <div className="page-heading">
      <div><span className="eyebrow">{workspace.name}</span><h1>工作区设置</h1><p className="page-lede">管理当前工作区的名称与描述，或退出不再参与的工作区。</p></div>
      <span className="badge neutral">{roleLabels[workspace.role]}</span>
    </div>
    <div className="ws-settings-layout">
      <div className="ws-settings-main">
        <section className="settings-section ws-card" aria-labelledby="ws-basic-title">
          <header className="ws-card-header"><h2 id="ws-basic-title">基本信息</h2><p>修改工作区名称与描述。保存后，新名称会显示在工作区列表、侧栏和成员页面中。</p></header>
          <form className="ws-settings-form" onSubmit={save}>
            <div className="ws-card-body">
              <Feedback error={error} success={success} />
              {!manage ? <p className="ws-readonly-note"><LockKeyhole size={16} aria-hidden="true" /><span>你当前是{roleLabels[workspace.role]}，只能查看工作区设置。只有所有者或管理员可以修改名称与描述。</span></p> : null}
              <div className="ws-form-grid">
                <div className="field">
                  <label htmlFor="settings-workspace-name">工作区名称</label>
                  <input id="settings-workspace-name" name="name" value={name} onChange={(event) => edit({name: event.target.value})} required autoComplete="organization" maxLength={100} disabled={!manage || busy} />
                  <p className="ws-field-help">显示在工作区列表、侧栏与切换菜单中。</p>
                </div>
                <div className="field">
                  <label htmlFor="settings-description">描述</label>
                  <textarea id="settings-description" name="description" value={description} onChange={(event) => edit({description: event.target.value})} rows={4} maxLength={500} disabled={!manage || busy} />
                  <p className="ws-field-help">选填，简要说明团队或品牌方向。</p>
                </div>
              </div>
            </div>
            {manage ? <footer className="ws-card-footer">
              <span className="ws-save-hint">{dirty ? '有未保存的修改。' : success ? '修改已保存。' : '修改后点击“保存更改”生效。'}</span>
              <div className="ws-card-actions">
                <button className="button secondary" type="button" disabled={busy || !dirty} onClick={reset}><RotateCcw size={16} aria-hidden="true" />撤销修改</button>
                <button className="button primary" type="submit" disabled={busy || !dirty}><Save size={16} aria-hidden="true" />{busy ? '正在保存...' : '保存更改'}</button>
              </div>
            </footer> : null}
          </form>
        </section>
      </div>
      <aside className="ws-settings-side">
        <section className="settings-section ws-card ws-info-card" aria-labelledby="ws-info-title">
          <header className="ws-card-header"><h2 id="ws-info-title">工作区信息</h2><p>当前工作区的身份与归属。</p></header>
          <div className="ws-card-body">
            <div className="ws-identity">
              <span className={`workspace-glyph ${workspace.kind === 'creator' ? 'creator' : 'client'}`} aria-hidden="true">{glyph}</span>
              <div><strong>{workspace.name}</strong><span>{kindLabels[workspace.kind]} · {roleLabels[workspace.role]}</span></div>
            </div>
            <dl className="ws-meta-list">
              <div><dt>工作区类型</dt><dd>{kindLabels[workspace.kind]}</dd></div>
              <div><dt>当前角色</dt><dd>{roleLabels[workspace.role]}</dd></div>
              <div><dt>创建时间</dt><dd><DateText value={workspace.created_at} /></dd></div>
            </dl>
          </div>
        </section>
        {workspace.role !== 'owner' ? <section className="settings-section ws-card ws-leave-card leave-section" aria-labelledby="ws-leave-title">
          <header className="ws-card-header"><h2 id="ws-leave-title">退出工作区</h2><p>退出后你将失去该工作区的访问权限，重新加入需要新的邀请。</p></header>
          <div className="ws-card-body"><button className="button danger-outline" type="button" onClick={() => {setLeaveError(null); setConfirm(true);}}><LogOut size={16} aria-hidden="true" />退出工作区</button></div>
        </section> : <p className="ws-owner-note"><ShieldCheck size={18} aria-hidden="true" /><span>你是该工作区的所有者，不能退出工作区。如需调整成员，可以在“成员与邀请”中管理。</span></p>}
      </aside>
    </div>
    <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="退出工作区？" description={`退出「${workspace.name}」后，你将失去该工作区的访问权限。重新加入需要新的邀请。`} confirmLabel="确认退出" busy={leaveBusy} error={leaveError} onConfirm={leave} />
  </div>;
}
