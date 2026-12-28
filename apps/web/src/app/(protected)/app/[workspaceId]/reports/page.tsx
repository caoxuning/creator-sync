import type { Metadata } from 'next';
export const metadata: Metadata = { title: '经营统计' };
import {Suspense} from 'react';
import {ReportsPage} from '../../../../../components/reporting/page';

export default function Page(){
  return <Suspense><ReportsPage/></Suspense>;
}
