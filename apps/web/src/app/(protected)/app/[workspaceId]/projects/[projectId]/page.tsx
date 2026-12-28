import type { Metadata } from 'next';
export const metadata: Metadata = { title: '项目详情' };
import { Suspense } from "react";
import { WorkspaceProjectDetail } from "@/components/creator-production/boundary";
import { Loading } from "@/components/ui";
import "@/components/catalog/catalog.css";
import "@/components/brand-workflow/workflow.css";
import "@/components/brand-workflow/workbench.css";

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ workspaceId: string; projectId: string }>;
}) {
  const { projectId } = await params;
  return (
    <Suspense fallback={<Loading label="正在加载项目" />}>
      <WorkspaceProjectDetail id={projectId} />
    </Suspense>
  );
}
