'use client';

import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useEffect,useId,useState} from 'react';
import {ArrowLeft,ArrowUpRight,MessageSquare} from 'lucide-react';
import {useResource} from '@/lib/use-resource';
import {money,briefLabels,type Brief} from '@/lib/brand-workflow';
import type {Brand} from '@/lib/catalog';
import {contentUnits} from '@/lib/planning-domain';
import {ConfirmDialog,Feedback,Loading,LoadError} from '../ui';
import {useCooperationWrite} from '../cooperations/use-write';
import {CandidateFilters,useCandidateFilters,quoteAvailability} from '../cooperations/candidate-filters';
import type {Cooperation} from '../cooperations/types';
import {useAll} from '../brand-workflow/shared';
import {useWorkspace} from '../shell';
import {useSession} from '../session';
import {ApiError} from '@/lib/api';
import {isDefiniteRejection,parseConsultationIntent,type ConsultationInput} from './intent';
import {applicationInput,referenceAmount,applicationLabels} from './domain';
import type {Application,Consultation,Page,PublicListing} from './types';

export function AcquisitionForm({id,revision,mode}:{id:string;revision:number;mode:'service'|'apply'}) {
  const item=useResource<PublicListing>(mode==='apply'?`/marketplace/listings/${encodeURIComponent(id)}`:null);
  if(mode==='service')return <ConsultationRequest key={id} id={id} revision={revision}/>;
  if(item.loading)return <Loading/>;
  if(item.error)return <LoadError message={item.error} retry={item.reload}/>;
  if(!item.data)return null;
  if(item.data.version!==revision || item.data.kind!=='demand')return <p className="market-notice">公开内容已变化，请<Link href={`/discover/${id}`}>重新核对当前版本</Link>。</p>;
  return <ApplicationForm item={item.data}/>;
}

function ConsultationRequest({id,revision}:{id:string;revision:number}) {
  const {workspace}=useWorkspace();const {user}=useSession();const router=useRouter();
  const storageKey=`bcp:consultation:${user?.id??''}:${workspace.id}:${id}`;
  const [loaded,setLoaded]=useState(false);
  const [intent,setIntent]=useState<ConsultationInput|null>(null);
  const [rejected,setRejected]=useState<ConsultationInput|null>(null);
  const [storageError,setStorageError]=useState<string|null>(null);
  useEffect(()=>{
    try {
      const raw=sessionStorage.getItem(storageKey);
      const value=parseConsultationIntent(raw,id);
      if(raw&&!value)setStorageError('本页待确认请求记录无法读取，请先到服务咨询核对已有需求，不要重复创建。');
      setIntent(value);
    } catch {setStorageError('浏览器无法保存待确认请求，请启用会话存储后重试。');}
    setLoaded(true);
  },[storageKey,id]);
  const item=useResource<PublicListing>(loaded&&!intent?`/marketplace/listings/${encodeURIComponent(id)}`:null);
  const write=useCooperationWrite({onError:reason=>{
    if(reason instanceof ApiError&&isDefiniteRejection(reason.status,reason.code)) {
      try {sessionStorage.removeItem(storageKey);} catch {setStorageError('无法清理待确认记录，请先核对服务咨询。');}
      setRejected(intent);setIntent(null);
    }
  }});
  function submit(body:ConsultationInput) {
    try {sessionStorage.setItem(storageKey,JSON.stringify(body));}
    catch {setStorageError('浏览器无法保存待确认请求，本次未发送，请启用会话存储后重试。');return;}
    setIntent(body);
    void write.write<Consultation>(`/workspaces/${workspace.id}/marketplace/consultations`,body,()=>{
      try {sessionStorage.removeItem(storageKey);} catch { /* A repeated request still resolves to the same record. */ }
      router.replace(`/app/${workspace.id}/marketplace?tab=consultations`);
    });
  }
  if(workspace.kind!=='client')return <p className="market-notice">请切换到品牌工作区发起定制需求。</p>;
  if(workspace.role==='viewer')return <p className="market-notice">只读成员不能创建需求。</p>;
  if(!loaded)return <Loading/>;
  if(intent)return <section className="market-section"><h2>核对需求创建结果</h2><h3>{intent.title}</h3><p>{intent.requirements}</p><p className="market-muted">截止日期：{intent.due_date} · 已确认服务版本 V{intent.service_version}</p><p className="market-notice">保留原请求，确认结果前不能修改或另建同一份需求。</p><Feedback error={write.error??storageError}/><div className="market-row-actions"><button className="cat-button primary" disabled={write.busy} onClick={()=>submit(intent)}>{write.busy?'正在核对…':'重试原请求'}</button><Link className="cat-button" href={`/app/${workspace.id}/marketplace?tab=consultations`}>查看服务咨询</Link></div></section>;
  if(storageError)return <><Feedback error={storageError}/><Link href={`/app/${workspace.id}/marketplace?tab=consultations`}>查看服务咨询</Link></>;
  if(item.loading)return <Loading/>;
  if(item.error)return <><Feedback error={write.error}/><LoadError message={item.error} retry={item.reload}/></>;
  if(!item.data)return null;
  if(item.data.version!==revision||item.data.kind!=='service')return <p className="market-notice">公开内容已变化，请<Link href={`/discover/${id}`}>重新核对当前版本</Link>。</p>;
  return <><Feedback error={write.error}/><ConsultationForm item={item.data} seed={rejected} onConfirmed={submit}/></>;
}

function ConsultationForm({item,seed,onConfirmed}:{item:PublicListing;seed:ConsultationInput|null;onConfirmed:(body:ConsultationInput)=>void}) {
  const {workspace}=useWorkspace();
  const brands=useResource<{items:Brand[]}>(`/workspaces/${workspace.id}/catalog/brands`);
  const formId=useId();
  const [brand,setBrand]=useState(seed?.brand_id??'');
  const [title,setTitle]=useState(seed?.title??'');
  const [requirements,setRequirements]=useState(seed?.requirements??'');
  const [date,setDate]=useState(seed?.due_date??'');
  const [keys,setKeys]=useState<string[]>(seed?.option_keys??[]);
  const [requestId]=useState(()=>crypto.randomUUID());
  const [confirmation,setConfirmation]=useState(false);
  const write=useCooperationWrite();
  const amount=referenceAmount(item.payload,keys);
  if(workspace.kind!=='client')return <p className="market-notice">请切换到品牌工作区发起定制需求。</p>;
  if(workspace.role==='viewer')return <p className="market-notice">只读成员不能创建需求。</p>;
  return <><Link className="market-back" href={`/discover/${item.id}`}><ArrowLeft size={16} aria-hidden="true"/>返回服务</Link><div className="market-page-heading"><h2>发起定制需求</h2></div><section className="market-section"><h2>{item.payload.title}</h2><p className="market-muted">{item.publisher_name} · {item.payload.quantity} {contentUnits[item.payload.content_type]}</p></section>
    <form className="market-form" onSubmit={e=>{e.preventDefault();write.setError(null);setConfirmation(true);}}>
      <div><label htmlFor={`${formId}-brand`}>所属品牌</label><select id={`${formId}-brand`} value={brand} required onChange={e=>setBrand(e.target.value)}><option value="">选择品牌</option>{brands.data?.items.filter(b=>!b.archived).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
      {brands.loading&&<Loading label="正在加载品牌"/>}{brands.error&&<LoadError message={brands.error} retry={brands.reload}/>}
      <div><label htmlFor={`${formId}-title`}>需求标题</label><input id={`${formId}-title`} value={title} onChange={e=>setTitle(e.target.value)} maxLength={120} required/></div>
      <div><label htmlFor={`${formId}-requirements`}>定制要求</label><textarea id={`${formId}-requirements`} rows={5} value={requirements} onChange={e=>setRequirements(e.target.value)} maxLength={4000} required/></div>
      <div><label htmlFor={`${formId}-date`}>截止日期</label><input type="date" id={`${formId}-date`} value={date} onChange={e=>setDate(e.target.value)} required/></div>
      {!!item.payload.options.length&&<fieldset><legend>可选服务</legend>{item.payload.options.map(option=><div className="market-check" key={option.key}><input type="checkbox" id={`${formId}-${option.key}`} checked={keys.includes(option.key)} onChange={e=>{const next=e.target.checked?[...keys,option.key]:keys.filter(k=>k!==option.key);try{referenceAmount(item.payload,next);setKeys(next);write.setError(null);}catch(reason){write.setError(reason instanceof Error?reason.message:'请核对参考预算。');}}}/><label htmlFor={`${formId}-${option.key}`}>{option.label}</label><span>+{money(option.amount_minor)}</span></div>)}</fieldset>}
      <div className="market-price"><span>参考预算</span><strong>{money(amount)}</strong></div><Feedback error={write.error}/><div className="market-form-actions"><button className="cat-button primary" type="submit" disabled={write.busy||brands.loading||!!brands.error}>核对并创建需求</button></div>
    </form><ConfirmDialog open={confirmation} onOpenChange={setConfirmation} title="确认创建定制需求" description={`${title.trim()}；${item.payload.quantity} ${contentUnits[item.payload.content_type]}；参考预算${money(amount)}。只创建本方需求草稿，不成立合作或产生付款。`} confirmLabel="确认创建定制需求" busy={write.busy} error={write.error} onConfirm={()=>{
      if(!title.trim()||!requirements.trim()){write.setError('请填写需求标题和具体要求。');return;}
      onConfirmed({service_id:item.id,service_version:item.version,brand_id:brand,title:title.trim(),requirements:requirements.trim(),due_date:date,option_keys:keys,request_id:requestId});
    }}/></>;
}

function ApplicationForm({item}:{item:PublicListing}) {
  const {workspace}=useWorkspace();
  const router=useRouter();const formId=useId();
  const [quantity,setQuantity]=useState('');const [message,setMessage]=useState('');
  const [body,setBody]=useState<ReturnType<typeof applicationInput>|null>(null);
  const write=useCooperationWrite();
  if(workspace.kind!=='creator')return <p className="market-notice">请切换到创作者工作区申请承接。</p>;
  if(!['owner','admin'].includes(workspace.role))return <p className="market-notice">只有创作者负责人可以代表团队正式申请。</p>;
  return <><Link className="market-back" href={`/discover/${item.id}`}><ArrowLeft size={16} aria-hidden="true"/>返回公开需求</Link><div className="market-page-heading"><h2>申请承接</h2></div><section className="market-section"><h2>{item.payload.title}</h2><p className="market-muted">{item.publisher_name} · 可承接 {item.available_quantity} {contentUnits[item.payload.content_type]}</p></section>
    <form className="market-form" onSubmit={e=>{e.preventDefault();try{setBody(applicationInput(item.id,item.version,quantity,message,item.available_quantity??0));write.setError(null);}catch(reason){write.setError(reason instanceof Error?reason.message:'请核对申请。');}}}>
      <div><label htmlFor={`${formId}-quantity`}>申请数量</label><input id={`${formId}-quantity`} type="number" min={1} max={item.available_quantity??0} step={1} value={quantity} onChange={e=>setQuantity(e.target.value)} required/></div>
      <div><label htmlFor={`${formId}-message`}>申请说明</label><textarea id={`${formId}-message`} rows={5} value={message} onChange={e=>setMessage(e.target.value)} maxLength={4000} required/></div>
      {!body&&<Feedback error={write.error}/>}<div className="market-form-actions"><button type="submit" className="cat-button primary" disabled={write.busy}>核对申请</button></div>
    </form><ConfirmDialog open={!!body} onOpenChange={open=>{if(!open)setBody(null);}} title="确认提交申请" description={`向“${item.payload.title}”申请承接${quantity} ${contentUnits[item.payload.content_type]}。提交后等待品牌邀请报价，不占用采购额度，也不成立合作。`} confirmLabel="确认提交申请" busy={write.busy} error={write.error} onConfirm={()=>{if(body)void write.write<Application>(`/workspaces/${workspace.id}/marketplace/applications`,body,()=>router.replace(`/app/${workspace.id}/marketplace?tab=applications`));}}/></>;
}

export function Consultations() {
  const {workspace}=useWorkspace();
  const base=`/workspaces/${workspace.id}`;
  const rows=useAll<Consultation>(`${base}/marketplace/consultations`);
  const briefs=useAll<Brief>(`${base}/brand/briefs`);
  const [conflicted,setConflicted]=useState(false);
  const [recheck,setRecheck]=useState<{rows:unknown;briefs:unknown;rowId:string;serviceId:string}|null>(null);
  const [invalidSources,setInvalidSources]=useState<ReadonlySet<string>>(()=>new Set());
  const service=useResource<PublicListing>(recheck?`/marketplace/listings/${encodeURIComponent(recheck.serviceId)}`:null);
  useEffect(()=>{
    if(!recheck||service.loading||!service.data)return;
    const row=rows.data?.items.find(value=>value.id===recheck.rowId);
    if(!row)return;
    const invalid=service.data.version!==row.service_version;
    setInvalidSources(current=>{
      if(current.has(row.id)===invalid)return current;
      const next=new Set(current);if(invalid)next.add(row.id);else next.delete(row.id);return next;
    });
  },[recheck,service.data,service.loading,rows.data]);
  const rechecking=!!recheck&&(rows.data===recheck.rows||briefs.data===recheck.briefs||service.loading);
  const write=useCooperationWrite({onError:reason=>{if(reason instanceof ApiError&&reason.status===409)setConflicted(true);}});
  const [confirm,setConfirm]=useState<{row:Consultation;brief:Brief}|null>(null);
  const manager=['owner','admin'].includes(workspace.role);
  if(rows.loading)return <Loading/>;
  if(rows.error)return <LoadError message={rows.error} retry={rows.reload}/>;
  return <><Feedback error={confirm?null:write.error}/>{briefs.error&&<LoadError message={briefs.error} retry={briefs.reload}/>}<div className="market-list">{!rows.data?.items.length?<div className="cat-empty"><h2>暂无服务咨询</h2><Link href="/discover?kind=service">浏览服务套餐</Link></div>:rows.data.items.map(row=>{
    const brief=briefs.data?.items.find(b=>b.id===row.brief_id);
    const title=brief?.title??`需求 ${row.brief_id.slice(0,8)}`;
    const sourceInvalid=invalidSources.has(row.id)||(recheck?.rowId===row.id&&(!service.data||service.data.version!==row.service_version));
    const conversationLink=manager?<Link className="cat-button" aria-disabled={write.busy||Boolean(confirm)} onClick={event=>{if(write.busy||confirm)event.preventDefault();}} href={`/app/${workspace.id}/messages?source_kind=consultation&source_id=${row.id}`}><MessageSquare size={15}/>站内沟通</Link>:null;
    return <article key={row.id}><header><div><h3>{title}</h3><span className="market-muted">{row.creator_name} · {row.service_snapshot.payload.title}</span></div><span className="market-status">{row.cooperation_id?'已邀请报价':brief?briefLabels[brief.status]:'需求状态待核对'}</span></header><dl className="market-facts"><div><dt>参考预算</dt><dd>{money(row.reference_amount_minor)}</dd></div><div><dt>已选服务</dt><dd>{row.option_keys.map(key=>row.service_snapshot.payload.options.find(o=>o.key===key)?.label??key).join('、')||'基础套餐'}</dd></div></dl><div className="market-row-actions">{conversationLink}<Link className="cat-button" href={`/app/${workspace.id}/briefs/${row.brief_id}`}>查看需求<ArrowUpRight size={15}/></Link>{row.cooperation_id?<Link className="cat-button" href={`/app/${workspace.id}/cooperations/${row.cooperation_id}`}>查看合作邀请<ArrowUpRight size={15}/></Link>:manager&&<button className="cat-button primary" aria-label={`邀请报价 ${title}`} disabled={!brief||brief.status!=='ready'||briefs.loading||!!briefs.error||write.busy||rechecking||sourceInvalid} onClick={()=>{if(brief&&!rechecking&&!sourceInvalid){write.setError(null);setConfirm({row,brief});}}}>邀请报价</button>}</div>{!row.cooperation_id&&brief?.status==='draft'&&<p className="market-muted">待需求核对并标记为待立项</p>}{!row.cooperation_id&&sourceInvalid&&!service.loading&&<p className="market-notice">来源服务已变化或暂不可用，原咨询保留旧版约定。<Link href={`/discover/${row.service_id}`}>核对当前服务</Link></p>}{recheck?.rowId===row.id&&service.error&&<LoadError message={service.error} retry={service.reload}/>}</article>;
  })}</div><ConfirmDialog open={!!confirm} onOpenChange={open=>{if(!open){if(conflicted&&confirm){setRecheck({rows:rows.data,briefs:briefs.data,rowId:confirm.row.id,serviceId:confirm.row.service_id});service.reload();rows.reload();briefs.reload();setConflicted(false);}setConfirm(null);}}} title="确认邀请报价" description={`向${confirm?.row.creator_name??''}发送“${confirm?.brief.title??''}”的合作邀请。不分享私有商品资料或参考图，等待对方回应和正式报价。${conflicted?'版本已变化，请取消后核对刷新内容，再重新发起。':''}`} confirmLabel="确认邀请报价" busy={write.busy} confirmDisabled={conflicted||rechecking} error={write.error} onConfirm={()=>{if(confirm&&!conflicted&&!rechecking)void write.write<Consultation>(`${base}/marketplace/consultations/${confirm.row.id}/invite`,{version:confirm.row.version,brief_version:confirm.brief.version},()=>{setConfirm(null);rows.reload();});}}/></>;
}

export function CreatorApplications() {
  const {workspace}=useWorkspace();const base=`/workspaces/${workspace.id}/marketplace`;
  const rows=useAll<Application>(`${base}/applications`);
  const cooperations=useAll<Cooperation>(`/workspaces/${workspace.id}/cooperations`);
  const filter=useCandidateFilters(rows.data?.items??[],row=>({status:row.status,name:row.creator_name,availability:quoteAvailability(cooperations.data?.items.find(c=>c.id===row.cooperation_id))}));
  const [conflicted,setConflicted]=useState(false);
  const write=useCooperationWrite({onError:reason=>{if(reason instanceof ApiError&&reason.status===409)setConflicted(true);}});const [confirm,setConfirm]=useState<Application|null>(null);
  const manager=['owner','admin'].includes(workspace.role);
  if(rows.loading||cooperations.loading)return <Loading/>;if(rows.error||cooperations.error)return <LoadError message={(rows.error||cooperations.error)!} retry={()=>{rows.reload();cooperations.reload();}}/>;
  return <><Feedback error={confirm?null:write.error}/><CandidateFilters filter={filter} statuses={applicationLabels} statusLabel="申请状态"/><div className="market-list">{!filter.items.length?<div className="cat-empty"><h2>暂无匹配申请</h2><Link href="/discover?kind=demand">浏览公开需求</Link></div>:filter.items.map(row=><article key={row.id}><header><h3><Link href={`/discover/${row.listing_id}`}>查看申请需求<ArrowUpRight size={15}/></Link></h3><span className="market-status">{applicationLabels[row.status]}</span></header><p>{row.creator_name} · {row.message}</p><span>申请数量：{row.quantity}</span>{!row.source_current&&<p className="market-notice">原公开版本已失效或需求已变化，不能依据旧版本继续邀请。</p>}<div className="market-row-actions">{row.cooperation_id?<Link className="cat-button" href={`/app/${workspace.id}/cooperations/${row.cooperation_id}`}>查看合作邀请<ArrowUpRight size={15}/></Link>:manager&&row.status==='submitted'&&<button className="cat-button" onClick={()=>{write.setError(null);setConfirm(row);}}>撤回申请</button>}</div></article>)}</div>
    <ConfirmDialog open={!!confirm} onOpenChange={open=>{if(!open){setConfirm(null);if(conflicted){rows.reload();setConflicted(false);}}}} title="撤回申请" description={`撤回这次承接申请，不取消已成立的合作，也不删除历史记录。${conflicted?'记录已变化，请取消后核对刷新内容。':''}`} confirmLabel="确认撤回申请" busy={write.busy} confirmDisabled={conflicted} error={write.error} onConfirm={()=>{if(confirm&&!conflicted)void write.write<Application>(`${base}/applications/${confirm.id}/withdraw`,{version:confirm.version},()=>{setConfirm(null);rows.reload();});}}/></>;
}
