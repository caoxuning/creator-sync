'use client';
import { useState } from 'react';
import { Building2, Palette, ShieldCheck } from 'lucide-react';
import './selector.css';
const choices=[{slot:'brand',label:'品牌所有者',Icon:Building2},{slot:'creatorA',label:'创作者 A 所有者',Icon:Palette},{slot:'creatorB',label:'创作者 B 所有者',Icon:Palette},{slot:'platform',label:'独立测试平台管理员',Icon:ShieldCheck}] as const;
export function CAccounts(){const[busy,setBusy]=useState<string|null>(null);const[error,setError]=useState('');
 async function choose(slot:string){if(busy)return;setBusy(slot);setError('');try{const res=await fetch('/dev/c-accounts/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({slot})});if(!res.ok)throw Error();const data=await res.json();window.location.assign(data.destination);}catch{setError('切换失败，请检查独立验收服务。');setBusy(null);}}
 return <main className="c-accounts"><h1>C 四方验收账户</h1><p>仅限隔离测试数据。同一浏览器共享登录身份，切换后其他标签页也会使用该账户。</p><div className="c-account-buttons">{choices.map(({slot,label,Icon})=><button key={slot} disabled={!!busy} onClick={()=>choose(slot)}><Icon size={18} aria-hidden="true"/><span>{busy===slot?'正在切换…':label}</span></button>)}</div>{error&&<p role="alert">{error}</p>}</main>;
}
