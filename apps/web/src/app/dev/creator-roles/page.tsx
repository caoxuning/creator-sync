import 'server-only';
import Link from 'next/link';
import {headers} from 'next/headers';
import {notFound} from 'next/navigation';
import {ShieldCheck} from 'lucide-react';
import {enabledConfig, webRoot} from '../roles/_server/service';
import {loadConfig} from '../roles/_server/config';
import {DevRoleTabs} from '@/components/dev-role-tabs';
import '../roles/roles.css';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function CreatorRolesPage() {
  const enabled = await enabledConfig(await headers(), 'GET', process.env, () => loadConfig(webRoot(), 'creator'));
  if (!enabled?.config.workspace.id) notFound();
  return <main className="dev-role-page">
    <header className="dev-role-header">
      <h1><ShieldCheck size={24} aria-hidden="true"/>创作者端验收</h1>
      <Link href="/dev/roles" className="text-link">返回品牌验收</Link>
    </header>
    <DevRoleTabs workspaceId={enabled.config.workspace.id} kind="creator" entry/>
  </main>;
}
