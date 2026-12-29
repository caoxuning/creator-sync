'use client';

import {useMemo} from 'react';
import Link from 'next/link';
import {ArrowLeft} from 'lucide-react';
import {useWorkspace} from '../shell';
import {useSession} from '../session';
import {Feedback} from '../ui';
import {createBlockGenerationProvider} from '../detail-page/generation-provider';
import {DetailPagePanel} from '../detail-page/panel';

export function WorkspaceDetailPageEditor({projectId,taskId}:{projectId:string;taskId:string}){
  const {workspace}=useWorkspace(),{user}=useSession();
  const base=`/workspaces/${workspace.id}/production/projects/${encodeURIComponent(projectId)}`;
  const endpoint=`${base}/tasks/${encodeURIComponent(taskId)}/page`;
  const generationProvider=useMemo(()=>workspace.kind==='creator'?createBlockGenerationProvider(endpoint):undefined,[workspace.kind,endpoint]);
  if(workspace.kind!=='creator')return <Feedback error="详情页制作仅在创作者工作区内提供。"/>;
  return <section className="cat-scope brand-page bw-page">
    <Link className="bw-back" href={`/app/${workspace.id}/projects/${encodeURIComponent(projectId)}?task=${encodeURIComponent(taskId)}`}><ArrowLeft size={16} aria-hidden="true"/>返回制作任务</Link>
    <DetailPagePanel key={`${base}:${taskId}:${user?.id}:${workspace.role}`} base={base} taskId={taskId} generationProvider={generationProvider}/>
  </section>;
}
