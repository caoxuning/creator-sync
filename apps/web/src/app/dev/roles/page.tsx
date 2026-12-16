import 'server-only';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { enabledConfig } from './_server/service';
import { DevRoleSwitcher } from '@/components/dev-role-switcher';
import './roles.css';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function DevRolesPage() {
  if (!await enabledConfig(await headers(), 'GET')) notFound();
  return <DevRoleSwitcher />;
}
