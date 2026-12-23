"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as Sheet from "@animate-ui/react/primitives/radix-ui/dialog";
import { X, LoaderCircle } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { Feedback } from "../ui";

export function CatalogDialog({
  title,
  open,
  onClose,
  children,
  busy = false,
  description = "",
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  busy?: boolean;
  description?: string;
}) {
  const opener = useRef<HTMLElement | null>(null);
  const state = useRef({ open, busy, onClose });
  state.current = { open, busy, onClose };
  // Escape must dismiss only this dialog, never a sheet underneath: an animated
  // CatalogSheet keeps a force-mounted dismissable layer during its exit, and if
  // that layer is highest when Escape lands Radix would close the sheet too
  // (plans cancel→reopen→Escape regression). Swallow Escape in the capture phase
  // before any dismissable layer sees it, then close through the same busy guard.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopImmediatePropagation();
      event.preventDefault();
      const current = state.current;
      if (!current.busy) current.onClose();
    };
    // Register on window: capture there runs before any document-level capture
    // listener (Radix registers its dismissable-layer handler on document).
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open]);
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(value) => {
        if (!value && !busy) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="cat-scope cat-overlay cat-dialog-overlay" />
        <Dialog.Content
          className="cat-scope cat-dialog"
          onOpenAutoFocus={() => {
            opener.current = document.activeElement as HTMLElement;
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const target = opener.current?.isConnected
              ? opener.current
              : (document.getElementById("catalog-sheet-title") ??
                document.getElementById("plan-sheet-title") ??
                document.getElementById("catalog-title") ??
                document.getElementById("plans-title"));
            target?.focus();
          }}
          onEscapeKeyDown={(e) => {
            if (busy) e.preventDefault();
          }}
          onPointerDownOutside={(e) => e.preventDefault()}
        >
          <header className="cat-dialog-head">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close
              className="cat-icon"
              title="关闭"
              aria-label="关闭对话框"
              disabled={busy}
            >
              <X size={20} />
            </Dialog.Close>
          </header>
          <Dialog.Description
            className={
              description ? "cat-muted cat-dialog-description" : "sr-only"
            }
          >
            {description || title}
          </Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function CatalogSheet({
  title,
  subtitle,
  onClose,
  children,
  busy = false,
  returnFocusSelector,
  closeLabel = "关闭商品详情",
  titleId = "catalog-sheet-title",
  fallbackFocusId = "catalog-title",
}: {
  title: string;
  subtitle: string;
  onClose: () => void;
  children: ReactNode;
  busy?: boolean;
  returnFocusSelector?: string;
  closeLabel?: string;
  titleId?: string;
  fallbackFocusId?: string;
}) {
  const opener = useRef<HTMLElement | null>(null);
  return (
    <Sheet.Root
      open
      onOpenChange={(value) => {
        if (!value && !busy) onClose();
      }}
    >
      <Sheet.Portal>
        <Sheet.Overlay className="cat-scope cat-overlay" />
        <Sheet.Content
          from="right"
          data-side="right"
          className="cat-scope cat-sheet"
          aria-labelledby={titleId}
          onOpenAutoFocus={() => {
            opener.current = document.activeElement as HTMLElement;
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const target = opener.current?.isConnected
              ? opener.current
              : ((returnFocusSelector
                  ? document.querySelector<HTMLElement>(returnFocusSelector)
                  : null) ?? document.getElementById(fallbackFocusId));
            target?.focus();
          }}
          onPointerDownOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => {
            if (busy) e.preventDefault();
          }}
        >
          <header className="cat-sheet-head">
            <div>
              <Sheet.Description className="cat-eyebrow">
                {subtitle}
              </Sheet.Description>
              <Sheet.Title id={titleId} tabIndex={-1}>
                {title}
              </Sheet.Title>
            </div>
            <Sheet.Close
              className="cat-icon"
              aria-label={closeLabel}
              title={closeLabel}
              disabled={busy}
            >
              <X size={21} />
            </Sheet.Close>
          </header>
          {children}
        </Sheet.Content>
      </Sheet.Portal>
    </Sheet.Root>
  );
}

export function SaveButton({ busy, label, disabled = false }: { busy: boolean; label: string; disabled?: boolean }) {
  return (
    <button type="submit" className="cat-button primary" disabled={busy || disabled}>
      {busy && <LoaderCircle size={16} className="spin" />}
      {busy ? "保存中…" : label}
    </button>
  );
}
export function FormFeedback({ error }: { error: string | null }) {
  return <Feedback error={error} />;
}
export function Field({
  label,
  id,
  children,
}: {
  label: string;
  id: string;
  children: ReactNode;
}) {
  return (
    <div className="cat-field">
      <label htmlFor={id}>{label}</label>
      {children}
    </div>
  );
}
