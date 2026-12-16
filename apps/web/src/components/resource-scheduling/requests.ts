import {useCallback,useLayoutEffect,useRef,useState} from 'react';
import {pageRequest} from '../detail-page/request';
import {ApiError,errorMessage} from '../../lib/api';
import type {Command,Page,Request} from './types';

export function schedulingError(reason:unknown) {
  const messages:Record<string,string>={resource_version_conflict:'资源版本已变化。',resource_request_conflict:'原请求编号已对应其他内容，请核对历史记录。',resource_in_use:'资源仍有未来预约，须先取消或改期。',resource_ineligible:'资源已归档或人员不符合资格。',schedule_conflict:'登记时段发生冲突，全部资源均未预约成功。',schedule_target_invalid:'关联项目或任务已不可执行。',schedule_deadline:'预约超出关联项目或任务交期。',booking_locked:'预约已取消或不可改期。',booking_history_limit:'预约历史已达到上限。'};
  return reason instanceof ApiError?messages[reason.code]??errorMessage(reason):reason instanceof Error?reason.message:'操作未完成。';
}
export function useSchedulingRequest(scopeActive:()=>boolean) {
  const mounted=useRef(false),expired=useRef(false),controllers=useRef(new Set<AbortController>()),scope=useRef(scopeActive);
  scope.current=scopeActive;
  useLayoutEffect(()=>{
    mounted.current=true;const pending=controllers.current;
    const stop=()=>{expired.current=true;for(const c of pending)c.abort();};
    window.addEventListener('bcp:unauthenticated',stop);
    return()=>{mounted.current=false;for(const c of pending)c.abort();window.removeEventListener('bcp:unauthenticated',stop);};
  },[]);
  const request:Request=useCallback(async<T,>(path:string,options:{method?:string;body?:unknown;active?:()=>boolean}={})=>{
    const controller=new AbortController();controllers.current.add(controller);
    const active=()=>mounted.current&&!expired.current&&scope.current()&&!controller.signal.aborted&&(options.active?.()??true);
    try{return await pageRequest<T>(path,{...options,signal:controller.signal,active});}finally{controllers.current.delete(controller);}
  },[]);
  return request;
}
export async function allPages<T>(request:Request,path:string,limit:number,active:()=>boolean=()=>true):Promise<T[]> {
  const items:T[]=[];
  for(let offset=0;offset<100_000;){
    const page=await request<Page<T>>(`${path}${path.includes('?')?'&':'?'}limit=${limit}&offset=${offset}`,{active});
    if(!Array.isArray(page.items)||!Number.isSafeInteger(page.total)||page.total<0)throw Error('分页响应无效，无法确认完整列表。');
    items.push(...page.items);offset+=page.items.length;
    if(offset>=page.total)return items;
    if(!page.items.length)throw Error('分页列表不完整，请刷新核对。');
  }
  throw Error('列表过大，未加载完整内容；请缩小查询范围。');
}
export function useSchedulingCommand(request:Request) {
  const [command,setCommand]=useState<Command|null>(null),[retry,setRetry]=useState<Command|null>(null),[busy,setBusy]=useState(false),latch=useRef(false);
  const mounted=useRef(true);
  useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  function propose(c:Command){if(!latch.current&&!retry)setCommand(c);}
  async function execute(){
    const c=command;if(!c||c.blocked||latch.current)return;
    if(!c.unknown&&c.validate&&!c.validate()){setCommand({...c,blocked:true,error:'版本或权限已变化，本次确认停用。输入保留，请重新检查。'});void c.recover?.();return;}
    latch.current=true;setBusy(true);
    try{
      await request(c.path,{method:c.method??'POST',body:c.body});
      if(!mounted.current)return;setCommand(null);setRetry(null);c.after();
    }catch(reason){
      if(!mounted.current||reason instanceof Error&&reason.name==='AbortError')return;
      const conflict=reason instanceof ApiError&&reason.status===409,denied=reason instanceof ApiError&&[401,403,404].includes(reason.status),unknown=!(reason instanceof ApiError)||reason.status===0||reason.status>=500;
      const next={...c,unknown,blocked:conflict||denied||unknown&&!c.create,error:`${schedulingError(reason)} ${unknown?(c.create?'结果未知，仅可重试完全相同的原请求。':'结果未知，请核对最新记录与历史，不可盲重试。'):conflict?'本次确认已停用，输入保留，正在刷新并重新检查。':''}`};
      setCommand(next);setRetry(unknown&&c.create?next:null);
      if(conflict||denied||unknown&&!c.create)void c.recover?.(reason);
    }finally{if(mounted.current){latch.current=false;setBusy(false);}}
  }
  return {command,retry,busy,propose,execute,close:()=>{if(!latch.current)setCommand(null);},replay:()=>{if(retry&&!latch.current)setCommand(retry);}};
}
