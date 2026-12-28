import type { Metadata } from 'next';
export const metadata: Metadata = { title: '预算与收支' };
import {Suspense} from 'react';
import {FinancePage} from '../../../../../components/finance/page';

export default function Page() {
  return <Suspense><FinancePage/></Suspense>;
}
