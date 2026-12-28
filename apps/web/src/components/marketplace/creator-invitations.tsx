'use client';

import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {useState} from 'react';
import {MessageSquare} from 'lucide-react';
import {useWorkspace} from '../shell';
import {useAll} from '../brand-workflow/shared';
import {ConfirmDialog,Feedback,Loading,LoadError} from '../ui';
import {useCooperationWrite} from '../cooperations/use-write';
import {invitationLabels} from './domain';
import type {CreatorInvitation} from './types';

type Direction='received'|'sent';
type Action='accept'|'decline'|'withdraw';

export function CreatorInvitations(){
  const {workspace}=useWorkspace();
  const base=`/workspaces/${workspace.id}/marketplace/creator-invitations`;
  const params=useSearchParams();
  const [direction,setDirection]=useState<Direction>(params.get('direction')==='sent'?'sent':'received');
  const rows=useAll<CreatorInvitation>(`${base}?direction=${direction}`);
  const write=useCooperationWrite();
  const manager=['owner','admin'].includes(workspace.role);
  const [confirm,setConfirm]=useState<{row:CreatorInvitation;action:Action}|null>(null);
  function begin(row:CreatorInvitation,action:Action){if(write.busy)return;write.setError(null);setConfirm({row,action});}
  const copy=confirm?{
    accept:{title:'接受协作邀请',description:`接受“${confirm.row.sender_name}”关于作品《${confirm.row.listing_title}》的协作邀请。接受后会开启双方站内会话；不会自动成立项目、占用档期或产生费用。`,label:'确认接受',danger:false},
    decline:{title:'拒绝协作邀请',description:`拒绝“${confirm.row.sender_name}”的协作邀请，记录保留，不开启站内会话。`,label:'确认拒绝',danger:true},
    withdraw:{title:'撤回协作邀请',description:`撤回发给“${confirm.row.target_name}”的协作邀请；对方将无法再接受，记录保留。`,label:'确认撤回',danger:true},
  }[confirm.action]:null;
  return <section className="market-section" aria-label="创作者协作邀请">
    <div className="market-page-heading"><h2>协作邀请</h2><p className="market-muted">创作者之间可以围绕公开作品互相发起协作邀请；接受后可打开站内会话继续沟通。</p></div>
    <div className="market-tabs" role="group" aria-label="协作邀请方向">
      <button type="button" aria-pressed={direction==='received'} onClick={()=>setDirection('received')}>收到的邀请</button>
      <button type="button" aria-pressed={direction==='sent'} onClick={()=>setDirection('sent')}>我发出的邀请</button>
    </div>
    <Feedback error={confirm?null:write.error}/>
    {rows.loading?<Loading label="正在读取协作邀请"/>:rows.error?<LoadError message={rows.error} retry={rows.reload}/>:!rows.data?.items.length?<div className="cat-empty"><MessageSquare size={28}/><h3>{direction==='received'?'暂无收到的协作邀请':'暂无发出的协作邀请'}</h3><p className="market-muted">{direction==='received'?'其他创作者向你发起协作邀请后会显示在这里。':'在市场发现优质作品，点进作品详情即可向对应创作者发起邀请。'}</p><Link href={`/app/${workspace.id}/marketplace`}>去市场发现</Link></div>:<div className="market-list">{rows.data.items.map(row=><article key={row.id}>
      <header><div><h3>{direction==='received'?row.sender_name:row.target_name}</h3><span className="market-muted">作品：<Link href={`/discover/${row.listing_id}`}>{row.listing_title}</Link> · 公开版本 V{row.listing_version}</span></div><span className={`market-status${row.status==='pending'?' warning':''}`}>{invitationLabels[row.status]}</span></header>
      <p>{row.message}</p>
      <div className="market-row-actions">
        {manager&&row.status==='accepted'&&row.conversation_id&&<Link className="cat-button primary" href={`/app/${workspace.id}/messages?conversation=${row.conversation_id}`}><MessageSquare size={15}/>打开站内会话</Link>}
        {manager&&row.status==='pending'&&direction==='received'&&<><button className="cat-button primary" aria-label={`接受邀请 ${row.sender_name}`} disabled={write.busy} onClick={()=>begin(row,'accept')}>接受</button><button className="cat-button" aria-label={`拒绝邀请 ${row.sender_name}`} disabled={write.busy} onClick={()=>begin(row,'decline')}>拒绝</button></>}
        {manager&&row.status==='pending'&&direction==='sent'&&<button className="cat-button" aria-label={`撤回邀请 ${row.target_name}`} disabled={write.busy} onClick={()=>begin(row,'withdraw')}>撤回</button>}
        {!manager&&(row.status==='pending'||row.status==='accepted')&&<span className="market-muted">{row.status==='accepted'?'只有团队所有者或管理员可以打开协作会话。':'只有团队所有者或管理员可以处理协作邀请。'}</span>}
      </div>
    </article>)}</div>}
    <ConfirmDialog open={!!confirm} onOpenChange={open=>{if(!open)setConfirm(null);}} title={copy?.title??''} description={copy?.description??''} confirmLabel={copy?.label??'确认'} busy={write.busy} error={write.error} danger={copy?.danger} confirmDisabled={write.busy} onConfirm={()=>{if(!confirm)return;const target=confirm;void write.write<CreatorInvitation>(`${base}/${target.row.id}/${target.action}`,{version:target.row.version},()=>{setConfirm(null);rows.reload();});}}/>
  </section>;
}
