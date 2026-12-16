'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { Items, Media, Product, ProductList, Sku } from '@/lib/catalog';
import type { ContentPlan, PlanItem } from '@/lib/planning';
import {
  channelLabels,
  contentLabels,
  contentUnits,
} from '@/lib/planning-domain';
import { useResource } from '@/lib/use-resource';
import { CatalogDialog, Field, SaveButton } from '../catalog/primitives';
import { Feedback, Loading } from '../ui';

function ResourceFeedback({
  resource,
  label,
}: {
  resource: { loading: boolean; error?: string; reload: () => void };
  label: string;
}) {
  if (resource.loading) return <Loading label={`正在加载${label}`} />;
  if (!resource.error) return null;
  return (
    <div>
      <Feedback error={`${label}加载失败：${resource.error}`} />
      <button type="button" className="cat-button" onClick={resource.reload}>
        重试加载{label}
      </button>
    </div>
  );
}

export function ItemEditor({
  base,
  plan,
  item,
  onClose,
  onSaved,
  readOnly = false,
}: {
  base: string;
  plan: ContentPlan;
  item?: PlanItem;
  onClose: () => void;
  onSaved: () => void;
  readOnly?: boolean;
}) {
  const [title, setTitle] = useState(item?.title ?? '');
  const [productId, setProductId] = useState(item?.product_id ?? '');
  const [skuId, setSkuId] = useState(item?.sku_id ?? '');
  const [query, setQuery] = useState('');
  const [channel, setChannel] = useState<keyof typeof channelLabels>(
    item?.channel ?? 'xiaohongshu',
  );
  const [contentType, setContentType] = useState<keyof typeof contentLabels>(
    item?.content_type ?? 'image',
  );
  const [quantity, setQuantity] = useState(String(item?.quantity ?? 1));
  const [specification, setSpecification] = useState(item?.specification ?? '');
  const [purpose, setPurpose] = useState(item?.purpose ?? '');
  const [dueDate, setDueDate] = useState(item?.due_date ?? plan.start_date);
  const [referenceIds, setReferenceIds] = useState<string[]>(() => [
    ...(item?.reference_media_ids ?? []),
  ]);
  const [selectionNotice, setSelectionNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saveController = useRef<AbortController | null>(null);
  useEffect(() => () => saveController.current?.abort(), []);

  const catalogBase = `${base.slice(0, -'/content-plans'.length)}/catalog`;
  const brandQuery = `brand_id=${encodeURIComponent(plan.brand_id)}`;
  const products = useResource<ProductList>(
    `${catalogBase}/products?${brandQuery}&q=${encodeURIComponent(query)}&limit=100`,
  );
  // A selected product may be archived or outside the current search results.
  const selectedProduct = useResource<Product>(
    productId
      ? `${catalogBase}/products/${encodeURIComponent(productId)}`
      : null,
  );
  const skus = useResource<Items<Sku>>(
    productId
      ? `${catalogBase}/products/${encodeURIComponent(productId)}/skus`
      : null,
  );
  const brandMedia = useResource<Items<Media>>(
    `${catalogBase}/media?${brandQuery}&effective_only=true`,
  );
  const productMedia = useResource<Items<Media>>(
    productId && !selectedProduct.data?.archived
      ? `${catalogBase}/media?${brandQuery}&product_id=${encodeURIComponent(productId)}&effective_only=true`
      : null,
  );

  const product = selectedProduct.data;
  const productOptions = (products.data?.items ?? []).filter(
    (p) => p.brand_id === plan.brand_id && !p.archived,
  );
  if (
    product &&
    product.brand_id === plan.brand_id &&
    !productOptions.some((p) => p.id === product.id)
  )
    productOptions.unshift(product);
  const skuOptions = (skus.data?.items ?? []).filter(
    (s) => s.product_id === productId,
  );
  const media = [
    ...(brandMedia.data?.items ?? []),
    ...(productMedia.data?.items ?? []),
  ];
  const mediaById = new Map(media.map((image) => [image.id, image]));
  function compatible(image: Media, nextProduct: string, nextSku: string) {
    return (
      image.brand_id === plan.brand_id &&
      ((!image.product_id && !image.sku_id) ||
        (Boolean(nextProduct) &&
          image.product_id === nextProduct &&
          (!image.sku_id || image.sku_id === nextSku)))
    );
  }
  const availableMedia = media.filter((image) =>
    compatible(image, productId, skuId),
  );
  const unavailableIds = referenceIds.filter(
    (id) => !availableMedia.some((image) => image.id === id),
  );
  const originalReferences = item?.reference_media_ids ?? [];
  const sourceMediaPending =
    referenceIds.length > 0 &&
    (brandMedia.loading ||
      Boolean(brandMedia.error) ||
      !brandMedia.data ||
      (Boolean(productId) && !selectedProduct.data?.archived &&
        (productMedia.loading ||
          Boolean(productMedia.error) ||
          !productMedia.data)));
  const unchangedReferences =
    Boolean(item) &&
    productId === (item?.product_id ?? '') &&
    skuId === (item?.sku_id ?? '') &&
    referenceIds.length === originalReferences.length &&
    referenceIds.every((id) => originalReferences.includes(id));
  const archived = Boolean(product?.archived);
  const invalidProduct = Boolean(
    productId && product && product.brand_id !== plan.brand_id,
  );
  const missingSku = Boolean(
    skuId && skus.data && !skuOptions.some((s) => s.id === skuId),
  );
  const ready = Boolean(
    products.data &&
      !products.loading &&
      !products.error &&
      brandMedia.data &&
      !brandMedia.loading &&
      !brandMedia.error &&
      (!productId ||
        (product &&
          !selectedProduct.loading &&
          !selectedProduct.error &&
          skus.data &&
          !skus.loading &&
          !skus.error &&
          ((archived && unchangedReferences) ||
            (productMedia.data && !productMedia.loading && !productMedia.error)))) &&
      !invalidProduct &&
      !missingSku &&
      (!archived || unchangedReferences) &&
      (!unavailableIds.length || unchangedReferences) &&
      plan.status !== 'archived',
  );

  function changeSources(nextProduct: string, nextSku: string) {
    if (readOnly || busy || sourceMediaPending) return;
    const retained = referenceIds.filter((id) => {
      const image = mediaById.get(id);
      return !image || compatible(image, nextProduct, nextSku);
    });
    const removed = referenceIds.length - retained.length;
    setProductId(nextProduct);
    setSkuId(nextSku);
    setReferenceIds(retained);
    setSelectionNotice(
      removed ? `已移除 ${removed} 张与当前商品或 SKU 不兼容的参考图。` : '',
    );
    setError(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (readOnly || busy || saveController.current || !ready) return;
    if (!title.trim()) {
      setError('请填写内容标题。');
      return;
    }
    const count = Number(quantity);
    if (!Number.isInteger(count) || count < 1 || count > 999) {
      setError('制作数量须为 1 至 999 的整数。');
      return;
    }
    if (
      !dueDate ||
      (item?.status !== 'cancelled' &&
        (dueDate < plan.start_date || dueDate > plan.end_date))
    ) {
      setError('需要日期须在计划起止日期内。');
      return;
    }
    if (referenceIds.length > 10) {
      setError('最多选择 10 张参考图。');
      return;
    }
    const controller = new AbortController();
    saveController.current = controller;
    setBusy(true);
    setError(null);
    try {
      await api(`${base}/${plan.id}/items${item ? `/${item.id}` : ''}`, {
        method: item ? 'PATCH' : 'POST',
        signal: controller.signal,
        body: {
          title: title.trim(),
          product_id: productId || null,
          sku_id: skuId || null,
          channel,
          content_type: contentType,
          quantity: count,
          specification,
          purpose,
          due_date: dueDate,
          reference_media_ids: referenceIds,
          ...(item ? { version: item.version } : {}),
        },
      });
      if (!controller.signal.aborted) {
        onSaved();
        onClose();
      }
    } catch (reason) {
      if (!controller.signal.aborted) setError(errorMessage(reason));
    } finally {
      saveController.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <CatalogDialog
      open
      title={readOnly ? '内容项详情' : item ? '编辑内容项' : '添加内容项'}
      onClose={onClose}
      busy={busy}
    >
      <form className="cat-form" onSubmit={submit}>
        <Field label="内容标题" id="plan-item-title">
          <input
            id="plan-item-title"
            required
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={busy || readOnly}
          />
        </Field>
        <Field label="搜索商品" id="plan-item-product-search">
          <input
            id="plan-item-product-search"
            type="search"
            maxLength={2000}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            disabled={busy || readOnly}
          />
        </Field>
        <ResourceFeedback resource={products} label="商品列表" />
        {products.data && !products.loading && (
          <p className="cat-muted" role="status">
            匹配 {products.data.total} 件商品，显示 {products.data.items.length}{' '}
            件
            {products.data.total > products.data.items.length
              ? '（前 100 件）'
              : ''}
          </p>
        )}
        <Field label="关联商品" id="plan-item-product">
          <select
            id="plan-item-product"
            value={productId}
            onChange={(e) => changeSources(e.target.value, '')}
            disabled={
              busy ||
              readOnly ||
              sourceMediaPending ||
              products.loading ||
              Boolean(products.error)
            }
          >
            <option value="">不关联商品</option>
            {productId && !productOptions.some((p) => p.id === productId) && (
              <option value={productId}>
                当前商品（{selectedProduct.loading ? '加载中' : '未加载'}）
              </option>
            )}
            {productOptions.map((p) => (
              <option
                key={p.id}
                value={p.id}
                disabled={p.archived && p.id !== productId}
              >
                {p.name}
                {p.archived ? '（已归档）' : ''}
              </option>
            ))}
          </select>
        </Field>
        <ResourceFeedback resource={selectedProduct} label="关联商品" />
        {invalidProduct && (
          <Feedback error="当前商品不属于计划品牌，请重新选择商品。" />
        )}
        {archived && (
          <p className="cat-muted" role="status">
            关联商品已归档，保留原有关联可继续编辑内容；更改 SKU
            或参考图须先恢复商品。
          </p>
        )}
        {archived && !unchangedReferences && (
          <Feedback error="已归档商品不能建立新的关联，请选择未归档商品。" />
        )}
        <Field label="关联 SKU" id="plan-item-sku">
          <select
            id="plan-item-sku"
            value={skuId}
            onChange={(e) => changeSources(productId, e.target.value)}
            disabled={
              busy ||
              readOnly ||
              sourceMediaPending ||
              !productId ||
              skus.loading ||
              Boolean(skus.error) ||
              archived ||
              invalidProduct
            }
          >
            <option value="">不关联 SKU</option>
            {skuId && !skuOptions.some((s) => s.id === skuId) && (
              <option value={skuId}>
                当前 SKU（{skus.loading ? '加载中' : '未加载'}）
              </option>
            )}
            {skuOptions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.name}
              </option>
            ))}
          </select>
        </Field>
        <ResourceFeedback resource={skus} label="SKU" />
        {missingSku && (
          <Feedback error="原有关联 SKU 已无法加载，请核对商品和 SKU 后重新选择。" />
        )}
        <div className="plan-form-inline">
          <Field label="发布渠道" id="plan-item-channel">
            <select
              id="plan-item-channel"
              required
              value={channel}
              onChange={(e) =>
                setChannel(e.target.value as keyof typeof channelLabels)
              }
              disabled={busy || readOnly}
            >
              {Object.entries(channelLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="内容类型" id="plan-item-content-type">
            <select
              id="plan-item-content-type"
              required
              value={contentType}
              onChange={(e) =>
                setContentType(e.target.value as keyof typeof contentLabels)
              }
              disabled={busy || readOnly}
            >
              {Object.entries(contentLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="制作数量" id="plan-item-quantity">
            <input
              id="plan-item-quantity"
              type="number"
              required
              min={1}
              max={999}
              step={1}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              disabled={busy || readOnly}
              aria-describedby="plan-item-unit"
            />
            <span className="cat-muted" id="plan-item-unit">
              {contentUnits[contentType]}
            </span>
          </Field>
        </div>
        <Field label="交付规格" id="plan-item-specification">
          <textarea
            id="plan-item-specification"
            maxLength={1000}
            value={specification}
            onChange={(e) => setSpecification(e.target.value)}
            disabled={busy || readOnly}
          />
        </Field>
        <Field label="内容用途" id="plan-item-purpose">
          <textarea
            id="plan-item-purpose"
            maxLength={1000}
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            disabled={busy || readOnly}
          />
        </Field>
        <Field label="需要日期" id="plan-item-due-date">
          <input
            id="plan-item-due-date"
            type="date"
            required
            min={item?.status === 'cancelled' ? undefined : plan.start_date}
            max={item?.status === 'cancelled' ? undefined : plan.end_date}
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            disabled={busy || readOnly}
          />
        </Field>
        <section
          className="plan-reference-picker"
          aria-labelledby="plan-item-reference-title"
        >
          <div className="cat-section-heading">
            <h3 id="plan-item-reference-title">参考图片</h3>
            <span className="cat-muted" role="status" aria-live="polite">
              已选择 {referenceIds.length} / 10 张
            </span>
          </div>
          <ResourceFeedback resource={brandMedia} label="品牌图片" />
          <ResourceFeedback resource={productMedia} label="商品图片" />
          {selectionNotice && (
            <p className="cat-muted" role="status">
              {selectionNotice}
            </p>
          )}
          {!brandMedia.loading &&
            !productMedia.loading &&
            unavailableIds.length > 0 && (
              <div>
                <Feedback
                  error={
                    readOnly
                      ? '历史引用仍保留；部分图片已停用或不在当前可选范围。'
                      : '历史引用仍保留；部分图片已停用或不在当前可选范围。保持原关联可编辑文字，修改关联前须明确移除不可新选的引用。'
                  }
                />
                {unavailableIds.map((id) => (
                  <div className="cat-inline plan-missing-reference" key={id}>
                    <span
                      style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}
                    >
                      历史引用（不可新选）：{id}
                    </span>
                    {!readOnly && (
                      <button
                        type="button"
                        className="cat-icon"
                        aria-label={`移除未加载的参考图 ${id}`}
                        title="移除未加载的参考图"
                        disabled={
                          busy ||
                          archived ||
                          brandMedia.loading ||
                          productMedia.loading
                        }
                        onClick={() =>
                          setReferenceIds((ids) =>
                            ids.filter((value) => value !== id),
                          )
                        }
                      >
                        <X size={16} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          <div className="cat-image-grid plan-reference-grid">
            {availableMedia.map((image) => {
              const checked = referenceIds.includes(image.id);
              return (
                <label
                  className="cat-image-item plan-reference-option"
                  key={image.id}
                >
                  <img
                    className="plan-reference-image"
                    src={image.content_url}
                    alt={image.filename}
                    width={image.width}
                    height={image.height}
                    style={{ height: 'auto' }}
                    loading="lazy"
                  />
                  <strong>{image.filename}</strong>
                  <span>
                    {image.sku_id
                      ? 'SKU 图片'
                      : image.product_id
                        ? '商品通用'
                        : '品牌资料'}
                  </span>
                  <input
                    type="checkbox"
                    aria-label={`选择参考图 ${image.filename}`}
                    checked={checked}
                    disabled={
                      busy ||
                      readOnly ||
                      archived ||
                      !ready ||
                      (!checked && referenceIds.length >= 10)
                    }
                    onChange={(e) => {
                      const selected = e.target.checked;
                      setReferenceIds((ids) =>
                        selected
                          ? ids.length < 10 && !ids.includes(image.id)
                            ? [...ids, image.id]
                            : ids
                          : ids.filter((id) => id !== image.id),
                      );
                    }}
                  />
                </label>
              );
            })}
          </div>
          {!brandMedia.loading &&
            !productMedia.loading &&
            !brandMedia.error &&
            !productMedia.error &&
            !availableMedia.length && (
              <p className="cat-muted">暂无可选参考图</p>
            )}
        </section>
        <Feedback error={error} />
        <div className="cat-actions">
          <button
            type="button"
            className="cat-button"
            onClick={onClose}
            disabled={busy}
          >
            {readOnly ? '返回清单' : '取消'}
          </button>
          {!readOnly && (
            <fieldset
              className="plan-save-gate"
              disabled={!ready || busy}
              style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
            >
              <SaveButton busy={busy} label="保存内容项" />
            </fieldset>
          )}
        </div>
      </form>
    </CatalogDialog>
  );
}
