'use client';

import {useEffect,useRef,useState} from 'react';
import {Download,FileCheck2} from 'lucide-react';
import {ApiError,errorMessage} from '../../lib/api';
import {useSession} from '../session';
import {useWorkspace} from '../shell';
import {DateText,Feedback} from '../ui';
import {PagePreview} from '../detail-page/content';
import type {PageArtifactOut} from './types';
import '../detail-page/detail-page.css';
import './artifact.css';

export type {PageArtifactOut} from './types';
export function ArtifactPreview({artifact,base}:{artifact:PageArtifactOut;base:string}){
  const {user}=useSession(),{workspace}=useWorkspace();
  return <ArtifactContent key={`${base}:${artifact.id}:${user?.id??''}:${workspace.id}:${workspace.kind}:${workspace.role}`} artifact={artifact} base={base} signedIn={!!user}/>;
}
function ArtifactContent({artifact,base,signedIn}:{artifact:PageArtifactOut;base:string;signedIn:boolean}){
  const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[expired,setExpired]=useState(!signedIn);
  const mounted=useRef(false),blocked=useRef(!signedIn),latch=useRef(false),request=useRef<AbortController|null>(null);
  useEffect(()=>{
    mounted.current=true;
    const expire=()=>{blocked.current=true;request.current?.abort();setExpired(true);setBusy(false);setError(null);};
    window.addEventListener('bcp:unauthenticated',expire);
    return()=>{mounted.current=false;request.current?.abort();window.removeEventListener('bcp:unauthenticated',expire);};
  },[]);
  async function download(format:'html'|'zip'){
    if(latch.current||blocked.current||!mounted.current)return;
    const controller=new AbortController();request.current=controller;latch.current=true;setBusy(true);setError(null);
    const active=()=>mounted.current&&!blocked.current&&!controller.signal.aborted;
    try{
      const response=await fetch(`/api/v1${base}/artifact/export/${format}`,{credentials:'same-origin',cache:'no-store',signal:controller.signal});
      if(!active())return;
      if(!response.ok){
        if(response.status===401){window.dispatchEvent(new Event('bcp:unauthenticated'));return;}
        throw new ApiError(response.status,'artifact_export_failed','正式交付下载失败，请核对资源或稍后重试。');
      }
      const blob=await response.blob();if(!active())return;
      const url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download=`detail-page-${artifact.id}.${format}`;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(reason){if(active())setError(errorMessage(reason));}
    finally{if(active()){latch.current=false;setBusy(false);}}
  }
  if(expired)return <Feedback error="登录已失效，请重新登录。"/>;
  return <section className="detail-page page-artifact" aria-label="正式详情页交付">
    <header className="pa-heading"><div className="pa-title"><FileCheck2 size={18} aria-hidden="true"/><h3>{artifact.title}</h3></div><div className="dp-version-meta"><span>详情页 · 1 套</span><span>保存版本 {artifact.version_sequence}</span><span>来源 v{artifact.source_version}</span><DateText value={artifact.created_at}/></div></header>
    <div className="dp-actions">{(['html','zip'] as const).map(format=><button key={format} className="button secondary" disabled={busy} onClick={()=>void download(format)}><Download size={16}/>下载 {format.toUpperCase()}</button>)}</div>
    <Feedback error={error}/>
    <PagePreview value={artifact.content} base={base} cooperation="" imageSrc={block=>block.media_id&&artifact.manifest.some(item=>item.kind===block.kind&&item.id===block.media_id)?`/api/v1${base}/artifact/images/${block.kind}/${encodeURIComponent(block.media_id)}`:''}/>
  </section>;
}
