import type { Metadata } from 'next';
export const metadata: Metadata = { title: '合作项目' };
import { Suspense } from 'react';
import { WorkspaceProjects } from '@/components/creator-production/boundary';
import { Loading } from '@/components/ui';
import '@/components/catalog/catalog.css';
import '@/components/brand-workflow/workflow.css';
import '@/components/brand-workflow/workbench.css';

export default function ProjectsPage() { return <Suspense fallback={<Loading label="正在加载项目" />}><WorkspaceProjects /></Suspense>; }
