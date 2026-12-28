'use client';
import Link from 'next/link';
import {Bell} from 'lucide-react';
import {useEffect,useId,useRef,useState} from 'react';
import {InboxTransport,inboxError,isAbort,scopeKey,unreadOut} from './domain';
import './inbox.css';
export type InboxBellProps={workspaceId:string;role:string;userId:string};
export function InboxBell(props:InboxBellProps){
 const scope=scopeKey(props.workspaceId,props.role,props.userId),current=useRef(scope);current.current=scope;
 return <ScopedBell key={scope} {...props} scope={scope} active={()=>current.current===scope}/>;
}
function ScopedBell({workspaceId,scope,active}:InboxBellProps&{scope:string;active:()=>boolean}){
 const [count,setCount]=useState<number|null>(null),[error,setError]=useState(''),tip=useId();
 useEffect(()=>{
  let live=true,blocked=false,generation=0,request:InboxTransport|undefined,timer:number|undefined;
  const stopTimer=()=>{if(timer!==undefined){clearInterval(timer);timer=undefined;}};
  const clear=()=>{generation++;request?.close();};
  const denied=(broadcast=true)=>{blocked=true;stopTimer();clear();setCount(null);setError('当前通知不可访问');if(broadcast)window.dispatchEvent(new CustomEvent('inbox:denied',{detail:{scope}}));};
  const refresh=async()=>{
   clear();if(document.hidden||blocked||!live||!active())return;
   const ticket=generation;request=new InboxTransport(()=>live&&active()&&generation===ticket,()=>denied());
   try{const out=unreadOut(await request.request(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}/inbox/unread`));if(live&&active()&&generation===ticket){setCount(out.unread_count);setError('');}}
   catch(e){if(!isAbort(e)&&live&&active()&&generation===ticket)setError(inboxError(e));}
  };
  const changed=(e:Event)=>{if((e as CustomEvent).detail?.scope===scope)void refresh();};
  const startTimer=()=>{if(!blocked&&!document.hidden&&timer===undefined)timer=window.setInterval(()=>{void refresh();},15000);};
  const visibility=()=>{if(document.hidden){stopTimer();clear();}else{void refresh();startTimer();}};
  const expire=()=>{blocked=true;stopTimer();clear();if(live&&active()){setCount(null);setError('登录已失效');}};
  const refusal=(e:Event)=>{if(active()&&(e as CustomEvent).detail?.scope===scope)denied(false);};
  void refresh();startTimer();
  document.addEventListener('visibilitychange',visibility);window.addEventListener('inbox:changed',changed);window.addEventListener('inbox:denied',refusal);window.addEventListener('bcp:unauthenticated',expire);
  return()=>{live=false;clear();stopTimer();document.removeEventListener('visibilitychange',visibility);window.removeEventListener('inbox:changed',changed);window.removeEventListener('inbox:denied',refusal);window.removeEventListener('bcp:unauthenticated',expire);};
 },[workspaceId,scope]); // active reads the parent scope ref, not a captured identity.
 const label=`通知与待办，${count===null?'未读数未知':count+'条未读'}`;
 return <span className="InboxBell tooltip-anchor"><Link href={`/app/${encodeURIComponent(workspaceId)}/notifications`} aria-label={label} aria-describedby={error?tip:undefined} title={error||undefined}><Bell size={20} aria-hidden="true"/><span className="InboxBadge" aria-hidden="true">{count===null?'—':count>99?'99+':count}</span></Link><span className="tooltip" role={error?'tooltip':undefined} aria-hidden={error?undefined:true} id={tip}>{error||'通知与待办'}</span></span>;
}
