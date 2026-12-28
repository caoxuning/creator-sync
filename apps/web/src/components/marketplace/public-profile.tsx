'use client';

import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useState,useRef} from 'react';
import {Save,Upload,EyeOff} from 'lucide-react';
import {api} from '@/lib/api';
import {useResource} from '@/lib/use-resource';
import {useWorkspace} from '../shell';
import {ConfirmDialog,Loading,LoadError} from '../ui';
import type {Page,PublicListing} from './types';
import type {ProfileDraft,ProfileSnapshot} from './profile-types';
import {creatorError} from './listing-editor';

export function ProfileManager(){
  const {workspace}=useWorkspace();
  const path=`/workspaces/${workspace.id}/marketplace/profile`;
  const resource=useResource<ProfileDraft>(path);
  if(resource.loading)return <Loading/>;
  if(resource.error)return <LoadError message={resource.error} retry={resource.reload}/>;
  return resource.data?<ProfileEditor key={`${workspace.id}:${workspace.role}:${resource.data.version}`} data={resource.data} path={path} manager={['owner','admin'].includes(workspace.role)} reload={resource.reload}/>:null;
}

function ProfileEditor({data,path,manager,reload}:{data:ProfileDraft;path:string;manager:boolean;reload:()=>void}){
  const [name,setName]=useState(data.draft?.display_name??'');
  const [description,setDescription]=useState(data.draft?.description??'');
  const [specialties,setSpecialties]=useState(data.draft?.specialties.join('\n')??'');
  const [command,setCommand]=useState<'save'|'publish'|'unpublish'|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
  const latch=useRef(false);
  async function submit(){
    if(latch.current||!command)return;
    latch.current=true;setBusy(true);setError(null);
    try{
      await api(path+(command==='save'?'':`/${command}`),{method:command==='save'?'PUT':'POST',body:command==='save'?{version:data.version,payload:{display_name:name,description,specialties:specialties.split('\n').map(s=>s.trim()).filter(Boolean)}}:command==='publish'?{version:data.version,rights_confirmed:true}:{version:data.version}});
      setCommand(null);reload();
    }catch(e){setError(creatorError(e));}finally{latch.current=false;setBusy(false);}
  }
  return <><div className="market-page-heading"><h2>公开资料</h2>{data.published&&<Link href={`/discover/profiles/${data.published.workspace_id}`}>查看已发布资料</Link>}</div>
    <form className="market-profile-form" onSubmit={e=>{e.preventDefault();setError(null);setCommand('save');}}><fieldset disabled={!manager||busy}><div className="field"><label htmlFor="public-name">公开名称</label><input id="public-name" value={name} maxLength={120} required onChange={e=>setName(e.target.value)}/></div><div className="field"><label htmlFor="public-description">公开介绍</label><textarea id="public-description" rows={6} maxLength={4000} value={description} onChange={e=>setDescription(e.target.value)}/></div><div className="field"><label htmlFor="public-specialties">专业领域（每行一项，最多12项）</label><textarea id="public-specialties" rows={3} value={specialties} onChange={e=>setSpecialties(e.target.value)}/></div>
    {manager&&<div className="market-profile-actions"><button className="cat-button" type="submit"><Save size={16}/>保存草稿</button><button className="cat-button primary" type="button" disabled={!data.version} onClick={()=>{setError(null);setCommand('publish');}}><Upload size={16}/>发布已保存草稿</button>{data.published&&<button className="cat-button" type="button" onClick={()=>{setError(null);setCommand('unpublish');}}><EyeOff size={16}/>撤下资料</button>}</div>}</fieldset></form>
    <ConfirmDialog open={command!==null} onOpenChange={open=>{if(!open)setCommand(null);}} title={command==='save'?'保存公开资料草稿':command==='publish'?'发布公开资料':'撤下公开资料'} description={command==='save'?`保存“${name}”为私有草稿，不改变已发布资料。`:command==='publish'?`将已保存草稿“${data.draft?.display_name}”及介绍和专业领域公开给所有访客，确认有权公开这些内容。表单未保存的修改不会发布。`:'撤下后访客不能再读取此资料；已被他人保存的副本无法追回。'} confirmLabel={command==='save'?'确认保存':command==='publish'?'确认公开':'确认撤下'} busy={busy} error={error} onConfirm={()=>void submit()} danger={command==='unpublish'}/>
  </>;
}

export function PublicProfiles({id}:{id?:string}){
  const pathname=usePathname();
  const [kind,setKind]=useState('creator'),[q,setQ]=useState(''),[offset,setOffset]=useState(0);
  const list=useResource<Page<ProfileSnapshot>>(id?null:`/marketplace/profiles?kind=${kind}&q=${encodeURIComponent(q)}&offset=${offset}&limit=24`);
  const detail=useResource<ProfileSnapshot>(id?`/marketplace/profiles/${encodeURIComponent(id)}`:null);
  const listings=useResource<Page<PublicListing>>(id?`/marketplace/listings?workspace_id=${encodeURIComponent(id)}&limit=100`:null);
  return <div className="cat-scope market-public"><header className="market-public-header"><Link className="market-brand" href="/discover">品牌内容合作平台</Link><nav aria-label="公开门户导航"><Link href="/discover" aria-current={pathname?.startsWith('/discover/profiles')?undefined:'page'}>作品与需求</Link><Link href="/discover/profiles" aria-current={pathname?.startsWith('/discover/profiles')?'page':undefined}>品牌与创作者</Link></nav></header><main className={`market-public-main${id?' market-profile-detail':''}`}>
    {id?<>{detail.loading?<Loading/>:detail.error?<LoadError message={detail.error} retry={detail.reload}/>:detail.data&&<><h1>{detail.data.payload.display_name}</h1><p className="market-description">{detail.data.payload.description}</p><ul>{detail.data.payload.specialties.map((s,i)=><li key={i}>{s}</li>)}</ul><h2>已发布内容</h2>{listings.loading?<Loading/>:listings.error?<LoadError message={listings.error} retry={listings.reload}/>:<div className="market-profile-results">{listings.data?.items.map(item=><Link key={item.id} href={`/discover/${item.id}`}>{item.payload.title}</Link>)}{!listings.data?.items.length&&<p>暂无公开内容</p>}</div>}</>}</>:<><h1>品牌与创作者</h1><div className="market-filters"><input aria-label="搜索公开资料" maxLength={120} value={q} onChange={e=>{setQ(e.target.value);setOffset(0);}}/><select aria-label="资料类型" value={kind} onChange={e=>{setKind(e.target.value);setOffset(0);}}><option value="creator">创作者</option><option value="client">品牌</option></select></div>{list.loading?<Loading/>:list.error?<LoadError message={list.error} retry={list.reload}/>:<><div className="market-profile-results">{list.data?.items.map(item=><article key={item.workspace_id}><h2><Link href={`/discover/profiles/${item.workspace_id}`}>{item.payload.display_name}</Link></h2><p>{item.payload.description}</p><span>{item.payload.specialties.join(' · ')}</span></article>)}{!list.data?.items.length&&<p>暂无已发布资料</p>}</div><footer className="market-pagination"><span>{list.data?.total??0} 项</span><button className="cat-button" disabled={offset===0} onClick={()=>setOffset(offset-24)}>上一页</button><button className="cat-button" disabled={offset+24>=(list.data?.total??0)} onClick={()=>setOffset(offset+24)}>下一页</button></footer></>}</>}
  </main></div>;
}
