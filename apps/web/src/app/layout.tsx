import type { Metadata } from 'next';
import { SessionProvider } from '@/components/session';
import './globals.css';

export const metadata: Metadata = { title: {default: '品牌内容工作台', template: '%s | 品牌内容工作台'}, description: '品牌内容工作台 · 账户与工作区' };

// 首帧前写入昼夜主题，避免夜间用户看到白闪。显式选择（bcp:theme）优先于系统偏好；
// 存储不可用（隐私模式等）时静默回退系统偏好。data-theme 由脚本改写，故抑制该属性的水合告警。
const themeBoot = `try{var t=localStorage.getItem("bcp:theme");if(t!=="day"&&t!=="night"){t=window.matchMedia("(prefers-color-scheme: dark)").matches?"night":"day";}document.documentElement.dataset.theme=t;}catch(e){try{document.documentElement.dataset.theme=window.matchMedia("(prefers-color-scheme: dark)").matches?"night":"day";}catch(e2){}}`;

export default function RootLayout({children}: {children: React.ReactNode}) {
  return <html lang="zh-CN" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html: themeBoot}} /></head><body><SessionProvider>{children}</SessionProvider></body></html>;
}