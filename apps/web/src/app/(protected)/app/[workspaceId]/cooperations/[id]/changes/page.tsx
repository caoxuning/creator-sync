import type { Metadata } from 'next';
export const metadata: Metadata = { title: '变更记录' };
import {BilateralChangesPage} from '@/components/bilateral-changes/page';

export default async function Page({params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  return <BilateralChangesPage id={id}/>;
}
