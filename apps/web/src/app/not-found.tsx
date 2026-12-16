import Link from 'next/link';
export default function NotFound() {
  return <main className="page-wait"><h1>页面不存在</h1><Link href="/workspaces" className="button secondary">返回工作区</Link></main>;
}
