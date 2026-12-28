import type { Metadata } from 'next';
export const metadata: Metadata = { title: '合作邀请' };
import {CooperationsListPage} from '@/components/cooperations/list';

export default function Page() { return <CooperationsListPage/>; }
