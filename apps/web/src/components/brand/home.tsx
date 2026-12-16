"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useWorkspace } from "../shell";
import { Loading } from "../ui";
import {workspaceHome} from '@/lib/workspace-entry';
export function WorkspaceHome() {
  const { workspace } = useWorkspace();
  const router = useRouter();
  useEffect(() => {
    router.replace(workspaceHome(workspace));
  }, [workspace.id, workspace.kind, workspace.role, router]);
  return <Loading label="正在打开工作台" />;
}
