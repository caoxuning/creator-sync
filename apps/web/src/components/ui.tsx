'use client';

import * as Dialog from '@radix-ui/react-dialog';
import * as AlertDialog from '@radix-ui/react-alert-dialog';
import { AlertCircle, CheckCircle2, LoaderCircle, X } from 'lucide-react';
import { useId, useRef, type ReactNode } from 'react';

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
  const content = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  return <Dialog.Root open={open} onOpenChange={value => { if (!busy) onOpenChange(value); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="modal-overlay" />
      <Dialog.Content ref={content} className="modal" onOpenAutoFocus={event => {
        opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const field = content.current?.querySelector<HTMLElement>('input:not([disabled]),select:not([disabled]),textarea:not([disabled])');
        if (field) {event.preventDefault(); field.focus();}
      }} onCloseAutoFocus={event => {event.preventDefault(); if (opener.current?.isConnected) opener.current.focus();}}
        onEscapeKeyDown={e => { if (busy) e.preventDefault(); }} onPointerDownOutside={e => { if (busy) e.preventDefault(); }}>
        <div className="modal-heading"><Dialog.Title>{title}</Dialog.Title><Dialog.Close disabled={busy} className="icon-button" aria-label="关闭对话框" title="关闭"><X size={19} /></Dialog.Close></div>
        <Dialog.Description className="muted modal-description">{description}</Dialog.Description>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

export function ConfirmDialog({open, onOpenChange, title, description, confirmLabel, busy, error, onConfirm, confirmDisabled = false, danger = true}: {
  open: boolean; onOpenChange: (value: boolean) => void; title: string; description: string;
  confirmLabel: string; busy: boolean; error?: string | null; onConfirm: () => void; confirmDisabled?: boolean; danger?: boolean;
}) {
  const opener = useRef<HTMLElement | null>(null);
  return <AlertDialog.Root open={open} onOpenChange={value => { if (!busy) onOpenChange(value); }}>
    <AlertDialog.Portal><AlertDialog.Overlay className="modal-overlay" />
      <AlertDialog.Content className="modal" onOpenAutoFocus={() => {opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;}}
        onCloseAutoFocus={event => {event.preventDefault(); if (opener.current?.isConnected) opener.current.focus();}}
        onEscapeKeyDown={e => { if (busy) e.preventDefault(); }}>
        <AlertDialog.Title>{title}</AlertDialog.Title>
        <AlertDialog.Description className="modal-description muted">{description}</AlertDialog.Description>
        <Feedback error={error} />
        <div className="dialog-actions">
          <AlertDialog.Cancel className="button secondary" disabled={busy}>取消</AlertDialog.Cancel>
          <AlertDialog.Action className={`button ${danger ? 'danger' : 'primary'}`} disabled={busy || confirmDisabled} onClick={e => { e.preventDefault(); onConfirm(); }}>
            {busy ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : null}{busy ? '处理中...' : confirmLabel}
          </AlertDialog.Action>
        </div>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>;
}

export function IconAction({ label, children, onClick, disabled = false, danger = false }: {
  label: string; children: ReactNode; onClick: () => void; disabled?: boolean; danger?: boolean;
}) {
  const id = useId();
  return <span className="tooltip-anchor"><button type="button" className={`icon-button${danger ? ' destructive' : ''}`} onClick={onClick} disabled={disabled} aria-label={label} aria-describedby={id}>{children}</button><span id={id} className="tooltip" role="tooltip">{label}</span></span>;
}

export function DateText({value}: {value: string}) {
  return <time dateTime={value} suppressHydrationWarning>{new Date(value).toLocaleString('zh-CN', { year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hour12:false })}</time>;
}
