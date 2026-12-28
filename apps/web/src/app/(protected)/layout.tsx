import { Protected } from '@/components/session';
import { ProtectedShell } from '@/components/shell';
export default function ProtectedLayout({children}: {children: React.ReactNode}) { return <Protected><ProtectedShell>{children}</ProtectedShell></Protected>; }
