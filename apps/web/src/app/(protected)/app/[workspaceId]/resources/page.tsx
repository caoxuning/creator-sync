import type { Metadata } from 'next';
export const metadata: Metadata = { title: '资源排期' };
import {Suspense} from 'react';
import {Loading} from '@/components/ui';
import {ResourceSchedulingPage} from '@/components/resource-scheduling/page';

export default function ResourcesPage(){
  return <Suspense fallback={<Loading label="正在加载资源排期"/>}><ResourceSchedulingPage/></Suspense>;
}
