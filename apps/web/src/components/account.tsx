'use client';

import { Flag, RotateCcw, Save, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage } from '@/lib/api';
import type { User } from '@/lib/types';
import { useSession } from './session';
import { DateText, Feedback } from './ui';

export function Account() {
  const {user, setUser} = useSession();
  const [name, setName] = useState(user?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const dirty = Boolean(user) && name.trim() !== user?.name;
  const glyph = (user?.name ?? '').trim().slice(0, 1).toUpperCase() || '我';

  useEffect(() => {
    setName(user?.name ?? '');
  }, [user?.id, user?.name]);

  function edit(next: string) {
    setName(next);
    if (success) setSuccess(null);
  }

  function reset() {
    if (busy || !user) return;
    setName(user.name);
    setError(null);
    setSuccess(null);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    // 提交时读取表单当前值，确保原生输入约束与直接改值场景都以实际提交内容为准。
    const data = new FormData(event.currentTarget);
    setBusy(true); setError(null); setSuccess(null);
    try {
      const updated = await api<User>('/auth/me', {method:'PATCH', body:{name:String(data.get('name')).trim()}});
      setUser(updated);
      setName(updated.name);
      setSuccess('账户信息已保存。');
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }

  return <div className="workspace-settings-page account-settings-page">
    <div className="page-heading">
      <div><span className="eyebrow">个人空间</span><h1>账户设置</h1><p className="page-lede">管理你的个人资料与登录邮箱，查看账户创建时间。</p></div>
      <a className="button secondary account-report-link" href="/complaints"><Flag size={16} aria-hidden="true" />我的投诉</a>
    </div>
    <div className="ws-settings-layout">
      <div className="ws-settings-main">
        <section className="settings-section ws-card" aria-labelledby="account-basic-title">
          <header className="ws-card-header"><h2 id="account-basic-title">基本信息</h2><p>修改姓名，或查看当前登录邮箱。姓名会显示在你所在工作区的成员列表与操作记录中。</p></header>
          <form onSubmit={save} className="ws-settings-form">
            <div className="ws-card-body">
              <Feedback error={error} success={success} />
              <div className="ws-form-grid">
                <div className="field">
                  <label htmlFor="account-name">姓名</label>
                  <input id="account-name" name="name" autoComplete="name" required maxLength={80} value={name} onChange={(event) => edit(event.target.value)} disabled={busy} aria-describedby="account-name-help" />
                  <p className="ws-field-help" id="account-name-help">显示在工作区成员列表与操作记录中，最多 80 个字符。</p>
                </div>
                <div className="field">
                  <label htmlFor="account-email">邮箱</label>
                  <input id="account-email" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={user?.email ?? ''} readOnly aria-readonly="true" className="readonly" aria-describedby="account-email-help" />
                  <p className="ws-field-help" id="account-email-help">登录邮箱用于登录账号，当前不可在这里修改。</p>
                </div>
              </div>
            </div>
            <footer className="ws-card-footer">
              <span className="ws-save-hint">{dirty ? '有未保存的修改。' : success ? '修改已保存。' : '修改后点击“保存更改”生效。'}</span>
              <div className="ws-card-actions">
                <button className="button secondary" type="button" disabled={busy || !dirty} onClick={reset}><RotateCcw size={16} aria-hidden="true" />撤销修改</button>
                <button className="button primary" type="submit" disabled={busy}><Save size={16} aria-hidden="true" />{busy ? '正在保存...' : '保存更改'}</button>
              </div>
            </footer>
          </form>
        </section>
      </div>
      <aside className="ws-settings-side">
        <section className="settings-section ws-card ws-info-card" aria-labelledby="account-overview-title">
          <header className="ws-card-header"><h2 id="account-overview-title">账户概览</h2><p>当前登录账号的基本信息。</p></header>
          <div className="ws-card-body">
            <div className="ws-identity">
              <span className="avatar account-avatar" aria-hidden="true">{glyph}</span>
              <div><strong>{user?.name ?? '—'}</strong><span>个人账户</span></div>
            </div>
            <dl className="ws-meta-list">
              <div><dt>登录邮箱</dt><dd>{user?.email ?? '—'}</dd></div>
              <div><dt>注册时间</dt><dd>{user ? <DateText value={user.created_at} /> : '—'}</dd></div>
            </dl>
          </div>
        </section>
        <p className="ws-owner-note"><ShieldCheck size={18} aria-hidden="true" /><span>账户资料仅本人可修改。修改姓名后，你所在工作区的成员列表和操作记录会显示新名字。</span></p>
      </aside>
    </div>
  </div>;
}
