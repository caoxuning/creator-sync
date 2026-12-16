'use client';

import { useState, type FormEvent } from 'react';
import { api, errorMessage } from '@/lib/api';
import type { Brand } from '@/lib/catalog';
import type { ContentPlan } from '@/lib/planning';
import { todayDate } from '@/lib/planning-domain';
import { CatalogDialog, Field, SaveButton } from '../catalog/primitives';
import { Feedback } from '../ui';

export function PlanEditor({
  base,
  plan,
  brands,
  onClose,
  onSaved,
}: {
  base: string;
  plan?: ContentPlan;
  brands: Brand[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const today = todayDate();
  const [name, setName] = useState(plan?.name ?? '');
  const [brand, setBrand] = useState(
    plan?.brand_id ?? brands.find((b) => !b.archived)?.id ?? '',
  );
  const [start, setStart] = useState(
    plan?.start_date ?? `${today.slice(0, 7)}-01`,
  );
  const [end, setEnd] = useState(plan?.end_date ?? today);
  const [description, setDescription] = useState(plan?.description ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (start > end) {
      setError('结束日期不能早于开始日期。');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api(`${base}${plan ? `/${plan.id}` : ''}`, {
        method: plan ? 'PATCH' : 'POST',
        body: {
          name,
          description,
          start_date: start,
          end_date: end,
          ...(plan ? { version: plan.version } : { brand_id: brand }),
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
      open
      title={plan ? '编辑计划' : '新建计划'}
      busy={busy}
      onClose={onClose}
    >
      <form className="cat-form" onSubmit={submit}>
        <Field label="计划名称" id="plan-name">
          <input
            id="plan-name"
            required
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={busy}
          />
        </Field>
        <Field label="所属品牌" id="plan-brand">
          <select
            id="plan-brand"
            required
            value={brand}
            disabled={busy || Boolean(plan)}
            onChange={(e) => setBrand(e.target.value)}
          >
            {brands
              .filter((b) => !b.archived || b.id === plan?.brand_id)
              .map((b) => (
                <option value={b.id} key={b.id}>
                  {b.name}
                  {b.archived ? '（已归档）' : ''}
                </option>
              ))}
          </select>
        </Field>
        <div className="plan-date-fields">
          <Field label="开始日期" id="plan-start">
            <input
              id="plan-start"
              type="date"
              required
              value={start}
              onChange={(e) => setStart(e.target.value)}
              disabled={busy}
            />
          </Field>
          <Field label="结束日期" id="plan-end">
            <input
              id="plan-end"
              type="date"
              required
              min={start}
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              disabled={busy}
            />
          </Field>
        </div>
        <Field label="计划说明" id="plan-description">
          <textarea
            id="plan-description"
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={busy}
          />
        </Field>
        <Feedback error={error} />
        <div className="cat-actions">
          <button
            type="button"
            className="cat-button"
            disabled={busy}
            onClick={onClose}
          >
            取消
          </button>
          <SaveButton busy={busy} label="保存计划" />
        </div>
      </form>
    </CatalogDialog>
  );
}
