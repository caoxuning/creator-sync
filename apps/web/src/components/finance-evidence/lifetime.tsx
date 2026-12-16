import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ApiError} from '../../lib/api';
import {pageRequest} from '../detail-page/request';
import {productionNavigationTarget} from '../../lib/production-navigation';
import {ConfirmDialog} from '../ui';
import {MAX_IMAGE,imageTypes} from './domain';
import type {EvidenceScope} from './types';

export function useEvidenceState(p:EvidenceScope,dirty:boolean,busy:boolean){
  const callbacks=useRef(p);callbacks.current=p;
  useEffect(()=>{callbacks.current.onDirtyChange?.(dirty);},[dirty]);
  useEffect(()=>{callbacks.current.onBusyChange?.(busy);},[busy]);
  useEffect(()=>()=>{callbacks.current.onDirtyChange?.(false);callbacks.current.onBusyChange?.(false);},[]);
}

export const ignored=(e:unknown)=>e instanceof Error&&e.name==='AbortError';
export const unknownResult=(e:unknown)=>!(e instanceof ApiError)||e.status===0||e.status>=500;
export const conflict=(e:unknown)=>e instanceof ApiError&&e.status===409;
export function message(e:unknown){return e instanceof Error?e.message:'操作未完成。';}
export function useEvidenceRequest(scopeActive:()=>boolean,clear:()=>void,onDenied?:()=>void){
  const live=useRef(false),expired=useRef(false),scope=useRef(scopeActive),clearRef=useRef(clear),deniedRef=useRef(onDenied),controllers=useRef(new Set<AbortController>());
  scope.current=scopeActive;clearRef.current=clear;deniedRef.current=onDenied;
  const active=useCallback(()=>live.current&&!expired.current&&scope.current(),[]);
  const deny=useCallback(()=>{if(!active())return;expired.current=true;controllers.current.forEach(c=>c.abort());clearRef.current();deniedRef.current?.();},[active]);
  useLayoutEffect(()=>{live.current=true;const aborts=controllers.current;const stop=()=>{if(active())deny();};window.addEventListener('bcp:unauthenticated',stop);return()=>{live.current=false;aborts.forEach(c=>c.abort());window.removeEventListener('bcp:unauthenticated',stop);};},[active,deny]);
  async function run<T>(path:string,options:{method?:string;body?:unknown;active?:()=>boolean;signal?:AbortSignal}={},binary=false):Promise<T>{
    const originalScope=scope.current,controller=new AbortController();controllers.current.add(controller);
    const valid=()=>live.current&&!expired.current&&originalScope()&&!options.signal?.aborted&&(options.active?.()??true);
    const abort=()=>controller.abort();options.signal?.addEventListener('abort',abort,{once:true});
    const check=()=>{if(!valid())throw new DOMException('Expired','AbortError');};
    let timeout=false;const timer=setTimeout(()=>{timeout=true;controller.abort();},20000);
    try{
      check();
      if(!binary){const value=await pageRequest<T>(path,{...options,active:valid,signal:controller.signal});check();return value;}
      const response=await fetch(path,{credentials:'same-origin',cache:'no-store',signal:controller.signal});check();
      if(!response.ok){if(response.status===401)window.dispatchEvent(new Event('bcp:unauthenticated'));throw new ApiError(response.status,'receipt_content','凭据图片读取失败，请核对权限或稍后重试。');}
      if(!imageTypes.includes(response.headers.get('content-type')?.split(';')[0]??'')||Number(response.headers.get('content-length'))>MAX_IMAGE)throw Error('凭据图片格式或大小无效。');
      const blob=await response.blob();check();if(!blob.size||blob.size>MAX_IMAGE)throw Error('凭据图片大小无效。');return blob as T;
    }catch(e){check();if(e instanceof ApiError&&[401,403,404].includes(e.status))deny();if(timeout)throw new ApiError(0,'timeout','请求超时，结果未知。');throw e;}
    finally{clearTimeout(timer);controllers.current.delete(controller);options.signal?.removeEventListener('abort',abort);}
  }
  return {run,active};
}
export function useEvidenceDirty(dirty:boolean,pending:boolean,active:()=>boolean){
  const [leaving,setLeaving]=useState<(()=>void)|null>(null),state=useRef({dirty,pending,active});state.current={dirty,pending,active};
  useEffect(()=>{
    const unload=(e:BeforeUnloadEvent)=>{if(state.current.dirty&&state.current.active()){e.preventDefault();e.returnValue='';}};
    const nav=(e:Event)=>{if(!state.current.dirty||!state.current.active())return;const ev=e as CustomEvent<{href:string;proceed:()=>void}>;if(!productionNavigationTarget(location.href,ev.detail.href))return;e.preventDefault();e.stopImmediatePropagation();setLeaving(()=>ev.detail.proceed);};
    const click=(e:MouseEvent)=>{if(!state.current.dirty||!state.current.active()||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;const a=e.target instanceof Element?e.target.closest('a'):null;if(!a||a.hasAttribute('download'))return;const href=productionNavigationTarget(location.href,a.href,a.target);if(href){e.preventDefault();e.stopImmediatePropagation();setLeaving(()=>()=>{location.href=href;});}};
    window.addEventListener('beforeunload',unload);window.addEventListener('bcp:before-navigation',nav);document.addEventListener('click',click,true);
    return()=>{window.removeEventListener('beforeunload',unload);window.removeEventListener('bcp:before-navigation',nav);document.removeEventListener('click',click,true);};
  },[]);
  useEffect(()=>{window.dispatchEvent(new CustomEvent('bcp:finance-evidence-dirty',{detail:{dirty,pending}}));return()=>{window.dispatchEvent(new CustomEvent('bcp:finance-evidence-dirty',{detail:{dirty:false,pending:false}}));};},[dirty,pending]);
  return <ConfirmDialog open={!!leaving&&dirty&&active()} onOpenChange={open=>{if(!open)setLeaving(null);}} title="离开财务草稿" description="离开后，本次未提交的凭据或商业变更草稿将丢弃。" confirmLabel="丢弃并离开" busy={pending} onConfirm={()=>{const proceed=leaving;setLeaving(null);if(active()&&!pending)proceed?.();}}/>;
}
