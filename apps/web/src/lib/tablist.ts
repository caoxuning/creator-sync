import type { KeyboardEvent } from 'react';

const nextKeys = new Set(['ArrowRight', 'ArrowDown']);
const previousKeys = new Set(['ArrowLeft', 'ArrowUp']);

/**
 * Arrow/Home/End keyboard navigation for a `role="tablist"` container while
 * keeping every tab in the normal Tab order. Activating a tab reuses its own
 * click handler so existing confirmation and permission guards still apply.
 */
export function tablistKeyDown(event: KeyboardEvent<HTMLElement>) {
  const { key } = event;
  if (!nextKeys.has(key) && !previousKeys.has(key) && key !== 'Home' && key !== 'End') {
    return;
  }
  const list = event.currentTarget;
  const target = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[role="tab"]') : null;
  if (!target || !list.contains(target)) return;
  const tabs = Array.from(list.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)'));
  if (!tabs.length) return;
  const selected = tabs.find((tab) => tab.getAttribute('aria-selected') === 'true');
  const currentIndex = Math.max(0, target.disabled && selected ? tabs.indexOf(selected) : tabs.indexOf(target));
  let nextIndex = currentIndex;
  if (nextKeys.has(key)) nextIndex = (currentIndex + 1) % tabs.length;
  else if (previousKeys.has(key)) nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
  else if (key === 'Home') nextIndex = 0;
  else if (key === 'End') nextIndex = tabs.length - 1;
  const next = tabs[nextIndex];
  if (!next || next === target) return;
  event.preventDefault();
  next.focus();
  next.click();
}
