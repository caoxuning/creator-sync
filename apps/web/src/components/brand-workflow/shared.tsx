"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AnimateUIProvider } from "@animate-ui/react/provider";
import { MotionConfig } from "motion/react";
import { ArrowLeft, ChevronLeft, ChevronRight, Inbox, Plus, Search } from "lucide-react";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { Brand, Items } from "@/lib/catalog";
import { briefLabels, clampPageOffset } from "@/lib/brand-workflow";
import { useResource } from "@/lib/use-resource";
import { useWorkspace } from "../shell";
import { Feedback, Loading, LoadError } from "../ui";
import { CatalogDialog, Field, SaveButton } from "../catalog/primitives";
import {pageRequest} from '../detail-page/request';

export function WorkflowBoundary({ children }: { children: ReactNode }) {
  const { workspace } = useWorkspace();
  if (workspace.kind !== "client")
    return (
      <section className="cat-scope bw-page">
        <h1>品牌内部工作流</h1>
        <p>当前工作区无法访问品牌内部资料。</p>
        <Link className="cat-button" href="/workspaces">
          选择品牌工作区
        </Link>
      </section>
    );
  return (
    <MotionConfig reducedMotion="user">
      <AnimateUIProvider reducedMotion="user">{children}</AnimateUIProvider>
    </MotionConfig>
  );
}

export function useWorkflow() {
  const { workspace } = useWorkspace();
  const brands = useResource<Items<Brand>>(
    `/workspaces/${workspace.id}/catalog/brands`,
  );
  return {
    workspace,
    base: `/workspaces/${workspace.id}/brand`,
    brands,
    canWrite: workspace.role !== "viewer",
    manager: ["owner", "admin"].includes(workspace.role),
  };
}

type WorkflowSection = "briefs" | "projects";

export function workflowListParams(
  section: WorkflowSection,
  params: Pick<URLSearchParams, "get">,
) {
  const next = new URLSearchParams();
  const query = (params.get("q") ?? "").slice(0, 120);
  const brand = params.get("brand_id") ?? "";
  const status = params.get("status") ?? "";
  const offset = Number(params.get("offset"));
  const statuses =
    section === "briefs" ? Object.keys(briefLabels) : ["active", "archived"];
  if (query) next.set("q", query);
  if (/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(brand))
    next.set("brand_id", brand);
  if (
    statuses.includes(status) &&
    !(section === "projects" && status === "active")
  )
    next.set("status", status);
  if (Number.isSafeInteger(offset) && offset > 0 && offset % 24 === 0)
    next.set("offset", String(offset));
  return next;
}

export function workflowHref(
  workspaceId: string,
  section: WorkflowSection,
  params: Pick<URLSearchParams, "get">,
  id?: string,
) {
  const query = workflowListParams(section, params);
  const path = `/app/${encodeURIComponent(workspaceId)}/${section}${id ? `/${encodeURIComponent(id)}` : ""}`;
  return `${path}${query.size ? `?${query}` : ""}`;
}

export function useWorkflowListFilters(section: WorkflowSection) {
  const { workspace } = useWorkspace();
  const params = useSearchParams();
  const values = workflowListParams(section, params);
  const query = values.get("q") ?? "";
  const [search, setSearch] = useState(query.trim());
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);
  function update(key: "q" | "brand_id" | "status" | "offset", value: string) {
    const next = new URLSearchParams(window.location.search);
    next.set(key, value);
    if (key !== "offset") next.delete("offset");
    // Native history is synchronized with useSearchParams without a server navigation.
    window.history.replaceState(
      null,
      "",
      `${workflowHref(workspace.id, section, next)}${window.location.hash}`,
    );
  }
  return {
    query,
    search,
    brand: values.get("brand_id") ?? "",
    status: values.get("status") ?? (section === "projects" ? "active" : ""),
    offset: Number(values.get("offset") ?? 0),
    setQuery: (value: string) => update("q", value),
    setBrand: (value: string) => update("brand_id", value),
    setStatus: (value: string) => update("status", value),
    setOffset: (value: number) => update("offset", String(value)),
    detailHref: (id: string) => workflowHref(workspace.id, section, params, id),
  };
}

export function useLegacyDetailRedirect() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const id = params.get("id");
  useEffect(() => {
    if (!id) return;
    const next = new URLSearchParams(params.toString());
    next.delete("id");
    router.replace(
      `${pathname}/${encodeURIComponent(id)}${next.size ? `?${next}` : ""}${window.location.hash}`,
    );
  }, [id, params, pathname, router]);
  return id;
}

export function DetailPage({
  title,
  titleId,
  section,
  listLabel,
  children,
}: {
  title: string;
  titleId: string;
  section: WorkflowSection;
  listLabel: string;
  children: ReactNode;
}) {
  const { workspace } = useWorkspace();
  const params = useSearchParams();
  const listHref = workflowHref(workspace.id, section, params);
  return (
    <section
      className="cat-scope brand-page bw-page bw-detail-page"
      aria-labelledby={titleId}
    >
      <header className="bw-detail-heading">
        <Link className="bw-back" href={listHref}>
          <ArrowLeft size={16} aria-hidden="true" />
          返回{listLabel}
        </Link>
        <h1 tabIndex={-1} id={titleId}>
          {title}
        </h1>
      </header>
      {children}
    </section>
  );
}

// Keep the current detail visible during a revision refetch, including any open form.
export function useWorkflowResource<T>(path: string | null,monotonicVersion=false) {
  const resource = useResource<T>(path,monotonicVersion);
  const cached = useRef<{ path: string | null; data?: T }>({ path });
  useEffect(() => {
    if (resource.data) cached.current = { path, data: resource.data };
  }, [path, resource.data]);
  return {
    ...resource,
    data:
      resource.data ??
      (cached.current.path === path ? cached.current.data : undefined),
  };
}

export function useAll<T>(path: string | null, retainTransientData = false) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{
    path: string | null;
    data?: Items<T>;
    loading: boolean;
    error?: string;
  }>({ path, loading: !!path });
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    setState((previous) => ({
      path,
      loading: true,
      data: previous.path === path ? previous.data : undefined,
    }));
    (async () => {
      const items: T[] = [];
      for (let offset = 0; ; offset += 100) {
        const url = `${path}${path.includes("?") ? "&" : "?"}limit=100&offset=${offset}`;
        const result = retainTransientData
          ? await pageRequest<Items<T> & {total?:number}>(url,{signal:controller.signal,active:()=>!controller.signal.aborted})
          : await api<Items<T> & {total?:number}>(url,{signal:controller.signal});
        items.push(...result.items);
        if (
          result.items.length < 100 ||
          (result.total !== undefined && items.length >= result.total)
        )
          break;
      }
      if (!controller.signal.aborted)
        setState({ path, data: { items }, loading: false });
    })().catch((reason) => {
      if (!controller.signal.aborted)
        setState(previous=>({path,loading:false,error:errorMessage(reason),
          data:retainTransientData&&previous.path===path&&(!(reason instanceof ApiError)||reason.status===0||reason.status>=500)?previous.data:undefined,
        }));
    });
    return () => controller.abort();
  }, [path, revision, retainTransientData]);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  return {
    ...(state.path === path ? state : { path, loading: !!path }),
    reload,
  };
}

export function useMutation(refresh: () => void) {
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  async function run<T>(
    path: string,
    body: unknown,
    method = "POST",
  ): Promise<T> {
    if (lock.current) throw new Error("请求处理中。");
    lock.current = true;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await api<T>(path, { method, body });
      refresh();
      setSuccess("已保存。");
      return result;
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409) refresh();
      setError(errorMessage(reason));
      throw reason;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return {
    busy,
    error,
    success,
    run,
    clear: () => {
      setError(null);
      setSuccess(null);
    },
  };
}

export type FormValues = Record<string, string>;
export type FormField = {
  key: string;
  label: string;
  type?: "textarea" | "date" | "number" | "money" | "select" | "email";
  required?: boolean;
  maxLength?: number;
  min?: number;
  max?: number | string;
  options?: { value: string; label: string }[];
};
export function Editor({
  title,
  fields,
  initial,
  onSave,
  onClose,
  saveLabel = "保存",
  saveDisabled = false,
  children,
}: {
  title: string;
  fields: FormField[];
  initial: FormValues;
  onSave: (values: FormValues) => Promise<unknown>;
  onClose: () => void;
  saveLabel?: string;
  saveDisabled?: boolean;
  children?: ReactNode;
}) {
  const fieldPrefix = useId();
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      form.current
        ?.querySelector<HTMLElement>(
          "input:not([disabled]), select:not([disabled]), textarea:not([disabled])",
        )
        ?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(
    () => () => {
      requestAnimationFrame(() => {
        if (document.activeElement === document.body)
          document
            .querySelector<HTMLElement>(
              "#bw-task-title, #bw-brief-title, #bw-project-title, #bw-title",
            )
            ?.focus();
      });
    },
    [],
  );
  return (
    <CatalogDialog open title={title} onClose={onClose} busy={busy}>
      <form
        ref={form}
        className="cat-form bw-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (lock.current || stale || saveDisabled) return;
          lock.current = true;
          setBusy(true);
          setError(null);
          try {
            await onSave(values);
            onClose();
          } catch (reason) {
            setError(
              reason instanceof Error ? reason.message : errorMessage(reason),
            );
            if (reason instanceof ApiError && reason.status === 409)
              setStale(true);
          } finally {
            lock.current = false;
            setBusy(false);
          }
        }}
      >
        <Feedback error={error} />
        <fieldset disabled={busy || stale} className="bw-fieldset">
          {fields.map((field) => {
            const id = `${fieldPrefix}-${field.key}`;
            const common = {
              id,
              value: values[field.key] ?? "",
              required: field.required,
              onChange: (
                event: React.ChangeEvent<
                  HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
                >,
              ) =>
                setValues((value) => ({
                  ...value,
                  [field.key]: event.target.value,
                })),
            };
            return (
              <Field key={field.key} id={id} label={field.label}>
                {field.type === "select" ? (
                  <select {...common}>
                    {field.options?.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : field.type === "textarea" ? (
                  <textarea {...common} maxLength={field.maxLength ?? 4000} />
                ) : (
                  <input
                    {...common}
                    type={
                      field.type === "money" ? "text" : (field.type ?? "text")
                    }
                    inputMode={field.type === "money" ? "decimal" : undefined}
                    maxLength={
                      field.maxLength ?? (field.type === "money" ? 14 : 120)
                    }
                    min={field.min}
                    max={field.max}
                    step={field.type === "number" ? 1 : undefined}
                    pattern={
                      field.type === "money"
                        ? "-?[0-9]+([.][0-9]{1,2})?"
                        : undefined
                    }
                  />
                )}
              </Field>
            );
          })}
          {children}
        </fieldset>
        <div className="cat-actions">
          <button
            type="button"
            className="cat-button"
            disabled={busy}
            onClick={onClose}
          >
            {stale ? "关闭并核对最新资料" : "取消"}
          </button>
          {!stale && <SaveButton busy={busy} label={saveLabel} disabled={saveDisabled} />}
        </div>
      </form>
    </CatalogDialog>
  );
}

export function PageHeading({
  title,
  addLabel,
  lede,
  onAdd,
}: {
  title: string;
  addLabel?: string;
  lede?: string;
  onAdd?: () => void;
}) {
  return (
    <header className="cat-page-heading">
      <div>
        <div className="cat-eyebrow">
          <span className="cat-presence" />
          品牌工作台
        </div>
        <h1 tabIndex={-1} id="bw-title">
          {title}
        </h1>
        {lede ? <p className="page-lede">{lede}</p> : null}
      </div>
      {onAdd && (
        <button className="cat-button primary" onClick={onAdd}>
          <Plus size={16} />
          {addLabel}
        </button>
      )}
    </header>
  );
}
export function Filters({
  query,
  setQuery,
  children,
}: {
  query: string;
  setQuery: (value: string) => void;
  children?: ReactNode;
}) {
  return (
    <div className="cat-toolbar bw-toolbar">
      <label className="cat-search">
        <Search size={17} />
        <input
          aria-label="搜索名称"
          placeholder="搜索名称"
          maxLength={120}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className="cat-filters">{children}</div>
    </div>
  );
}
export function useListFilters() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = query.trim();
      if (next !== search) {
        setSearch(next);
        setOffset(0);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query, search]);
  return { query, setQuery, offset, setOffset, search };
}
export function Pagination({
  total,
  offset,
  setOffset,
}: {
  total: number;
  offset: number;
  setOffset: (value: number) => void;
}) {
  useEffect(() => {
    if (offset > 0 && offset >= total)
      setOffset(clampPageOffset(offset,total));
  }, [total, offset, setOffset]);
  return (
    <div className="cat-pagination bw-pagination">
      <span>
        {total
          ? `${offset + 1}–${Math.min(offset + 24, total)} / ${total}`
          : "0 条记录"}
      </span>
      <div className="cat-inline">
        <button
          className="cat-icon"
          title="上一页"
          aria-label="上一页"
          disabled={offset === 0}
          onClick={() => setOffset(Math.max(0, offset - 24))}
        >
          <ChevronLeft size={18} />
        </button>
        <button
          className="cat-icon"
          title="下一页"
          aria-label="下一页"
          disabled={offset + 24 >= total}
          onClick={() => setOffset(offset + 24)}
        >
          <ChevronRight size={18} />
        </button>
      </div>
    </div>
  );
}
export function ResourceState({
  resource,
  empty = "暂无记录",
  description,
  compact = false,
  children,
}: {
  resource: {
    loading: boolean;
    error?: string;
    data?: { items: unknown[] };
    reload: () => void;
  };
  empty?: string;
  description?: string;
  compact?: boolean;
  children: ReactNode;
}) {
  if (resource.loading && !resource.data) return <Loading />;
  if (resource.error)
    return <LoadError message={resource.error} retry={resource.reload} />;
  if (!resource.data?.items.length)
    return (
      <div className={compact ? "cat-empty compact" : "cat-empty"}>
        <Inbox aria-hidden="true" />
        <h3>{empty}</h3>
        {description ? <p>{description}</p> : null}
      </div>
    );
  return <>{children}</>;
}
export function Status({
  value,
  children,
}: {
  value: string;
  children: ReactNode;
}) {
  return <span className={`bw-status bw-status-${value}`}>{children}</span>;
}
export function Details({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="cat-description-list">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd className="cat-prose">{value || "未填写"}</dd>
        </div>
      ))}
    </dl>
  );
}
export function BrandFilter({
  value,
  onChange,
  brands,
}: {
  value: string;
  onChange: (value: string) => void;
  brands: Brand[];
}) {
  return (
    <select
      aria-label="筛选品牌"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">全部品牌</option>
      {brands.map((brand) => (
        <option key={brand.id} value={brand.id}>
          {brand.name}
          {brand.archived ? "（已归档）" : ""}
        </option>
      ))}
    </select>
  );
}
export function brandOptions(brands: Brand[]) {
  return brands
    .filter((brand) => !brand.archived)
    .map((brand) => ({ value: brand.id, label: brand.name }));
}
export function listPath(
  base: string,
  filters: { search: string; offset: number },
  extras: Record<string, string> = {},
) {
  const params = new URLSearchParams({
    q: filters.search,
    limit: "24",
    offset: String(filters.offset),
  });
  for (const [key, value] of Object.entries(extras))
    if (value) params.set(key, value);
  return `${base}?${params}`;
}
export function ListTable({
  caption,
  headings,
  children,
}: {
  caption: string;
  headings: string[];
  children: ReactNode;
}) {
  return (
    <div className="bw-table-wrap">
      <table className="bw-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {headings.map((label) => (
              <th scope="col" key={label}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
