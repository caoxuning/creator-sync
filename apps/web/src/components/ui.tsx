'use client';

import { AlertCircle, CheckCircle2, LoaderCircle, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export function Loading({ label = '正在加载' }: { label?: string }) {
  return <div className="loading" role="status"><LoaderCircle className="spin" size={19} aria-hidden="true" />{label}...</div>;
}

export function Feedback({ error, success }: {error?: string | null; success?: string | null}) {
  if (error) return <div className="feedback error" role="alert"><AlertCircle size={18} aria-hidden="true" /><span>{error}</span></div>;
  if (success) return <div className="feedback success" role="status"><CheckCircle2 size={18} aria-hidden="true" /><span>{success}</span></div>;
  return null;
}

export function LoadError({message, retry}: {message: string; retry: () => void}) {
  return <div className="load-error"><Feedback error={message} /><button className="button secondary" onClick={retry}>重试</button></div>;
}

export function Empty({ icon, title }: {icon: ReactNode; title: string}) {
  return <div className="empty">{icon}<p>{title}</p></div>;
}

export function Modal({open, onOpenChange, title, description, children, busy = false}: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string;
  description: string; children: ReactNode; busy?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const ignoreClose = useRef(false);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    // closedby="any" enables native light dismiss / mobile back gesture; disable while busy.
    node.setAttribute('closedby', busy ? 'none' : 'any');
    function handleCancel(event: Event) { if (busy) event.preventDefault(); }
    node.addEventListener('cancel', handleCancel);
    return () => node.removeEventListener('cancel', handleCancel);
  }, [busy]);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (!open) {
      if (node.open) { ignoreClose.current = true; node.close(); }
      return;
    }
    if (node.open) return;
    node.showModal();
    const field = node.querySelector<HTMLElement>('input:not([disabled]),select:not([disabled]),textarea:not([disabled])');
    (field ?? node.querySelector<HTMLElement>('button:not([disabled])'))?.focus();
  }, [open]);
  function close() {
    if (busy) return;
    const node = dialog.current;
    if (node?.open) { ignoreClose.current = true; node.close(); }
    onOpenChange(false);
  }
  function handleBackdropClick(event: React.MouseEvent<HTMLDialogElement>) {
    // closedby="any" handles this natively where supported; keep coordinate fallback for older engines.
    if (event.target !== event.currentTarget) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const outside = event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
    if (outside && !('closedBy' in HTMLDialogElement.prototype)) close();
  }
  return <dialog
    ref={dialog}
    className="modal"
    role="dialog"
    aria-labelledby={titleId}
    aria-describedby={descriptionId}
    onClose={() => {
      if (ignoreClose.current) { ignoreClose.current = false; return; }
      onOpenChange(false);
    }}
    onClick={handleBackdropClick}
  >
    <div className="modal-heading">
      <h2 id={titleId}>{title}</h2>
      <button type="button" disabled={busy} className="icon-button" aria-label="关闭对话框" title="关闭" onClick={close}><X size={19} /></button>
    </div>
    <p id={descriptionId} className="muted modal-description">{description}</p>
    {children}
  </dialog>;
}

export function ConfirmDialog({open, onOpenChange, title, description, confirmLabel, busy, error, onConfirm, confirmDisabled = false, danger = true}: {
  open: boolean; onOpenChange: (value: boolean) => void; title: string; description: string;
  confirmLabel: string; busy: boolean; error?: string | null; onConfirm: () => void; confirmDisabled?: boolean; danger?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const ignoreClose = useRef(false);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    // Esc / back gesture requests close; busy requests stay modal and must not dismiss.
    node.setAttribute('closedby', busy ? 'none' : 'closerequest');
    function handleCancel(event: Event) { if (busy) event.preventDefault(); }
    node.addEventListener('cancel', handleCancel);
    return () => node.removeEventListener('cancel', handleCancel);
  }, [busy]);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (!open) {
      if (node.open) { ignoreClose.current = true; node.close(); }
      return;
    }
    if (!node.open) node.showModal();
  }, [open]);
  function cancel() {
    if (busy) return;
    const node = dialog.current;
    if (node?.open) { ignoreClose.current = true; node.close(); }
    onOpenChange(false);
  }
  return <dialog
    ref={dialog}
    className="modal"
    role="alertdialog"
    aria-labelledby={titleId}
    aria-describedby={descriptionId}
    onClose={() => {
      if (ignoreClose.current) { ignoreClose.current = false; return; }
      onOpenChange(false);
    }}
  >
    <h2 id={titleId}>{title}</h2>
    <p id={descriptionId} className="modal-description muted">{description}</p>
    <Feedback error={error} />
    <div className="dialog-actions">
      <button type="button" className="button secondary" disabled={busy} onClick={cancel}>取消</button>
      <button type="button" className={`button ${danger ? 'danger' : 'primary'}`} disabled={busy || confirmDisabled} onClick={onConfirm}>
        {busy ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : null}{busy ? '处理中...' : confirmLabel}
      </button>
    </div>
  </dialog>;
}

export function IconAction({ label, children, onClick, disabled = false, danger = false, pressed, controls }: {
  label: string; children: ReactNode; onClick: () => void; disabled?: boolean; danger?: boolean; pressed?: boolean; controls?: string;
}) {
  const [dismissed, setDismissed] = useState(false);
  return <span
    className="tooltip-anchor"
    data-tooltip-dismissed={dismissed ? "true" : undefined}
    onMouseEnter={() => setDismissed(false)}
    onMouseLeave={() => setDismissed(false)}
    onKeyDown={(event) => { if (event.key === 'Escape') setDismissed(true); }}
    onBlur={() => setDismissed(false)}
  >
    <button type="button" className={`icon-button${danger ? ' destructive' : ''}`} onClick={onClick} disabled={disabled} aria-label={label} aria-pressed={pressed} aria-controls={controls}>{children}</button>
    <span className="tooltip" aria-hidden="true">{label}</span>
  </span>;
}

export function DateText({value}: {value: string}) {
  return <time dateTime={value} suppressHydrationWarning>{new Date(value).toLocaleString('zh-CN', { year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hour12:false })}</time>;
}
