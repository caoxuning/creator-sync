import 'server-only';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { enabled } from './_server/service';
import { CAccounts } from './selector';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export default async function Page(){if(!await enabled(await headers(),'GET'))notFound();return <CAccounts/>;}
