'use client';

import Link from 'next/link';
import {useRouter, useSearchParams} from 'next/navigation';
import {useEffect, useId, useState} from 'react';
import {ArrowLeft, ArrowUpRight, FolderOpen, Plus, Search} from 'lucide-react';
import {useWorkspace} from '../shell';
import {ConfirmDialog, Feedback, Loading, LoadError, Modal} from '../ui';
import {useResource} from '@/lib/use-resource';
import {useCooperationWrite} from '../cooperations/use-write';
import {WorkflowBoundary, useWorkflow} from '../brand-workflow/shared';
import {briefLabels, money, type Page} from '@/lib/brand-workflow';
import {contentLabels, contentUnits} from '@/lib/planning-domain';
import {allocationSummary, engagementInput} from './domain';
import type {components} from '@/lib/generated-api';

type Engagement = components['schemas']['EngagementOut'];
type EngagementDetail = components['schemas']['EngagementDetail'];
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

function listParams(params: Pick<URLSearchParams,'get'>) {
  const clean = new URLSearchParams();
  const q = (params.get('q') ?? '').slice(0,120);
  const brand = params.get('brand_id') ?? '';
  const offset = Number(params.get('offset'));
  if(q) clean.set('q',q);
  if(uuid.test(brand)) clean.set('brand_id',brand);
  if(Number.isSafeInteger(offset) && offset > 0 && offset % 24 === 0) clean.set('offset',String(offset));
  return clean;
}

export function Engagements({id}: {id?: string}) {
  const {workspace} = useWorkspace();
  return <WorkflowBoundary>{id
    ? <EngagementView key={`${workspace.id}:${workspace.role}:${id}`} id={id}/>
    : <EngagementList key={`${workspace.id}:${workspace.role}`}/>}</WorkflowBoundary>;
}

function EngagementList() {
  const {workspace,base,brands,canWrite} = useWorkflow();
  const params = useSearchParams();
  const clean = listParams(params);
  const q = clean.get('q') ?? '';
  const brand = clean.get('brand_id') ?? '';
  const offset = Number(clean.get('offset') ?? 0);
  const [search,setSearch] = useState(q);
  const [debounced,setDebounced] = useState(q);
  const [creating,setCreating] = useState(false);
  useEffect(()=>setSearch(q),[q]);
  useEffect(()=>{const timer=setTimeout(()=>setDebounced(q.trim()),250);return()=>clearTimeout(timer);},[q]);
  const apiParams = new URLSearchParams(clean);
  if(debounced)apiParams.set('q',debounced);else apiParams.delete('q');
  apiParams.set('limit','24');
  const rows = useResource<Page<Engagement>>(`${base}/engagements?${apiParams}`);
  const route = `/app/${workspace.id}/engagements`;
  function update(key: string,value: string) {
    const next = listParams(params);next.set(key,value);
    if(key!=='offset')next.delete('offset');
    const safe=listParams(next);
    window.history.replaceState(null,'',`${route}${safe.size?`?${safe}`:''}`);
  }
  return <section className="cat-scope brand-page bw-page engagement-page">
    <header className="engagement-heading"><div><p className="cat-muted">合作管理</p><h1>总体项目</h1></div>
      {canWrite && brands.data?.items.some(b=>!b.archived) && <button className="cat-button primary" onClick={()=>setCreating(true)}><Plus size={16}/>新建总体项目</button>}
    </header>
    <div className="engagement-filters"><label className="engagement-search"><Search size={17}/><input aria-label="搜索总体项目" placeholder="搜索项目名称" value={search} maxLength={120} onChange={e=>{setSearch(e.target.value);update('q',e.target.value);}}/></label>
      <select aria-label="筛选所属品牌" value={brand} onChange={e=>update('brand_id',e.target.value)}><option value="">全部品牌</option>{brands.data?.items.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>
    </div>
    {brands.error && <LoadError message={brands.error} retry={brands.reload}/>}
    {rows.loading ? <Loading/> : rows.error ? <LoadError message={rows.error} retry={rows.reload}/> : !rows.data?.items.length ? <div className="cat-empty"><FolderOpen size={28}/><h2>暂无总体项目</h2></div> : <div className="engagement-list">
      {rows.data.items.map(item=><article key={item.id}><div className="engagement-identity"><FolderOpen size={22}/><div><Link className="engagement-title" href={`${route}/${item.id}${clean.size?`?${clean}`:''}`}>{item.title}<ArrowUpRight size={16}/></Link><span className="cat-muted">{brands.data?.items.find(b=>b.id===item.brand_id)?.name ?? '品牌资料'}</span></div></div>
        <dl className="engagement-counts"><div><dt>需求简报</dt><dd>{item.brief_count}</dd></div><div><dt>合作单</dt><dd>{item.order_count}</dd></div></dl>
        {item.description && <p className="engagement-description">{item.description}</p>}
      </article>)}
    </div>}
    {rows.data && <footer className="engagement-pagination"><span>{rows.data.total} 个总体项目</span><div><button className="cat-button" disabled={offset===0||rows.loading} onClick={()=>update('offset',String(Math.max(0,offset-24)))}>上一页</button><button className="cat-button" disabled={offset+24>=rows.data.total||rows.loading} onClick={()=>update('offset',String(offset+24))}>下一页</button></div></footer>}
    {creating && <CreateEngagement onClose={()=>setCreating(false)}/>}
  </section>;
}

function CreateEngagement({onClose}: {onClose: ()=>void}) {
  const {workspace,base,brands} = useWorkflow();
  const router = useRouter();
  const formId = useId();
  const [brand,setBrand]=useState('');
  const [title,setTitle]=useState('');
  const [description,setDescription]=useState('');
  const [body,setBody]=useState<ReturnType<typeof engagementInput>|null>(null);
  const write=useCooperationWrite();
  return <><Modal open onOpenChange={open=>{if(!open)onClose();}} title="新建总体项目" description="项目资料" busy={write.busy}>
    <form onSubmit={e=>{e.preventDefault();try{setBody(engagementInput(brand,title,description));write.setError(null);}catch(reason){write.setError(reason instanceof Error?reason.message:'请核对项目资料。');}}} className="engagement-form">
      <div><label htmlFor={`${formId}-brand`}>所属品牌</label><select id={`${formId}-brand`} value={brand} onChange={e=>setBrand(e.target.value)} required><option value="">选择品牌</option>{brands.data?.items.filter(b=>!b.archived).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
      <div><label htmlFor={`${formId}-title`}>项目名称</label><input id={`${formId}-title`} value={title} onChange={e=>setTitle(e.target.value)} required maxLength={120}/></div>
      <div><label htmlFor={`${formId}-description`}>项目说明</label><textarea id={`${formId}-description`} value={description} onChange={e=>setDescription(e.target.value)} rows={4} maxLength={4000}/></div>
      {!body&&<Feedback error={write.error}/>}
      <div className="dialog-actions"><button className="button secondary" type="button" onClick={onClose}>取消</button><button className="button primary" type="submit" disabled={write.busy}>核对并创建</button></div>
    </form>
  </Modal><ConfirmDialog open={!!body} onOpenChange={open=>{if(!open)setBody(null);}} title="确认创建总体项目" description={`${brands.data?.items.find(b=>b.id===brand)?.name ?? ''} · ${body?.title ?? ''}`} confirmLabel="确认创建总体项目" busy={write.busy} error={write.error} onConfirm={()=>{if(body)void write.write<Engagement>(`${base}/engagements`,body,result=>router.push(`/app/${workspace.id}/engagements/${result.id}`));}}/></>;
}

function EngagementView({id}: {id: string}) {
  const {workspace,base,brands,canWrite} = useWorkflow();
  const params=useSearchParams();
  const clean=listParams(params);
  const detail=useResource<EngagementDetail>(`${base}/engagements/${id}`);
  const parent=`/app/${workspace.id}`;
  if(detail.loading)return <Loading label="正在加载总体项目"/>;
  if(detail.error)return <LoadError message={detail.error} retry={detail.reload}/>;
  if(!detail.data)return null;
  const item=detail.data;
  const brand=brands.data?.items.find(b=>b.id===item.brand_id);
  return <section className="cat-scope brand-page bw-page bw-detail-page engagement-page">
    <header className="bw-detail-heading"><Link className="bw-back" href={`${parent}/engagements${clean.size?`?${clean}`:''}`}><ArrowLeft size={16}/>返回总体项目</Link><h1>{item.title}</h1><span className="cat-muted">{brand?.name ?? '品牌资料'}</span></header>
    {item.description&&<p className="engagement-intro">{item.description}</p>}
    <div className="engagement-heading engagement-section-heading"><div><h2>需求与交付进度</h2><span className="cat-muted">{item.brief_count} 份需求 · {item.order_count} 张合作单</span></div>
      {canWrite && brand && !brand.archived && <Link className="cat-button primary" href={`${parent}/briefs?new=1&brand_id=${item.brand_id}&engagement_id=${item.id}`}><Plus size={16}/>新增需求</Link>}
    </div>
    {!item.briefs.length&&<div className="cat-empty compact"><FolderOpen size={26}/><h3>暂无需求</h3></div>}
    {item.briefs.map(brief=>{
      const summary=allocationSummary(brief);
      const unit=contentUnits[brief.content_type as keyof typeof contentUnits]??'项';
      return <article className="engagement-demand" key={brief.id}>
        <header><div><span className="cat-muted">{contentLabels[brief.content_type as keyof typeof contentLabels]??brief.content_type} · {briefLabels[brief.status]}</span><h3><Link href={`${parent}/briefs/${brief.id}`}>{brief.title}<ArrowUpRight size={15}/></Link></h3></div><time dateTime={brief.due_date}>{brief.due_date}</time></header>
        <dl className="engagement-progress"><div><dt>需求总量</dt><dd>{summary.required}<small>{unit}</small></dd></div><div><dt>已分配</dt><dd>{summary.allocated}<small>{unit}</small></dd></div><div><dt>待分配</dt><dd>{summary.unallocated}<small>{unit}</small></dd></div><div><dt>已验收</dt><dd>{summary.accepted}<small>/ {summary.required} {unit}</small></dd></div></dl>
        <progress aria-label={`${brief.title}验收进度`} value={summary.accepted} max={summary.required}/>
        {brief.orders.length>0 ? <div className="engagement-orders">{brief.orders.map(order=><div key={order.project_id}><div><Link href={`${parent}/projects/${order.project_id}`}>{order.partner_name}<ArrowUpRight size={14}/></Link><span className="cat-muted">{order.title}</span></div><span>承接 {order.quantity} {unit}</span><span>已验收 {order.accepted_quantity} / {order.quantity} {unit}</span><span className={`cat-status${order.status==='archived'?' complete':''}`}>{order.status==='archived'?'已归档':'执行中'}</span>{!order.reconciled&&<span className="engagement-warning">历史分配待核对</span>}</div>)}</div> : <p className="cat-muted">尚未确认合作单</p>}
        <footer><span>需求预算 {money(brief.budget_minor)}</span><Link className="cat-button quiet" href={`${parent}/briefs/${brief.id}`}>{summary.unallocated>0?'查看需求与报价':'查看需求'}<ArrowUpRight size={15}/></Link></footer>
      </article>;
    })}
  </section>;
}
