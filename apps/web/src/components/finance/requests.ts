import {useCallback,useLayoutEffect,useRef} from 'react';
import {ApiError} from '../../lib/api';
import {pageRequest} from '../detail-page/request';
import type {FinanceWorkspace,Project,Request} from './types';

export function financeWorkspace(value:unknown):FinanceWorkspace {
  const row=value as FinanceWorkspace;
  const amount=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
  const text=(v:unknown)=>typeof v==='string';
  const reason=(v:unknown)=>v===null||text(v);
  const summaryKeys=['budget_minor','receivable_minor','payable_minor','received_minor','paid_minor','remaining_receivable_minor','remaining_payable_minor'] as const;
  const valid=!!row&&text(row.project?.id)&&text(row.project?.title)&&text(row.project?.status)&&amount(row.budget?.version)&&text(row.budget?.notes)
    &&['outsourcing','production','licensing','other'].every(k=>amount(row.budget?.categories?.[k as keyof typeof row.budget.categories])&&row.budget.categories[k as keyof typeof row.budget.categories]<=1000000000000)
    &&summaryKeys.every(k=>amount(row.summary?.[k]))&&Array.isArray(row.entries)&&row.entries.length<=500
    &&row.entries.every(e=>e&&text(e.id)&&amount(e.version)&&e.version>0&&['receivable','payable'].includes(e.kind)&&['outsourcing','production','licensing','other'].includes(e.category)&&text(e.title)&&amount(e.amount_minor)&&e.amount_minor>0&&e.amount_minor<=1000000000000&&text(e.due_date)&&text(e.counterparty)&&text(e.notes)&&typeof e.voided==='boolean'&&reason(e.void_reason)&&text(e.created_at)&&amount(e.settled_minor)&&amount(e.remaining_minor)&&Array.isArray(e.settlements)&&e.settlements.length<=100
      &&e.settlements.every(s=>s&&text(s.id)&&amount(s.amount_minor)&&s.amount_minor>0&&s.amount_minor<=1000000000000&&text(s.paid_on)&&text(s.reference)&&text(s.notes)&&typeof s.voided==='boolean'&&reason(s.void_reason)&&text(s.created_at)));
  if(!valid)throw new ApiError(0,'invalid_response','财务响应不完整，不能确认结果。');
  return row;
}

export function financeError(e:unknown){
  const messages:Record<string,string>={finance_version_conflict:'版本冲突，请核对当前项目。',finance_request_conflict:'请求编号冲突，请核对已登记记录。',finance_overpayment:'金额超过当前未结余额。',finance_has_settlements:'事项仍有有效收付，须先逐笔作废。',finance_locked:'记录已作废或不可办理。',finance_limit:'记录数量已达上限。',finance_not_found:'项目或事项不存在或已不可访问。'};
  return e instanceof ApiError?messages[e.code]??e.message:e instanceof Error?e.message:'操作未完成。';
}
export function useFinanceRequest(scopeActive:()=>boolean,onDenied:(message?:string)=>void){
  const live=useRef(false),expired=useRef(false),controllers=useRef(new Set<AbortController>()),scope=useRef(scopeActive),denied=useRef(onDenied);
  scope.current=scopeActive;denied.current=onDenied;
  useLayoutEffect(()=>{live.current=true;const pending=controllers.current;const stop=()=>{expired.current=true;pending.forEach(c=>c.abort());denied.current();};window.addEventListener('bcp:unauthenticated',stop);return()=>{live.current=false;pending.forEach(c=>c.abort());window.removeEventListener('bcp:unauthenticated',stop);};},[]);
  const request:Request=useCallback(async<T,>(path:string,options={})=>{
    const opts=options as {method?:string;body?:unknown;active?:()=>boolean},controller=new AbortController();controllers.current.add(controller);
    const current=()=>live.current&&!expired.current&&scope.current()&&(opts.active?.()??true);
    let timedOut=false;const timer=setTimeout(()=>{timedOut=true;controller.abort();},20000);
    try{const result=await pageRequest<T>(path,{...opts,signal:controller.signal,active:current});if(result===null)throw new ApiError(0,'unknown_response','响应无法确认，请核对。');return result;}
    catch(e){if(!current())throw new DOMException('Expired','AbortError');if(e instanceof ApiError&&[403,404].includes(e.status)){expired.current=true;denied.current(e.status===404?'当前项目不存在或已不可访问，内部财务数据已清空。':undefined);controllers.current.forEach(c=>c.abort());}if(timedOut)throw new ApiError(0,'timeout','请求超时，结果未知。');throw e;}
    finally{clearTimeout(timer);controllers.current.delete(controller);}
  },[]);return request;
}
export async function projectPages(request:Request,base:string,active:()=>boolean){
  const rows:Project[]=[];
  for(let offset=0;offset<100000;){const p=await request<{items:Project[];total:number}>(`${base}/projects?limit=24&offset=${offset}`,{active});if(!Array.isArray(p.items)||!Number.isSafeInteger(p.total)||p.total<0||p.items.length>24)throw Error('项目分页响应无效。');rows.push(...p.items);offset+=p.items.length;if(offset>=p.total)return rows;if(!p.items.length)throw Error('项目列表不完整。');}
  throw Error('项目列表过大，请缩小范围。');
}
