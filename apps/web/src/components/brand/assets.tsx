"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Download,
  ImageIcon,
  Images,
  LoaderCircle,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { useWorkspace } from "../shell";
import { useSession } from "../session";
import { DateText, Feedback, LoadError, Loading } from "../ui";
import { CatalogDialog } from "../catalog/primitives";
import { api, errorMessage } from "@/lib/api";
import { useResource } from "@/lib/use-resource";
import {clampPageOffset} from '@/lib/brand-workflow';
import type { Brand, Items, Product, ProductList } from "@/lib/catalog";
import type { BrandAsset, PageResult } from "@/lib/brand-workbench";

export function BrandAssetsPage() {
  const { workspace } = useWorkspace();
  if (workspace.kind !== "client")
    return (
      <div className="brand-empty">
        <ImageIcon size={28} />
        <h1>请切换到品牌方工作区</h1>
        <Link className="text-link" href={`/app/${workspace.id}/members`}>
          返回成员与邀请
        </Link>
      </div>
    );
  return <Assets key={workspace.id} />;
}
function Assets() {
  const { workspace } = useWorkspace();
  const { user } = useSession();
  const base = `/workspaces/${workspace.id}/brand`;
  const catalog = `/workspaces/${workspace.id}/catalog`;
  const brands = useResource<Items<Brand>>(`${catalog}/brands`);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [brand, setBrand] = useState("");
  const [favorites, setFavorites] = useState(false);
  const [offset, setOffset] = useState(0);
  const [preview, setPreview] = useState<BrandAsset | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState<BrandAsset | null>(null);
  const [busy, setBusy] = useState(false);
  const [favoriteBusy, setFavoriteBusy] = useState<Set<string>>(new Set());
  const favoriteLocks = useRef(new Set<string>());
  const [error, setError] = useState<string | null>(null);
  const reduce = useReducedMotion();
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
  const filters = new URLSearchParams({
    q: search,
    favorites: String(favorites),
    limit: "24",
    offset: String(offset),
  });
  if (brand) filters.set("brand_id", brand);
  const resource = useResource<PageResult<BrandAsset>>(
    `${base}/assets?${filters}`,
  );
  useEffect(() => {
    if (resource.data && offset > 0 && offset >= resource.data.total)
      setOffset(Math.max(0, Math.floor((resource.data.total - 1) / 24) * 24));
  }, [resource.data, offset]);
  const activeBrands = brands.data?.items.filter((b) => !b.archived) ?? [];
  const canWrite = workspace.role !== "viewer";
  const manager = ["owner", "admin"].includes(workspace.role);
  async function favorite(asset: BrandAsset) {
    if (favoriteLocks.current.has(asset.id)) return;
    favoriteLocks.current.add(asset.id);
    setFavoriteBusy(new Set(favoriteLocks.current));
    setError(null);
    try {
      await api(`${base}/assets/${asset.id}/favorite`, {
        method: "PUT",
        body: { starred: !asset.starred },
      });
      setPreview((current) =>
        current?.id === asset.id
          ? { ...current, starred: !asset.starred }
          : current,
      );
      resource.reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      favoriteLocks.current.delete(asset.id);
      setFavoriteBusy(new Set(favoriteLocks.current));
    }
  }
  async function remove() {
    if (!deleting || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`${catalog}/media/${deleting.id}`, { method: "DELETE" });
      if (preview?.id === deleting.id) setPreview(null);
      setDeleting(null);
      resource.reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="brand-page">
      <header className="brand-page-heading">
        <div>
          <span className="brand-kicker">品牌内容空间</span>
          <h1 id="assets-title" tabIndex={-1}>
            资料库
          </h1>
          <p className="page-lede">
            集中管理品牌与商品图片，按品牌筛选并标记常用资料。
          </p>
        </div>
        {canWrite && activeBrands.length > 0 && (
          <button
            className="cat-button primary"
            onClick={() => {
              setError(null);
              setUploading(true);
            }}
          >
            <Upload size={16} />
            上传图片
          </button>
        )}
      </header>
      <div className="brand-asset-tabs" role="tablist" aria-label="资料视图">
        {[
          { value: false, name: "全部资料", icon: Images },
          { value: true, name: "我的收藏", icon: Bookmark },
        ].map(({ value, name, icon: Icon }) => (
          <button
            key={name}
            role="tab"
            id={`assets-tab-${value}`}
            aria-selected={favorites === value}
            aria-controls="assets-panel"
            tabIndex={favorites === value ? 0 : -1}
            onClick={() => {
              setFavorites(value);
              setOffset(0);
            }}
            onKeyDown={(e) => {
              if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
                e.preventDefault();
                const next =
                  e.key === "Home"
                    ? false
                    : e.key === "End"
                      ? true
                      : !favorites;
                setFavorites(next);
                setOffset(0);
                document.getElementById(`assets-tab-${next}`)?.focus();
              }
            }}
          >
            <Icon size={16} />
            {name}
          </button>
        ))}
      </div>
      <div className="brand-toolbar">
        <span className="cat-muted">
          {resource.data ? `${resource.data.total} 张图片` : "图片资料"}
        </span>
        <div className="brand-toolbar-controls">
          <label className="cat-search">
            <Search size={16} />
            <input
              aria-label="搜索资料"
              placeholder="搜索文件名"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <select
            aria-label="资料品牌"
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
                {b.archived ? " · 已归档" : ""}
              </option>
            ))}
          </select>
        </div>
      </div>
      <Feedback error={!deleting ? error : null} />
      {brands.error && (
        <LoadError message={brands.error} retry={brands.reload} />
      )}
      <section
        id="assets-panel"
        role="tabpanel"
        aria-labelledby={`assets-tab-${favorites}`}
      >
        {resource.loading ? (
          <Loading label="正在加载图片资料" />
        ) : resource.error ? (
          <LoadError message={resource.error} retry={resource.reload} />
        ) : !resource.data?.items.length ? (
          <div className="brand-empty">
            <Images size={32} />
            <h2>
              {favorites
                ? "还没有收藏资料"
                : search || brand
                  ? "没有匹配的图片"
                  : "还没有图片资料"}
            </h2>
            <p>
              {favorites
                ? "在图片卡片上点击收藏，常用资料会集中显示在这里。"
                : search || brand
                  ? "试试调整搜索词或品牌筛选，查看其他图片资料。"
                  : "上传品牌与商品图片，供简报、计划和交付引用。"}
            </p>
            {canWrite && !activeBrands.length && !brands.loading ? (
              <Link className="cat-button primary" href={`/app/${workspace.id}/catalog`}>
                先建立品牌资料
              </Link>
            ) : canWrite && !favorites && !search && !brand ? (
              <button
                className="cat-button primary"
                onClick={() => {
                  setError(null);
                  setUploading(true);
                }}
              >
                <Upload size={16} />
                上传图片
              </button>
            ) : null}
          </div>
        ) : (
          <motion.div className="brand-asset-grid" initial={false}>
            <AnimatePresence initial={false}>
              {resource.data.items.map((asset, i) => (
                <motion.article
                  className="brand-asset"
                  key={asset.id}
                  initial={reduce ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{
                    duration: reduce ? 0 : 0.2,
                    delay: reduce ? 0 : Math.min(i, 5) * 0.025,
                  }}
                >
                  <div className="brand-asset-image">
                    <button
                      className="brand-asset-open"
                      aria-label={`预览资料 ${asset.filename}`}
                      onClick={() => {
                        setError(null);
                        setPreview(asset);
                      }}
                    >
                      <img
                        src={asset.content_url}
                        alt={asset.filename}
                        width={asset.width}
                        height={asset.height}
                        loading={i < 3 ? "eager" : "lazy"}
                        fetchPriority={i === 0 ? "high" : undefined}
                        decoding="async"
                      />
                    </button>
                    <span className="brand-asset-kind">
                      {asset.product_id
                        ? asset.sku_id
                          ? "规格图片"
                          : "商品图片"
                        : "品牌资料"}
                    </span>
                  </div>
                  <div className="brand-asset-caption">
                    <div>
                      <h2>{asset.filename}</h2>
                      <p>
                        {asset.brand_name} · {asset.width} × {asset.height}
                      </p>
                    </div>
                    <button
                      className={`cat-icon${asset.starred ? " starred" : ""}`}
                      aria-label={`${asset.starred ? "取消收藏" : "收藏"} ${asset.filename}`}
                      title={asset.starred ? "取消收藏" : "收藏"}
                      aria-pressed={asset.starred}
                      disabled={favoriteBusy.has(asset.id)}
                      onClick={() => favorite(asset)}
                    >
                      <Bookmark
                        size={17}
                        fill={asset.starred ? "currentColor" : "none"}
                      />
                    </button>
                  </div>
                </motion.article>
              ))}
            </AnimatePresence>
          </motion.div>
        )}
      </section>
      {resource.data && resource.data.total > 24 && (
        <div className="brand-pagination">
          <span>
            {offset + 1}—{Math.min(offset + 24, resource.data.total)} /{" "}
            {resource.data.total}
          </span>
          <button
            className="cat-icon"
            title="上一页"
            aria-label="上一页资料"
            disabled={offset === 0 || resource.loading}
            onClick={() => setOffset(Math.max(0, offset - 24))}
          >
            <ChevronLeft size={17} />
          </button>
          <button
            className="cat-icon"
            title="下一页"
            aria-label="下一页资料"
            disabled={offset + 24 >= resource.data.total || resource.loading}
            onClick={() => setOffset(offset + 24)}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      )}
      {uploading && (
        <AssetUpload
          catalog={catalog}
          brands={activeBrands}
          initialBrand={brand}
          requireProduct={!manager}
          onClose={() => setUploading(false)}
          onSaved={() => {
            setOffset(0);
            resource.reload();
          }}
        />
      )}
      {preview && (
        <CatalogDialog
          title={preview.filename}
          description={`${preview.brand_name} · 图片资料`}
          open
          onClose={() => setPreview(null)}
        >
          <div className="brand-preview-frame">
            <img
              src={preview.content_url}
              alt={preview.filename}
              width={preview.width}
              height={preview.height}
            />
          </div>
          <div className="brand-preview-info">
            <div>
              <span>
                {preview.width} × {preview.height}
              </span>
              <span>{(preview.size / 1024).toFixed(0)} KB</span>
              <DateText value={preview.created_at} />
            </div>
            <div>
              <a
                className="cat-button"
                href={preview.content_url}
                download={preview.filename}
              >
                <Download size={16} />
                下载原图
              </a>
              <button
                className="cat-button"
                disabled={favoriteBusy.has(preview.id)}
                onClick={() => favorite(preview)}
              >
                <Bookmark size={16} />
                {preview.starred ? "取消收藏" : "收藏"}
              </button>
              {canWrite && (manager || preview.uploaded_by === user?.id) && (
                <button
                  className="cat-icon danger"
                  aria-label="删除资料"
                  title="删除资料"
                  onClick={() => {
                    setError(null);
                    setDeleting(preview);
                  }}
                >
                  <Trash2 size={17} />
                </button>
              )}
            </div>
            <Feedback error={!deleting ? error : null} />
          </div>
        </CatalogDialog>
      )}
      {deleting && (
        <CatalogDialog
          title="删除图片资料？"
          description="已被计划或交付版本引用的图片不能删除。"
          open
          busy={busy}
          onClose={() => setDeleting(null)}
        >
          <div className="cat-form">
            <Feedback error={error} />
            <p>{deleting.filename}</p>
            <div className="cat-actions">
              <button
                className="cat-button"
                disabled={busy}
                onClick={() => setDeleting(null)}
              >
                取消
              </button>
              <button
                className="cat-button primary"
                disabled={busy}
                onClick={remove}
              >
                {busy ? "删除中…" : "确认删除"}
              </button>
            </div>
          </div>
        </CatalogDialog>
      )}
    </div>
  );
}
function AssetUpload({
  catalog,
  brands,
  initialBrand,
  requireProduct,
  onClose,
  onSaved,
}: {
  catalog: string;
  brands: Brand[];
  initialBrand: string;
  requireProduct: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [brand, setBrand] = useState(
    brands.some((b) => b.id === initialBrand)
      ? initialBrand
      : (brands[0]?.id ?? ""),
  );
  const [files, setFiles] = useState<File[]>([]);
  const [product,setProduct]=useState<Product|null>(null);
  const [productSearch,setProductSearch]=useState('');
  const [productOffset,setProductOffset]=useState(0);
  const products=useResource<ProductList>(`${catalog}/products?brand_id=${brand}&q=${encodeURIComponent(productSearch)}&limit=24&offset=${productOffset}`);
  useEffect(()=>{
    if(products.data) {
      const next=clampPageOffset(productOffset,products.data.total);
      if(next!==productOffset)setProductOffset(next);
    }
  },[products.data,productOffset]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploaded, setUploaded] = useState(0);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy || !brand || !files.length || (requireProduct && !product)) return;
    if (files.some((f) => f.size > 10 * 1024 * 1024)) {
      setError("单张图片不能超过 10MB。");
      return;
    }
    setBusy(true);
    setError(null);
    let done = 0;
    try {
      for (const file of files) {
        const body = new FormData();
        body.set("brand_id", brand);
        if(product) body.set('product_id',product.id);
        body.set("file", file);
        await api(`${catalog}/media`, { method: "POST", body });
        done++;
        setUploaded(done);
      }
      onSaved();
      onClose();
    } catch (reason) {
      setFiles((current) => current.slice(done));
      setError(
        `${done > 0 ? `已保存 ${done} 张，其余未完成。` : ""}${errorMessage(reason)}`,
      );
      onSaved();
    } finally {
      setBusy(false);
    }
  }
  return (
    <CatalogDialog
      title="上传图片资料"
      description="JPEG、PNG、WebP · 单张 ≤10MB、1200 万像素"
      open
      busy={busy}
      onClose={onClose}
    >
      <form className="brand-upload-form" onSubmit={save}>
        <Feedback error={error} />
        <div className="field">
          <label htmlFor="asset-upload-brand">所属品牌</label>
          <select
            id="asset-upload-brand"
            value={brand}
            onChange={(e) => {setBrand(e.target.value);setProduct(null);setProductOffset(0);setProductSearch('');}}
            disabled={busy}
            required
          >
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="asset-product-search">搜索商品</label>
          <input id="asset-product-search" value={productSearch} maxLength={120} disabled={busy} onChange={e=>{setProductSearch(e.target.value);setProductOffset(0);}}/>
        </div>
        <div className="field">
          <label htmlFor="asset-upload-product">所属商品</label>
          <select id="asset-upload-product" value={product?.id??''} required={requireProduct} disabled={busy} onChange={e=>setProduct(products.data?.items.find(item=>item.id===e.target.value)??null)}>
            <option value="">{requireProduct?'请选择商品':'品牌公共资料（不关联商品）'}</option>
            {product && !products.data?.items.some(item=>item.id===product.id) && <option value={product.id}>{product.name}</option>}
            {products.data?.items.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          {products.loading && <span className="cat-muted">正在加载商品</span>}
          {products.error && <LoadError message={products.error} retry={products.reload}/>}
          {products.data && !products.data.items.length && <span className="cat-muted">暂无符合条件的商品</span>}
          {(products.data?.total??0)>24 && <div className="cat-inline">
            <button className="cat-icon" type="button" title="上一页商品" aria-label="上一页商品" disabled={busy||products.loading||productOffset===0} onClick={()=>setProductOffset(Math.max(0,productOffset-24))}><ChevronLeft size={16}/></button>
            <span className="cat-muted">{productOffset+1}–{Math.min(productOffset+24,products.data!.total)} / {products.data!.total}</span>
            <button className="cat-icon" type="button" title="下一页商品" aria-label="下一页商品" disabled={busy||products.loading||productOffset+24>=products.data!.total} onClick={()=>setProductOffset(productOffset+24)}><ChevronRight size={16}/></button>
          </div>}
        </div>
        <div className="field">
          <label htmlFor="asset-upload-files">图片文件</label>
          <input
            key={uploaded}
            id="asset-upload-files"
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
          />
          {files.length > 0 && (
            <span className="cat-muted">待上传 {files.length} 张</span>
          )}
        </div>
        <div className="cat-actions">
          <button
            type="button"
            className="cat-button"
            disabled={busy}
            onClick={onClose}
          >
            取消
          </button>
          <button
            className="cat-button primary"
            type="submit"
            disabled={busy || !files.length || !brand || (requireProduct && !product)}
          >
            {busy ? (
              <LoaderCircle size={16} className="spin" />
            ) : (
              <Upload size={16} />
            )}{" "}
            {busy ? "上传中…" : "开始上传"}
          </button>
        </div>
      </form>
    </CatalogDialog>
  );
}
