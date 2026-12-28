import type { Metadata } from 'next';
export const metadata: Metadata = { title: '注册' };
import { AuthForm } from '@/components/auth-form';
export default function RegisterPage() { return <AuthForm mode="register" />; }
