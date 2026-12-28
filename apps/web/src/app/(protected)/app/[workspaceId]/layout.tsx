// 壳层由上层 (protected)/layout 持久提供，这里不再按工作区重挂载。
export default async function WorkspaceLayout({children, params}: {children: React.ReactNode; params: Promise<{workspaceId: string}>}) {
  await params;
  return <>{children}</>;
}
