import type { Metadata } from 'next';
export const metadata: Metadata = { title: '创作详情' };
import {Suspense} from 'react';
import {WorkspaceCreative} from '@/components/creator-production/creative-boundary';
import {Loading} from '@/components/ui';
import '@/components/catalog/catalog.css';
import '@/components/brand-workflow/workflow.css';
import '@/components/brand-workflow/workbench.css';

export default async function CreativePage({params}:{params:Promise<{workspaceId:string;projectId:string}>}){
  const {projectId}=await params;
  return <Suspense fallback={<Loading label="正在读取策划与分镜"/>}><WorkspaceCreative id={projectId}/></Suspense>;
}
