'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Activity, FileCheck2, Flag, LogOut, ShieldCheck, UserRound, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { useSession } from './session';

export type PlatformKey = 'users' | 'content' | 'complaints' | 'operations';

export const platformItems: { key: PlatformKey; label: string; href: string; Icon: typeof Users }[] = [
  { key: 'users', label: '用户管理', href: '/platform/users', Icon: Users },
  { key: 'content', label: '公开内容', href: '/platform/content', Icon: FileCheck2 },
  { key: 'complaints', label: '投诉受理', href: '/platform/complaints', Icon: Flag },
  { key: 'operations', label: '运行与用量', href: '/platform/operations', Icon: Activity },
];

/** 平台管理页面的二级导航（与壳层侧栏/顶栏同一节奏）。
 *  keep `nav[aria-label="平台导航"]`、6 个入口与「退出登录」按钮；
 *  locked / onLogout 由页面状态注入，保证未提交办理原因与未知请求仍受保护。 */
export function PlatformNav({ current, locked = false, onLogout }: { current: PlatformKey; locked?: boolean; onLogout?: () => void }) {
  const { setUser } = useSession();
  const [leaving, setLeaving] = useState(false);
  async function fallbackLogout() {
    if (leaving) return;
    setLeaving(true);
    try {
      await api('/auth/logout', { method: 'POST' });
      setUser(null);
      window.location.assign('/login');
    } catch {
      setLeaving(false);
    }
  }
  return (
    <nav className="platform-nav" aria-label="平台导航">
      {platformItems.map(({ key, label, href, Icon }) => key === current ? (
        <span key={key} className="platform-tab current" aria-current="page"><Icon size={17} aria-hidden="true" />{label}</span>
      ) : (
        <Link key={key} href={href} className="platform-tab"><Icon size={17} aria-hidden="true" />{label}</Link>
      ))}
      <Link href="/account" className="platform-tab"><UserRound size={17} aria-hidden="true" />账户</Link>
      <button type="button" className="platform-logout" disabled={locked || leaving} onClick={() => { if (onLogout) onLogout(); else void fallbackLogout(); }}>
        <LogOut size={17} aria-hidden="true" />{leaving ? '正在退出' : '退出登录'}
      </button>
    </nav>
  );
}

export function PlatformHeading({ current, title, meta, locked = false, onLogout }: {
  current: PlatformKey; title: string; meta?: ReactNode; locked?: boolean; onLogout?: () => void;
}) {
  return (
    <header className="page-heading platform-heading">
      <div>
        <span className="eyebrow platform-eyebrow"><ShieldCheck size={16} aria-hidden="true" />平台管理</span>
        <h1>{title}</h1>
        {meta ? <div className="platform-meta">{meta}</div> : null}
      </div>
      <PlatformNav current={current} locked={locked} onLogout={onLogout} />
    </header>
  );
}
