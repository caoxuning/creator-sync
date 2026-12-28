import type { Metadata } from 'next';
export const metadata: Metadata = { title: '接受邀请' };
import { Invite } from '@/components/invite';
export default function InvitePage() { return <Invite />; }
