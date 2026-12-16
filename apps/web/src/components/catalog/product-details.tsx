'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useWorkspace } from '../shell';
import * as Tabs from '@animate-ui/react/primitives/radix-ui/tabs';
import {
  Archive,
  ArchiveRestore,
  Plus,
  Pencil,
  Trash2,
  Package,
  ArrowUpRight,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { Product, Brand, Category, Sku, Items } from '@/lib/catalog';
import { useResource } from '@/lib/use-resource';
import { Feedback, Loading, LoadError, DateText } from '../ui';
import { CatalogSheet, CatalogDialog } from './primitives';
import { ProductEditor, SkuEditor } from './editors';
import { MediaPanel } from './media-panel';
import { ProductRelations } from './product-relations';

export function ProductDetails({
  base,
  id,
  brands,
  categories,
  manager,
  canWrite,
  onClose,
  onChange,
}: {
  base: string;
  id: string;
  brands: Brand[];
  categories: Category[];
  manager: boolean;
  canWrite: boolean;
  onClose: () => void;
  onChange: () => void;
}) {
  const { workspace } = useWorkspace();
  const product = useResource<Product>(`${base}/products/${id}`);
  const skus = useResource<Items<Sku>>(`${base}/products/${id}/skus`);
  const [tab, setTab] = useState('info');
  const [edit, setEdit] = useState(false);
  const [skuEditor, setSkuEditor] = useState<Sku | 'new' | null>(null);
  const [deleteSku, setDeleteSku] = useState<Sku | null>(null);
  const [archive, setArchive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const p = product.data;
  const brand = brands.find((b) => b.id === p?.brand_id);
  const editable = canWrite && !p?.archived && !brand?.archived;
  function changed() {
    product.reload();
    skus.reload();
    onChange();
  }
  async function archiveProduct() {
    if (!p || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`${base}/products/${id}`, {
        method: 'PATCH',
        body: { version: p.version, archived: !p.archived },
      });
      onChange();
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function removeSku() {
    if (!deleteSku || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`${base}/products/${id}/skus/${deleteSku.id}`, {
        method: 'DELETE',
      });
      setDeleteSku(null);
      changed();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <CatalogSheet
      title={p?.name ?? '商品详情'}
      subtitle={brand?.name ?? '商品资料'}
      onClose={onClose}
      busy={busy}
      returnFocusSelector={`[data-product-id="${id}"]`}
    >
      {product.loading ? (
        <Loading label="正在加载商品" />
      ) : product.error ? (
        <LoadError message={product.error} retry={product.reload} />
      ) : (
        p && (
          <>
            <div className="cat-detail-meta">
              <span>
                <Package size={14} />
                {categories.find((c) => c.id === p.category_id)?.name ??
                  '未分类'}
              </span>
              <span className="cat-status">
                {p.archived ? '已归档' : '使用中'}
              </span>
              <span>修订 {p.version}</span>
            </div>
            {workspace.kind === 'client' && canWrite && brand && !brand.archived && !p.archived && (
              <Link className="cat-button primary" href={`/app/${workspace.id}/briefs?new=1&brand_id=${encodeURIComponent(p.brand_id)}&product_id=${encodeURIComponent(p.id)}`}>
                为此商品创建需求 <ArrowUpRight size={16} />
              </Link>
            )}
            <Tabs.Root
              value={tab}
              onValueChange={setTab}
              className="cat-detail-tabs"
            >
              <Tabs.List className="cat-tabs" aria-label="商品详情">
                <Tabs.Trigger value="info">商品资料</Tabs.Trigger>
                <Tabs.Trigger value="sku">SKU 与参数</Tabs.Trigger>
                <Tabs.Trigger value="media">图片资料</Tabs.Trigger>
                <Tabs.Trigger value="relations">关联记录</Tabs.Trigger>
              </Tabs.List>
              <Tabs.Content value="info" className="cat-tab-body">
                <div className="cat-section-heading">
                  <h3>基本信息</h3>
                  {editable && (
                    <button
                      className="cat-button quiet"
                      onClick={() => setEdit(true)}
                    >
                      <Pencil size={15} />
                      编辑商品
                    </button>
                  )}
                </div>
                <dl className="cat-description-list">
                  <div>
                    <dt>商品名称</dt>
                    <dd>{p.name}</dd>
                  </div>
                  <div>
                    <dt>所属品牌</dt>
                    <dd>{brand?.name ?? '品牌资料不可用'}</dd>
                  </div>
                  <div>
                    <dt>商品分类</dt>
                    <dd>
                      {categories.find((c) => c.id === p.category_id)?.name ??
                        '未分类'}
                    </dd>
                  </div>
                  <div>
                    <dt>商品说明</dt>
                    <dd className="cat-prose">{p.description || '未填写'}</dd>
                  </div>
                  <div>
                    <dt>最近更新</dt>
                    <dd>
                      <DateText value={p.updated_at} />
                    </dd>
                  </div>
                </dl>
                {brand?.guidelines && (
                  <section className="cat-guidelines">
                    <h3>品牌规范</h3>
                    <p className="cat-prose">{brand.guidelines}</p>
                  </section>
                )}
              </Tabs.Content>
              <Tabs.Content value="sku" className="cat-tab-body">
                <div className="cat-section-heading">
                  <h3>
                    规格与参数{' '}
                    <span className="cat-muted">
                      {skus.data?.items.length ?? 0}
                    </span>
                  </h3>
                  {editable && (
                    <button
                      className="cat-button"
                      onClick={() => setSkuEditor('new')}
                    >
                      <Plus size={16} />
                      新增 SKU
                    </button>
                  )}
                </div>
                {skus.loading ? (
                  <Loading label="正在加载规格" />
                ) : skus.error ? (
                  <LoadError message={skus.error} retry={skus.reload} />
                ) : !skus.data?.items.length ? (
                  <div className="cat-empty compact">
                    <Package size={28} />
                    <h3>尚未添加规格</h3>
                  </div>
                ) : (
                  <div className="cat-sku-list">
                    {skus.data.items.map((s) => (
                      <article key={s.id} className="cat-sku">
                        <header>
                          <div>
                            <strong>{s.name}</strong>
                            <code>{s.code}</code>
                          </div>
                          {editable && (
                            <div className="cat-inline">
                              <button
                                className="cat-icon"
                                aria-label={`编辑 SKU ${s.code}`}
                                title="编辑规格"
                                onClick={() => setSkuEditor(s)}
                              >
                                <Pencil size={16} />
                              </button>
                              <button
                                className="cat-icon danger"
                                aria-label={`删除 SKU ${s.code}`}
                                title="删除规格"
                                onClick={() => {
                                  setError(null);
                                  setDeleteSku(s);
                                }}
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          )}
                        </header>
                        <dl>
                          {s.parameters.map((param) => (
                            <div key={param.key}>
                              <dt>{param.key}</dt>
                              <dd>
                                {param.value}
                                {param.unit ? ` ${param.unit}` : ''}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </article>
                    ))}
                  </div>
                )}
              </Tabs.Content>
              <Tabs.Content value="media" className="cat-tab-body">
                <MediaPanel
                  base={base}
                  brandId={p.brand_id}
                  productId={p.id}
                  skus={skus.data?.items ?? []}
                  editable={editable}
                  manager={manager}
                  onChange={onChange}
                />
              </Tabs.Content>
              <Tabs.Content value="relations" className="cat-tab-body"><ProductRelations base={base} id={id}/></Tabs.Content>
            </Tabs.Root>
            <footer className="cat-sheet-footer">
              <Feedback error={error} />
              {brand?.archived && (
                <p className="cat-muted">
                  所属品牌已归档，请先在品牌档案中恢复品牌。
                </p>
              )}
              {manager && !brand?.archived && (
                <button
                  className="cat-button quiet"
                  disabled={busy}
                  onClick={() => {
                    setError(null);
                    setArchive(true);
                  }}
                >
                  {p.archived ? (
                    <ArchiveRestore size={16} />
                  ) : (
                    <Archive size={16} />
                  )}{' '}
                  {p.archived ? '恢复商品' : '归档商品'}
                </button>
              )}
            </footer>
            {edit && (
              <ProductEditor
                base={base}
                brands={brands}
                categories={categories}
                product={p}
                onClose={() => {
                  setEdit(false);
                  product.reload();
                }}
                onSaved={changed}
              />
            )}
            {skuEditor && (
              <SkuEditor
                base={`${base}/products/${id}`}
                sku={skuEditor === 'new' ? undefined : skuEditor}
                onClose={() => {
                  setSkuEditor(null);
                  skus.reload();
                }}
                onSaved={changed}
              />
            )}
            {archive && (
              <CatalogDialog
                title={p.archived ? '恢复商品？' : '归档商品？'}
                open
                onClose={() => setArchive(false)}
                busy={busy}
                description={p.archived ? '恢复后此商品可重新用于新的内容计划和需求；已有项目资料不会自动更新。' : '商品和图片仍会保留，可在已归档列表中恢复。'}
              >
                <div className="cat-form">
                  <Feedback error={error} />
                  <div className="cat-actions">
                    <button
                      className="cat-button"
                      disabled={busy}
                      onClick={() => setArchive(false)}
                    >
                      取消
                    </button>
                    <button
                      className="cat-button primary"
                      disabled={busy}
                      onClick={archiveProduct}
                    >
                      {p.archived ? '确认恢复' : '确认归档'}
                    </button>
                  </div>
                </div>
              </CatalogDialog>
            )}
            {deleteSku && (
              <CatalogDialog
                title="删除规格？"
                open
                onClose={() => setDeleteSku(null)}
                busy={busy}
                description="仍关联图片的规格无法删除。"
              >
                <div className="cat-form">
                  <p>
                    {deleteSku.code} · {deleteSku.name}
                  </p>
                  <Feedback error={error} />
                  <div className="cat-actions">
                    <button
                      className="cat-button"
                      disabled={busy}
                      onClick={() => setDeleteSku(null)}
                    >
                      取消
                    </button>
                    <button
                      className="cat-button danger"
                      disabled={busy}
                      onClick={removeSku}
                    >
                      确认删除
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
