import { Protected } from '@/components/session';
export default function ProtectedLayout({children}: {children: React.ReactNode}) { return <Protected>{children}</Protected>; }
