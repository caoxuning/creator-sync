'use client';

import { useEffect, useState } from 'react';
import * as Tabs from '@animate-ui/react/primitives/radix-ui/tabs';
import { AnimateUIProvider } from '@animate-ui/react/provider';
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useReducedMotion,
} from 'motion/react';
import {
  Plus,
  Search,
  SlidersHorizontal,
  ArrowUpRight,
  Package,
  Tag,
  Building2,
  Pencil,
  Archive,
  ArchiveRestore,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type {
  Brand,
  Category,
  Product,
  ProductList,
  Media,
  Items,
} from '@/lib/catalog';
import { useResource } from '@/lib/use-resource';
import { useWorkspace } from '../shell';
import { Feedback, Loading, LoadError } from '../ui';
import { BrandEditor, ProductEditor, CategoryManager } from './editors';
import { ProductDetails } from './product-details';
import { MediaPanel } from './media-panel';
import { CatalogDialog } from './primitives';

export function Catalog() {
  const { workspace } = useWorkspace();
  return (
    <MotionConfig reducedMotion="user">
      <AnimateUIProvider reducedMotion="user">
        <CatalogContent key={workspace.id} />
      </AnimateUIProvider>
    </MotionConfig>
  );
}

function CatalogContent() {
  const { workspace } = useWorkspace();
  const base = `/workspaces/${workspace.id}/catalog`;
  const manager = ['owner', 'admin'].includes(workspace.role);
  const canWrite = workspace.role !== 'viewer';
  const brands = useResource<Items<Brand>>(`${base}/brands`);
  const categories = useResource<Items<Category>>(`${base}/categories`);
  const [view, setView] = useState('active');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState('');
  const [offset, setOffset] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [brandEditor, setBrandEditor] = useState<Brand | 'new' | null>(null);
  const [productEditor, setProductEditor] = useState(false);
  const [categoryEditor, setCategoryEditor] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [archiveBrand, setArchiveBrand] = useState<Brand | null>(null);
  const [busy, setBusy] = useState(false);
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
  const filter = new URLSearchParams({
    archived: String(view === 'archived'),
    q: search,
    offset: String(offset),
    limit: '24',
  });
  if (brand) filter.set('brand_id', brand);
  if (category) filter.set('category_id', category);
  const products = useResource<ProductList>(
    view === 'brands' ? null : `${base}/products?${filter}`,
  );
  useEffect(() => {
    if (products.data && offset >= products.data.total && offset > 0)
      setOffset(Math.max(0, Math.floor((products.data.total - 1) / 24) * 24));
  }, [products.data, offset]);
  const activeBrands = brands.data?.items.filter((b) => !b.archived) ?? [];
  function changed() {
    brands.reload();
    categories.reload();
    products.reload();
    setRefresh((v) => v + 1);
  }
  function setFilter(kind: 'brand' | 'category', value: string) {
    if (kind === 'brand') setBrand(value);
    else setCategory(value);
    setOffset(0);
  }
  async function toggleBrand() {
    if (!archiveBrand || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`${base}/brands/${archiveBrand.id}`, {
        method: 'PATCH',
        body: {
          version: archiveBrand.version,
          archived: !archiveBrand.archived,
        },
      });
      setArchiveBrand(null);
      changed();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="cat-scope cat-page">
      <header className="cat-page-heading">
        <div>
          <div className="cat-eyebrow">
            <span className="cat-presence" />
            资料空间
          </div>
          <h1 id="catalog-title" tabIndex={-1}>
            品牌与商品
          </h1>
          <p className="page-lede">
            维护品牌档案、商品与 SKU 资料，作为简报、计划与交付的统一来源。
          </p>
        </div>
        <div className="cat-inline">
          {manager && (
            <button
              className="cat-button"
              onClick={() => setBrandEditor('new')}
            >
              <Plus size={16} />
              新建品牌
            </button>
          )}
          {canWrite && activeBrands.length > 0 && (
            <button
              className="cat-button primary"
              onClick={() => setProductEditor(true)}
            >
              <Plus size={16} />
              新建商品
            </button>
          )}
        </div>
      </header>
      <Tabs.Root
        value={view}
        onValueChange={(value) => {
          setView(value);
          setOffset(0);
        }}
      >
        <Tabs.List className="cat-tabs cat-page-tabs" aria-label="资料视图">
          <Tabs.Trigger value="active">商品资料</Tabs.Trigger>
          <Tabs.Trigger value="brands">品牌档案</Tabs.Trigger>
          <Tabs.Trigger value="archived">已归档</Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value={view} className="cat-content">
          {brands.loading ? (
            <Loading label="正在加载品牌" />
          ) : brands.error ? (
            <LoadError message={brands.error} retry={brands.reload} />
          ) : view === 'brands' ? (
            <BrandList
              key={refresh}
              brands={brands.data?.items ?? []}
              base={base}
              manager={manager}
              onEdit={setBrandEditor}
              onArchive={(b) => {
                setError(null);
                setArchiveBrand(b);
              }}
            />
          ) : (
            <>
              <div className="cat-toolbar">
                <div className="cat-search">
                  <Search size={17} />
                  <input
                    aria-label="搜索商品"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="搜索商品、说明或 SKU"
                  />
                </div>
                <div className="cat-filters">
                  <label>
                    <Building2 size={15} />
                    <select
                      aria-label="筛选品牌"
                      value={brand}
                      onChange={(e) => setFilter('brand', e.target.value)}
                    >
                      <option value="">全部品牌</option>
                      {brands.data?.items.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                          {b.archived ? '（已归档）' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <Tag size={15} />
                    <select
                      aria-label="筛选分类"
                      value={category}
                      onChange={(e) => setFilter('category', e.target.value)}
                      disabled={categories.loading || Boolean(categories.error)}
                    >
                      <option value="">全部分类</option>
                      {categories.data?.items.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {manager && (
                    <button
                      className="cat-icon"
                      aria-label="管理分类"
                      title="管理分类"
                      onClick={() => setCategoryEditor(true)}
                      disabled={categories.loading || Boolean(categories.error)}
                    >
                      <SlidersHorizontal size={18} />
                    </button>
                  )}
                </div>
              </div>
              {categories.error && (
                <LoadError
                  message={categories.error}
                  retry={categories.reload}
                />
              )}
              <div className="cat-result-heading">
                <h2>
                  {view === 'archived' ? '归档商品' : '全部商品'}{' '}
                  <span>{products.data?.total ?? '—'}</span>
                </h2>
                {workspace.role === 'viewer' && (
                  <span className="cat-status">只读访问</span>
                )}
              </div>
              {products.loading ? (
                <Loading label="正在加载商品" />
              ) : products.error ? (
                <LoadError message={products.error} retry={products.reload} />
              ) : !products.data?.items.length ? (
                <div className="cat-empty">
                  <Package size={36} />
                  <h3>
                    {query || brand || category
                      ? '没有符合条件的商品'
                      : view === 'archived'
                        ? '暂无归档商品'
                        : !activeBrands.length
                          ? '从第一个品牌开始'
                          : '还没有商品资料'}
                  </h3>
                </div>
              ) : (
                <motion.div layout className="cat-product-grid">
                  <AnimatePresence initial={false}>
                    {products.data.items.map((p) => (
                      <ProductCard
                        key={`${p.id}-${refresh}`}
                        product={p}
                        brand={brands.data?.items.find(
                          (b) => b.id === p.brand_id,
                        )}
                        category={categories.data?.items.find(
                          (c) => c.id === p.category_id,
                        )}
                        base={base}
                        onOpen={() => setSelected(p.id)}
                      />
                    ))}
                  </AnimatePresence>
                </motion.div>
              )}
              {products.data && products.data.total > 24 && (
                <div className="cat-pagination">
                  <button
                    className="cat-button"
                    disabled={offset === 0 || products.loading}
                    onClick={() => setOffset((n) => Math.max(0, n - 24))}
                  >
                    <ChevronLeft size={16} />
                    上一页
                  </button>
                  <span>
                    {offset + 1}—{Math.min(offset + 24, products.data.total)} /{' '}
                    {products.data.total}
                  </span>
                  <button
                    className="cat-button"
                    disabled={
                      offset + 24 >= products.data.total || products.loading
                    }
                    onClick={() => setOffset((n) => n + 24)}
                  >
                    下一页
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
            </>
          )}
        </Tabs.Content>
      </Tabs.Root>
      {brandEditor && (
        <BrandEditor
          base={base}
          brand={brandEditor === 'new' ? undefined : brandEditor}
          onClose={() => {
            setBrandEditor(null);
            brands.reload();
          }}
          onSaved={changed}
        />
      )}
      {productEditor && (
        <ProductEditor
          base={base}
          brands={brands.data?.items ?? []}
          categories={categories.data?.items ?? []}
          brandId={brand || undefined}
          onClose={() => setProductEditor(false)}
          onSaved={changed}
        />
      )}
      {categoryEditor && (
        <CategoryManager
          base={base}
          categories={categories.data?.items ?? []}
          onClose={() => setCategoryEditor(false)}
          onSaved={() => categories.reload()}
        />
      )}
      {selected && (
        <ProductDetails
          base={base}
          id={selected}
          brands={brands.data?.items ?? []}
          categories={categories.data?.items ?? []}
          manager={manager}
          canWrite={canWrite}
          onClose={() => setSelected(null)}
          onChange={() => {
            products.reload();
            setRefresh((n) => n + 1);
          }}
        />
      )}
      {archiveBrand && (
        <CatalogDialog
          title={archiveBrand.archived ? '恢复品牌？' : '归档品牌？'}
          open
          busy={busy}
          onClose={() => setArchiveBrand(null)}
          description={
            archiveBrand.archived
              ? '恢复后可继续维护此品牌及其商品。'
              : '品牌下的商品和图片仍保留，暂时不可修改。'
          }
        >
          <div className="cat-form">
            <Feedback error={error} />
            <div className="cat-actions">
              <button
                className="cat-button"
                disabled={busy}
                onClick={() => setArchiveBrand(null)}
              >
                取消
              </button>
              <button
                className="cat-button primary"
                disabled={busy}
                onClick={toggleBrand}
              >
                {archiveBrand.archived ? '确认恢复' : '确认归档'}
              </button>
            </div>
          </div>
        </CatalogDialog>
      )}
    </div>
  );
}

function ProductCard({
  product,
  brand,
  category,
  base,
  onOpen,
}: {
  product: Product;
  brand?: Brand;
  category?: Category;
  base: string;
  onOpen: () => void;
}) {
  const media = useResource<Items<Media>>(
    `${base}/media?brand_id=${product.brand_id}&product_id=${product.id}`,
  );
  const reduce = useReducedMotion();
  const cover = media.data?.items[0];
  return (
    <motion.article
      className="cat-product"
      layout="position"
      initial={{ opacity: 0, y: reduce ? 0 : 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduce ? 0 : 0.22 }}
    >
      <button
        className="cat-product-open"
        data-product-id={product.id}
        aria-label={`查看 ${product.name}`}
        onClick={onOpen}
      >
        <div className="cat-product-image">
          {cover ? (
            <img
              src={cover.content_url}
              alt={product.name}
              width={cover.width}
              height={cover.height}
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div className="cat-product-placeholder">
              <Package size={38} />
              <span>
                {media.loading
                  ? '加载图片…'
                  : media.error
                    ? '图片加载失败'
                    : '暂无图片'}
              </span>
            </div>
          )}
          <span className="cat-product-type">{category?.name ?? '未分类'}</span>
          <span className="cat-product-arrow">
            <ArrowUpRight size={18} />
          </span>
        </div>
        <div className="cat-product-caption">
          <span>{brand?.name ?? '品牌资料'}</span>
          <h3>{product.name}</h3>
          <div>
            <span>{product.sku_count} 个 SKU</span>
            <span>
              {product.archived
                ? '已归档'
                : brand?.archived
                  ? '品牌已归档'
                  : '使用中'}
            </span>
          </div>
        </div>
      </button>
    </motion.article>
  );
}

function BrandList({
  brands,
  base,
  manager,
  onEdit,
  onArchive,
}: {
  brands: Brand[];
  base: string;
  manager: boolean;
  onEdit: (brand: Brand) => void;
  onArchive: (brand: Brand) => void;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  return (
    <div className="cat-brand-list">
      {brands.length === 0 ? (
        <div className="cat-empty">
          <Building2 size={36} />
          <h3>尚未建立品牌档案</h3>
        </div>
      ) : (
        brands.map((b) => (
          <section className="cat-brand-record" key={b.id}>
            <header>
              <div>
                <span className="cat-brand-initial">{b.name.slice(0, 1)}</span>
                <h2>{b.name}</h2>
                {b.archived && <span className="cat-status">已归档</span>}
              </div>
              {manager && (
                <div className="cat-inline">
                  {!b.archived && (
                    <button
                      className="cat-icon"
                      onClick={() => onEdit(b)}
                      title="编辑品牌"
                      aria-label={`编辑品牌 ${b.name}`}
                    >
                      <Pencil size={17} />
                    </button>
                  )}
                  <button
                    className="cat-icon"
                    title={b.archived ? '恢复品牌' : '归档品牌'}
                    aria-label={`${b.archived ? '恢复' : '归档'}品牌 ${b.name}`}
                    onClick={() => onArchive(b)}
                  >
                    {b.archived ? (
                      <ArchiveRestore size={17} />
                    ) : (
                      <Archive size={17} />
                    )}
                  </button>
                </div>
              )}
            </header>
            <p className="cat-prose cat-muted">
              {b.description || '未填写品牌简介'}
            </p>
            {b.guidelines && (
              <div className="cat-brand-guidelines">
                <h3>品牌规范</h3>
                <p className="cat-prose">{b.guidelines}</p>
              </div>
            )}
            <button
              className="cat-button quiet"
              aria-expanded={expanded === b.id}
              onClick={() =>
                setExpanded((value) => (value === b.id ? null : b.id))
              }
            >
              {expanded === b.id ? '收起图片' : 'Logo 与品牌图片'}
              <ChevronRight
                size={16}
                style={{
                  transform: expanded === b.id ? 'rotate(90deg)' : undefined,
                }}
              />
            </button>
            {expanded === b.id && (
              <MediaPanel
                base={base}
                brandId={b.id}
                editable={manager && !b.archived}
                manager={manager}
              />
            )}
          </section>
        ))
      )}
    </div>
  );
}
