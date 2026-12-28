import type { Metadata } from 'next';
export const metadata: Metadata = { title: '平台运营' };
import {PlatformOperationsPage} from '@/components/platform-operations/page';

export default function Page() {
  return <PlatformOperationsPage/>;
}
