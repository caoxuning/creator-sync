import type { Metadata } from 'next';
import { SessionProvider } from '@/components/session';
import { ThemeBoot } from '@/components/theme-boot';
import { SelectEnhancer } from '@/components/select-enhancer';
import './globals.css';

export const metadata: Metadata = { title: {default: '品牌内容工作台', template: '%s | 品牌内容工作台'}, description: '品牌内容工作台 · 账户与工作区' };

// 首帧主题脚本由 ThemeBoot 经 useServerInsertedHTML 注入 <head>（见 theme-boot.tsx）；
// data-theme 由脚本改写，故抑制该属性的水合告警。
export default function RootLayout({children}: {children: React.ReactNode}) {
  return <html lang="zh-CN" suppressHydrationWarning><head><meta name="color-scheme" content="light dark" suppressHydrationWarning /><ThemeBoot /></head><body><SessionProvider>{children}</SessionProvider><SelectEnhancer /></body></html>;
}