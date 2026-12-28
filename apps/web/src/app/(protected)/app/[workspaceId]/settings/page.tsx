import type { Metadata } from 'next';
export const metadata: Metadata = { title: '基本设置' };
import { WorkspaceSettings } from '@/components/workspace-settings';
export default function SettingsPage() { return <WorkspaceSettings />; }
