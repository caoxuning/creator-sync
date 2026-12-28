'use client';

import Link from 'next/link';
import {usePathname, useRouter} from 'next/navigation';
import {useEffect, useId, useRef, useState} from 'react';
import {ArrowUpRight, ChevronLeft, ChevronRight, Send} from 'lucide-react';
import {api, errorMessage} from '@/lib/api';
import type {Brief, Partner, Page} from '@/lib/brand-workflow';
import type {Items, Media} from '@/lib/catalog';
import {useResource} from '@/lib/use-resource';
import {ConfirmDialog, Feedback, IconAction, LoadError, Loading, Modal} from '../ui';
import type {Cooperation} from '../cooperations/types';
import {latestQuote, quoteUnit} from '../cooperations/domain';
import './brand-cooperations.css';
import {useAll} from './shared';
import {CandidateComparison} from '../cooperations/comparison';

const statusLabels:Record<string,string> = {pending:'待回应',accepted:'沟通中',declined:'已拒绝',revoked:'已撤销',expired:'已过期',confirmed:'已确认合作'};
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

export function BrandCooperations({workspaceId, brief, manager, enabled, onCreated}: {
  workspaceId:string; brief:Brief; manager:boolean; enabled:boolean; onCreated:()=>void;
}) {
  const [offset,setOffset]=useState(0);
  const [inviting,setInviting]=useState(false);
  const resource=useResource<Page<Cooperation>>(`/workspaces/${workspaceId}/cooperations?brief_id=${brief.id}&limit=24&offset=${offset}`);
  return <section id="bw-creator-cooperations" className="bw-page-section brand-cooperations" aria-label="创作者合作">
    <header className="cat-section-heading">
      <h2>创作者合作</h2>
      <a className="cat-button" href="#candidate-quote-comparison">比较候选报价</a>
      {manager && enabled && <button className="cat-button primary" onClick={()=>setInviting(true)}><Send size={16} aria-hidden="true"/>邀请创作者</button>}
    </header>
    {resource.loading ? <Loading label="正在加载合作邀请"/> : resource.error ? <LoadError message={resource.error} retry={resource.reload}/> : resource.data?.items.length ? <>
      <ul className="brand-cooperation-list">
        {resource.data.items.map(item => <li key={item.id}>
          <div><strong>{item.creator_name}</strong><span className="cat-muted">{statusLabels[item.status] ?? item.status}</span>{latestQuote(item.quotes) && <span className="cat-muted">承接 {latestQuote(item.quotes)?.quantity} {quoteUnit(brief.content_type)}</span>}</div>
          <Link className="cat-button" href={`/app/${workspaceId}/cooperations/${item.id}`}>查看合作<ArrowUpRight size={16} aria-hidden="true"/></Link>
        </li>)}
      </ul>
      {resource.data.total>24 && <div className="brand-cooperation-pagination">
        <span>{offset+1}–{Math.min(offset+24,resource.data.total)} / {resource.data.total}</span>
        <IconAction label="上一页合作邀请" disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-24))}><ChevronLeft size={16}/></IconAction>
        <IconAction label="下一页合作邀请" disabled={offset+24>=resource.data.total} onClick={()=>setOffset(offset+24)}><ChevronRight size={16}/></IconAction>
      </div>}
    </> : <p className="cat-muted">暂无合作邀请</p>}
    <CandidateComparison workspaceId={workspaceId} briefId={brief.id}/>
    {inviting && manager && enabled && <InviteCreator key={`${workspaceId}:${brief.id}`} workspaceId={workspaceId} brief={brief}
      onClose={()=>setInviting(false)} onCreated={()=>{resource.reload();onCreated();}}/>}
  </section>;
}

function InviteCreator({workspaceId,brief,onClose,onCreated}: {
  workspaceId:string;brief:Brief;onClose:()=>void;onCreated:()=>void;
}) {
  const prefix=useId();
  const router=useRouter();
  const pathname=usePathname();
  const pathRef=useRef(pathname); pathRef.current=pathname;
  const alive=useRef(false);
  const sending=useRef(false);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const partners=useAll<Partner>(`/workspaces/${workspaceId}/brand/partners?archived=false`);
  const media=useResource<Items<Media>>(`/workspaces/${workspaceId}/catalog/media?brand_id=${brief.brand_id}`);
  const productMedia=useResource<Items<Media>>(brief.product_id ? `/workspaces/${workspaceId}/catalog/media?brand_id=${brief.brand_id}&product_id=${brief.product_id}` : null);
  const [partnerId,setPartnerId]=useState('');
  const [creatorId,setCreatorId]=useState('');
  const [shareFacts,setShareFacts]=useState(false);
  const [mediaIds,setMediaIds]=useState<string[]>([]);
  const [version]=useState(brief.version);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const [review,setReview]=useState(false);
  const selected=partners.data?.items.find(item=>item.id===partnerId);
  const referenceMap=new Map([...(media.data?.items??[]),...(productMedia.data?.items??[])].map(item=>[item.id,item]));
  const references=brief.reference_media_ids.map(id=>referenceMap.get(id)).filter((item):item is Media=>!!item);
  const valid=uuid.test(creatorId.trim()) && !!selected && !partners.loading && !partners.error && !media.loading && !media.error && !productMedia.loading && !productMedia.error;
  async function send() {
    if(sending.current || !valid) return;
    sending.current=true;setBusy(true);setError(null);
    const startedAt=pathRef.current;
    try {
      const result=await api<Cooperation>(`/workspaces/${workspaceId}/cooperations`,{method:'POST',body:{
        brief_id:brief.id,partner_id:partnerId,creator_workspace_id:creatorId.trim(),brief_version:version,
        share_product_facts:shareFacts,shared_media_ids:mediaIds,
      }});
      if(!alive.current || pathRef.current!==startedAt || window.location.pathname!==startedAt) return;
      onCreated();onClose();
      router.push(`/app/${workspaceId}/cooperations/${encodeURIComponent(result.id)}`);
    } catch(reason) {
      if(alive.current && pathRef.current===startedAt) setError(errorMessage(reason));
    } finally {
      sending.current=false;
      if(alive.current){setBusy(false);}
    }
  }
  return <>
    <Modal open onOpenChange={open=>{if(!open)onClose();}} busy={busy} title="邀请创作者" description={brief.title}>
      <form className="brand-invite-form" onSubmit={event=>{
        event.preventDefault();
        if (busy) return;
        if (!selected || partners.loading || partners.error) {
          setError('请选择有效的合作方，并等待合作方名录加载完成。');
          event.currentTarget.querySelector<HTMLSelectElement>('select')?.focus();
          return;
        }
        if (!uuid.test(creatorId.trim())) {
          setError('请输入 36 位创作者工作区 UUID；可先选择合作方后自动带入。');
          document.getElementById(`${prefix}-creator`)?.focus();
          return;
        }
        if (media.loading || media.error || productMedia.loading || productMedia.error) {
          setError('参考图资料仍在加载或加载失败，请稍后重试。');
          return;
        }
        setError(null); setReview(true);
      }}>
        {partners.error && <LoadError message={partners.error} retry={partners.reload}/>}
        {media.error && <LoadError message={media.error} retry={media.reload}/>}
        {productMedia.error && <LoadError message={productMedia.error} retry={productMedia.reload}/>}
        <div className="field"><label htmlFor={`${prefix}-partner`}>合作方名录</label>
          <select id={`${prefix}-partner`} required disabled={busy||partners.loading} value={partnerId} onChange={event=>{
            setPartnerId(event.target.value);
            const partner=partners.data?.items.find(item=>item.id===event.target.value);
            setCreatorId(partner?.creator_workspace_id??'');
          }}><option value="">选择合作方</option>{partners.data?.items.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select>
        </div>
        {partners.data?.items.length===0 && <Link href={`/app/${workspaceId}/partners`} className="text-link">添加合作方</Link>}
        <div className="field"><label htmlFor={`${prefix}-creator`}>创作者工作区编号</label>
          <input id={`${prefix}-creator`} required aria-describedby={`${prefix}-creator-hint`} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="done" value={creatorId} disabled={busy} onChange={event=>setCreatorId(event.target.value)} maxLength={36}/>
          <span id={`${prefix}-creator-hint`} className="cat-muted">36 位 UUID；选择合作方后会自动带入。</span>
        </div>
        <fieldset disabled={busy} className="brand-invite-sharing"><legend>共享内容</legend>
          <p>{brief.title} · 修订 {version} · {brief.quantity} {quoteUnit(brief.content_type)}</p>
          <label className="brand-invite-check"><input type="checkbox" checked={shareFacts} onChange={event=>setShareFacts(event.target.checked)}/>共享关联商品与规格事实</label>
          {!!references.length && <div className="brand-invite-images">{references.map(item=><label key={item.id}>
            <img src={item.content_url} width={item.width} height={item.height} alt={item.filename}/>
            <span><input type="checkbox" aria-label={`共享 ${item.filename}`} checked={mediaIds.includes(item.id)} onChange={event=>setMediaIds(current=>event.target.checked?[...current,item.id]:current.filter(id=>id!==item.id))}/>{item.filename}</span>
          </label>)}</div>}
        </fieldset>
        <Feedback error={!review?error:null}/>
        <div className="dialog-actions"><button type="button" className="button secondary" onClick={onClose} disabled={busy}>取消</button>
          <button type="submit" className="button primary" disabled={busy}><Send size={16} aria-hidden="true"/>核对并发送邀请</button></div>
      </form>
    </Modal>
    <ConfirmDialog open={review} onOpenChange={setReview} busy={busy} error={error} title="确认发送合作邀请？"
      description={`将“${brief.title}”修订 ${version} 发送给创作者工作区 ${creatorId.trim()}，关联本方合作方“${selected?.name??''}”。共享需求内容、${shareFacts?'商品事实':'不共享商品事实'}及 ${mediaIds.length} 张已选参考图；其他团队资料不共享。邀请七天内可回应。`}
      confirmLabel="确认发送邀请" onConfirm={()=>void send()}/>
  </>;
}
