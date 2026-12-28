import type { Metadata } from 'next';
export const metadata: Metadata = { title: '账户设置' };
import { Account } from '@/components/account';
export default function AccountPage() { return <Account />; }
