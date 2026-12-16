import { WorkspaceShell } from '@/components/shell';
export default async function WorkspaceLayout({children, params}: {children: React.ReactNode; params: Promise<{workspaceId: string}>}) {
  const {workspaceId} = await params;
  return <WorkspaceShell key={workspaceId} workspaceId={workspaceId}>{children}</WorkspaceShell>;
}
