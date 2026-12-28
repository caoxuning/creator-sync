import type { Metadata } from 'next';
export const metadata: Metadata = { title: '内容计划' };
import { Plans } from "@/components/plans/plans";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import "@/components/catalog/catalog.css";
import "@/components/plans/plans.css";
export default function PlansPage() {
  return (
    <Suspense fallback={<Loading label="正在加载内容计划" />}>
      <Plans />
    </Suspense>
  );
}
