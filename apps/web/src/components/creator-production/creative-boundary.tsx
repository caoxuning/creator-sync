'use client';

import Link from 'next/link';
import {ArrowLeft} from 'lucide-react';
import {useWorkspace} from '../shell';
import {useSession} from '../session';
import {CreativePanel} from '../creative-planning/panel';

export function WorkspaceCreative({id}:{id:string}){
  const {workspace}=useWorkspace(),{user}=useSession();
  const base=`/workspaces/${workspace.id}/${workspace.kind==='creator'?'production':'brand'}/projects/${encodeURIComponent(id)}`;
  return <section className="cat-scope brand-page bw-page">
    <Link className="bw-back" href={`/app/${workspace.id}/projects/${encodeURIComponent(id)}`}><ArrowLeft size={16} aria-hidden="true"/>返回合作项目</Link>
    <CreativePanel key={`${base}:${user?.id}:${workspace.role}`} base={base}/>
  </section>;
}
