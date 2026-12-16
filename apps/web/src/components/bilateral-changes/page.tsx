'use client';

import Link from 'next/link';
import {useRouter,useSearchParams} from 'next/navigation';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,Check,ChevronLeft,ChevronRight,FileDiff,Plus,RefreshCw,Send,Trash2,Undo2,X} from 'lucide-react';
import {useWorkspace} from '../shell';
import {useSession} from '../session';
import {ConfirmDialog,DateText,Feedback,IconAction,LoadError,Loading} from '../ui';
import {useResource} from '@/lib/use-resource';
import {money} from '@/lib/brand-workflow';
import {contentLabels,contentUnits} from '@/lib/planning-domain';
import {productionNavigationTarget} from '@/lib/production-navigation';
import {changeDraftKey,readChangeDraft,writeChangeDraft} from '@/lib/change-draft-cache';
import {useCooperationWrite} from '../cooperations/use-write';
import type {Cooperation} from '../cooperations/types';
import {changePayload,changePermissions,changeStatusLabel} from './domain';
import type {BilateralChange,ChangeForm,ChangePage} from './types';
import './changes.css';

type Proposal={form:ChangeForm;version:number};
type Command={action:'create'|'confirm'|'reject'|'withdraw';id?:string;body:Record<string,unknown>;title:string;description:string;label:string};

export function BilateralChangesPage({id}:{id:string}) {
  const {workspace}=useWorkspace();
  return <Changes key={`${workspace.id}:${workspace.role}:${id}`} id={id}/>;
}

function Changes({id}:{id:string}) {
  const {workspace}=useWorkspace();
  const {user}=useSession();
  const router=useRouter();
  const params=useSearchParams();
  const rawOffset=Number(params.get('offset'));
  const offset=Number.isSafeInteger(rawOffset)&&rawOffset>0&&rawOffset%24===0?rawOffset:0;
  const root=`/app/${workspace.id}/cooperations/${encodeURIComponent(id)}`;
  const base=`/workspaces/${workspace.id}/cooperations/${encodeURIComponent(id)}`;
  const cooperation=useResource<Cooperation>(base);
  const resource=useResource<ChangePage>(`${base}/changes?limit=24&offset=${offset}`);
  const writer=useCooperationWrite();
  const [proposal,setProposal]=useState<Proposal|null>(null);
  const [command,setCommand]=useState<Command|null>(null);
  const [rejecting,setRejecting]=useState<string|null>(null);
  const [rejectNotes,setRejectNotes]=useState<Record<string,string>>({});
  const [notice,setNotice]=useState<string|null>(null);
  const [leaving,setLeaving]=useState<string|null>(null);
  const leaveAction=useRef<(()=>void)|null>(null);
  const [discarding,setDiscarding]=useState(false);
  const [cacheLoaded,setCacheLoaded]=useState<string|null>(null);
  const [cacheWarning,setCacheWarning]=useState(false);
  const cacheKey=user?.id?changeDraftKey(user.id,workspace.id,id):null;
  const value=resource.data,coop=cooperation.data;
  const dirty=proposal!==null||Object.values(rejectNotes).some(Boolean);
  useEffect(()=>{
    if(!cacheKey)return;
    try{const cached=readChangeDraft(window.sessionStorage,cacheKey);if(cached){setProposal(cached.proposal);setRejectNotes(cached.rejectNotes);}}catch{}
    setCacheLoaded(cacheKey);
  },[cacheKey]);
  useEffect(()=>{
    if(cacheKey&&cacheLoaded===cacheKey) {
      try{setCacheWarning(!writeChangeDraft(window.sessionStorage,cacheKey,{proposal,rejectNotes}));}catch{setCacheWarning(true);}
    }
  },[cacheKey,cacheLoaded,proposal,rejectNotes]);
  useEffect(()=>{
    if(!dirty)return;
    const unload=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
    const click=(event:MouseEvent)=>{
      if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      const anchor=event.target instanceof Element?event.target.closest('a'):null;
      if(!anchor||anchor.hasAttribute('download'))return;
      const target=productionNavigationTarget(window.location.href,anchor.href,anchor.target);
      if(!target)return;
      event.preventDefault();event.stopImmediatePropagation();leaveAction.current=null;setLeaving(target);
    };
    const navigate=(event:Event)=>{
      const next=event as CustomEvent<{href:string;proceed:()=>void}>;
      if(!productionNavigationTarget(window.location.href,next.detail.href))return;
      event.preventDefault();leaveAction.current=next.detail.proceed;setLeaving(next.detail.href);
    };
    window.addEventListener('beforeunload',unload);document.addEventListener('click',click,true);window.addEventListener('bcp:before-navigation',navigate);
    return()=>{window.removeEventListener('beforeunload',unload);document.removeEventListener('click',click,true);window.removeEventListener('bcp:before-navigation',navigate);};
  },[dirty]);
  useEffect(()=>{
    if(value&&offset>0&&offset>=value.total&&!proposal)router.replace(`${root}/changes?offset=${Math.max(0,Math.ceil(value.total/24)-1)*24}`,{scroll:false});
  },[value,offset,proposal,root,router]);
  function refresh(){writer.setError(null);setNotice(null);resource.reload();cooperation.reload();}
  function prepare(next:Command){writer.setError(null);setNotice(null);setCommand(next);}
  function execute() {
    if(!command||!value||!coop||writer.busy)return;
    const row=value.items.find(item=>item.id===command.id);
    const permissions=changePermissions(workspace.role,user?.id??'',workspace.id,coop,value.locked,row);
    if(command.action==='create'?!permissions.propose:!permissions[command.action]){writer.setError('当前身份或状态不可执行此操作，请关闭后刷新。');return;}
    const path=command.action==='create'?`${base}/changes`:`${base}/changes/${command.id}/${command.action}`;
    void writer.write<BilateralChange>(path,command.body,()=>{
      if(command.action==='create')setProposal(null);
      setCommand(null);setRejecting(null);
      if(command.id)setRejectNotes(current=>{const next={...current};delete next[command.id!];return next;});
      setNotice(command.action==='create'?'变更提议已登记，等待双方分别确认。':'变更记录已更新。');
      resource.reload();
    });
  }
  const ready=!!value&&!!coop&&!resource.error&&!cooperation.error&&!resource.loading&&!cooperation.loading;
  const permissions=ready?changePermissions(workspace.role,user?.id??'',workspace.id,coop!,value!.locked):null;
  const projectHref=value?`/app/${workspace.id}/projects/${value.project_id}`:root;
  return <section className="change-page">
    <Link className="change-back" href={projectHref}><ArrowLeft size={16}/>返回合作项目</Link>
    <header className="change-heading"><div><span className="change-eyebrow">{coop?`${coop.brand_name} / ${coop.creator_name}`:'内容合作'}</span><h1>合作变更</h1>{coop&&<p>{coop.title}</p>}</div><div className="change-actions"><IconAction label="刷新变更记录" disabled={writer.busy||!!command} onClick={refresh}><RefreshCw size={18}/></IconAction>{permissions?.propose&&!proposal&&<button className="button primary" onClick={()=>{writer.setError(null);setProposal({version:value!.terms_version,form:{title:'',reason:'',scope:value!.current_scope,delta:'0',due:'',deliveries:[]}});}}><Plus size={16}/>提出变更</button>}</div></header>
    <Feedback error={!command?writer.error:null} success={notice}/>
    {dirty&&cacheWarning&&<Feedback error="本地临时保留不可用，离开前请提交或复制当前填写内容。"/>}
    {!proposal&&Object.values(rejectNotes).some(Boolean)&&<button className="text-link" disabled={writer.busy} onClick={()=>setDiscarding(true)}>清除未提交意见</button>}
    {(resource.error||cooperation.error)&&<LoadError message={resource.error??cooperation.error??'合作暂不可用。'} retry={refresh}/>}
    {(resource.loading||cooperation.loading)&&<Loading label="正在加载当前约定与变更"/>}
    {ready&&<>
      <section className="change-current" aria-labelledby="current-terms-title"><header><h2 id="current-terms-title">当前有效约定</h2><span className="change-meta">版本 {value!.terms_version}{value!.locked?' · 已锁定':''}</span></header><div className="change-current-facts"><div><span>约定金额</span><strong>{money(value!.current_amount_minor)}</strong></div><div><span>交付日期</span><strong>{value!.current_due_date}</strong></div><p>{value!.current_scope}</p></div></section>
      {value!.locked&&<p className="notice">项目已归档或创作者已收尾，当前仅可查看变更历史。</p>}
    </>}
    {proposal&&<ProposalEditor proposal={proposal} disabled={!ready||!permissions?.propose||writer.busy} stale={!!value&&proposal.version!==value.terms_version} onChange={form=>setProposal({...proposal,form})} onCancel={()=>setDiscarding(true)} onSubmit={()=>{
      try {
        const body=changePayload(proposal.form,proposal.version);
        prepare({action:'create',body,title:'提出合作变更',description:`「${body.title}」：提交后仍须品牌方与创作者方分别确认。未生效前继续执行原约定，费用调整 ${money(body.delta_amount_minor)}，新增 ${body.deliverables.length} 项交付。`,label:'确认提出变更'});
      }catch(error){writer.setError(error instanceof Error?error.message:'请核对变更内容。');}
    }}/>}
    {ready&&<section className="change-history" aria-labelledby="change-history-title"><header className="change-section-heading"><h2 id="change-history-title">变更记录</h2><span className="change-meta">共 {value!.total} 条</span></header>
      {!value!.items.length?<div className="change-empty"><FileDiff size={26}/><p>暂无合作变更</p></div>:value!.items.map(row=>{
        const p=changePermissions(workspace.role,user?.id??'',workspace.id,coop!,value!.locked,row);
        return <article className="change-record" key={row.id} aria-labelledby={`change-${row.id}`}>
          <header className="change-record-heading"><div><span className="change-meta">{row.proposed_workspace_id===coop!.brand_workspace_id?'品牌方':'创作者方'}提出 · {row.proposed_by_name} · <DateText value={row.created_at}/></span><h3 id={`change-${row.id}`}>{row.title}</h3></div><span className={`change-status change-status-${row.status}`}>{changeStatusLabel(row)}</span></header>
          <p className="change-reason">{row.reason}</p>
          <div className="change-diff" role="group" aria-label={`${row.title} 约定差异`}>
            <div className="change-diff-head" aria-hidden="true"><span>变更内容</span><span>提议时原约定 · 版本 {row.base_terms_version}</span><span>提议后</span></div>
            <Diff label="合作金额" before={money(row.base_amount_minor)} after={`${money(row.base_amount_minor+row.delta_amount_minor)}（${row.delta_amount_minor>0?'+':''}${money(row.delta_amount_minor)}）`}/>
            <Diff label="交付日期" before={row.base_due_date} after={row.new_due_date??row.base_due_date}/>
            <Diff label="完整范围" before={row.base_scope} after={row.scope}/>
            {row.deliverables.length>0&&<Diff label="新增交付" before="无本次增项" after={row.deliverables.map(item=>`${item.title} · ${item.required_quantity} ${contentUnits[item.content_type]}`).join('\n')}/>}
          </div>
          <div className="change-confirmations"><Confirmation label="品牌方" name={row.brand_confirmed_by_name} at={row.brand_confirmed_at} pending={row.status==='pending'}/><Confirmation label="创作者方" name={row.creator_confirmed_by_name} at={row.creator_confirmed_at} pending={row.status==='pending'}/></div>
          {row.outdated&&row.status==='pending'&&<p className="notice">当前有效约定已变化，此提议不能继续确认。请撤回或拒绝，再按最新约定提出。</p>}
          {row.decision_comment&&<p className="change-decision">拒绝原因：{row.decision_comment}</p>}
          {(p.confirm||p.reject||p.withdraw)&&<div className="change-actions change-record-actions">
            {p.confirm&&<button className="button primary" disabled={writer.busy||!!proposal} onClick={()=>prepare({action:'confirm',id:row.id,body:{version:row.version},title:'确认本方同意变更',description:`「${row.title}」：代表${workspace.kind==='client'?'品牌方':'创作者方'}确认版本 ${row.version}。双方均确认后更新约定；已验收成果和原立项快照不变。`,label:'确认本方同意'})}><Check size={16}/>确认本方同意</button>}
            {p.reject&&<button className="button secondary" disabled={writer.busy||!!proposal} onClick={()=>{writer.setError(null);setRejecting(row.id);}}><X size={16}/>拒绝变更</button>}
            {p.withdraw&&<button className="button secondary" disabled={writer.busy||!!proposal} onClick={()=>prepare({action:'withdraw',id:row.id,body:{version:row.version},title:'撤回变更提议',description:`撤回「${row.title}」，此提议不再等待确认，原约定不受影响。`,label:'确认撤回提议'})}><Undo2 size={16}/>撤回提议</button>}
          </div>}
          {rejecting===row.id&&p.reject&&<form className="change-reject-form" onSubmit={event=>{event.preventDefault();const comment=(rejectNotes[row.id]??'').trim();if(comment)prepare({action:'reject',id:row.id,body:{version:row.version,comment},title:'拒绝合作变更',description:`拒绝「${row.title}」，原约定不变。原因：${comment}`,label:'确认拒绝变更'});}}><div className="field"><label htmlFor={`reject-${row.id}`}>拒绝原因</label><textarea id={`reject-${row.id}`} required maxLength={4000} value={rejectNotes[row.id]??''} disabled={writer.busy} onChange={event=>setRejectNotes(current=>({...current,[row.id]:event.target.value}))}/></div><div className="change-actions"><button className="button secondary" type="button" disabled={writer.busy} onClick={()=>setRejecting(null)}>收起填写</button><button className="button danger-outline" disabled={writer.busy||!(rejectNotes[row.id]??'').trim()} type="submit">提交拒绝</button></div></form>}
        </article>;
      })}
      {value!.total>24&&<nav className="change-pagination" aria-label="变更分页"><span>{offset+1}–{Math.min(offset+24,value!.total)} / {value!.total}</span><div className="change-actions"><IconAction label="上一页变更" disabled={offset===0||!!proposal||writer.busy} onClick={()=>router.push(`${root}/changes?offset=${offset-24}`,{scroll:false})}><ChevronLeft size={18}/></IconAction><IconAction label="下一页变更" disabled={offset+24>=value!.total||!!proposal||writer.busy} onClick={()=>router.push(`${root}/changes?offset=${offset+24}`,{scroll:false})}><ChevronRight size={18}/></IconAction></div></nav>}
    </section>}
    <ConfirmDialog open={!!command} title={command?.title??''} description={command?.description??''} confirmLabel={command?.label??'确认'} busy={writer.busy} error={writer.error} onOpenChange={open=>{if(!open){setCommand(null);writer.setError(null);}}} onConfirm={execute}/>
    <ConfirmDialog open={discarding} title="放弃未提交的变更" description="当前提议与拒绝原因尚未提交，放弃后不会保存。现有约定和变更记录不受影响。" confirmLabel="放弃填写" busy={writer.busy} onOpenChange={setDiscarding} onConfirm={()=>{setProposal(null);setRejectNotes({});setDiscarding(false);}}/>
    <ConfirmDialog open={!!leaving} title="离开未提交的变更" description="离开将丢弃当前提议和未提交的拒绝原因。已登记的变更和当前约定不受影响。" confirmLabel="放弃填写并离开" busy={writer.busy} onOpenChange={open=>{if(!open){setLeaving(null);leaveAction.current=null;}}} onConfirm={()=>{if(leaving){if(cacheKey){try{writeChangeDraft(window.sessionStorage,cacheKey,null);}catch{}}setProposal(null);setRejectNotes({});const proceed=leaveAction.current;leaveAction.current=null;if(proceed)proceed();else router.push(leaving);setLeaving(null);}}}/>
  </section>;
}

function Diff({label,before,after}:{label:string;before:string;after:string}) {
  return <div className="change-diff-row"><strong>{label}</strong><div><span className="sr-only">原约定：</span><span className="change-mobile-label" aria-hidden="true">原约定</span>{before}</div><div><span className="sr-only">提议后：</span><span className="change-mobile-label" aria-hidden="true">提议后</span>{after}</div></div>;
}
function Confirmation({label,name,at,pending}:{label:string;name:string|null;at:string|null;pending:boolean}) {
  return <div className={at?'change-confirmed':'change-unconfirmed'}>{at?<Check size={16}/>:<span className="change-dot"/>}<div><strong>{label}{at?'已确认':pending?'待确认':'未确认'}</strong>{at&&<small>{name} · <DateText value={at}/></small>}</div></div>;
}
function ProposalEditor({proposal,disabled,stale,onChange,onCancel,onSubmit}:{proposal:Proposal;disabled:boolean;stale:boolean;onChange:(form:ChangeForm)=>void;onCancel:()=>void;onSubmit:()=>void}) {
  const f=proposal.form;
  const update=(key:keyof ChangeForm,value:ChangeForm[keyof ChangeForm])=>onChange({...f,[key]:value});
  return <form className="change-editor" onSubmit={event=>{event.preventDefault();if(!disabled&&!stale)onSubmit();}} aria-labelledby="change-editor-title"><header className="change-section-heading"><h2 id="change-editor-title">新变更提议</h2><span className="change-meta">基于约定版本 {proposal.version}</span></header>{stale&&<p className="notice">原约定已有更新。当前输入已保留，请复制所需内容后放弃填写，再依据最新约定提出。</p>}<fieldset disabled={disabled}>
    <div className="field"><label htmlFor="change-title">变更标题</label><input id="change-title" required maxLength={120} value={f.title} onChange={event=>update('title',event.target.value)}/></div>
    <div className="change-editor-grid"><div className="field"><label htmlFor="change-delta">费用差额（元）</label><input id="change-delta" required inputMode="decimal" maxLength={12} value={f.delta} onChange={event=>update('delta',event.target.value)}/></div><div className="field"><label htmlFor="change-due">变更后交付日</label><input id="change-due" type="date" value={f.due} onChange={event=>update('due',event.target.value)}/><small>留空保持原交期</small></div></div>
    <div className="field"><label htmlFor="change-reason">变更原因</label><textarea id="change-reason" required maxLength={4000} value={f.reason} onChange={event=>update('reason',event.target.value)}/></div>
    <div className="field"><label htmlFor="change-scope">变更后完整范围</label><textarea id="change-scope" required maxLength={4000} value={f.scope} onChange={event=>update('scope',event.target.value)}/></div>
    <section className="change-additions"><header className="change-section-heading"><h3>新增交付项</h3><button type="button" className="button secondary" disabled={f.deliveries.length>=50} onClick={()=>update('deliveries',[...f.deliveries,{title:'',content_type:'image',quantity:'1'}])}><Plus size={16}/>添加交付项</button></header>{f.deliveries.map((item,index)=><div className="change-addition-row" key={index}>
      <div className="field"><label htmlFor={`addition-title-${index}`}>新增项{index+1}名称</label><input id={`addition-title-${index}`} required maxLength={120} value={item.title} onChange={event=>update('deliveries',f.deliveries.map((row,i)=>i===index?{...row,title:event.target.value}:row))}/></div>
      <div className="field"><label htmlFor={`addition-type-${index}`}>新增项{index+1}类型</label><select id={`addition-type-${index}`} value={item.content_type} onChange={event=>update('deliveries',f.deliveries.map((row,i)=>i===index?{...row,content_type:event.target.value as typeof row.content_type}:row))}>{Object.entries(contentLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>
      <div className="field"><label htmlFor={`addition-quantity-${index}`}>新增项{index+1}数量</label><input id={`addition-quantity-${index}`} type="number" min={1} max={999} step={1} required value={item.quantity} onChange={event=>update('deliveries',f.deliveries.map((row,i)=>i===index?{...row,quantity:event.target.value}:row))}/></div>
      <IconAction label={`移除新增项${index+1}`} disabled={disabled} onClick={()=>update('deliveries',f.deliveries.filter((_,i)=>i!==index))}><Trash2 size={17}/></IconAction>
    </div>)}</section>
  </fieldset><div className="change-actions change-editor-footer"><button type="button" className="button secondary" disabled={disabled} onClick={onCancel}>放弃填写</button><button className="button primary" type="submit" disabled={disabled||stale}><Send size={16}/>提交变更提议</button></div></form>;
}
