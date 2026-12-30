"use client";

import { Check } from "lucide-react";
import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState } from "react";

type SelectOption = { value: string; label: string; disabled: boolean };
type SelectRecord = {
  id: string;
  select: HTMLSelectElement;
  label: string;
  options: SelectOption[];
  value: string;
  disabled: boolean;
  rect: { left: number; top: number; width: number; height: number };
  portal: HTMLElement;
};

type OriginalSelectState = {
  ariaHidden: string | null;
  ariaExpanded: string | null;
  ariaControls: string | null;
  ariaActiveDescendant: string | null;
  mousedown: (event: MouseEvent) => void;
  keydown: (event: KeyboardEvent) => void;
};

let nextId = 0;

function labelFor(select: HTMLSelectElement) {
  const explicit = select.getAttribute("aria-label");
  if (explicit) return explicit;
  if (select.id) {
    const linked = document.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(select.id)}"]`);
    if (linked) return linked.textContent?.trim() || select.name || "选择";
  }
  const parent = select.closest("label");
  if (parent) {
    const copy = parent.cloneNode(true) as HTMLElement;
    copy.querySelector("select")?.remove();
    const text = copy.textContent?.replace(/\s+/g, " ").trim();
    if (text) return text;
  }
  return select.name || select.id || "选择";
}

function snapshot(select: HTMLSelectElement): SelectRecord {
  const rect = select.getBoundingClientRect();
  return {
    id: select.dataset.bcpSelectId!,
    select,
    label: labelFor(select),
    options: Array.from(select.options).map((option) => ({
      value: option.value,
      label: option.textContent?.trim() || option.value,
      disabled: option.disabled,
    })),
    value: select.value,
    disabled: select.disabled,
    rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
    portal: select.closest("dialog[open]") ?? document.body,
  };
}

function sameRecord(a: SelectRecord, b: SelectRecord) {
  return a.label === b.label && a.value === b.value && a.disabled === b.disabled
    && a.options.length === b.options.length
    && a.options.every((option, index) => {
      const other = b.options[index];
      return other && option.value === other.value && option.label === other.label && option.disabled === other.disabled;
    })
    && Math.abs(a.rect.left - b.rect.left) < 0.5
    && Math.abs(a.rect.top - b.rect.top) < 0.5
    && Math.abs(a.rect.width - b.rect.width) < 0.5
    && Math.abs(a.rect.height - b.rect.height) < 0.5
    && a.portal === b.portal;
}

function firstEnabled(options: SelectOption[]) {
  return options.findIndex((option) => !option.disabled);
}

function lastEnabled(options: SelectOption[]) {
  return options.reduce((last, option, index) => option.disabled ? last : index, -1);
}

export function SelectEnhancer() {
  const [records, setRecords] = useState<SelectRecord[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const openIdRef = useRef<string | null>(null);
  const activeIndexRef = useRef(0);
  const recordsRef = useRef<SelectRecord[]>([]);
  const typeahead = useRef({ text: "", timer: 0 });

  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);

  useEffect(() => {
    openIdRef.current = openId;
    for (const record of recordsRef.current) {
      const menuId = `${record.id}-listbox`;
      record.select.setAttribute("aria-expanded", String(record.id === openId));
      record.select.setAttribute("aria-controls", menuId);
      if (record.id === openId) record.select.setAttribute("aria-activedescendant", `${menuId}-${activeIndex}`);
      else record.select.removeAttribute("aria-activedescendant");
    }
  }, [openId, activeIndex]);

  useEffect(() => {
    const original = new Map<HTMLSelectElement, OriginalSelectState>();
    let disposed = false;
    const close = () => setOpenId(null);
    const move = (record: SelectRecord, direction: number) => {
      const enabled = record.options.map((option, index) => ({ option, index })).filter(({ option }) => !option.disabled);
      if (!enabled.length) return;
      const currentPosition = enabled.findIndex(({ option }) => option.value === record.select.value);
      const position = Math.max(0, Math.min(enabled.length - 1, (currentPosition < 0 ? 0 : currentPosition) + direction));
      setActiveIndex(enabled[position].index);
    };
    const choose = (record: SelectRecord, option: SelectOption | undefined) => {
      if (!option || record.disabled || option.disabled) return;
      record.select.value = option.value;
      record.select.dispatchEvent(new Event("input", { bubbles: true }));
      record.select.dispatchEvent(new Event("change", { bubbles: true }));
      close();
      record.select.focus({ preventScroll: true });
    };
    const type = (record: SelectRecord, character: string) => {
      window.clearTimeout(typeahead.current.timer);
      typeahead.current.text += character.toLocaleLowerCase();
      const start = Math.max(0, record.options.findIndex((option) => option.value === record.select.value));
      const ordered = [...record.options.slice(start + 1), ...record.options.slice(0, start + 1)];
      const found = ordered.find((option) => !option.disabled && option.label.toLocaleLowerCase().startsWith(typeahead.current.text));
      if (found) {
        const index = record.options.findIndex((option) => option.value === found.value);
        setActiveIndex(index);
        if (openIdRef.current === record.id) choose(record, found);
        else {
          record.select.value = found.value;
          record.select.dispatchEvent(new Event("input", { bubbles: true }));
          record.select.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
      typeahead.current.timer = window.setTimeout(() => { typeahead.current.text = ""; }, 700);
    };
    const scan = () => {
      if (disposed) return;
      const selects = Array.from(document.querySelectorAll<HTMLSelectElement>("select:not([data-select-enhancer-ignore])"));
      for (const select of selects) {
        if (select.dataset.bcpSelectId) continue;
        const id = `bcp-select-${++nextId}`;
        select.dataset.bcpSelectId = id;
        select.classList.add("bcp-select-native");
        const mousedown = (event: MouseEvent) => {
          if (select.disabled) return;
          event.preventDefault();
          event.stopPropagation();
          const record = snapshot(select);
          setActiveIndex(Math.max(0, record.options.findIndex((option) => option.value === select.value)));
          setOpenId(openIdRef.current === id ? null : id);
        };
        const keydown = (event: KeyboardEvent) => {
          const record = snapshot(select);
          if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
            event.preventDefault();
            type(record, event.key);
          } else if (event.key === "ArrowDown") {
            event.preventDefault();
            if (openIdRef.current !== id) setOpenId(id);
            move(record, 1);
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            if (openIdRef.current !== id) setOpenId(id);
            move(record, -1);
          } else if (event.key === "Home") {
            event.preventDefault();
            setActiveIndex(firstEnabled(record.options));
          } else if (event.key === "End") {
            event.preventDefault();
            setActiveIndex(lastEnabled(record.options));
          } else if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            if (openIdRef.current === id) choose(record, record.options[activeIndexRef.current]);
            else setOpenId(id);
          } else if (event.key === "Escape" && openIdRef.current === id) {
            event.preventDefault();
            close();
          }
        };
        original.set(select, {
          ariaHidden: select.getAttribute("aria-hidden"),
          ariaExpanded: select.getAttribute("aria-expanded"),
          ariaControls: select.getAttribute("aria-controls"),
          ariaActiveDescendant: select.getAttribute("aria-activedescendant"),
          mousedown,
          keydown,
        });
        select.addEventListener("mousedown", mousedown);
        select.addEventListener("keydown", keydown);
      }
      const connected = selects.filter((select) => select.dataset.bcpSelectId);
      const next = connected.map(snapshot);
      setRecords((previous) => previous.length === next.length && previous.every((record, index) => sameRecord(record, next[index])) ? previous : next);
      if (openIdRef.current && !connected.some((select) => select.dataset.bcpSelectId === openIdRef.current)) close();
    };
    const observer = new MutationObserver(scan);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "aria-label", "id"] });
    const syncValue = () => { scan(); close(); };
    document.addEventListener("change", syncValue, true);
    document.addEventListener("input", scan, true);
    const interval = window.setInterval(scan, 180);
    scan();
    return () => {
      disposed = true;
      observer.disconnect();
      document.removeEventListener("change", syncValue, true);
      document.removeEventListener("input", scan, true);
      window.clearInterval(interval);
      for (const [select, state] of original) {
        select.removeEventListener("mousedown", state.mousedown);
        select.removeEventListener("keydown", state.keydown);
        select.classList.remove("bcp-select-native");
        if (state.ariaHidden === null) select.removeAttribute("aria-hidden"); else select.setAttribute("aria-hidden", state.ariaHidden);
        if (state.ariaExpanded === null) select.removeAttribute("aria-expanded"); else select.setAttribute("aria-expanded", state.ariaExpanded);
        if (state.ariaControls === null) select.removeAttribute("aria-controls"); else select.setAttribute("aria-controls", state.ariaControls);
        if (state.ariaActiveDescendant === null) select.removeAttribute("aria-activedescendant"); else select.setAttribute("aria-activedescendant", state.ariaActiveDescendant);
        delete select.dataset.bcpSelectId;
      }
    };
  }, []);

  useEffect(() => {
    const refresh = () => setRecords((previous) => previous.map((record) => {
      const next = snapshot(record.select);
      return sameRecord(record, next) ? record : next;
    }));
    window.addEventListener("resize", refresh);
    window.addEventListener("scroll", refresh, true);
    return () => {
      window.removeEventListener("resize", refresh);
      window.removeEventListener("scroll", refresh, true);
    };
  }, []);

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || !target.closest(".bcp-select-menu, select.bcp-select-native")) setOpenId(null);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  useEffect(() => {
    recordsRef.current = records;
  }, [records]);

  const layer = useMemo(() => typeof document === "undefined" ? null : document.body, []);
  if (!layer) return null;

  function chooseFromMenu(record: SelectRecord, option: SelectOption) {
    if (record.disabled || option.disabled) return;
    record.select.value = option.value;
    record.select.dispatchEvent(new Event("input", { bubbles: true }));
    record.select.dispatchEvent(new Event("change", { bubbles: true }));
    setOpenId(null);
    record.select.focus({ preventScroll: true });
  }

  const grouped = new Map<HTMLElement, SelectRecord[]>();
  for (const record of records) grouped.set(record.portal, [...(grouped.get(record.portal) ?? []), record]);
  return <>{[...grouped.entries()].map(([portal, group]) => createPortal(
    <div className="bcp-select-layer" key={portal === document.body ? "body" : group[0]?.id}>
      {group.map((record) => {
        if (record.id !== openId) return null;
        const selectedIndex = Math.max(0, record.options.findIndex((option) => option.value === record.value));
        const currentIndex = activeIndex >= 0 ? activeIndex : selectedIndex;
        const menuWidth = Math.max(record.rect.width, 220);
        const menuLeft = Math.max(8, Math.min(record.rect.left, window.innerWidth - menuWidth - 8));
        const maxHeight = Math.min(304, window.innerHeight - 16);
        const openAbove = record.rect.top + record.rect.height + maxHeight > window.innerHeight;
        const menuTop = openAbove ? Math.max(8, record.rect.top - maxHeight - 6) : Math.min(window.innerHeight - maxHeight - 8, record.rect.top + record.rect.height + 6);
        const menuId = `${record.id}-listbox`;
        return <div key={record.id} id={menuId} className="bcp-select-menu" role="listbox" aria-label={record.label} style={{ left: menuLeft, top: menuTop, minWidth: menuWidth, maxHeight }}>
          {record.options.map((option, index) => <button key={`${record.id}-${option.value}-${index}`} id={`${menuId}-${index}`} type="button" role="option" aria-selected={option.value === record.value} disabled={option.disabled} className={option.value === record.value ? "selected" : undefined} onMouseEnter={() => setActiveIndex(index)} onClick={() => chooseFromMenu(record, option)}><span>{option.label}</span>{option.value === record.value ? <Check size={15} aria-hidden="true" /> : null}</button>)}
        </div>;
      })}
    </div>,
    portal,
  ))}</>;
}
