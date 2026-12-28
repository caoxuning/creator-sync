"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import * as Tabs from "@animate-ui/react/primitives/radix-ui/tabs";
import { AnimateUIProvider } from "@animate-ui/react/provider";
import { MotionConfig, motion } from "motion/react";
import {
  Plus,
  Search,
  CalendarDays,
  List,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  Building2,
} from "lucide-react";
import { useWorkspace } from "../shell";
import { Loading, LoadError } from "../ui";
import { useResource } from "@/lib/use-resource";
import type { Brand, Items } from "@/lib/catalog";
import type { PlanPage } from "@/lib/planning";
import {
  channelLabels,
  planStatusLabels,
  todayDate,
} from "@/lib/planning-domain";
import { PlanEditor } from "./plan-editor";
import { PlanDetail } from "./plan-detail";
import { PlanCalendar } from "./calendar";

export function Plans() {
  const { workspace } = useWorkspace();
  if (workspace.kind !== "client")
    return (
      <section className="cat-scope">
        <h1>品牌内容计划</h1>
        <p className="plan-boundary">
          当前是创作者工作区，不能访问品牌内部内容计划。
        </p>
        <Link className="cat-button" href="/workspaces">
          选择品牌工作区
        </Link>
      </section>
    );
  return (
    <MotionConfig reducedMotion="user">
      <AnimateUIProvider reducedMotion="user">
        <PlansContent key={workspace.id} />
      </AnimateUIProvider>
    </MotionConfig>
  );
}

function PlansContent() {
  const { workspace } = useWorkspace();
  const base = `/workspaces/${workspace.id}/content-plans`;
  const brands = useResource<Items<Brand>>(
    `/workspaces/${workspace.id}/catalog/brands`,
  );
  const canWrite = workspace.role !== "viewer";
  const manager = workspace.role === "owner" || workspace.role === "admin";
  const [view, setView] = useState("list");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [brand, setBrand] = useState("");
  const [status, setStatus] = useState("");
  const [channel, setChannel] = useState("");
  const [offset, setOffset] = useState(0);
  const [month, setMonth] = useState(todayDate().slice(0, 7));
  const [refresh, setRefresh] = useState(0);
  const [creating, setCreating] = useState(false);
  const params = useSearchParams();
  const pathname = usePathname();
  const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const planId = params.get("plan");
  const itemId = params.get("item");
  const selected =
    planId && uuid.test(planId)
      ? { id: planId, item: itemId && uuid.test(itemId) ? itemId : undefined }
      : null;
  useEffect(() => {
    const timer = setTimeout(() => {
      const value = query.trim();
      if (value !== search) {
        setSearch(value);
        setOffset(0);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query, search]);
  const filters = new URLSearchParams({
    q: search,
    limit: "24",
    offset: String(offset),
  });
  if (brand) filters.set("brand_id", brand);
  if (status) filters.set("status", status);
  const plans = useResource<PlanPage>(
    view === "list" ? `${base}?${filters}` : null,
  );
  useEffect(() => {
    if (plans.data && offset > 0 && offset >= plans.data.total)
      setOffset(Math.max(0, Math.floor((plans.data.total - 1) / 24) * 24));
  }, [plans.data, offset]);
  function changed() {
    plans.reload();
    setRefresh((n) => n + 1);
  }
  function open(id: string, item?: string) {
    const next = new URLSearchParams(params.toString());
    next.set("plan", id);
    if (item) next.set("item", item);
    else next.delete("item");
    window.history.pushState(null, "", `${pathname}?${next}`);
  }
  function close() {
    const next = new URLSearchParams(params.toString());
    next.delete("plan");
    next.delete("item");
    // Same-page selection must reach the URL before an immediate reload can occur.
    window.history.pushState(
      null,
      "",
      `${pathname}${next.size ? `?${next}` : ""}`,
    );
  }
  const activeBrands = brands.data?.items.filter((b) => !b.archived) ?? [];
  return (
    <div className="cat-scope plans-page">
      <header className="cat-page-heading">
        <div>
          <div className="cat-eyebrow">
            <span className="cat-presence" />
            品牌工作台
          </div>
          <h1 id="plans-title" tabIndex={-1}>
            内容计划
          </h1>
          <p className="page-lede">
            按品牌与需求安排发布节奏，在列表与日历间切换查看内容计划。
          </p>
        </div>
        {canWrite && activeBrands.length > 0 && (
          <button
            className="cat-button primary"
            onClick={() => setCreating(true)}
          >
            <Plus size={16} />
            新建计划
          </button>
        )}
      </header>
      <Tabs.Root value={view} onValueChange={setView}>
        <Tabs.List className="cat-tabs cat-page-tabs" aria-label="计划视图">
          <Tabs.Trigger value="list">
            <List size={16} />
            计划清单
          </Tabs.Trigger>
          <Tabs.Trigger value="calendar">
            <CalendarDays size={16} />
            计划日历
          </Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content className="plan-content" value={view}>
          {brands.loading ? (
            <Loading label="正在加载品牌" />
          ) : brands.error ? (
            <LoadError message={brands.error} retry={brands.reload} />
          ) : (
            <>
              <div className="cat-toolbar">
                {view === "list" ? (
                  <label className="cat-search">
                    <Search size={17} />
                    <input
                      aria-label="搜索计划"
                      placeholder="搜索计划名称或说明"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </label>
                ) : (
                  <span className="cat-muted">按需要日期安排内容</span>
                )}
                <div className="cat-filters">
                  <label>
                    <Building2 size={15} />
                    <select
                      aria-label="筛选品牌"
                      value={brand}
                      onChange={(e) => {
                        setBrand(e.target.value);
                        setOffset(0);
                      }}
                    >
                      <option value="">全部品牌</option>
                      {brands.data?.items.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                          {b.archived ? "（已归档）" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  {view === "list" ? (
                    <label>
                      <span className="sr-only">筛选计划状态</span>
                      <select
                        aria-label="筛选计划状态"
                        value={status}
                        onChange={(e) => {
                          setStatus(e.target.value);
                          setOffset(0);
                        }}
                      >
                        <option value="">未归档</option>
                        <option value="draft">规划中</option>
                        <option value="active">使用中</option>
                        <option value="archived">已归档</option>
                      </select>
                    </label>
                  ) : (
                    <label>
                      <span className="sr-only">筛选发布渠道</span>
                      <select
                        aria-label="筛选发布渠道"
                        value={channel}
                        onChange={(e) => setChannel(e.target.value)}
                      >
                        <option value="">全部渠道</option>
                        {Object.entries(channelLabels).map(([key, label]) => (
                          <option value={key} key={key}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </div>
              {view === "calendar" ? (
                <PlanCalendar
                  base={base}
                  month={month}
                  setMonth={setMonth}
                  brand={brand}
                  channel={channel}
                  refresh={refresh}
                  onOpen={open}
                />
              ) : plans.loading ? (
                <Loading label="正在加载计划" />
              ) : plans.error ? (
                <LoadError message={plans.error} retry={plans.reload} />
              ) : !plans.data?.items.length ? (
                <div className="cat-empty">
                  <CalendarDays size={34} />
                  <h3>
                    {search || brand || status
                      ? "没有符合条件的计划"
                      : activeBrands.length
                        ? "还没有内容计划"
                        : "请先建立品牌资料"}
                  </h3>
                  <p>
                    {search || brand || status
                      ? "试试调整搜索词、品牌或状态筛选。"
                      : activeBrands.length
                        ? "新建内容计划，按需要日期安排发布主题与渠道。"
                        : "在品牌与商品中先建立品牌资料，再回来安排内容计划。"}
                  </p>
                  {search || brand || status ? null : activeBrands.length ? (
                    canWrite ? (
                      <button
                        className="cat-button primary"
                        onClick={() => setCreating(true)}
                      >
                        <Plus size={16} />
                        新建计划
                      </button>
                    ) : null
                  ) : (
                    <Link
                      className="cat-button primary"
                      href={`/app/${workspace.id}/catalog`}
                    >
                      前往品牌与商品
                      <ArrowUpRight size={15} />
                    </Link>
                  )}
                </div>
              ) : (
                <>
                  <div className="plan-list-heading">
                    <h2>
                      计划清单 <span>{plans.data.total}</span>
                    </h2>
                    {!canWrite && <span className="cat-status">只读访问</span>}
                  </div>
                  <div className="plan-table">
                    <div className="plan-table-head" aria-hidden="true">
                      <span>计划 / 品牌</span>
                      <span>日期范围</span>
                      <span>内容安排</span>
                      <span>状态</span>
                      <span />
                    </div>
                    {plans.data.items.map((p) => (
                      <motion.article
                        key={p.id}
                        className="plan-table-row"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.15 }}
                      >
                        <div>
                          <button
                            className="plan-open"
                            data-plan-id={p.id}
                            aria-label={`打开计划 ${p.name}`}
                            onClick={() => open(p.id)}
                          >
                            <strong>{p.name}</strong>
                          </button>
                          <span className="cat-muted">
                            {brands.data?.items.find((b) => b.id === p.brand_id)
                              ?.name ?? "品牌资料"}
                          </span>
                        </div>
                        <div className="plan-range">
                          <time dateTime={p.start_date}>{p.start_date}</time>
                          <span>至</span>
                          <time dateTime={p.end_date}>{p.end_date}</time>
                        </div>
                        <div className="plan-count">
                          <strong>{p.planned_count}</strong>
                          <span>项已排期</span>
                          {p.cancelled_count > 0 && (
                            <small>{p.cancelled_count} 项已取消</small>
                          )}
                        </div>
                        <div>
                          <span className={`plan-status ${p.status}`}>
                            {planStatusLabels[p.status]}
                          </span>
                        </div>
                        <button
                          className="cat-icon plan-row-arrow"
                          title={`查看 ${p.name}`}
                          aria-label={`查看计划详情 ${p.name}`}
                          onClick={() => open(p.id)}
                        >
                          <ArrowUpRight size={18} />
                        </button>
                      </motion.article>
                    ))}
                  </div>
                  {plans.data.total > 24 && (
                    <div className="cat-pagination">
                      <button
                        className="cat-button"
                        disabled={offset === 0}
                        onClick={() => setOffset((n) => Math.max(0, n - 24))}
                      >
                        <ChevronLeft size={16} />
                        上一页
                      </button>
                      <span>
                        {offset + 1}—{Math.min(offset + 24, plans.data.total)} /{" "}
                        {plans.data.total}
                      </span>
                      <button
                        className="cat-button"
                        disabled={offset + 24 >= plans.data.total}
                        onClick={() => setOffset((n) => n + 24)}
                      >
                        下一页
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </Tabs.Content>
      </Tabs.Root>
      {creating && (
        <PlanEditor
          base={base}
          brands={brands.data?.items ?? []}
          onClose={() => setCreating(false)}
          onSaved={changed}
        />
      )}
      {selected && (
        <PlanDetail
          key={selected.id}
          base={base}
          id={selected.id}
          focusItem={selected.item}
          brands={brands.data?.items ?? []}
          manager={manager}
          canWrite={canWrite}
          onClose={close}
          onChange={changed}
        />
      )}
    </div>
  );
}
