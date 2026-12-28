import type { Metadata } from 'next';
export const metadata: Metadata = { title: '需求简报详情' };
import { Suspense } from "react";
import { BriefDetail } from "@/components/brand-workflow/briefs";
import { Loading } from "@/components/ui";
import "@/components/catalog/catalog.css";
import "@/components/brand-workflow/workflow.css";
import "@/components/brand-workflow/workbench.css";

export default async function BriefDetailPage({
  params,
}: {
  params: Promise<{ workspaceId: string; briefId: string }>;
}) {
  const { briefId } = await params;
  return (
    <Suspense fallback={<Loading label="正在加载简报" />}>
      <BriefDetail id={briefId} />
    </Suspense>
  );
}
