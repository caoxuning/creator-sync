import type { Metadata } from 'next';
export const metadata: Metadata = { title: '登录' };
import { headers } from 'next/headers';
import { AuthForm } from '@/components/auth-form';
import { devLoginPrefill } from './_server/dev-prefill';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const host = (await headers()).get('host');
  const prefill = await devLoginPrefill(host);
  return <AuthForm mode="login" prefill={prefill} />;
}
