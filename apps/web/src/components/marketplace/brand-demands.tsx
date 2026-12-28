'use client';

import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useId,useState} from 'react';
import {ArrowLeft,ArrowUpRight,Pencil,Plus} from 'lucide-react';
import {useWorkspace} from '../shell';
import {ConfirmDialog,Feedback,Loading,LoadError,Modal} from '../ui';
import {useCooperationWrite} from '../cooperations/use-write';
import {useAll} from '../brand-workflow/shared';
import {useResource} from '@/lib/use-resource';
import {CandidateFilters,useCandidateFilters,quoteAvailability} from '../cooperations/candidate-filters';
import type {Cooperation} from '../cooperations/types';
import {ApiError} from '@/lib/api';
import {money,type Brief} from '@/lib/brand-workflow';
import {contentLabels,contentUnits} from '@/lib/planning-domain';
import {applicationLabels} from './domain';
import {listingDisplay} from './intent';
import type {Application,Listing,MarketPayload} from './types';

export function BrandDemands() {
  const {workspace}=useWorkspace();const base=`/workspaces/${workspace.id}`;
  const rows=useAll<Listing>(`${base}/marketplace/listings?kind=demand`);
  const briefs=useAll<Brief>(`${base}/brand/briefs?status=ready`);
  const write=useCooperationWrite();
  const [editing,setEditing]=useState<Listing|'new'|null>(null);
  const [confirm,setConfirm]=useState<{row:Listing;action:'publish'|'unpublish'}|null>(null);
  const manager=['owner','admin'].includes(workspace.role);
  const canWrite=workspace.role!=='viewer';
  return <><div className="market-page-heading"><div><h2>公开需求</h2><p className="market-muted">管理本工作区发布的公开需求；市场发现页展示的是全市场公开需求。</p></div>{canWrite&&<button className="cat-button primary" onClick={()=>setEditing('new')}><Plus size={16} aria-hidden="true"/>新建公开需求</button>}</div><Feedback error={confirm?null:write.error}/>{rows.loading?<Loading/>:rows.error?<LoadError message={rows.error} retry={rows.reload}/>:<div className="market-list">{!rows.data?.items.length?<div className="cat-empty"><h3>暂无公开需求</h3><Link href={`/app/${workspace.id}/briefs`}>查看需求简报</Link></div>:rows.data.items.map(row=>{
    const current=briefs.data?.items.find(b=>b.id===row.brief_id);
    const display=listingDisplay(row);
    return <article key={row.id}><header><div><h3>{display.title}</h3><span className="market-muted">{contentLabels[display.content_type]} · {display.quantity} {contentUnits[display.content_type]}</span></div><span className="market-status">{row.status==='published'?`已发布 V${row.published_version}`:'未发布'}</span></header><p>{display.description}</p>{row.status==='published'&&row.version!==row.published_version&&<p className="market-muted">草稿有未发布修改</p>}<div className="market-row-actions">{canWrite&&<button className="cat-button" aria-label={`编辑公开需求 ${row.draft.title}`} onClick={()=>setEditing(row)}><Pencil size={15} aria-hidden="true"/>编辑摘要</button>}{manager&&<button className="cat-button" disabled={write.busy||briefs.loading||!!briefs.error||!current||current.unallocated_quantity===0} aria-label={`发布需求 ${row.draft.title}`} onClick={()=>{write.setError(null);setConfirm({row,action:'publish'});}}>{row.status==='published'?'更新公开版本':'发布需求'}</button>}{manager&&row.status==='published'&&<button className="cat-button" aria-label={`下架需求 ${row.draft.title}`} disabled={write.busy} onClick={()=>{write.setError(null);setConfirm({row,action:'unpublish'});}}>下架</button>}<Link className="cat-button" href={`/app/${workspace.id}/marketplace?listing=${row.id}`}>查看申请<ArrowUpRight size={15} aria-hidden="true"/></Link>{row.status==='published'&&<Link className="cat-button quiet" href={`/discover/${row.id}`}>查看公开页<ArrowUpRight size={15} aria-hidden="true"/></Link>}</div></article>;
  })}</div>}{briefs.error&&<LoadError message={briefs.error} retry={briefs.reload}/>} {editing&&<DemandEditor key={editing==='new'?'new':editing.id} listing={editing==='new'?undefined:editing} onClose={()=>setEditing(null)} onSaved={()=>{setEditing(null);rows.reload();}}/>}<ConfirmDialog open={!!confirm} onOpenChange={open=>{if(!open)setConfirm(null);}} title={confirm?.action==='publish'?'确认公开需求':'下架公开需求'} description={confirm?.action==='publish'?`将“${confirm.row.draft.title}”及填写的公开摘要对所有访客展示，采购类型、数量、期限和预算以当前关联需求为准。请确认摘要不含私密信息且有权公开。`:'下架后停止公开展示和新申请；已存在的申请、邀请与合作历史保留。'} confirmLabel={confirm?.action==='publish'?'确认发布需求':'确认下架需求'} busy={write.busy} error={write.error} onConfirm={()=>{if(confirm)void write.write<Listing>(`${base}/marketplace/listings/${confirm.row.id}/${confirm.action}`,{version:confirm.row.version,...(confirm.action==='publish'?{rights_confirmed:true}:{})},()=>{setConfirm(null);rows.reload();});}}/></>;
}

function DemandEditor({listing,onClose,onSaved}:{listing?:Listing;onClose:()=>void;onSaved:()=>void}) {
  const {workspace}=useWorkspace();const base=`/workspaces/${workspace.id}`;
  const briefs=useAll<Brief>(`${base}/brand/briefs?status=ready`);
  const formId=useId();
  const [briefId,setBriefId]=useState(listing?.brief_id??'');
  const [title,setTitle]=useState(listing?.draft.title??'');
  const [description,setDescription]=useState(listing?.draft.description??'');
  const [body,setBody]=useState<{payload:MarketPayload;brief_id?:string;kind?:'demand';version?:number}|null>(null);
  const write=useCooperationWrite();const brief=briefs.data?.items.find(b=>b.id===briefId);
  return <><Modal open title={listing?'编辑公开摘要':'新建公开需求'} description="公开摘要与私有简报分别保存" onOpenChange={open=>{if(!open)onClose();}} busy={write.busy}><form className="market-form" onSubmit={e=>{e.preventDefault();if(!brief||!title.trim()){write.setError('请选择有效待立项需求并填写公开标题。');return;}setBody({payload:{title:title.trim(),description:description.trim(),content_type:brief.content_type,quantity:brief.quantity,amount_minor:brief.budget_minor,due_date:brief.due_date,delivery_days:7,revision_limit:0,options:[],media_ids:[]},...(listing?{version:listing.version}:{kind:'demand',brief_id:brief.id})});write.setError(null);}}>
    <div><label htmlFor={`${formId}-brief`}>关联需求简报</label><select id={`${formId}-brief`} value={briefId} disabled={!!listing} required onChange={e=>setBriefId(e.target.value)}><option value="">选择待立项需求</option>{briefs.data?.items.map(b=><option key={b.id} value={b.id}>{b.title}</option>)}</select></div>
    {briefs.loading&&<Loading/>}{briefs.error&&<LoadError message={briefs.error} retry={briefs.reload}/>}
    {brief&&<p className="market-muted">{contentLabels[brief.content_type]} · {brief.quantity} {contentUnits[brief.content_type]} · {brief.due_date} · 预算{money(brief.budget_minor)}</p>}
    <div><label htmlFor={`${formId}-title`}>公开标题</label><input id={`${formId}-title`} value={title} onChange={e=>setTitle(e.target.value)} required maxLength={120}/></div>
    <div><label htmlFor={`${formId}-description`}>公开摘要</label><textarea id={`${formId}-description`} value={description} onChange={e=>setDescription(e.target.value)} rows={5} maxLength={4000}/></div>
    {!body&&<Feedback error={write.error}/>}<div className="market-form-actions"><button className="cat-button" type="button" onClick={onClose} disabled={write.busy}>取消</button><button className="cat-button primary" type="submit" disabled={!brief||briefs.loading||!!briefs.error||write.busy}>核对并保存草稿</button></div>
  </form></Modal><ConfirmDialog open={!!body} onOpenChange={open=>{if(!open)setBody(null);}} title="保存公开需求草稿" description={`仅保存“${title.trim()}”的公开摘要草稿，不立即发布。`} confirmLabel="确认保存草稿" busy={write.busy} error={write.error} onConfirm={()=>{if(body)void write.write<Listing>(`${base}/marketplace/listings${listing?`/${listing.id}`:''}`,body,onSaved,listing?'PATCH':'POST');}}/></>;
}

export function BrandApplications({id}:{id:string}) {
  const {workspace}=useWorkspace();const base=`/workspaces/${workspace.id}`;
  const listing=useResource<Listing>(`${base}/marketplace/listings/${encodeURIComponent(id)}`);
  const rows=useAll<Application>(`${base}/marketplace/listings/${encodeURIComponent(id)}/applications`);
  const cooperations=useAll<Cooperation>(`${base}/cooperations`);
  const filter=useCandidateFilters(rows.data?.items??[],row=>({status:row.status,name:row.creator_name,availability:quoteAvailability(cooperations.data?.items.find(c=>c.id===row.cooperation_id))}));
  const brief=useResource<Brief>(listing.data?.brief_id?`${base}/brand/briefs/${listing.data.brief_id}`:null);
  const [confirm,setConfirm]=useState<{row:Application;action:'invite'|'decline';briefVersion?:number}|null>(null);
  const [conflicted,setConflicted]=useState(false);
  const [recheck,setRecheck]=useState<{listing?:Listing;brief?:Brief;applications?:Application[]}|null>(null);
  const write=useCooperationWrite({onError:reason=>{if(reason instanceof ApiError&&reason.status===409)setConflicted(true);}});
  const router=useRouter();
  const manager=['owner','admin'].includes(workspace.role);
  // Fence reopening until every conflict source has returned fresh data.
  const rechecking=!!recheck&&(listing.data===recheck.listing||brief.data===recheck.brief||rows.data?.items===recheck.applications);
  const waiting=write.busy||listing.loading||rows.loading||rechecking;
  function begin(row:Application,action:'invite'|'decline') {
    if(waiting||rows.error||listing.error||action==='invite'&&(!row.source_current||!brief.data||brief.loading||brief.error))return;
    setConflicted(false);
    setConfirm({row,action,briefVersion:brief.data?.version});
  }
  function closeConfirmation(open:boolean) {
    if(open)return;
    setConfirm(null);
    if(conflicted) {
      setRecheck({listing:listing.data,brief:brief.data,applications:rows.data?.items});
      listing.reload();brief.reload();rows.reload();
    }
  }
  const display=listing.data?listingDisplay(listing.data):null;
  if(listing.loading)return <><Feedback error={write.error}/><Loading/></>;
  if(listing.error)return <><Feedback error={write.error}/><LoadError message={listing.error} retry={listing.reload}/></>;
  return <>
    <button className="cat-button quiet" onClick={()=>router.push(`/app/${workspace.id}/marketplace?tab=demands`)}><ArrowLeft size={16}/>返回公开需求</button>
    <section className="market-section"><h2>{display?.title??'申请处理'}</h2><Link href={`/app/${workspace.id}/briefs/${listing.data?.brief_id}`}>查看私有需求<ArrowUpRight size={15}/></Link></section>
    <Feedback error={confirm?null:write.error}/>
    {brief.error&&<LoadError message={brief.error} retry={brief.reload}/>}
    {rows.loading||cooperations.loading?<Loading/>:rows.error||cooperations.error?<LoadError message={(rows.error||cooperations.error)!} retry={()=>{rows.reload();cooperations.reload();}}/>:<><CandidateFilters filter={filter} statuses={applicationLabels} statusLabel="申请状态"/><div className="market-list">
      {!filter.items.length?<div className="cat-empty"><h3>暂无匹配申请</h3></div>:filter.items.map(row=><article key={row.id}>
        <header><div><h3>{row.creator_name}</h3><span className="market-muted">申请数量：{row.quantity}</span></div><span className="market-status">{applicationLabels[row.status]}</span></header>
        <p>{row.message}</p>{!row.source_current&&<p className="market-notice">申请依据的公开版本已失效，请重新核对需求。</p>}
        <div className="market-row-actions">{row.cooperation_id?<Link className="cat-button" href={`/app/${workspace.id}/cooperations/${row.cooperation_id}`}>查看合作邀请<ArrowUpRight size={15}/></Link>:manager&&row.status==='submitted'&&<>
          <button className="cat-button primary" aria-label={`邀请报价 ${row.creator_name}`} disabled={!row.source_current||!brief.data||brief.loading||!!brief.error||waiting} onClick={()=>begin(row,'invite')}>邀请报价</button>
          <button className="cat-button" aria-label={`不采纳申请 ${row.creator_name}`} disabled={waiting} onClick={()=>begin(row,'decline')}>不采纳</button>
        </>}</div>
      </article>)}
    </div></>}
    <ConfirmDialog open={!!confirm} onOpenChange={closeConfirmation} title={confirm?.action==='invite'?'确认邀请报价':'不采纳申请'}
      description={confirm?.action==='invite'?`向${confirm.row.creator_name}发送“${display?.title??''}”的合作邀请。申请不等于正式报价，不预占采购数量，不自动成立合作。`:'将此申请标记为不采纳，保留申请历史。'}
      confirmLabel={confirm?.action==='invite'?'确认邀请报价':'确认不采纳'} busy={write.busy} error={write.error}
      confirmDisabled={conflicted||waiting||!!rows.error||confirm?.action==='invite'&&(!brief.data||brief.loading||!!brief.error)}
      onConfirm={()=>{
        if(!confirm||conflicted||waiting||rows.error||confirm.action==='invite'&&(!brief.data||brief.loading||brief.error||!confirm.briefVersion))return;
        void write.write<Application>(`${base}/marketplace/applications/${confirm.row.id}/${confirm.action}`,
          {version:confirm.row.version,...(confirm.action==='invite'?{brief_version:confirm.briefVersion}:{})},
          ()=>{setConfirm(null);rows.reload();});
      }}/>
  </>;
}
