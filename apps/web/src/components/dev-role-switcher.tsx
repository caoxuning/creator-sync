'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, LogIn, ShieldCheck } from 'lucide-react';
import { ConfirmDialog, LoadError, Loading } from './ui';

type Role = 'owner' | 'admin' | 'member' | 'viewer';
type Info = {
  workspaceId: string;
  roles: {key: Role; label: string; name: string}[];
  currentRole: Role | null; currentName: string | null;
};
const endpoint = '/dev/roles/session';
export function DevRoleSwitcher() {
  const [info,setInfo] = useState<Info | null>(null);
  const [loadError,setLoadError] = useState<string | null>(null);
  const [attempt,setAttempt] = useState(0);
  const [role,setRole] = useState<Role | null>(null);
  const [confirm,setConfirm] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState<string | null>(null);
  const sending = useRef(false);
  useEffect(()=>{
    const controller = new AbortController();
    setLoadError(null);
    fetch(endpoint,{credentials:'same-origin',cache:'no-store',signal:controller.signal}).then(async res=>{
      if (!res.ok) throw Error();
      const data:Info=await res.json();
      if (!controller.signal.aborted) {setInfo(data);setRole(null);}
    }).catch(()=>{if (!controller.signal.aborted) setLoadError('本地验收入口暂不可用，请确认私有初始化已完成后重试。');});
    return ()=>controller.abort();
  },[attempt]);
  const selected = info?.roles.find(item=>item.key===role);
  async function switchRole() {
    if (!selected || sending.current) return;
    sending.current=true;setBusy(true);setError(null);
    try {
      const res=await fetch(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({role:selected.key})});
      if (!res.ok) throw Error();
      const data:{destination:string}=await res.json();
      const suffix=selected.key==='member' ? 'work' : 'overview';
      if (data.destination!==`/app/${info!.workspaceId}/${suffix}`) throw Error();
      // Discard account-scoped invitation state; a document navigation drops React/Next memory caches.
      try {window.sessionStorage.removeItem('bcp.pending-invitation');} catch {}
      window.location.replace(data.destination);
    } catch {
      setError('切换未完成。请确认本地 API 可用且四个验收账号及权限未被更改，再重试。');
      sending.current=false;setBusy(false);
    }
  }
  return <main className="dev-role-page">
    <header className="dev-role-header">
      <div><span className="eyebrow">本地开发 · 独立验收工作区</span><h1><ShieldCheck size={25} aria-hidden="true" />四角色验收</h1></div>
      <Link href="/workspaces" className="text-link"><ArrowLeft size={16} aria-hidden="true" />返回工作区</Link>
    </header>
    {loadError ? <LoadError message={loadError} retry={()=>setAttempt(value=>value+1)} /> : !info ? <Loading label="正在核验本地验收配置" /> : <>
      <section className="dev-role-current" aria-label="当前验收身份">
        <h2>当前登录账号</h2>
        <p data-testid="dev-role-current">{info.currentName ? `${info.currentName} · ${info.roles.find(item=>item.key===info.currentRole)?.label}` : '当前未使用已核验的验收账号'}</p>
        <p className="muted dev-role-workspace">验收工作区：{info.workspaceId}</p>
      </section>
      <form onSubmit={event=>{event.preventDefault();if(selected){setError(null);setConfirm(true);}}}>
        <fieldset className="dev-role-options" disabled={busy}><legend>选择真实验收账号</legend>
          {info.roles.map(item=><label key={item.key} className="dev-role-option">
            <input type="radio" name="dev-role" value={item.key} checked={role===item.key} onChange={()=>setRole(item.key)} />
            <span><strong>{item.label}</strong><span className="muted dev-role-name">{item.name}</span></span>
            {info.currentRole===item.key ? <span className="dev-role-badge">当前</span> : null}
          </label>)}
        </fieldset>
        <p className="notice dev-role-warning">切换会覆盖当前浏览器的登录身份，并丢失未提交的编辑。同一浏览器的标签页共享登录身份，其他标签页请刷新后再操作。恢复原账号需通过正常密码登录。</p>
        <div className="dev-role-actions"><button className="button primary" type="submit" disabled={!selected || busy}><LogIn size={17} aria-hidden="true" />切换到所选账号</button></div>
      </form>
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title={`切换到${selected?.label ?? '验收账号'}？`}
        description={`将使用真实账号“${selected?.name ?? ''}”覆盖当前浏览器登录身份，并完整刷新到该角色首页。未提交的编辑会丢失，其他标签页共享新身份，请刷新后再操作。恢复原账号需通过正常密码登录。`}
        confirmLabel="确认切换并刷新" busy={busy} error={error} onConfirm={switchRole} />
    </>}
  </main>;
}
