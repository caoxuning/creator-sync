import type { Metadata } from 'next';
export const metadata: Metadata = { title: '公开内容治理' };
import {PublicGovernancePage} from '@/components/public-governance/page';

export default function Page(){return <PublicGovernancePage/>;}
