'use client';
import Link from 'next/link';
import {useAll} from '../brand-workflow/shared';
import {Loading,LoadError} from '../ui';
import {money} from '@/lib/brand-workflow';
import {cooperationStatus,latestQuote,statusLabels,quoteUnit} from './domain';
import {CandidateFilters,useCandidateFilters,quoteAvailability,availabilityLabels} from './candidate-filters';
import {QuoteLines} from './quote-lines';
import type {Cooperation} from './types';

export function CandidateComparison({workspaceId,briefId}:{workspaceId:string;briefId:string}){
  const rows=useAll<Cooperation>(`/workspaces/${workspaceId}/cooperations?brief_id=${briefId}`);
  const items=(rows.data?.items??[]).filter(row=>row.brief_id===briefId&&row.brand_workspace_id===workspaceId);
  const filter=useCandidateFilters(items,row=>({status:cooperationStatus(row),name:row.creator_name,availability:quoteAvailability(row)}));
  return <section id="candidate-quote-comparison" aria-label="候选报价比较"><h3>候选报价比较</h3>{rows.loading?<Loading label="正在加载候选报价"/>:rows.error?<LoadError message={rows.error} retry={rows.reload}/>:<>
    <CandidateFilters filter={filter} statuses={statusLabels}/>
    {!filter.items.length?<p className="muted">暂无匹配候选</p>:<div className="coop-compare-scroll" role="region" aria-label="候选报价比较" tabIndex={0}><table className="coop-compare-table"><caption>本需求各候选最新公开报价</caption><thead><tr><th scope="col">候选 / 状态</th><th scope="col">总价 / 数量</th><th scope="col">期限 / 修订</th><th scope="col">有效期</th><th scope="col">固定明细 / 方案</th></tr></thead><tbody>{filter.items.map(row=>{
      const q=latestQuote(row.quotes.filter(q=>q.status!=='draft'));
      return <tr key={row.id}><td><Link href={`/app/${workspaceId}/cooperations/${row.id}`}>{row.creator_name}</Link><div>{statusLabels[cooperationStatus(row)]}</div><div>{availabilityLabels[quoteAvailability(row)]}</div></td>
        {q?<><td>{money(q.amount_minor)}<div>{q.quantity} {quoteUnit(row.shared_brief?.content_type??'')}</div></td><td>{q.due_date}<div>修改 {q.revision_limit} 次</div><div>第 {q.sequence} 版 · 修订 {q.version}</div></td><td>{q.valid_until?new Date(q.valid_until).toLocaleString('zh-CN',{hour12:false}):'未设置'}</td><td><QuoteLines items={q.line_items}/><p>{q.scope}</p></td></>:<td colSpan={4}>尚无公开报价</td>}
      </tr>;
    })}</tbody></table></div>}
  </>}</section>;
}
