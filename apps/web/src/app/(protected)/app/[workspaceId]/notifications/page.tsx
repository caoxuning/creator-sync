import type { Metadata } from 'next';
export const metadata: Metadata = { title: '通知与待办' };
import {Suspense} from 'react';
import {InboxPage} from '../../../../../components/inbox/page';

export default function Page(){
  return <Suspense><InboxPage/></Suspense>;
}
