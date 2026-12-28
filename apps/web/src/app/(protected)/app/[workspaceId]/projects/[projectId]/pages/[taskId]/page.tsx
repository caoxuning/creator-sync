import type { Metadata } from 'next';
export const metadata: Metadata = { title: '任务详情页' };
import {Suspense} from 'react';
import {WorkspaceDetailPageEditor} from '@/components/creator-production/detail-page-boundary';
import {Loading} from '@/components/ui';
import '@/components/catalog/catalog.css';
import '@/components/brand-workflow/workflow.css';
import '@/components/brand-workflow/workbench.css';

export default async function DetailPageEditorPage({params}:{params:Promise<{workspaceId:string;projectId:string;taskId:string}>}){
  const {projectId,taskId}=await params;
  return <Suspense fallback={<Loading label="正在读取详情页制作"/>}><WorkspaceDetailPageEditor projectId={projectId} taskId={taskId}/></Suspense>;
}
