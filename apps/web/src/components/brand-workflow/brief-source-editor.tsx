"use client";

import { useEffect, useId, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useResource } from "@/lib/use-resource";
import type {
  Brand,
  Product,
  ProductList,
  Sku,
  Media,
  Items,
} from "@/lib/catalog";
import { Loading, LoadError } from "../ui";
import "./brief-sources.css";

export type BriefSources = {
  brand_id: string;
  product_id: string | null;
  sku_id: string | null;
  reference_media_ids: string[];
};
export type SourcedBrief = {
  product_id?: string | null;
  sku_id?: string | null;
  reference_media_ids?: string[];
  source_snapshot?: unknown;
};

export function BriefSourceEditor({
  workspaceId,
  brands,
  value,
  onChange,
  onValidityChange,
  fixedBrand = false,
}: {
  workspaceId: string;
  brands: Brand[];
  value: BriefSources;
  onChange: (value: BriefSources) => void;
  onValidityChange: (valid: boolean) => void;
  fixedBrand?: boolean;
}) {
  const prefix = useId();
  const base = `/workspaces/${workspaceId}/catalog`;
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const search = new URLSearchParams({
    brand_id: value.brand_id,
    archived: "false",
    q: query.trim(),
    limit: "24",
    offset: String(offset),
  });
  const products = useResource<ProductList>(
    value.brand_id ? `${base}/products?${search}` : null,
  );
  // Fetch the binding independently: paging/search must never unset a selected product.
  const selected = useResource<Product>(
    value.product_id
      ? `${base}/products/${encodeURIComponent(value.product_id)}`
      : null,
  );
  const skus = useResource<Items<Sku>>(
    value.product_id
      ? `${base}/products/${encodeURIComponent(value.product_id)}/skus`
      : null,
  );
  // New candidates are effective only; missing selected IDs remain explicit history.
  const brandMedia = useResource<Items<Media>>(
    value.brand_id ? `${base}/media?brand_id=${value.brand_id}&effective_only=true` : null,
  );
  const productMedia = useResource<Items<Media>>(
    value.brand_id && value.product_id
      ? `${base}/media?brand_id=${value.brand_id}&product_id=${value.product_id}&effective_only=true`
      : null,
  );
  const media = {
    data: {
      items: [
        ...(brandMedia.data?.items ?? []),
        ...(productMedia.data?.items ?? []),
      ],
    },
    loading: brandMedia.loading || productMedia.loading,
    error: brandMedia.error || productMedia.error,
    reload: () => {
      brandMedia.reload();
      productMedia.reload();
    },
  };
  const compatible = (item: Media, selection = value) =>
    item.brand_id === selection.brand_id &&
    (!item.product_id || item.product_id === selection.product_id) &&
    (!item.sku_id || item.sku_id === selection.sku_id);
  const available = media.data?.items.filter((item) => compatible(item)) ?? [];
  const retainedIds = value.reference_media_ids.filter((id) => !available.some((item) => item.id === id));
  const activeBrand = brands.some(
    (brand) => brand.id === value.brand_id && !brand.archived,
  );
  const productValid =
    !value.product_id ||
    (!!selected.data &&
      selected.data.brand_id === value.brand_id &&
      !selected.data.archived &&
      !selected.loading &&
      !selected.error);
  const skuValid =
    !value.sku_id ||
    (!skus.loading &&
      !skus.error &&
      skus.data?.items.some(
        (sku) => sku.id === value.sku_id && sku.product_id === value.product_id,
      ));
  const mediaValid =
    value.reference_media_ids.length <= 10 &&
    (!value.reference_media_ids.length ||
      (!media.loading &&
        !media.error &&
        value.reference_media_ids.every((id) =>
          available.some((item) => item.id === id),
        )));
  const valid = !!(activeBrand && productValid && skuValid && mediaValid);
  useEffect(() => {
    onValidityChange(valid);
  }, [valid, value, onValidityChange]);
  const referencesPending =
    value.reference_media_ids.length > 0 && (media.loading || !!media.error);
  function changeScope(next: BriefSources) {
    // Only an explicit scope change prunes references. Failed/late fetches never do.
    onChange({
      ...next,
      reference_media_ids:
        next.brand_id !== value.brand_id
          ? []
          : next.reference_media_ids.filter((id) => {
              const item = media.data?.items.find((item) => item.id === id);
              return item && compatible(item, next);
            }),
    });
    setQuery("");
    setOffset(0);
  }
  const rows = products.data?.items ?? [];
  const selectedProduct =
    selected.data?.brand_id === value.brand_id ? selected.data : undefined;
  return (
    <section className="bs-picker" aria-label="关联资料选择">
      <h3>关联资料</h3>
      {!fixedBrand && (
        <div className="cat-field">
          <label htmlFor={`${prefix}-brand`}>品牌</label>
          <select
            id={`${prefix}-brand`}
            required
            value={value.brand_id}
            onChange={(event) =>
              changeScope({
                brand_id: event.target.value,
                product_id: null,
                sku_id: null,
                reference_media_ids: [],
              })
            }
          >
            <option value="">选择品牌</option>
            {brands
              .filter((brand) => !brand.archived)
              .map((brand) => (
                <option value={brand.id} key={brand.id}>
                  {brand.name}
                </option>
              ))}
          </select>
        </div>
      )}
      <div className="cat-field">
        <label htmlFor={`${prefix}-search`}>搜索关联商品</label>
        <input
          id={`${prefix}-search`}
          value={query}
          disabled={!value.brand_id}
          onChange={(event) => {
            setQuery(event.target.value);
            setOffset(0);
          }}
        />
      </div>
      <div className="cat-field">
        <label htmlFor={`${prefix}-product`}>关联商品</label>
        <select
          id={`${prefix}-product`}
          disabled={!value.brand_id || referencesPending}
          value={value.product_id ?? ""}
          onChange={(event) =>
            changeScope({
              ...value,
              product_id: event.target.value || null,
              sku_id: null,
            })
          }
        >
          <option value="">仅品牌需求</option>
          {selectedProduct &&
            !rows.some((row) => row.id === selectedProduct.id) && (
              <option value={selectedProduct.id}>{selectedProduct.name}</option>
            )}
          {!selectedProduct && value.product_id && (
            <option value={value.product_id}>已关联商品（正在核对）</option>
          )}
          {rows.map((product) => (
            <option value={product.id} key={product.id}>
              {product.name}
            </option>
          ))}
        </select>
      </div>
      {products.loading && <Loading label="正在加载商品" />}
      {products.error && (
        <LoadError message={products.error} retry={products.reload} />
      )}
      {products.data && products.data.total > 24 && (
        <div className="bs-picker-toolbar">
          <button
            type="button"
            className="cat-icon"
            aria-label="上一页商品"
            title="上一页商品"
            disabled={offset === 0 || products.loading}
            onClick={() => setOffset((n) => Math.max(0, n - 24))}
          >
            <ChevronLeft size={16} />
          </button>
          <span>
            {offset + 1}–{Math.min(offset + 24, products.data.total)} /{" "}
            {products.data.total}
          </span>
          <button
            type="button"
            className="cat-icon"
            aria-label="下一页商品"
            title="下一页商品"
            disabled={offset + 24 >= products.data.total || products.loading}
            onClick={() => setOffset((n) => n + 24)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}
      {selected.error && (
        <LoadError message={selected.error} retry={selected.reload} />
      )}
      <div className="cat-field">
        <label htmlFor={`${prefix}-sku`}>关联 SKU</label>
        <select
          id={`${prefix}-sku`}
          disabled={
            !value.product_id ||
            skus.loading ||
            !!skus.error ||
            referencesPending
          }
          value={value.sku_id ?? ""}
          onChange={(event) =>
            changeScope({ ...value, sku_id: event.target.value || null })
          }
        >
          <option value="">商品通用</option>
          {value.sku_id &&
            !skus.data?.items.some((sku) => sku.id === value.sku_id) && (
              <option value={value.sku_id}>已关联 SKU（待核对）</option>
            )}
          {skus.data?.items.map((sku) => (
            <option key={sku.id} value={sku.id}>
              {sku.code} · {sku.name}
            </option>
          ))}
        </select>
      </div>
      {skus.error && <LoadError message={skus.error} retry={skus.reload} />}
      <h3>参考图片 · {value.reference_media_ids.length}/10</h3>
      {media.loading ? (
        <Loading label="正在加载参考图片" />
      ) : media.error ? (
        <LoadError message={media.error} retry={media.reload} />
      ) : (
        <div className="bs-media-picker">
          {available.map((item) => {
            const checked = value.reference_media_ids.includes(item.id);
            return (
              <label
                key={item.id}
                className="bs-media-option"
                htmlFor={`${prefix}-${item.id}`}
              >
                <img src={item.content_url} alt="" width={item.width} height={item.height} loading="lazy" decoding="async" />
                <span>
                  <input
                    id={`${prefix}-${item.id}`}
                    type="checkbox"
                    checked={checked}
                    disabled={
                      !checked && value.reference_media_ids.length >= 10
                    }
                    onChange={() =>
                      onChange({
                        ...value,
                        reference_media_ids: checked
                          ? value.reference_media_ids.filter(
                              (id) => id !== item.id,
                            )
                          : [...value.reference_media_ids, item.id],
                      })
                    }
                  />
                  {item.filename}
                </span>
              </label>
            );
          })}
        </div>
      )}
      {!media.loading && !media.error && !available.length && (
        <p className="bs-picker-status">暂无可用参考图片</p>
      )}
      {!mediaValid && !media.loading && !media.error && (
        <div>
          <p role="alert">历史引用仍保留；已停用或不在当前可选范围的图片不能重新选用。修改关联前请明确移除这些引用，文字编辑不会替换已有资料。</p>
          {retainedIds.map((id) => <p key={id} className="bs-picker-status" style={{overflowWrap:'anywhere'}}>历史引用（不可新选）：{id}</p>)}
        </div>
      )}
      {value.reference_media_ids.length > 0 && (
        <button
          type="button"
          className="cat-button quiet"
          onClick={() => onChange({ ...value, reference_media_ids: [] })}
        >
          清除参考图片
        </button>
      )}
      {(!productValid || !skuValid) && !selected.loading && !skus.loading && (
        <p role="alert">关联商品或 SKU 不可用，请重新选择或清除关联。</p>
      )}
    </section>
  );
}
