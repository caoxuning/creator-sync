'use client';
import {useEffect,useRef} from 'react';
import {useSearchParams} from 'next/navigation';
import {useSession} from '../session';
import {useWorkspace} from '../shell';
import {Loading} from '../ui';
import {FinanceContent} from './content';
import './finance.css';

export function FinancePage(){
  const {workspace}=useWorkspace(),{user,loading}=useSession(),params=useSearchParams();
  const queryWorkspace=useRef(workspace.id),ignoredQuery=useRef<string|null>(null),scope=`${workspace.id}:${workspace.kind}:${workspace.role}:${user?.id??''}:${loading}`,current=useRef(scope);current.current=scope;
  const candidate=params.get('project_id');
  if(queryWorkspace.current!==workspace.id){queryWorkspace.current=workspace.id;ignoredQuery.current=candidate;}
  if(candidate!==ignoredQuery.current)ignoredQuery.current=null;
  const raw=candidate===ignoredQuery.current?'':candidate??'';
  useEffect(()=>{if(ignoredQuery.current!==null){const url=new URL(location.href);if(url.searchParams.get('project_id')===ignoredQuery.current){url.searchParams.delete('project_id');history.replaceState(null,'',url.pathname+url.search+url.hash);}}},[workspace.id]);
  const projectId=/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(raw)?raw:'';
  if(!user||loading)return <Loading label="正在确认登录状态"/>;
  return <FinanceContent key={scope} base={`/workspaces/${workspace.id}/finance`} role={workspace.role} projectId={projectId} scopeActive={()=>current.current===scope}/>;
}
