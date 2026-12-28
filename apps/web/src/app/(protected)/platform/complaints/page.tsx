import type { Metadata } from 'next';
export const metadata: Metadata = { title: '投诉处理' };
import {ComplaintsPage} from '@/components/complaints';

export default function Page() {
  return <ComplaintsPage platform />;
}
