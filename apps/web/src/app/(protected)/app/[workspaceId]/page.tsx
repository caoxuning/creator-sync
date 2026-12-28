import type { Metadata } from 'next';
export const metadata: Metadata = { title: '工作区' };
import { WorkspaceHome } from '@/components/brand/home';
export default function WorkspacePage() {return <WorkspaceHome/>;}
