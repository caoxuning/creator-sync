'use client';

import Link from 'next/link';
import {useEffect, useRef, useState} from 'react';
import {Copy, Save, Settings2} from 'lucide-react';
import {useWorkspace} from '../shell';
import {Feedback, IconAction, Loading, LoadError} from '../ui';
import {useResource} from '@/lib/use-resource';
import {workspaceHome} from '@/lib/workspace-entry';
import {useCooperationWrite} from './use-write';
import type {CreatorProfileOut} from './types';
import './cooperations.css';

export function CreatorProfilePage() {
  const {workspace} = useWorkspace();
  if (workspace.kind !== 'creator') return <section className="coop-page"><h1>创作者档案</h1><Link className="text-link" href={workspaceHome(workspace)}>返回工作台</Link></section>;
  return <Profile key={`${workspace.id}:${workspace.role}`}/>;
}

function Profile() {
  const {workspace}=useWorkspace();
  const resource=useResource<CreatorProfileOut>(`/workspaces/${encodeURIComponent(workspace.id)}/creator-profile`);
  const manager=['owner','admin'].includes(workspace.role);
  const [copyResult,setCopyResult]=useState<string | null>(null);
  const [copyError,setCopyError]=useState<string | null>(null);
  const mounted=useRef(false);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  async function copyId() {
    setCopyError(null);
    setCopyResult(null);
    try {
      await navigator.clipboard.writeText(workspace.id);
      if(mounted.current)setCopyResult('工作区编号已复制');
    } catch {if(mounted.current)setCopyError('复制失败，请选择工作区编号复制。');}
  }
  return <section className="coop-page coop-profile">
    <header className="coop-heading"><div><span className="brand-kicker">{workspace.name}</span><h1>创作者档案</h1></div>{manager && <Link className="button secondary" href={`/app/${workspace.id}/settings`}><Settings2 size={16}/>工作区设置</Link>}</header>
    <div className="coop-identity"><div><span className="muted">工作区编号</span><code className="coop-id">{workspace.id}</code></div><IconAction label="复制工作区编号" onClick={copyId}><Copy size={18}/></IconAction></div>
    <Feedback error={copyError} success={copyResult}/>
    {resource.loading ? <Loading label="正在加载创作者档案"/> : resource.error ? <LoadError message={resource.error} retry={resource.reload}/> : resource.data && <ProfileContent key={`${workspace.id}:${resource.data.version}`} value={resource.data} editable={manager} replace={next=>{resource.replace(next);setCopyError(null);setCopyResult('档案已保存');}}/>}
  </section>;
}

function ProfileContent({value,editable,replace}: {value:CreatorProfileOut;editable:boolean;replace:(profile:CreatorProfileOut)=>void}) {
  const {workspace}=useWorkspace();
  const [specialty,setSpecialty]=useState(value.specialty);
  const [bio,setBio]=useState(value.bio);
  const [email,setEmail]=useState(value.contact_email ?? '');
  const write=useCooperationWrite();
  if (!editable) return <dl className="coop-facts coop-profile-readonly"><div className="coop-wide"><dt>工作区名称</dt><dd>{value.name}</dd></div><div className="coop-wide"><dt>专长</dt><dd>{value.specialty || '未填写'}</dd></div><div className="coop-wide"><dt>简介</dt><dd>{value.bio || '未填写'}</dd></div><div className="coop-wide"><dt>联系邮箱（自填）</dt><dd>{value.contact_email || '未填写'}</dd></div></dl>;
  return <form className="coop-form" onSubmit={event=>{
    event.preventDefault();
    void write.write<CreatorProfileOut>(`/workspaces/${encodeURIComponent(workspace.id)}/creator-profile`,{version:value.version,specialty:specialty.trim(),bio:bio.trim(),contact_email:email.trim()},next=>{
      if(next.workspace_id !== workspace.id){write.setError('档案与当前工作区不一致，请刷新重试。');return;}
      replace(next);
    },'PUT');
  }}>
    <dl className="coop-facts"><div className="coop-wide"><dt>工作区名称</dt><dd>{value.name}</dd></div></dl>
    <fieldset disabled={write.busy}>
      <div className="field coop-wide"><label htmlFor="creator-specialty">专长</label><input id="creator-specialty" maxLength={500} value={specialty} onChange={event=>setSpecialty(event.target.value)}/></div>
      <div className="field coop-wide"><label htmlFor="creator-bio">简介</label><textarea id="creator-bio" maxLength={4000} value={bio} onChange={event=>setBio(event.target.value)}/></div>
      <div className="field coop-wide"><label htmlFor="creator-email">联系邮箱（自填）</label><input id="creator-email" type="email" maxLength={254} value={email} onChange={event=>setEmail(event.target.value)}/></div>
    </fieldset>
    <Feedback error={write.error}/>
    <div className="coop-actions"><button className="button primary" type="submit" disabled={write.busy}><Save size={16}/>{write.busy ? '保存中...' : '保存档案'}</button></div>
  </form>;
}
