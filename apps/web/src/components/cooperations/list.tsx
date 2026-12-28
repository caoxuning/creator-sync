'use client';

import Link from 'next/link';
import {useSearchParams, useRouter} from 'next/navigation';
import {useEffect, useState} from 'react';
import {ArrowUpRight, Inbox, RefreshCw} from 'lucide-react';
import {useWorkspace} from '../shell';
import {DateText, Empty, IconAction, Loading, LoadError} from '../ui';
import {cooperationListHref} from '@/lib/workspace-entry';
import {money, clampPageOffset} from '@/lib/brand-workflow';
import {cooperationStatus, latestQuote, quoteStatusLabels, statusLabels} from './domain';
import './cooperations.css';
import {useAll} from '../brand-workflow/shared';
import type {Cooperation} from './types';
import {CandidateFilters,useCandidateFilters,quoteAvailability} from './candidate-filters';

export function CooperationsListPage() {
  const {workspace} = useWorkspace();
  return <CooperationsList key={`${workspace.id}:${workspace.role}`}/>;
}

export function CooperationsList({home = false,embedded = false}: {home?: boolean;embedded?:boolean}) {
  const {workspace} = useWorkspace();
  const creator = workspace.kind === 'creator';
  const params = useSearchParams();
  const router = useRouter();
  const rawOffset = Number(params.get('offset') ?? 0);
  const offset = Number.isSafeInteger(rawOffset) && rawOffset >= 0 && rawOffset % 24 === 0 ? rawOffset : 0;
  const rows = useAll<Cooperation>(`/workspaces/${encodeURIComponent(workspace.id)}/cooperations`);
  const filter=useCandidateFilters(rows.data?.items??[],row=>({status:cooperationStatus(row),name:creator?row.brand_name:row.creator_name,availability:quoteAvailability(row)}),offset);
  const corrected = rows.data ? clampPageOffset(offset,rows.data.items.length) : offset;
  useEffect(() => {
    if (corrected !== offset) router.replace(`${home ? `/app/${workspace.id}/${workspace.role === 'member' ? 'work' : 'overview'}` : cooperationListHref(workspace.id)}${corrected ? `?offset=${corrected}` : ''}`);
  },[corrected,offset,router,workspace.id,workspace.role,home]);
  // Pending expiry can change while the list stays open.
  const [,tick] = useState(0);
  useEffect(() => {const timer=setInterval(()=>tick(value=>value+1),30000);return ()=>clearInterval(timer);},[]);
  const items = filter.items;
  const title = home ? workspace.role === 'member' ? '团队协作' : '工作台' : '合作邀请';
  return <section className={embedded ? "coop-page coop-embedded" : "coop-page"}>
    {!embedded&&<header className="brand-page-heading coop-heading">
      <div><span className="brand-kicker">{workspace.name}</span><h1>{title}</h1></div>
      <div className="coop-actions">
        {home && <Link className="button secondary" href={`/app/${workspace.id}/profile`}>创作者档案<ArrowUpRight size={16}/></Link>}
        <IconAction label="刷新合作邀请" disabled={rows.loading} onClick={rows.reload}><RefreshCw size={18}/></IconAction>
      </div>
    </header>}
    {home && <div className="coop-section-heading"><h2>合作邀请</h2><Link className="text-link" href={cooperationListHref(workspace.id)}>全部邀请<ArrowUpRight size={16}/></Link></div>}
    {rows.loading || corrected !== offset ? <Loading label="正在加载合作邀请"/> : rows.error ? <LoadError message={rows.error} retry={rows.reload}/> : <>
      <CandidateFilters filter={filter} statuses={statusLabels}/>
      <div className="coop-list-caption"><span>{filter.matched} 条邀请</span><span>{creator ? '邀请品牌' : '受邀创作者'}</span></div>
      {!items.length ? <Empty icon={<Inbox size={28}/>} title="暂无合作邀请"/> : <div className="coop-list">
        {items.map(item => {
          const quote = latestQuote(item.quotes);
          const status = cooperationStatus(item);
          return <Link className="coop-list-row" key={item.id} href={`/app/${workspace.id}/cooperations/${encodeURIComponent(item.id)}${filter.offset ? `?offset=${filter.offset}` : ''}`}>
            <div className="coop-list-title"><span className="coop-counterparty">{creator ? item.brand_name : item.creator_name}</span><h2>{item.title}</h2><span className="muted">更新于 <DateText value={item.updated_at}/></span></div>
            <div className="coop-list-quote">{quote ? <><strong>{money(quote.amount_minor)}</strong><span>{quoteStatusLabels[quote.status]} · 第 {quote.sequence} 版</span></> : <span className="muted">尚无报价</span>}</div>
            <div className="coop-list-state"><span className={`coop-status coop-status-${status}`}>{statusLabels[status]}</span>{status === 'pending' && <span className="muted">有效至 <DateText value={item.expires_at}/></span>}</div>
            <ArrowUpRight size={18} aria-hidden="true"/>
          </Link>;
        })}
      </div>}
    </>}
  </section>;
}
