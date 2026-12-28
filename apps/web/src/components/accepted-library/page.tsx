'use client';
import {useEffect,useRef} from 'react';
import {useSearchParams} from 'next/navigation';
import {useSession} from '../session';
import {useWorkspace} from '../shell';
import {Loading} from '../ui';
import {LibraryContent} from './content';
import {libraryUuid} from './domain';
import './library.css';

export function AcceptedLibraryPage(){
  const {workspace}=useWorkspace(),{user,loading}=useSession(),params=useSearchParams();
  const scope=`${workspace.id}:${workspace.kind}:${workspace.role}:${user?.id??''}:${loading}`,current=useRef(scope);current.current=scope;
  const previous=useRef(workspace.id),ignored=useRef<string|null>(null),candidate=`${params.get('target_kind')??''}:${params.get('target_id')??''}:${params.get('reuse_id')??''}:${params.get('asset')??''}`;
  if(previous.current!==workspace.id){previous.current=workspace.id;ignored.current=candidate;}
  if(ignored.current!==null&&candidate!==ignored.current)ignored.current=null;
  useEffect(()=>{if(ignored.current!==null){const url=new URL(location.href);url.searchParams.delete('target_kind');url.searchParams.delete('target_id');url.searchParams.delete('reuse_id');url.searchParams.delete('asset');history.replaceState(null,'',url.pathname+url.search+url.hash);}},[workspace.id]);
  const kind=params.get('target_kind')??'',id=params.get('target_id')??'';
  const target=ignored.current===null&&['project','plan_item'].includes(kind)&&libraryUuid(id)?{kind,id}:null;
  const rawAsset=params.get('asset')??'',assetId=ignored.current===null&&libraryUuid(rawAsset)?rawAsset:'';
  const rawReuse=params.get('reuse_id')??'',reuseId=!assetId&&ignored.current===null&&libraryUuid(rawReuse)?rawReuse:'';
  if(!user||loading)return <Loading label="正在确认登录状态"/>;
  return <LibraryContent key={scope} base={`/workspaces/${workspace.id}/library`} role={workspace.role} userId={user.id} kind={workspace.kind} target={target} reuseId={reuseId} assetId={assetId} scopeActive={()=>current.current===scope}/>;
}
