'use client';

import {useEffect, useRef, useState} from 'react';
import {BookOpen, FlaskConical, LoaderCircle} from 'lucide-react';
import {devRoleDestination, type DevRole} from '@/lib/dev-role-navigation';
import './dev-role-tabs.css';

type Info = {
  workspaceId: string;
  roles: {key: DevRole; label: string; name: string}[];
  currentRole: DevRole | null;
};
const roleKeys: DevRole[] = ['owner', 'admin', 'member', 'viewer'];

export function DevRoleTabs({workspaceId, kind = 'client', entry = false}: {workspaceId?: string; kind?: 'client' | 'creator'; entry?: boolean}) {
  const endpoint = kind === 'creator' ? '/dev/creator-roles/session' : '/dev/roles/session';
  const [info, setInfo] = useState<Info | null>(null);
  const [pending, setPending] = useState<DevRole | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  useEffect(() => {
    setInfo(null);
    if (!workspaceId || process.env.NODE_ENV !== 'development' ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(window.location.hostname)) return;
    const controller = new AbortController();
    fetch(endpoint, {credentials: 'same-origin', cache: 'no-store', signal: controller.signal})
      .then(async response => response.ok ? response.json() : null)
      .then((data: Info | null) => {
        if (!controller.signal.aborted && data?.workspaceId === workspaceId &&
          Array.isArray(data.roles) && data.roles.length === 4 &&
          roleKeys.every((key, index) => data.roles[index]?.key === key)) setInfo(data);
      }).catch(() => {});
    return () => controller.abort();
  }, [workspaceId, endpoint]);

  async function switchRole(role: DevRole) {
    if (!info || sending.current || (role === info.currentRole && !entry)) return;
    if (role === info.currentRole && entry) {
      window.location.assign(`/app/${info.workspaceId}/${role === 'member' ? 'work' : 'overview'}`);
      return;
    }
    sending.current = true;
    setPending(role); setError(null);
    try {
      const response = await fetch(endpoint, {method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: {'Content-Type': 'application/json'}, body: JSON.stringify({role})});
      if (!response.ok) throw Error();
      const result: {destination: string} = await response.json();
      if (result.destination !== `/app/${info.workspaceId}/${role === 'member' ? 'work' : 'overview'}`) throw Error();
      const destination = devRoleDestination(info.workspaceId, role, window.location.pathname, window.location.search, kind);
      try {window.sessionStorage.removeItem('bcp.pending-invitation');} catch {}
      // A full navigation discards the previous account's React and Next caches.
      window.location.replace(destination);
    } catch {
      sending.current = false; setPending(null);
      setError('切换未完成，请检查本地服务与验收账号后重试。');
    }
  }

  if (!info || info.workspaceId !== workspaceId) return null;
  return <aside className="dev-role-toolbar" aria-label="本地角色调试" aria-busy={pending !== null}>
    <div className="dev-role-toolbar-row">
      <span className="dev-role-toolbar-label"><FlaskConical size={16} aria-hidden="true"/>本地调试</span>
      <div className="dev-role-tabs" role="group" aria-label="本地调试角色">
        {info.roles.map(item => <button key={item.key} type="button" aria-pressed={info.currentRole === item.key}
          disabled={pending !== null || (!entry && info.currentRole === item.key)} onClick={() => void switchRole(item.key)}
          aria-describedby="dev-role-switch-warning"
          title={`${item.name} · 切换真实账号并刷新，未保存编辑将丢失`}>
          {pending === item.key ? <LoaderCircle size={14} className="dev-role-spinner" aria-hidden="true"/> : null}
          {item.label}
        </button>)}
      </div>
      <span className="dev-role-toolbar-note">独立验收区 · 浏览器内共享身份</span>
      <a href="/dev/project" className="dev-role-project-link"><BookOpen size={14} aria-hidden="true"/>项目进度中心</a>
    </div>
    <span id="dev-role-switch-warning" className="dev-role-toolbar-warning">切换会刷新页面，未保存的编辑将丢失。</span>
    {pending ? <span className="dev-role-toolbar-message" role="status">正在切换账号并刷新…</span> : null}
    {error ? <span className="dev-role-toolbar-message dev-role-toolbar-error" role="alert">{error}</span> : null}
  </aside>;
}
