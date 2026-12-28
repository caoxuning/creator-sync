import type { Metadata } from 'next';
export const metadata: Metadata = { title: '工作区' };
import { Workspaces } from '@/components/workspaces';
export default function WorkspacesPage() { return <Workspaces />; }
