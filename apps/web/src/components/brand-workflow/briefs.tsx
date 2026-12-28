"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  Check,
  Pencil,
  Plus,
  RefreshCw,
  CalendarDays,
  Coins,
  Layers3,
  MessageSquareText,
  ImageIcon,
  Video,
  FileText,
} from "lucide-react";
import type {
  Brief,
  Partner,
  Proposal,
  Project,
  Page,
} from "@/lib/brand-workflow";
import {
  briefLabels,
  money,
  moneyInput,
  moneyMinor,
} from "@/lib/brand-workflow";
import type { Brand, Product, Sku, Items } from "@/lib/catalog";
import {
  BriefSourceEditor,
  type BriefSources,
} from "./brief-source-editor";
import { BriefSourceSummary } from "./brief-source-summary";
import { BrandCooperations } from "./brand-cooperations";
import { boundBriefInput, briefCapabilities, commitmentQuantity } from "../cooperations/domain";
import {
  channelLabels,
  contentLabels,
  contentUnits,
  todayDate,
} from "@/lib/planning-domain";
import { useResource } from "@/lib/use-resource";
import { useWorkspace } from "../shell";
import { DateText, Feedback, Loading, LoadError } from "../ui";
import { WorkflowReferences } from "./context";
import {
  BrandFilter,
  Details,
  DetailPage,
  Editor,
  Filters,
  ListTable,
  PageHeading,
  Pagination,
  ResourceState,
  Status,
  WorkflowBoundary,
  brandOptions,
  listPath,
  useAll,
  useLegacyDetailRedirect,
  useWorkflowListFilters,
  useMutation,
  useWorkflow,
  useWorkflowResource,
  type FormField,
} from "./shared";

type SourcePrefill = { brand: string; product: string; sku: string; engagement: string };
const emptyPrefill: SourcePrefill = { brand: "", product: "", sku: "", engagement: "" };
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

function briefFields(brands: Brand[], creating: boolean): FormField[] {
  return [
    ...(creating
      ? [
          {
            key: "brand_id",
            label: "品牌",
            type: "select" as const,
            required: true,
            options: [
              { value: "", label: "选择品牌" },
              ...brandOptions(brands),
            ],
          },
        ]
      : []),
    { key: "title", label: "简报标题", required: true },
    { key: "objective", label: "内容目标", type: "textarea" },
    { key: "audience", label: "目标受众", type: "textarea" },
    { key: "requirements", label: "交付要求", type: "textarea" },
    {
      key: "channel",
      label: "发布渠道",
      type: "select",
      options: Object.entries(channelLabels).map(([value, label]) => ({
        value,
        label,
      })),
    },
    {
      key: "content_type",
      label: "内容类型",
      type: "select",
      options: Object.entries(contentLabels).map(([value, label]) => ({
        value,
        label,
      })),
    },
    {
      key: "quantity",
      label: "数量",
      type: "number",
      min: 1,
      max: 999,
      required: true,
    },
    { key: "due_date", label: "截止日期", type: "date", required: true },
    { key: "budget", label: "预算（元）", type: "money", required: true },
  ];
}
function briefValues(brief?: Brief): Record<string, string> {
  return brief
    ? {
        title: brief.title,
        objective: brief.objective,
        audience: brief.audience,
        requirements: brief.requirements,
        channel: brief.channel,
        content_type: brief.content_type,
        quantity: String(brief.quantity),
        due_date: brief.due_date,
        budget: moneyInput(brief.budget_minor),
      }
    : {
        brand_id: "",
        title: "",
        objective: "",
        audience: "",
        requirements: "",
        channel: "xiaohongshu",
        content_type: "image",
        quantity: "1",
        due_date: todayDate(),
        budget: "0.00",
      };
}
function briefBody(values: Record<string, string>) {
  const { budget, ...body } = values;
  return {
    ...body,
    quantity: Number(values.quantity),
    budget_minor: moneyMinor(budget),
  };
}

function NewBriefEditor({
  workspaceId,
  brands,
  prefill,
  onClose,
  onSave,
  onCreated,
}: {
  workspaceId: string;
  brands: Brand[];
  prefill: SourcePrefill;
  onClose: () => void;
  onSave: (body: unknown) => Promise<Brief>;
  onCreated: (brief: Brief) => void;
}) {
  const [sources, setSources] = useState<BriefSources>({
    brand_id: "",
    product_id: null,
    sku_id: null,
    reference_media_ids: [],
  });
  const [valid, setValid] = useState(false);
  const [loading, setLoading] = useState(true);
  const [prefillError, setPrefillError] = useState<string | null>(null);
  const [initialBrands] = useState(brands);
  const active = useRef(false);
  const pathname = usePathname();
  const currentPath = useRef(pathname);
  currentPath.current = pathname;
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const base = `/workspaces/${workspaceId}/catalog`;
    (async () => {
      if (!prefill.brand && !prefill.product && !prefill.sku && !prefill.engagement) return;
      if (
        !uuid.test(prefill.brand) ||
        (prefill.product && !uuid.test(prefill.product)) ||
        (prefill.sku && (!prefill.product || !uuid.test(prefill.sku)))
      )
        throw new Error("prefill");
      const brand = initialBrands.find(
        (brand) => brand.id === prefill.brand && !brand.archived,
      );
      if (!brand) throw new Error("prefill");
      if (prefill.engagement) {
        boundBriefInput({brand_id:brand.id},prefill);
        const engagement = await api<{id:string;brand_id:string}>(`/workspaces/${workspaceId}/brand/engagements/${prefill.engagement}`,{signal:controller.signal});
        if (engagement.id !== prefill.engagement || engagement.brand_id !== brand.id) throw new Error("prefill");
      }
      let product: Product | undefined;
      if (prefill.product) {
        product = await api<Product>(`${base}/products/${prefill.product}`, {
          signal: controller.signal,
        });
        if (product.brand_id !== brand.id || product.archived)
          throw new Error("prefill");
      }
      if (prefill.sku) {
        const skus = await api<Items<Sku>>(
          `${base}/products/${prefill.product}/skus`,
          { signal: controller.signal },
        );
        if (
          !skus.items.some(
            (sku) => sku.id === prefill.sku && sku.product_id === product?.id,
          )
        )
          throw new Error("prefill");
      }
      if (!controller.signal.aborted)
        setSources({
          brand_id: brand.id,
          product_id: product?.id ?? null,
          sku_id: prefill.sku || null,
          reference_media_ids: [],
        });
    })()
      .catch(() => {
        if (!controller.signal.aborted)
          setPrefillError(
            prefill.engagement ? "总体项目或关联品牌不可用，请从总体项目重新新增需求。" : "预填资料不可用，可能已归档、删除或不属于当前团队。请清除预填资料后重新选择。",
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [workspaceId, prefill, initialBrands]);
  return (
    <Editor
      title="新建简报"
      fields={briefFields(brands, true).filter(
        (field) => field.key !== "brand_id",
      )}
      initial={briefValues()}
      saveLabel="创建简报"
      saveDisabled={loading || !!prefillError || !valid}
      onClose={onClose}
      onSave={async (values) => {
        if (loading || prefillError || !valid)
          throw new Error("请先核对品牌、商品、SKU 与参考图片。");
        const startedAt = currentPath.current;
        const brief = await onSave(boundBriefInput({ ...briefBody(values), ...sources },prefill));
        if (
          active.current &&
          currentPath.current === startedAt &&
          window.location.pathname === startedAt
        )
          onCreated(brief);
      }}
    >
      {loading && <Loading label="正在核对预填资料" />}
      {prefillError && (
        <>
          <p role="alert">{prefillError}</p>
          {!prefill.engagement && <button
            type="button"
            className="cat-button"
            onClick={() => {
              setPrefillError(null);
              setSources({
                brand_id: "",
                product_id: null,
                sku_id: null,
                reference_media_ids: [],
              });
              const next = new URL(window.location.href);
              next.searchParams.delete("product_id");
              next.searchParams.delete("sku_id");
              window.history.replaceState(
                null,
                "",
                `${next.pathname}${next.search}${next.hash}`,
              );
            }}
          >
            清除预填资料
          </button>}
        </>
      )}
      {!loading && (
        <>
        {prefill.engagement && <p className="cat-muted">所属品牌：{brands.find(brand=>brand.id===prefill.brand)?.name ?? "品牌资料"}</p>}
        <BriefSourceEditor
          workspaceId={workspaceId}
          brands={brands}
          fixedBrand={Boolean(prefill.engagement)}
          value={sources}
          onChange={(next) => {
            setValid(false);
            setSources(next);
          }}
          onValidityChange={setValid}
        />
        </>
      )}
    </Editor>
  );
}

function EditBriefSources({
  brief,
  workspaceId,
  brands,
  onClose,
  onSave,
}: {
  brief: Brief;
  workspaceId: string;
  brands: Brand[];
  onClose: () => void;
  onSave: (body: unknown) => Promise<unknown>;
}) {
  const [version] = useState(brief.version);
  const [sources, setSources] = useState<BriefSources>({
    brand_id: brief.brand_id,
    product_id: brief.product_id ?? null,
    sku_id: brief.sku_id ?? null,
    reference_media_ids: brief.reference_media_ids ?? [],
  });
  const [valid, setValid] = useState(false);
  return (
    <Editor
      title="编辑关联资料"
      fields={[]}
      initial={{}}
      saveLabel="保存关联资料"
      saveDisabled={!valid}
      onClose={onClose}
      onSave={() => {
        if (!valid) throw new Error("请先核对关联资料，或清除不可用的关联。");
        return onSave({
          version,
          product_id: sources.product_id,
          sku_id: sources.sku_id,
          reference_media_ids: sources.reference_media_ids,
        });
      }}
    >
      <BriefSourceEditor
        workspaceId={workspaceId}
        brands={brands}
        fixedBrand
        value={sources}
        onChange={(next) => {
          setValid(false);
          setSources(next);
        }}
        onValidityChange={setValid}
      />
    </Editor>
  );
}

export function Briefs() {
  return (
    <WorkflowBoundary>
      <BriefsContent />
    </WorkflowBoundary>
  );
}
function BriefsContent() {
  const { workspace, base, brands, canWrite } = useWorkflow();
  const filters = useWorkflowListFilters("briefs");
  const legacyId = useLegacyDetailRedirect();
  const [creating, setCreating] = useState<SourcePrefill | null>(null);
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (legacyId || params.get("new") !== "1" || brands.loading || !brands.data)
      return;
    if (canWrite && brands.data.items.some((b) => !b.archived))
      setCreating({
        brand: params.get("brand_id") ?? "",
        product: params.get("product_id") ?? "",
        sku: params.get("sku_id") ?? "",
        engagement: params.get("engagement_id") ?? "",
      });
    const next = new URLSearchParams(params.toString());
    next.delete("new");
    window.history.replaceState(
      null,
      "",
      `${pathname}${next.size ? `?${next}` : ""}${window.location.hash}`,
    );
  }, [
    legacyId,
    params,
    brands.loading,
    brands.data,
    canWrite,
    pathname,
    router,
  ]);
  const rows = useResource<Page<Brief>>(
    listPath(`${base}/briefs`, filters, {
      brand_id: filters.brand,
      status: filters.status,
    }),
  );
  const mutation = useMutation(rows.reload);
  if (legacyId) return <Loading label="正在打开简报" />;
  return (
    <section className="cat-scope brand-page bw-page">
      <PageHeading
        title="需求简报"
        lede="记录品牌方的传播目标、交付要求与预算范围，再推进报价与合作项目。"
        addLabel="新建简报"
        onAdd={
          canWrite && brands.data?.items.some((b) => !b.archived)
            ? () => setCreating(params.get("engagement_id") ? {brand:params.get("brand_id") ?? "",product:params.get("product_id") ?? "",sku:params.get("sku_id") ?? "",engagement:params.get("engagement_id") ?? ""} : emptyPrefill)
            : undefined
        }
      />
      <Feedback error={mutation.error} success={mutation.success} />
      <Filters query={filters.query} setQuery={filters.setQuery}>
        <BrandFilter
          value={filters.brand}
          brands={brands.data?.items ?? []}
          onChange={filters.setBrand}
        />
        <select
          aria-label="筛选简报状态"
          value={filters.status}
          onChange={(event) => filters.setStatus(event.target.value)}
        >
          <option value="">未归档</option>
          {Object.entries(briefLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Filters>
      <div className="bw-list-caption">
        <span>需求清单</span>
        <strong>{rows.data?.total ?? "—"} 份</strong>
        <span className="cat-muted">
          {filters.status
            ? briefLabels[filters.status as keyof typeof briefLabels]
            : "未归档"}
        </span>
      </div>
      {brands.error && (
        <LoadError message={brands.error} retry={brands.reload} />
      )}
      {brands.loading && <Loading label="正在加载品牌" />}
      {!canWrite && <p className="bw-notice">只读访问</p>}
      {!brands.loading &&
        !brands.error &&
        !brands.data?.items.some((b) => !b.archived) && (
          <p className="bw-notice">
            <Link href={`/app/${workspace.id}/catalog`}>前往品牌与商品</Link>
          </p>
        )}
      <ResourceState resource={rows} empty="暂无简报" description="创建需求简报后，可邀请合作方报价并推进合作项目。">
        <ListTable
          caption="需求简报清单"
          headings={["简报 / 品牌", "内容", "截止日期", "预算", "状态"]}
        >
          {rows.data?.items.map((brief) => (
            <tr key={brief.id}>
              <td data-label="简报 / 品牌">
                <div className="bw-list-identity">
                  <span className="bw-content-mark" aria-hidden="true">
                    {brief.content_type === "short_video" ? (
                      <Video size={20} />
                    ) : brief.content_type === "image" ? (
                      <ImageIcon size={20} />
                    ) : (
                      <FileText size={20} />
                    )}
                  </span>
                  <div>
                    <Link
                      className="bw-open"
                      data-brief-id={brief.id}
                      aria-label={`打开简报 ${brief.title}`}
                      href={filters.detailHref(brief.id)}
                    >
                      {brief.title}
                      <ArrowUpRight size={15} />
                    </Link>
                    <small>
                      {brands.data?.items.find((b) => b.id === brief.brand_id)
                        ?.name ?? "品牌资料"}
                    </small>
                  </div>
                </div>
              </td>
              <td data-label="内容">
                {channelLabels[brief.channel as keyof typeof channelLabels] ??
                  brief.channel}
                <small>
                  {contentLabels[
                    brief.content_type as keyof typeof contentLabels
                  ] ?? brief.content_type}{" "}
                  · {brief.quantity}
                </small>
              </td>
              <td data-label="截止日期">
                <time dateTime={brief.due_date}>{brief.due_date}</time>
              </td>
              <td data-label="预算" className="bw-number">
                {money(brief.budget_minor)}
              </td>
              <td data-label="状态">
                <Status value={brief.status}>
                  {briefLabels[brief.status]}
                </Status>
              </td>
            </tr>
          ))}
        </ListTable>
      </ResourceState>
      {rows.data && (
        <Pagination
          total={rows.data.total}
          offset={filters.offset}
          setOffset={filters.setOffset}
        />
      )}
      {creating && (
        <NewBriefEditor
          key={`${workspace.id}:${creating.engagement}:${creating.brand}:${creating.product}:${creating.sku}`}
          workspaceId={workspace.id}
          brands={brands.data?.items ?? []}
          prefill={creating}
          onClose={() => setCreating(null)}
          onSave={(body) => mutation.run<Brief>(`${base}/briefs`, body)}
          onCreated={(brief) => router.push(filters.detailHref(brief.id))}
        />
      )}
    </section>
  );
}

export function BriefDetail({ id }: { id: string }) {
  return (
    <WorkflowBoundary>
      <BriefDetailContent key={id} id={id} />
    </WorkflowBoundary>
  );
}

function BriefDetailContent({ id }: { id: string }) {
  const { workspace, base, brands, canWrite, manager } = useWorkflow();
  const path = `${base}/briefs/${encodeURIComponent(id)}`;
  const detail = useWorkflowResource<Brief>(path);
  const proposals = useAll<Proposal>(`${path}/proposals`);
  const partners = useAll<Partner>(`${base}/partners?archived=false`);
  const [editing, setEditing] = useState(false);
  const [editingSources, setEditingSources] = useState(false);
  const [proposal, setProposal] = useState<Proposal | "new" | null>(null);
  const [confirm, setConfirm] = useState<{
    proposal: Proposal;
    briefVersion: number;
  } | null>(null);
  const [action, setAction] = useState<"draft" | "ready" | "archived" | null>(
    null,
  );
  const [started, setStarted] = useState<string | null>(null);
  function refresh() {
    detail.reload();
    proposals.reload();
    partners.reload();
    brands.reload();
  }
  const mutation = useMutation(refresh);
  const brief = detail.data;
  const projectId = brief && brief.orders.length <= 1 ? brief.orders[0]?.project_id ?? brief.project_id ?? started : null;
  const source = brands.data?.items.find(
    (brand) => brand.id === brief?.brand_id,
  );
  const writable = canWrite && !!source && !source.archived && !detail.loading;
  const capabilities = brief ? briefCapabilities(brief,writable) : {editContent:false,procure:false};
  const editable = capabilities.editContent;
  const procurement = capabilities.procure;
  return (
    <DetailPage
      title={brief?.title ?? "简报详情"}
      titleId="bw-brief-title"
      section="briefs"
      listLabel="需求简报"
    >
      {detail.error ? (
        <LoadError message={detail.error} retry={detail.reload} />
      ) : !brief ? (
        <Loading label="正在加载简报" />
      ) : (
        <div className="bw-detail" aria-busy={detail.loading}>
          <Feedback error={mutation.error} success={mutation.success} />
          <div className="bw-summary-toolbar">
            <div className="bw-detail-bar">
              <Status value={brief.status}>{briefLabels[brief.status]}</Status>
              <span className="cat-muted">
                {source?.name ?? "品牌资料"} · 修订 {brief.version}
              </span>
            </div>
            <div className="cat-inline bw-actions">
              {editable && (
                <>
                  <button
                    className="cat-button primary"
                    onClick={() => setEditing(true)}
                  >
                    <Pencil size={16} />
                    编辑简报
                  </button>
                  <button
                    className="cat-button"
                    onClick={() =>
                      setAction(brief.status === "draft" ? "ready" : "draft")
                    }
                  >
                    <Check size={16} />
                    {brief.status === "draft" ? "标记待立项" : "退回草稿"}
                  </button>
                </>
              )}
              {manager && brief.allocated_quantity === 0 && brief.status !== "converted" && (
                <button
                  className="cat-button"
                  disabled={
                    mutation.busy ||
                    detail.loading ||
                    !source ||
                    (brief.status === "archived" && !writable)
                  }
                  onClick={() =>
                    setAction(
                      brief.status === "archived" ? "draft" : "archived",
                    )
                  }
                >
                  {brief.status === "archived" ? (
                    <ArchiveRestore size={16} />
                  ) : (
                    <Archive size={16} />
                  )}
                  {brief.status === "archived" ? "恢复简报" : "归档简报"}
                </button>
              )}
              {projectId && (
                <Link
                  className="cat-button primary"
                  href={`/app/${workspace.id}/projects/${encodeURIComponent(projectId)}`}
                >
                  查看合作项目
                  <ArrowUpRight size={16} />
                </Link>
              )}
              <Link className="cat-button" href={`/app/${workspace.id}/engagements/${encodeURIComponent(brief.engagement_id)}`}>查看总体项目<ArrowUpRight size={16}/></Link>
            </div>
          </div>
          {brands.error && (
            <LoadError message={brands.error} retry={brands.reload} />
          )}
          {source?.archived && (
            <p className="bw-notice">
              来源品牌已归档，简报内容与报价不可修改。
            </p>
          )}
          {!canWrite && <p className="bw-notice">只读访问</p>}
          <section className="bs-next-action" aria-label="当前工作">
            <div>
              <span>商品资料 → 需求 → 报价与立项</span>
              <h2>
                {brief.status === "converted"
                  ? "合作已立项"
                  : brief.status === "draft"
                    ? "完善需求"
                    : brief.status === "ready"
                      ? "邀请创作者 / 比较报价"
                      : "需求已归档"}
              </h2>
            </div>
            {(editable || procurement) &&
              (brief.status === "draft" ? (
                <button className="cat-button" onClick={() => setEditing(true)}>
                  <Pencil size={16} />
                  完善需求
                </button>
              ) : (
                <a className="cat-button primary" href="#bw-creator-cooperations">
                  <MessageSquareText size={16} />
                  邀请 / 比较报价
                </a>
              ))}
          </section>
          <section className="bw-facts bw-facts-quantity" aria-label="需求数量汇总">
            <div><span>采购数量</span><strong>{brief.quantity} {contentUnits[brief.content_type]}</strong></div>
            <div><span>已分配</span><strong>已分配 {brief.allocated_quantity} / {brief.quantity} {contentUnits[brief.content_type]}</strong></div>
            <div><span>未分配</span><strong>未分配 {brief.unallocated_quantity} {contentUnits[brief.content_type]}</strong></div>
            <div><span>已验收</span><strong>已验收 {brief.accepted_quantity} / {brief.quantity} {contentUnits[brief.content_type]}</strong></div>
          </section>
          <section className="bw-facts" aria-label="简报概况">
            <div>
              <span>
                <CalendarDays size={14} />
                期望交付
              </span>
              <strong>
                <time dateTime={brief.due_date}>{brief.due_date}</time>
              </strong>
            </div>
            <div>
              <span>
                <Coins size={14} />
                需求预算
              </span>
              <strong>{money(brief.budget_minor)}</strong>
            </div>
            <div>
              <span>
                <Layers3 size={14} />
                交付内容
              </span>
              <strong>
                {brief.quantity} {contentUnits[brief.content_type]}
                {contentLabels[brief.content_type]}
              </strong>
            </div>
            <div>
              <span>
                <MessageSquareText size={14} />
                已录入报价
              </span>
              <strong>
                {proposals.loading
                  ? "—"
                  : proposals.error
                    ? "未加载"
                    : `${proposals.data?.items.length ?? 0} 份`}
              </strong>
            </div>
          </section>
          <nav className="bw-section-nav" aria-label="简报详情分区">
            <a href="#bw-brief-content">
              <FileText size={16} />
              需求内容
            </a>
            <a href="#bw-brief-proposals">
              <MessageSquareText size={16} />
              报价与立项
            </a>
            <a href="#bw-creator-cooperations"><MessageSquareText size={16}/>创作者合作</a>
          </nav>
          <div className="bw-workspace-grid">
            <div className="bw-workspace-main">
              <section
                id="bw-brief-content"
                className="bw-page-section bw-brief-content"
                aria-label="需求内容"
              >
                <header className="bw-section-title">
                  <h2>需求内容</h2>
                  <span>{channelLabels[brief.channel]}</span>
                </header>
                <article className="bw-narrative">
                  <h3>内容目标</h3>
                  <p>{brief.objective || "未填写"}</p>
                </article>
                <article className="bw-narrative">
                  <h3>目标受众</h3>
                  <p>{brief.audience || "未填写"}</p>
                </article>
                <article className="bw-narrative bw-delivery-requirements">
                  <h3>交付要求</h3>
                  <p>{brief.requirements || "未填写"}</p>
                </article>
                <BriefSourceSummary snapshot={brief.source_snapshot} />
                {editable && brief.status === "draft" && (
                  <button
                    className="cat-button"
                    onClick={() => setEditingSources(true)}
                  >
                    <Pencil size={16} />
                    编辑关联资料
                  </button>
                )}
              </section>
              <section className="bw-page-section" aria-label="独立合作单">
                <header className="cat-section-heading"><h2>独立合作单</h2><span>{brief.orders.length} 单</span></header>
                {brief.orders.length ? <ListTable caption="独立合作单" headings={["合作单 / 合作方","承接数量","已验收","状态"]}>
                  {brief.orders.map(order=><tr key={order.project_id}>
                    <td data-label="合作单 / 合作方"><Link className="bw-open" href={`/app/${workspace.id}/projects/${encodeURIComponent(order.project_id)}`}>{order.title}</Link><small>{order.partner_name}</small></td>
                    <td data-label="承接数量">{order.quantity} {contentUnits[brief.content_type]}</td>
                    <td data-label="已验收">{order.reconciled ? `${order.accepted_quantity} / ${order.quantity} ${contentUnits[brief.content_type]}` : "待核对"}</td>
                    <td data-label="状态"><Status value={order.status}>{order.status === "archived" ? "已归档" : "执行中"}</Status></td>
                  </tr>)}
                </ListTable> : <p className="cat-muted">暂无合作单</p>}
              </section>
              <BrandCooperations workspaceId={workspace.id} brief={brief} manager={manager} enabled={procurement} onCreated={refresh}/>
              <section
                id="bw-brief-proposals"
                className="bw-page-section bw-proposals-section"
              >
                <header className="cat-section-heading">
                  <h2>已录入报价</h2>
                  {procurement && (
                    <button
                      className="cat-button"
                      onClick={() => setProposal("new")}
                    >
                      <Plus size={16} />
                      录入报价
                    </button>
                  )}
                </header>
                <ResourceState resource={proposals} compact empty="暂无已录入报价">
                  <ListTable
                    caption="已录入报价"
                    headings={[
                      "合作方",
                      "报价",
                      "承接数量",
                      "交付日期",
                      ...(procurement ? ["操作"] : []),
                    ]}
                  >
                    {proposals.data?.items.map((p) => {
                      const order = brief.orders.find(order=>order.proposal_id===p.id);
                      return (
                      <tr key={p.id}>
                        <td data-label="合作方" className="bw-proposal-partner">
                          <strong>{p.partner_name}</strong>
                          {order && <div className="cat-inline">
                            <Status value="confirmed">已确认</Status>
                            <Link className="text-link" href={`/app/${workspace.id}/projects/${encodeURIComponent(order.project_id)}`}>查看合作单<ArrowUpRight size={14}/></Link>
                          </div>}
                          {p.notes && (
                            <details>
                              <summary>报价备注</summary>
                              <p className="cat-prose">{p.notes}</p>
                            </details>
                          )}
                        </td>
                        <td data-label="报价">
                          <strong className="bw-quote-amount">
                            {money(p.amount_minor)}
                          </strong>
                          {brief.budget_minor > 0 && (
                            <small
                              className={
                                p.amount_minor > brief.budget_minor
                                  ? "bw-budget-over"
                                  : ""
                              }
                            >
                              {p.amount_minor > brief.budget_minor
                                ? `高于预算 ${money(p.amount_minor - brief.budget_minor)}`
                                : p.amount_minor < brief.budget_minor
                                  ? `低于预算 ${money(brief.budget_minor - p.amount_minor)}`
                                  : "与预算一致"}
                            </small>
                          )}
                        </td>
                        <td data-label="承接数量">{p.quantity} {contentUnits[brief.content_type]}</td>
                        <td data-label="交付日期">{p.due_date}</td>
                        {procurement && (
                          <td data-label="操作">
                            <div className="cat-inline">
                              {!order && partners.data?.items.some(item=>item.id===p.partner_id && !item.creator_workspace_id) && (
                                <button
                                  className="cat-icon"
                                  title={`编辑报价 ${p.partner_name}`}
                                  aria-label={`编辑报价 ${p.partner_name}`}
                                  onClick={() => setProposal(p)}
                                >
                                  <Pencil size={16} />
                                </button>
                              )}
                              {!order && manager &&
                                procurement && partners.data?.items.some(item=>item.id===p.partner_id && !item.creator_workspace_id) && (
                                  <button
                                    className="cat-button"
                                    disabled={
                                      proposals.loading ||
                                      !!proposals.error ||
                                      partners.loading ||
                                      !!partners.error ||
                                      p.quantity > brief.unallocated_quantity ||
                                      !partners.data?.items.some(
                                        (item) => item.id === p.partner_id,
                                      )
                                    }
                                    onClick={() =>
                                      setConfirm({
                                        proposal: p,
                                        briefVersion: brief.version,
                                      })
                                    }
                                  >
                                    内部确认并立项
                                  </button>
                                )}
                            </div>
                          </td>
                        )}
                      </tr>
                      );
                    })}
                  </ListTable>
                </ResourceState>
              </section>
            </div>
            <aside className="bw-workspace-aside" aria-label="简报资料">
              <section className="bw-record-context">
                <header className="bw-aside-heading">
                  <h2>执行信息</h2>
                  <FileText size={17} />
                </header>
                <Details
                  rows={[
                    ["品牌", source?.name ?? "品牌资料"],
                    ["发布渠道", channelLabels[brief.channel]],
                    ["修订", String(brief.version)],
                    ["需求内容修订", String(brief.demand_version)],
                    [
                      "来源",
                      brief.source_item_id
                        ? "内容计划"
                        : brief.product_id
                          ? "商品需求"
                          : "手动创建",
                    ],
                  ]}
                />
                {brief.source_item_id && (
                  <details className="bw-source-record">
                    <summary>来源内容项编号</summary>
                    <span className="bw-id">{brief.source_item_id}</span>
                  </details>
                )}
              </section>
              <WorkflowReferences
                brandId={brief.brand_id}
                brandName={source?.name}
              />
              <section className="bw-record-context bw-record-history">
                <h2>记录时间</h2>
                <dl>
                  <div>
                    <dt>创建</dt>
                    <dd>
                      <DateText value={brief.created_at} />
                    </dd>
                  </div>
                  <div>
                    <dt>最近更新</dt>
                    <dd>
                      <DateText value={brief.updated_at} />
                    </dd>
                  </div>
                </dl>
              </section>
            </aside>
          </div>
          {editing && (
            <Editor
              title="编辑简报"
              fields={briefFields([], false)}
              initial={briefValues(brief)}
              saveLabel="保存简报"
              onClose={() => setEditing(false)}
              onSave={(values) => {
                if (!editable) throw new Error("需求已分配或不可编辑，请刷新后核对。");
                return mutation.run(
                  path,
                  { ...briefBody(values), version: brief.version },
                  "PATCH",
                );
              }}
            />
          )}
          {editingSources && (
            <EditBriefSources
              brief={brief}
              workspaceId={workspace.id}
              brands={brands.data?.items ?? []}
              onClose={() => setEditingSources(false)}
              onSave={(body) => {
                if (!editable) throw new Error("需求已分配或不可编辑，请刷新后核对。");
                return mutation.run(path, body, "PATCH");
              }}
            />
          )}
          {action && (
            <Editor
              title={
                action === "archived"
                  ? "归档简报"
                  : action === "ready"
                    ? "标记待立项"
                    : brief.status === "archived"
                      ? "恢复简报"
                      : "退回草稿"
              }
              fields={[]}
              initial={{}}
              saveLabel="确认"
              onClose={() => setAction(null)}
              onSave={() => {
                if (!writable || brief.allocated_quantity > 0) throw new Error("需求已分配或不可编辑，请刷新后核对。");
                return mutation.run(
                  path,
                  { version: brief.version, status: action },
                  "PATCH",
                );
              }}
            >
              <p>
                {action === "ready"
                  ? "确认内容目标与交付要求已填写完整。"
                  : action === "archived"
                    ? "归档后简报将转为只读。"
                    : "简报将转为草稿状态。"}
              </p>
            </Editor>
          )}
          {proposal && (
            <ProposalEditor
              proposal={proposal === "new" ? undefined : proposal}
              partners={partners.data?.items ?? []}
              loading={partners.loading}
              error={partners.error}
              retry={partners.reload}
              date={brief.due_date}
              unit={contentUnits[brief.content_type]}
              maximum={brief.unallocated_quantity}
              onClose={() => setProposal(null)}
              onSave={(values) => {
                if (!procurement) throw new Error("当前需求不可继续采购，请刷新后核对。");
                if (proposal !== "new" && brief.orders.some(order=>order.proposal_id===proposal.id)) throw new Error("此报价已确认，请查看对应合作单。");
                return mutation.run(
                  `${path}/proposals${proposal === "new" ? "" : `/${proposal.id}`}`,
                  {
                    partner_id: values.partner_id,
                    amount_minor: moneyMinor(values.amount),
                    quantity: commitmentQuantity(values.quantity,brief.unallocated_quantity),
                    due_date: values.due_date,
                    notes: values.notes,
                    ...(proposal === "new"
                      ? {}
                      : { version: proposal.version }),
                  },
                  proposal === "new" ? "POST" : "PATCH",
                );
              }}
            />
          )}
          {confirm && (
            <Editor
              title="内部确认并立项"
              fields={[]}
              initial={{}}
              saveLabel="确认立项"
              onClose={() => setConfirm(null)}
              onSave={async () => {
                if (brief.orders.some(order=>order.proposal_id===confirm.proposal.id)) throw new Error("此报价已确认，请查看对应合作单。");
                if (!manager || !procurement || confirm.proposal.quantity > brief.unallocated_quantity || !partners.data?.items.some(item=>item.id===confirm.proposal.partner_id && !item.creator_workspace_id)) throw new Error("当前报价不可内部确认，请刷新后核对剩余数量及合作方。");
                const project = await mutation.run<Project>(
                  `${path}/start-project`,
                  {
                    version: confirm.briefVersion,
                    proposal_id: confirm.proposal.id,
                    proposal_version: confirm.proposal.version,
                  },
                );
                setStarted(project.id);
              }}
            >
              <Details
                rows={[
                  ["合作方", confirm.proposal.partner_name],
                  ["已录入报价", money(confirm.proposal.amount_minor)],
                  ["本单承接", `承接 ${confirm.proposal.quantity} ${contentUnits[brief.content_type]}`],
                  ["交付日期", confirm.proposal.due_date],
                ]}
              />
              <p>内部确认后冻结需求内容与所选报价，按本单承接数量建立独立合作单；其他候选报价保留。</p>
            </Editor>
          )}
        </div>
      )}
    </DetailPage>
  );
}

function ProposalEditor({
  proposal,
  partners,
  loading,
  error,
  retry,
  date,
  unit,
  maximum,
  onClose,
  onSave,
}: {
  proposal?: Proposal;
  partners: Partner[];
  loading: boolean;
  error?: string;
  retry: () => void;
  date: string;
  unit: string;
  maximum: number;
  onClose: () => void;
  onSave: (values: Record<string, string>) => Promise<unknown>;
}) {
  const { workspace } = useWorkspace();
  const options = partners.filter(p=>!p.creator_workspace_id).map((p) => ({ value: p.id, label: p.name }));
  if (proposal && !options.some((p) => p.value === proposal.partner_id))
    options.unshift({
      value: proposal.partner_id,
      label: `${proposal.partner_name}（已归档，需更换）`,
    });
  return (
    <Editor
      title={proposal ? "编辑已录入报价" : "录入报价"}
      fields={[
        {
          key: "partner_id",
          label: "合作方",
          type: "select",
          required: true,
          options: [{ value: "", label: "选择合作方" }, ...options],
        },
        {
          key: "amount",
          label: "报价金额（元）",
          type: "money",
          required: true,
        },
        { key: "quantity", label: `承接数量（${unit}）`, type: "number", required: true, min: 1, max: maximum },
        {
          key: "due_date",
          label: "报价交付日期",
          type: "date",
          required: true,
        },
        { key: "notes", label: "报价备注", type: "textarea" },
      ]}
      initial={{
        partner_id: proposal?.partner_id ?? "",
        amount: moneyInput(proposal?.amount_minor ?? 0),
        quantity: proposal ? String(proposal.quantity) : "",
        due_date: proposal?.due_date ?? date,
        notes: proposal?.notes ?? "",
      }}
      saveLabel="保存报价"
      onClose={onClose}
      onSave={async (values) => {
        if (loading || error) throw new Error("请先加载合作方资料。");
        if (!partners.some((p) => p.id === values.partner_id && !p.creator_workspace_id))
          throw new Error("请选择使用中的合作方。");
        commitmentQuantity(values.quantity,maximum);
        return onSave(values);
      }}
    >
      <div className="cat-inline">
        <Link
          className="cat-button quiet"
          href={`/app/${workspace.id}/partners`}
          target="_blank"
        >
          前往合作方
          <ArrowUpRight size={14} />
        </Link>
        <button
          className="cat-icon"
          type="button"
          title="刷新合作方"
          aria-label="刷新合作方"
          disabled={loading}
          onClick={retry}
        >
          <RefreshCw size={16} />
        </button>
      </div>
      {loading && <Loading label="正在加载合作方" />}
      {error && <LoadError message={error} retry={retry} />}
    </Editor>
  );
}
