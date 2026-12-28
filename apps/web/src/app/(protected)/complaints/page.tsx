import type { Metadata } from 'next';
export const metadata: Metadata = { title: '我的投诉' };
import {ComplaintsPage} from '@/components/complaints';

export default function Page() {
  return <ComplaintsPage />;
}
