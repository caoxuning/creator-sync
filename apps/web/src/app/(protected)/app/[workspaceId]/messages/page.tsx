import type { Metadata } from 'next';
export const metadata: Metadata = { title: '站内会话' };
import {Suspense} from 'react';
import {MessagingPage} from '../../../../../components/messaging/page';

export default function Page(){
  return <Suspense><MessagingPage/></Suspense>;
}
