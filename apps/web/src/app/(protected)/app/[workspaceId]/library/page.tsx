import type { Metadata } from 'next';
export const metadata: Metadata = { title: '成果资产' };
import {Suspense} from 'react';
import {AcceptedLibraryPage} from '../../../../../components/accepted-library/page';

export default function Page() {
  return <Suspense><AcceptedLibraryPage/></Suspense>;
}
