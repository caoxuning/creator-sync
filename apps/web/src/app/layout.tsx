import type { Metadata } from 'next';
import { SessionProvider } from '@/components/session';
import './globals.css';

export const metadata: Metadata = { title: {default: '品牌内容工作台', template: '%s | 品牌内容工作台'}, description: '品牌内容工作台 · 账户与工作区' };

export default function RootLayout({children}: {children: React.ReactNode}) {
  return <html lang="zh-CN"><body><SessionProvider>{children}</SessionProvider></body></html>;
}
