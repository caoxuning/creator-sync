import type { Metadata } from 'next';
export const metadata: Metadata = { title: '操作记录' };
import {BrandAuditPage} from '@/components/brand/audit';
export default function Page(){return <BrandAuditPage/>;}
