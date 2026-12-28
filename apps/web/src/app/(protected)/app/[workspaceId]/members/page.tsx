import type { Metadata } from 'next';
export const metadata: Metadata = { title: '成员与邀请' };
import { Members } from '@/components/members';
export default function MembersPage() { return <Members />; }
