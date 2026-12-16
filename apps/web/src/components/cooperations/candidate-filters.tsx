'use client';
import {useState} from 'react';
import type {Cooperation} from './types';
import {cooperationStatus,latestQuote,quoteExpired} from './domain';
import './cooperations.css';

export const availabilityLabels:Record<string,string>={none:'尚无公开报价',available:'可确认',expired:'报价已过期',revision:'待修订',confirmed:'已成交',closed:'已关闭'};
export function quoteAvailability(row?:Cooperation){
  if(!row)return 'none';
  const status=cooperationStatus(row),q=latestQuote(row.quotes);
  if(status==='confirmed')return 'confirmed';
  if(['declined','revoked','expired'].includes(status))return 'closed';
  if(!q||q.status==='draft')return 'none';
  if(quoteExpired(q))return 'expired';
  return q.status==='submitted'?'available':'revision';
}
export type CandidateFields={status:string;name:string;availability:string};
export function useCandidateFilters<T>(items:readonly T[],fields:(item:T)=>CandidateFields,initialOffset=0){
  const [status,setStatus]=useState(''),[name,setName]=useState(''),[availability,setAvailability]=useState(''),[offset,setOffset]=useState(initialOffset);
  const filtered=items.filter(item=>{const f=fields(item);return (!status||f.status===status)&&(!name||f.name.toLocaleLowerCase().includes(name.trim().toLocaleLowerCase()))&&(!availability||f.availability===availability);});
  const start=Math.min(offset,Math.max(0,Math.ceil(filtered.length/24)-1)*24);
  return {status,name,availability,setStatus:(v:string)=>{setStatus(v);setOffset(0);},setName:(v:string)=>{setName(v);setOffset(0);},setAvailability:(v:string)=>{setAvailability(v);setOffset(0);},offset:start,setOffset,total:items.length,matched:filtered.length,items:filtered.slice(start,start+24)};
}
type FilterState=Pick<ReturnType<typeof useCandidateFilters>,'status'|'name'|'availability'|'setStatus'|'setName'|'setAvailability'|'offset'|'setOffset'|'total'|'matched'>;
export function CandidateFilters({filter,statuses,statusLabel='邀请状态'}:{filter:FilterState;statuses:Record<string,string>;statusLabel?:string}){
  return <><div className="coop-candidate-filters">
    <label>{statusLabel}<select aria-label={statusLabel} value={filter.status} onChange={e=>filter.setStatus(e.target.value)}><option value="">全部状态</option>{Object.entries(statuses).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    <label>候选名称<input aria-label="候选名称" value={filter.name} onChange={e=>filter.setName(e.target.value)} maxLength={120}/></label>
    <label>报价可用性<select aria-label="报价可用性" value={filter.availability} onChange={e=>filter.setAvailability(e.target.value)}><option value="">全部报价</option>{Object.entries(availabilityLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    <span role="status">匹配 {filter.matched} / {filter.total} 条</span>
  </div>{filter.matched>24&&<nav className="coop-actions" aria-label="筛选结果分页"><button className="button secondary" disabled={filter.offset===0} onClick={()=>filter.setOffset(filter.offset-24)}>上一页</button><span>{filter.offset/24+1} / {Math.ceil(filter.matched/24)}</span><button className="button secondary" disabled={filter.offset+24>=filter.matched} onClick={()=>filter.setOffset(filter.offset+24)}>下一页</button></nav>}</>;
}
