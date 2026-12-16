'use client';

import { useState, type FormEvent } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { Brand, Category, Product, Sku, Parameter } from '@/lib/catalog';
import { CatalogDialog, Field, FormFeedback, SaveButton } from './primitives';

export function BrandEditor({
  base,
  brand,
  onClose,
  onSaved,
}: {
  base: string;
  brand?: Brand;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(brand?.name ?? '');
  const [description, setDescription] = useState(brand?.description ?? '');
  const [guidelines, setGuidelines] = useState(brand?.guidelines ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`${base}/brands${brand ? `/${brand.id}` : ''}`, {
        method: brand ? 'PATCH' : 'POST',
        body: {
          name,
          description,
          guidelines,
          ...(brand ? { version: brand.version } : {}),
        },
      });
      onSaved();
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <CatalogDialog
      title={brand ? '编辑品牌' : '新建品牌'}
      open
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={submit} className="cat-form">
        <Field label="品牌名称" id="brand-name">
          <input
            id="brand-name"
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={busy}
          />
        </Field>
        <Field label="品牌简介" id="brand-description">
          <textarea
            id="brand-description"
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={busy}
          />
        </Field>
        <Field label="品牌规范" id="brand-guidelines">
          <textarea
            id="brand-guidelines"
            maxLength={4000}
            value={guidelines}
            onChange={(e) => setGuidelines(e.target.value)}
            disabled={busy}
          />
        </Field>
        <FormFeedback error={error} />
        <div className="cat-actions">
          <button
            type="button"
            className="cat-button"
            onClick={onClose}
            disabled={busy}
          >
            取消
          </button>
          <SaveButton busy={busy} label="保存品牌" />
        </div>
      </form>
    </CatalogDialog>
  );
}

export function ProductEditor({
  base,
  brands,
  categories,
  product,
  brandId,
  onClose,
  onSaved,
}: {
  base: string;
  brands: Brand[];
  categories: Category[];
  product?: Product;
  brandId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(product?.name ?? '');
  const [selected, setSelected] = useState(
    product?.brand_id ??
      brands.find((b) => b.id === brandId && !b.archived)?.id ??
      brands.find((b) => !b.archived)?.id ??
      '',
  );
  const [category, setCategory] = useState(product?.category_id ?? '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`${base}/products${product ? `/${product.id}` : ''}`, {
        method: product ? 'PATCH' : 'POST',
        body: {
          name,
          description,
          category_id: category || null,
          ...(product ? { version: product.version } : { brand_id: selected }),
        },
      });
      onSaved();
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <CatalogDialog
      title={product ? '编辑商品' : '新建商品'}
      open
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={submit} className="cat-form">
        <Field label="所属品牌" id="product-brand">
          <select
            id="product-brand"
            required
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            disabled={busy || Boolean(product)}
          >
            {brands
              .filter((b) => !b.archived || b.id === selected)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
          </select>
        </Field>
        <Field label="商品名称" id="product-name">
          <input
            id="product-name"
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={busy}
          />
        </Field>
        <Field label="商品分类" id="product-category">
          <select
            id="product-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            disabled={busy}
          >
            <option value="">未分类</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="商品说明" id="product-description">
          <textarea
            id="product-description"
            value={description}
            maxLength={2000}
            onChange={(e) => setDescription(e.target.value)}
            disabled={busy}
          />
        </Field>
        <FormFeedback error={error} />
        <div className="cat-actions">
          <button
            type="button"
            className="cat-button"
            onClick={onClose}
            disabled={busy}
          >
            取消
          </button>
          <SaveButton busy={busy} label="保存商品" />
        </div>
      </form>
    </CatalogDialog>
  );
}

export function SkuEditor({
  base,
  sku,
  onClose,
  onSaved,
}: {
  base: string;
  sku?: Sku;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [code, setCode] = useState(sku?.code ?? '');
  const [name, setName] = useState(sku?.name ?? '');
  const [parameters, setParameters] = useState<Parameter[]>(
    sku?.parameters ?? [],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  function update(i: number, key: keyof Parameter, value: string) {
    setParameters((rows) =>
      rows.map((p, j) => (i === j ? { ...p, [key]: value } : p)),
    );
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`${base}/skus${sku ? `/${sku.id}` : ''}`, {
        method: sku ? 'PATCH' : 'POST',
        body: {
          code,
          name,
          parameters,
          ...(sku ? { version: sku.version } : {}),
        },
      });
      onSaved();
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <CatalogDialog
      title={sku ? '编辑 SKU' : '新增 SKU'}
      open
      onClose={onClose}
      busy={busy}
    >
      <form className="cat-form" onSubmit={submit}>
        <Field label="SKU 编码" id="sku-code">
          <input
            id="sku-code"
            required
            maxLength={64}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            disabled={busy}
          />
        </Field>
        <Field label="规格名称" id="sku-name">
          <input
            id="sku-name"
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={busy}
          />
        </Field>
        <div className="cat-section-heading">
          <h3>规格参数</h3>
          <button
            type="button"
            className="cat-button quiet"
            disabled={busy || parameters.length >= 30}
            onClick={() =>
              setParameters((rows) => [
                ...rows,
                { key: '', value: '', unit: '' },
              ])
            }
          >
            <Plus size={15} />
            添加参数
          </button>
        </div>
        <div className="cat-parameters">
          {parameters.map((p, i) => (
            <div className="cat-param-row" key={i}>
              <input
                aria-label={`参数名 ${i + 1}`}
                placeholder="参数名"
                required
                maxLength={80}
                value={p.key}
                onChange={(e) => update(i, 'key', e.target.value)}
                disabled={busy}
              />
              <input
                aria-label={`参数值 ${i + 1}`}
                placeholder="参数值"
                required
                maxLength={300}
                value={p.value}
                onChange={(e) => update(i, 'value', e.target.value)}
                disabled={busy}
              />
              <input
                aria-label={`单位 ${i + 1}`}
                placeholder="单位"
                maxLength={30}
                value={p.unit ?? ''}
                onChange={(e) => update(i, 'unit', e.target.value)}
                disabled={busy}
              />
              <button
                className="cat-icon danger"
                type="button"
                aria-label={`删除参数 ${i + 1}`}
                title="删除参数"
                disabled={busy}
                onClick={() =>
                  setParameters((rows) => rows.filter((_, j) => i !== j))
                }
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
        <FormFeedback error={error} />
        <div className="cat-actions">
          <button
            type="button"
            className="cat-button"
            onClick={onClose}
            disabled={busy}
          >
            取消
          </button>
          <SaveButton busy={busy} label="保存 SKU" />
        </div>
      </form>
    </CatalogDialog>
  );
}

export function CategoryManager({
  base,
  categories,
  onClose,
  onSaved,
}: {
  base: string;
  categories: Category[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<Category | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`${base}/categories${editing ? `/${editing.id}` : ''}`, {
        method: editing ? 'PATCH' : 'POST',
        body: { name },
      });
      setEditing(null);
      setName('');
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function remove(category: Category) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`${base}/categories/${category.id}`, { method: 'DELETE' });
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <CatalogDialog title="商品分类" open onClose={onClose} busy={busy}>
      <div className="cat-form">
        <form onSubmit={save}>
          <Field
            label={editing ? '修改分类名称' : '新分类名称'}
            id="category-name"
          >
            <div className="cat-inline">
              <input
                id="category-name"
                required
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={busy}
              />
              <SaveButton
                busy={busy}
                label={editing ? '保存分类' : '添加分类'}
              />
              {editing && (
                <button
                  type="button"
                  className="cat-button"
                  onClick={() => {
                    setEditing(null);
                    setName('');
                  }}
                >
                  取消
                </button>
              )}
            </div>
          </Field>
        </form>
        <FormFeedback error={error} />
        <ul className="cat-category-list">
          {categories.map((c) => (
            <li key={c.id}>
              <span>{c.name}</span>
              <div>
                <button
                  className="cat-icon"
                  title={`编辑 ${c.name}`}
                  aria-label={`编辑分类 ${c.name}`}
                  disabled={busy}
                  onClick={() => {
                    setEditing(c);
                    setName(c.name);
                  }}
                >
                  <Pencil size={16} />
                </button>
                <button
                  className="cat-icon danger"
                  title={`删除 ${c.name}`}
                  aria-label={`删除分类 ${c.name}`}
                  disabled={busy}
                  onClick={() => remove(c)}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>
        {!categories.length && <p className="cat-muted">尚未添加分类</p>}
      </div>
    </CatalogDialog>
  );
}
