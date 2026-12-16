"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Archive,
  ArchiveRestore,
  Check,
  Pause,
  Plus,
  Pencil,
  XCircle,
  Undo2,
  ImageIcon,
  CalendarDays,
  Eye,
  FilePlus2,
  FileText,
  ArrowUpRight,
} from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { useResource } from "@/lib/use-resource";
import type { Brand, Items } from "@/lib/catalog";
import type { ContentPlan, PlanItem } from "@/lib/planning";
import {executionLabels} from "@/lib/planning";
import {
  channelLabels,
  contentLabels,
  contentUnits,
  planStatusLabels,
  planDemandProgress,
} from "@/lib/planning-domain";
import { CatalogSheet, CatalogDialog } from "../catalog/primitives";
import { Feedback, Loading, LoadError } from "../ui";
import { PlanEditor } from "./plan-editor";
import { ItemEditor } from "./item-editor";

export function PlanDetail({
  base,
  id,
  focusItem,
  brands,
  manager,
  canWrite,
  onClose,
  onChange,
}: {
  base: string;
  id: string;
  focusItem?: string;
  brands: Brand[];
  manager: boolean;
  canWrite: boolean;
  onClose: () => void;
  onChange: () => void;
}) {
  const plan = useResource<ContentPlan>(`${base}/${id}`);
  const router = useRouter();
  const items = useResource<Items<PlanItem>>(`${base}/${id}/items`);
  const [editing, setEditing] = useState(false);
  const [viewingItem, setViewingItem] = useState(false);
  const [itemEditor, setItemEditor] = useState<PlanItem | "new" | null>(null);
  const [cancelling, setCancelling] = useState<PlanItem | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    title: string;
    description: string;
    name: string;
    label: string;
    run: () => Promise<void>;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const briefLifecycle = useRef<{ active: boolean } | null>(null);
  useEffect(() => {
    const lifecycle = { active: true };
    briefLifecycle.current = lifecycle;
    setBusy(false);
    setError(null);
    return () => {
      lifecycle.active = false;
    };
  }, [base, id]);
  const p = plan.data;
  const workspaceId=base.replace(/\/content-plans$/, '').split('/').at(-1);
  const brand = brands.find((b) => b.id === p?.brand_id);
  const editable = canWrite && p?.status !== "archived" && !brand?.archived;
  useEffect(() => {
    if (
      focusItem &&
      plan.data &&
      !plan.loading &&
      items.data &&
      !items.loading
    ) {
      const frame = requestAnimationFrame(() => {
        const target = document.querySelector<HTMLElement>(
          `[data-plan-item-id="${focusItem}"]`,
        );
        const panel = target?.closest<HTMLElement>(".cat-sheet");
        if (target && panel)
          panel.scrollTo({
            top: Math.max(0, target.offsetTop - 24),
            behavior: "instant",
          });
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [focusItem, plan.data, plan.loading, items.data, items.loading]);
  function changed() {
    plan.reload();
    items.reload();
    onChange();
  }
  function closeConfirmation() {
    setConfirmation(null);
    if (error) changed();
    setError(null);
  }
  function confirmStatus(next: "active" | "draft") {
    if (!p || busy) return;
    const restoring = p.status === "archived";
    setError(null);
    setConfirmation({
      title: next === "active" ? "启用计划？" : restoring ? "恢复计划？" : "转为规划中？",
      description: next === "active"
        ? "计划将从规划中转为使用中，可从已排期内容项创建需求简报。不会自动派单或发布内容。"
        : restoring
          ? "计划将从已归档恢复为规划中，可继续编辑。不会自动启用计划或恢复已取消内容项。"
          : "计划将从使用中转为规划中，暂时不能从内容项创建需求简报。已有内容、简报和项目会保留，日历仍显示未取消内容项。",
      name: p.name,
      label: next === "active" ? "确认启用" : restoring ? "确认恢复计划" : "确认转为规划中",
      run: () => status(next, p.version),
    });
  }
  function confirmItemRestore(item: PlanItem) {
    setError(null);
    setConfirmation({
      title: "恢复内容项？",
      description: "内容项将恢复为已排期，并重新出现在计划日历中；原需要日期和资料关联需符合当前计划。这不代表已完成制作。",
      name: item.title,
      label: "确认恢复内容项",
      run: () => itemState(item, "planned"),
    });
  }
  function confirmBrief(item: PlanItem) {
    setError(null);
    setConfirmation({
      title: "创建需求简报？",
      description: "将按此内容项创建需求简报并打开详情，复制当前交付要求、商品、SKU和参考图。已有对应简报则直接打开；不改变原计划状态，也不会公开发布或自动立项。",
      name: item.title,
      label: "确认创建并打开",
      run: () => createBrief(item),
    });
  }
  async function status(next: ContentPlan["status"], version = p?.version) {
    if (!p || busy) return;
    const lifecycle = briefLifecycle.current;
    setBusy(true);
    setError(null);
    try {
      await api(`${base}/${id}`, {
        method: "PATCH",
        body: { version, status: next },
      });
      if (!lifecycle?.active) return;
      setConfirmation(null);
      setArchiving(false);
      changed();
      if (next === "archived") onClose();
    } catch (e) {
      if (lifecycle?.active) setError(errorMessage(e));
    } finally {
      if (lifecycle?.active) setBusy(false);
    }
  }
  async function itemState(item: PlanItem, next: PlanItem["status"]) {
    if (busy) return;
    const lifecycle = briefLifecycle.current;
    setBusy(true);
    setError(null);
    try {
      await api(`${base}/${id}/items/${item.id}`, {
        method: "PATCH",
        body: { version: item.version, status: next },
      });
      if (!lifecycle?.active) return;
      setConfirmation(null);
      setCancelling(null);
      changed();
    } catch (e) {
      if (lifecycle?.active) setError(errorMessage(e));
    } finally {
      if (lifecycle?.active) setBusy(false);
    }
  }
  async function createBrief(item: PlanItem) {
    const lifecycle = briefLifecycle.current;
    if (busy || !lifecycle?.active) return;
    setBusy(true);
    setError(null);
    try {
      const workspaceBase = base.replace(/\/content-plans$/, "");
      const brief = await api<{ id: string }>(
        `${workspaceBase}/brand/briefs/from-plan-item`,
        { method: "POST", body: { item_id: item.id } },
      );
      if (!lifecycle.active) return;
      setConfirmation(null);
      const workspaceId = workspaceBase.split("/").at(-1);
      router.push(`/app/${workspaceId}/briefs/${brief.id}`);
    } catch (reason) {
      if (lifecycle.active) setError(errorMessage(reason));
    } finally {
      if (lifecycle.active) setBusy(false);
    }
  }
  return (
    <CatalogSheet
      title={p?.name ?? "计划详情"}
      subtitle={brand?.name ?? "品牌内容安排"}
      titleId="plan-sheet-title"
      closeLabel="关闭计划详情"
      fallbackFocusId="plans-title"
      returnFocusSelector={`[data-plan-id="${id}"]`}
      busy={busy}
      onClose={onClose}
    >
      {plan.loading ? (
        <Loading label="正在加载计划" />
      ) : plan.error ? (
        <LoadError message={plan.error} retry={plan.reload} />
      ) : (
        p && (
          <>
            <div className="plan-detail-meta">
              <span className={`plan-status ${p.status}`}>
                {planStatusLabels[p.status]}
              </span>
              <span>
                <CalendarDays size={14} />
                {p.start_date} 至 {p.end_date}
              </span>
              <span>修订 {p.version}</span>
            </div>
            {p.description && (
              <p className="cat-prose plan-description">{p.description}</p>
            )}
            <div className="plan-detail-actions">
              {editable && (
                <>
                  <button
                    className="cat-button quiet"
                    disabled={busy}
                    onClick={() => setEditing(true)}
                  >
                    <Pencil size={15} />
                    编辑计划
                  </button>
                  <button
                    className="cat-button"
                    disabled={busy}
                    onClick={() =>
                      confirmStatus(p.status === "draft" ? "active" : "draft")
                    }
                  >
                    {p.status === "draft" ? (
                      <Check size={16} />
                    ) : (
                      <Pause size={16} />
                    )}{" "}
                    {p.status === "draft" ? "启用计划" : "转为规划中"}
                  </button>
                </>
              )}
            </div>
            {!confirmation && <Feedback error={error} />}
            {brand?.archived && (
              <p className="plan-note">
                所属品牌已归档，需先恢复品牌才能继续修改。
              </p>
            )}
            <div className="plan-item-heading">
              <div>
                <h3>内容清单</h3>
                <span>
                  {p.planned_count} 项已排期 · {p.cancelled_count} 项已取消
                </span>
              </div>
              {editable && (
                <button
                  className="cat-button primary"
                  disabled={busy}
                  onClick={() => setItemEditor("new")}
                >
                  <Plus size={16} />
                  添加内容项
                </button>
              )}
            </div>
            {items.loading ? (
              <Loading label="正在加载内容清单" />
            ) : items.error ? (
              <LoadError message={items.error} retry={items.reload} />
            ) : !items.data?.items.length ? (
              <div className="cat-empty compact">
                <ImageIcon size={28} />
                <h3>还没有内容项</h3>
              </div>
            ) : (
              <div className="plan-item-list">
                {items.data.items.map((item) => {
                  const demand=planDemandProgress(item);
                  return (
                  <article
                    key={item.id}
                    className={`plan-item${item.status === "cancelled" ? " cancelled" : ""}${item.id === focusItem ? " highlighted" : ""}`}
                    data-plan-item-id={item.id}
                  >
                    <header>
                      <div>
                        <span className="plan-item-kind">
                          {channelLabels[item.channel]} ·{" "}
                          {contentLabels[item.content_type]}
                        </span>
                        <h3>{item.title}</h3>
                      </div>
                      <span className="plan-quantity">
                        {item.quantity}
                        <small>{contentUnits[item.content_type]}</small>
                      </span>
                    </header>
                    <div className="plan-item-meta">
                      <time dateTime={item.due_date}>{item.due_date}</time>
                      <span className="cat-status">
                        {item.status === "cancelled" ? "已取消" : "已排期"}
                      </span>
                      <span className="cat-status">{executionLabels[item.execution_status]}</span>
                      {item.brief_id && <span>{demand?.label ?? '需求进度待核对'}</span>}
                        {item.brief_id && <span>待分配 {item.unallocated_quantity} {contentUnits[item.demand_content_type as keyof typeof contentUnits] ?? ''}</span>}
                      {demand && (demand.quantity!==item.quantity || item.demand_content_type!==item.content_type) && <span>当前需求 {demand.quantity} {demand.unit}</span>}
                      {item.product_id && (
                        <span>{item.sku_id ? "已关联 SKU" : "已关联商品"}</span>
                      )}
                      {item.reference_media_ids.length > 0 && (
                        <span>{item.reference_media_ids.length} 张参考图</span>
                      )}
                    </div>
                    {item.specification && (
                      <p className="cat-prose cat-muted">
                        {item.specification}
                      </p>
                    )}
                    {item.purpose && (
                      <p className="cat-prose plan-purpose">
                        用途：{item.purpose}
                      </p>
                    )}
                    <footer>
                      <Link className="cat-button quiet" href={`/app/${workspaceId}/library?target_kind=plan_item&target_id=${item.id}`}><FileText size={16}/>成果复用</Link>
                      {item.brief_id&&<Link className="cat-button quiet" href={`/app/${workspaceId}/briefs/${item.brief_id}`}><FilePlus2 size={16}/>查看关联简报<ArrowUpRight size={14}/></Link>}
                      {item.project_id&&<Link className="cat-button quiet" href={`/app/${workspaceId}/projects/${item.project_id}`}><ArrowUpRight size={16}/>查看合作项目</Link>}
                      {item.engagement_id&&<Link className="cat-button quiet" href={`/app/${workspaceId}/engagements/${item.engagement_id}`}><ArrowUpRight size={16}/>查看总体项目</Link>}
                      <button
                        className="cat-icon"
                        title="查看内容项"
                        aria-label={`查看内容项 ${item.title}`}
                        onClick={() => {
                          setViewingItem(true);
                          setItemEditor(item);
                        }}
                      >
                        <Eye size={17} />
                      </button>
                      {editable && (
                        <>
                          {item.status === "planned" && !item.brief_id && (
                            <button
                              className="cat-icon"
                              title={
                                p.status === "active"
                                  ? "创建需求简报"
                                  : "先启用计划，再创建需求简报"
                              }
                              aria-label={`创建需求简报 ${item.title}`}
                              disabled={busy || p.status !== "active"}
                              onClick={() => confirmBrief(item)}
                            >
                              <FilePlus2 size={16} />
                            </button>
                          )}
                          <button
                            className="cat-icon"
                            title="编辑内容项"
                            aria-label={`编辑内容项 ${item.title}`}
                            disabled={busy || !!item.brief_id}
                            onClick={() => {
                              setViewingItem(false);
                              setItemEditor(item);
                            }}
                          >
                            <Pencil size={16} />
                          </button>
                          {item.status === "planned" ? (
                            <button
                              className="cat-icon danger"
                              title="取消内容项"
                              aria-label={`取消内容项 ${item.title}`}
                              disabled={busy}
                              onClick={() => {
                                setError(null);
                                setCancelling(item);
                              }}
                            >
                              <XCircle size={17} />
                            </button>
                          ) : (
                            <button
                              className="cat-button quiet"
                              aria-label={`恢复内容项 ${item.title}`}
                              disabled={busy}
                              onClick={() => confirmItemRestore(item)}
                            >
                              <Undo2 size={15} />
                              恢复
                            </button>
                          )}
                        </>
                      )}
                    </footer>
                  </article>
                );})}
              </div>
            )}
            <footer className="cat-sheet-footer">
              {manager && p.status !== "archived" && (
                <button
                  className="cat-button quiet"
                  disabled={busy}
                  onClick={() => {
                    setError(null);
                    setArchiving(true);
                  }}
                >
                  <Archive size={16} />
                  归档计划
                </button>
              )}
              {manager && p.status === "archived" && !brand?.archived && (
                <button
                  className="cat-button"
                  disabled={busy}
                  onClick={() => confirmStatus("draft")}
                >
                  <ArchiveRestore size={16} />
                  恢复为规划中
                </button>
              )}
            </footer>
            {editing && (
              <PlanEditor
                base={base}
                plan={p}
                brands={brands}
                onClose={() => {
                  setEditing(false);
                  plan.reload();
                }}
                onSaved={changed}
              />
            )}
            {itemEditor && (
              <ItemEditor
                base={base}
                plan={p}
                item={itemEditor === "new" ? undefined : itemEditor}
                readOnly={viewingItem || !editable}
                onClose={() => {
                  setItemEditor(null);
                  if (!viewingItem) {
                    items.reload();
                    plan.reload();
                  }
                  setViewingItem(false);
                }}
                onSaved={changed}
              />
            )}
            {confirmation && (
              <CatalogDialog
                title={confirmation.title}
                open
                busy={busy}
                onClose={closeConfirmation}
                description={confirmation.description}
              >
                <div className="cat-form">
                  <p className="cat-prose"><strong>{confirmation.name}</strong></p>
                  <Feedback error={error} />
                  <div className="cat-actions">
                    <button className="cat-button" disabled={busy} onClick={closeConfirmation}>取消</button>
                    <button className="cat-button primary" disabled={busy} onClick={() => void confirmation.run()}>
                      {busy ? "处理中…" : confirmation.label}
                    </button>
                  </div>
                </div>
              </CatalogDialog>
            )}
            {archiving && (
              <CatalogDialog
                title="归档计划？"
                open
                busy={busy}
                onClose={() => setArchiving(false)}
                description="清单和引用资料会保留，归档后暂时不可修改。"
              >
                <div className="cat-form">
                  <Feedback error={error} />
                  <div className="cat-actions">
                    <button
                      className="cat-button"
                      disabled={busy}
                      onClick={() => setArchiving(false)}
                    >
                      取消
                    </button>
                    <button
                      className="cat-button primary"
                      disabled={busy}
                      onClick={() => status("archived")}
                    >
                      确认归档
                    </button>
                  </div>
                </div>
              </CatalogDialog>
            )}
            {cancelling && (
              <CatalogDialog
                title="取消内容项？"
                open
                busy={busy}
                onClose={() => setCancelling(null)}
                description="取消后不再出现在日历，可从清单恢复；这不是完成制作。"
              >
                <div className="cat-form">
                  <p>{cancelling.title}</p>
                  <Feedback error={error} />
                  <div className="cat-actions">
                    <button
                      className="cat-button"
                      disabled={busy}
                      onClick={() => setCancelling(null)}
                    >
                      返回
                    </button>
                    <button
                      className="cat-button danger"
                      disabled={busy}
                      onClick={() => itemState(cancelling, "cancelled")}
                    >
                      确认取消内容项
                    </button>
                  </div>
                </div>
              </CatalogDialog>
            )}
          </>
        )
      )}
    </CatalogSheet>
  );
}
