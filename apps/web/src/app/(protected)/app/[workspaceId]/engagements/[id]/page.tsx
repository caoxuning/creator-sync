import type { Metadata } from 'next';
export const metadata: Metadata = { title: '总体项目详情' };
import {Suspense} from 'react';
import {Engagements} from '@/components/engagements/engagements';
import {Loading} from '@/components/ui';
import '@/components/catalog/catalog.css';
import '@/components/brand-workflow/workflow.css';
import '@/components/engagements/engagements.css';

export default async function Page({params}: {params: Promise<{id: string}>}) {
  const {id}=await params;
  return <Suspense fallback={<Loading/>}><Engagements id={id}/></Suspense>;
}
