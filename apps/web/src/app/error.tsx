'use client';
import { Feedback } from '@/components/ui';
export default function ErrorPage({reset}: {reset: () => void}) {
  return <main className="page-wait"><h1>页面暂时无法加载</h1><Feedback error="页面暂时无法加载，请重试。" /><button className="button secondary" onClick={reset}>重新加载</button></main>;
}
