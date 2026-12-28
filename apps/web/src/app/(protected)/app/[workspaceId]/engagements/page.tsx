import type { Metadata } from 'next';
export const metadata: Metadata = { title: '总体项目' };
import {Suspense} from 'react';
import {Engagements} from '@/components/engagements/engagements';
import {Loading} from '@/components/ui';
import '@/components/catalog/catalog.css';
import '@/components/brand-workflow/workflow.css';
import '@/components/engagements/engagements.css';

export default function Page() {
  return <Suspense fallback={<Loading/>}><Engagements/></Suspense>;
}
