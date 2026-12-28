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
    <div className="page-shell">
      <div className="page-heading">
        <div>
          <span className="eyebrow">工作空间</span>
          <h1>工作区</h1>
          <p className="page-lede">选择一个空间，继续今天的协作。</p>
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
        <>
          <div className="workspace-list">
            {resource.data?.items.map((workspace) => (
              <Link
                className={`workspace-row ${workspace.kind}`}
                key={workspace.id}
                href={workspaceHome(workspace)}
              >
                <span className="workspace-glyph" aria-hidden="true">
                  {workspace.name.slice(0, 1)}
                </span>
                <div>
                  <div className="workspace-title-row">
                    <h2>{workspace.name}</h2>
                    <span
                      className={`badge ${workspace.kind === "creator" ? "creator" : "neutral"}`}
                    >
                      {kindLabels[workspace.kind]}
                    </span>
                  </div>
                  <p className="workspace-description">
                    {workspace.description || "暂无描述"}
                  </p>
                </div>
                <div className="workspace-meta">
                  <strong
                    className={`workspace-role${workspace.role === "owner" ? " owner" : ""}`}
                  >
                    {roleLabels[workspace.role]}
                  </strong>
                  <span>
                    <UsersRound size={13} aria-hidden="true" />{" "}
                    {workspace.member_count} 位成员
                  </span>
                  <span className="workspace-date">
                    创建于 <DateText value={workspace.created_at} />
                  </span>
                </div>
                <span className="workspace-arrow" aria-hidden="true">
                  <ArrowUpRight size={16} />
                </span>
              </Link>
            ))}
          </div>
          <p className="workspace-foot">
            看不到某个工作区？请确认已经用受邀邮箱登录，并接受了对应的邀请。
          </p>
        </>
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
    </div>
  );
}
