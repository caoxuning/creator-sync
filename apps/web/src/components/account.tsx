'use client';

import { Save } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, errorMessage } from '@/lib/api';
import type { User } from '@/lib/types';
import { useSession } from './session';
import { Shell } from './shell';
import { DateText, Feedback } from './ui';

export function Account() {
  const {user, setUser} = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true); setError(null); setSuccess(null);
    try { setUser(await api<User>('/auth/me', {method:'PATCH', body:{name:String(data.get('name')).trim()}})); setSuccess('账户信息已保存。'); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }
  return <Shell><div className="page-heading"><div><span className="eyebrow">个人空间</span><h1>账户设置</h1></div><a className="text-link" href="/complaints">我的投诉</a></div>
    <section className="settings-section"><div className="section-label"><h2>基本信息</h2></div>
      <form onSubmit={save} className="form-stack settings-form"><Feedback error={error} success={success} />
        <div className="field"><label htmlFor="account-name">姓名</label><input id="account-name" name="name" required maxLength={80} defaultValue={user?.name} disabled={busy} /></div>
        <div className="field"><label htmlFor="account-email">邮箱</label><input id="account-email" type="email" value={user?.email ?? ''} readOnly aria-readonly="true" className="readonly" /></div>
        <div className="field"><span className="field-label">注册时间</span>{user ? <DateText value={user.created_at} /> : null}</div>
        <div><button className="button primary" type="submit" disabled={busy}><Save size={16} aria-hidden="true" />{busy ? '正在保存...' : '保存更改'}</button></div>
      </form>
    </section>
  </Shell>;
}
