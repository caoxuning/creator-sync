"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Building2,
  LoaderCircle,
  Plus,
  RefreshCw,
  UsersRound,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { api, errorMessage } from "@/lib/api";
import { kindLabels, roleLabels } from "@/lib/domain";
import { workspaceHome } from "@/lib/workspace-entry";
import type { WorkspaceList, Workspace } from "@/lib/types";
import { useResource } from "@/lib/use-resource";
import { Shell } from "./shell";
import {
  DateText,
  Empty,
  Feedback,
  IconAction,
  LoadError,
  Loading,
  Modal,
} from "./ui";

export function Workspaces() {
  const resource = useResource<WorkspaceList>("/workspaces");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const value = await api<Workspace>("/workspaces", {
        method: "POST",
        body: {
          name: String(data.get("name")).trim(),
          kind: data.get("kind"),
          description: String(data.get("description")).trim(),
        },
      });
      setOpen(false);
      router.push(workspaceHome(value));
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Shell>
      <div className="page-heading">
        <div>
          <span className="eyebrow">协作空间</span>
          <h1>工作区</h1>
        </div>
        <div className="toolbar">
          <IconAction
            label="刷新工作区"
            onClick={resource.reload}
            disabled={resource.loading}
          >
            <RefreshCw size={17} aria-hidden="true" />
          </IconAction>
          <button
            className="button primary"
            onClick={() => {
              setError(null);
              setOpen(true);
            }}
          >
            <Plus size={17} aria-hidden="true" />
            新建工作区
          </button>
        </div>
      </div>
      {resource.loading ? (
        <Loading label="正在加载工作区" />
      ) : resource.error ? (
        <LoadError message={resource.error} retry={resource.reload} />
      ) : resource.data?.items.length === 0 ? (
        <Empty
          icon={<Building2 size={32} aria-hidden="true" />}
          title="暂无工作区"
        />
      ) : (
        <div className="workspace-grid">
          {resource.data?.items.map((workspace) => (
            <Link
              className="workspace-item"
              key={workspace.id}
              href={workspaceHome(workspace)}
            >
              <div className="workspace-card-heading">
                <span className={`workspace-icon ${workspace.kind}`}>
                  <Building2 size={22} aria-hidden="true" />
                </span>
                <span className="badge neutral">
                  {kindLabels[workspace.kind]}
                </span>
                <ArrowUpRight
                  size={18}
                  className="workspace-arrow"
                  aria-hidden="true"
                />
              </div>
              <h2>{workspace.name}</h2>
              <p className="workspace-description">
                {workspace.description || "暂无描述"}
              </p>
              <div className="workspace-meta">
                <span>
                  <UsersRound size={15} aria-hidden="true" />
                  {workspace.member_count} 位成员
                </span>
                <span
                  className={`badge ${workspace.role === "owner" ? "green" : "neutral"}`}
                >
                  {roleLabels[workspace.role]}
                </span>
              </div>
              <div className="workspace-date">
                创建于 <DateText value={workspace.created_at} />
              </div>
            </Link>
          ))}
        </div>
      )}
      <Modal
        open={open}
        onOpenChange={setOpen}
        title="新建工作区"
        description="工作区信息"
        busy={busy}
      >
        <form className="form-stack" onSubmit={create}>
          <Feedback error={error} />
          <div className="field">
            <label htmlFor="workspace-name">工作区名称</label>
            <input
              data-testid="workspace-name"
              id="workspace-name"
              name="name"
              required
              maxLength={100}
              disabled={busy}
            />
          </div>
          <div className="field">
            <label htmlFor="workspace-kind">工作区类型</label>
            <select
              data-testid="workspace-kind"
              id="workspace-kind"
              name="kind"
              defaultValue="client"
              disabled={busy}
            >
              <option value="client">品牌方</option>
              <option value="creator">创作者</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="workspace-description">
              描述<span className="label-note">选填</span>
            </label>
            <textarea
              id="workspace-description"
              name="description"
              rows={3}
              maxLength={500}
              disabled={busy}
            />
          </div>
          <div className="dialog-actions">
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              取消
            </button>
            <button
              data-testid="workspace-create"
              type="submit"
              className="button primary"
              disabled={busy}
            >
              {busy ? (
                <LoaderCircle size={16} className="spin" aria-hidden="true" />
              ) : (
                <Plus size={16} aria-hidden="true" />
              )}
              {busy ? "正在创建..." : "创建工作区"}
            </button>
          </div>
        </form>
      </Modal>
    </Shell>
  );
}
