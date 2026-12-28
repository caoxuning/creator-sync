'use client';

import { useState, type ChangeEvent } from 'react';
import { ImageIcon, Trash2, Upload, X, LoaderCircle } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import * as Dialog from '@radix-ui/react-dialog';
import { api, errorMessage } from '@/lib/api';
import type { Media, Sku, Items } from '@/lib/catalog';
import { useResource } from '@/lib/use-resource';
import { useSession } from '../session';
import { Feedback, LoadError, Loading } from '../ui';
import { CatalogDialog } from './primitives';
import { MediaEffectivity } from './media-effectivity';

export function MediaPanel({
  base,
  brandId,
  productId,
  skus = [],
  editable,
  manager,
  onChange,
}: {
  base: string;
  brandId: string;
  productId?: string;
  skus?: Sku[];
  editable: boolean;
  manager: boolean;
  onChange?: () => void;
}) {
  const resource = useResource<Items<Media>>(
    `${base}/media?brand_id=${brandId}${productId ? `&product_id=${productId}` : ''}`,
  );
  const { user } = useSession();
  const reduce = useReducedMotion();
  const [sku, setSku] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Media | null>(null);
  const [preview, setPreview] = useState<Media | null>(null);
  async function upload(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length || busy) return;
    setBusy(true);
    setError(null);
    try {
      for (const file of files) {
        if (file.size > 10 * 1024 * 1024) throw new Error('image_size');
        const body = new FormData();
        body.set('brand_id', brandId);
        if (productId) body.set('product_id', productId);
        if (sku) body.set('sku_id', sku);
        body.set('file', file);
        await api(`${base}/media`, { method: 'POST', body });
      }
      resource.reload();
      onChange?.();
    } catch (reason) {
      setError(
        reason instanceof Error && reason.message === 'image_size'
          ? '图片不能超过 10MB。'
          : errorMessage(reason),
      );
      resource.reload();
      onChange?.();
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!deleting || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`${base}/media/${deleting.id}`, { method: 'DELETE' });
      setDeleting(null);
      resource.reload();
      onChange?.();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="cat-media-panel">
      <div className="cat-section-heading">
        <h3>{productId ? '商品与规格图片' : 'Logo 与品牌图片'}</h3>
        {editable && (
          <label className={`cat-button${busy ? ' disabled' : ''}`}>
            <input
              type="file"
              className="sr-only"
              aria-label="上传图片"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={upload}
              disabled={busy}
            />
            {busy ? (
              <LoaderCircle size={16} className="spin" />
            ) : (
              <Upload size={16} />
            )}
            <span>{busy ? '上传中…' : '上传图片'}</span>
          </label>
        )}
      </div>
      {editable && (
        <div className="cat-upload-meta">
          {productId && (
            <label className="cat-inline">
              <span>关联到</span>
              <select
                aria-label="图片关联规格"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                disabled={busy}
              >
                <option value="">商品通用图片</option>
                {skus.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="cat-muted">JPEG、PNG、WebP · 单张 ≤10MB、1200 万像素</p>
        </div>
      )}
      <Feedback error={error} />
      {resource.loading ? (
        <Loading label="正在加载图片" />
      ) : resource.error ? (
        <LoadError message={resource.error} retry={resource.reload} />
      ) : !resource.data?.items.length ? (
        <div className="cat-empty compact">
          <ImageIcon size={30} />
          <h3>还没有图片资料</h3>
        </div>
      ) : (
        <motion.div className="cat-image-grid" layout>
          <AnimatePresence initial={false}>
            {resource.data.items.map((media, index) => (
              <motion.article
                key={media.id}
                layout
                initial={{ opacity: 0, y: reduce ? 0 : 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="cat-image-item"
              >
                <div className="cat-image-frame">
                  <button
                    className="cat-image-open"
                    aria-label={`预览 ${media.filename}`}
                    onClick={() => setPreview(media)}
                  >
                    <img
                      src={media.content_url}
                      alt={media.filename}
                      width={media.width}
                      height={media.height}
                      loading={index < 3 ? "eager" : "lazy"}
                      decoding="async"
                    />
                  </button>
                  {editable && (manager || user?.id === media.uploaded_by) && (
                    <button
                      className="cat-image-delete cat-icon"
                      aria-label={`删除图片 ${media.filename}`}
                      title="删除图片"
                      disabled={busy}
                      onClick={() => {
                        setError(null);
                        setDeleting(media);
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
                <strong>{media.filename}</strong>
                <MediaEffectivity base={base} id={media.id} filename={media.filename} editable={editable && (manager || user?.id === media.uploaded_by)} onChange={onChange}/>
                <span>
                  {media.sku_id
                    ? (skus.find((s) => s.id === media.sku_id)?.code ??
                      'SKU 图片')
                    : productId
                      ? '商品通用'
                      : '品牌资料'}{' '}
                  · {media.width} × {media.height}
                </span>
              </motion.article>
            ))}
          </AnimatePresence>
        </motion.div>
      )}
      {deleting && (
        <CatalogDialog
          title="删除图片？"
          open
          onClose={() => setDeleting(null)}
          busy={busy}
          description="此操作将移除此图片，无法撤销。"
        >
          <div className="cat-form">
            <p>{deleting.filename}</p>
            <Feedback error={error} />
            <div className="cat-actions">
              <button
                className="cat-button"
                disabled={busy}
                onClick={() => setDeleting(null)}
              >
                取消
              </button>
              <button
                className="cat-button danger"
                disabled={busy}
                onClick={remove}
              >
                确认删除
              </button>
            </div>
          </div>
        </CatalogDialog>
      )}
      <Dialog.Root
        open={Boolean(preview)}
        onOpenChange={(value) => {
          if (!value) setPreview(null);
        }}
      >
        <AnimatePresence>
          {preview && (
            <Dialog.Portal forceMount>
              <Dialog.Overlay className="cat-scope cat-overlay cat-preview-overlay" />
              <Dialog.Content className="cat-scope cat-preview" asChild>
                <motion.section
                  initial={{ opacity: 0, scale: reduce ? 1 : 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduce ? 0 : 0.18 }}
                >
                  <header>
                    <Dialog.Title>{preview.filename}</Dialog.Title>
                    <Dialog.Description className="sr-only">
                      {preview.width} × {preview.height} 像素
                    </Dialog.Description>
                    <Dialog.Close
                      className="cat-icon"
                      aria-label="关闭图片预览"
                    >
                      <X size={20} />
                    </Dialog.Close>
                  </header>
                  <img
                    src={preview.content_url}
                    alt={`预览：${preview.filename}`}
                    width={preview.width}
                    height={preview.height}
                    decoding="async"
                  />
                </motion.section>
              </Dialog.Content>
            </Dialog.Portal>
          )}
        </AnimatePresence>
      </Dialog.Root>
    </div>
  );
}
