import type { Metadata } from 'next';
export const metadata: Metadata = { title: '用户与权限' };
import {PlatformAccountsPage} from '@/components/platform-accounts/page';

export default function Page(){
  return <PlatformAccountsPage/>;
}
