import type { Metadata } from 'next';
export const metadata: Metadata = { title: '合作详情' };
import {CooperationDetailPage} from '@/components/cooperations/detail';

export default async function Page({params}: {params:Promise<{id:string}>}) {
  const {id}=await params;
  return <CooperationDetailPage id={id}/>;
}
