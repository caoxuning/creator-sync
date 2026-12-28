'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Search, X } from 'lucide-react';
import { requestWorkspaceNavigation } from '@/lib/production-navigation';

export type CommandEntry = { id: string; label: string; href: string; hint?: string };
export type CommandGroup = { label: string; items: CommandEntry[] };

/** 快速跳转（⌘K / Ctrl+K）：叠加在可见导航之上的键盘层，不替代侧栏与分组标签。
 *  过滤按 名称 / 分组 / 路径 模糊包含；上下键环绕、回车打开、Esc 关闭，焦点归还触发前元素。
 *  跳转前先向 document 派发一次 a[href] 点击，让页面的未保存守卫（财务凭据、平台办理原因等）有机会拦截；
 *  未被拦截时再走 requestWorkspaceNavigation，由壳层守卫与路由推送决定是否前进。 */
export function CommandPalette({ open, onOpen, onClose, groups, activePath }: {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  groups: CommandGroup[];
  activePath?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (open) onClose();
        else onOpen();
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onOpen, onClose]);

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    // 原生 <dialog> 的 showModal() 提供焦点限制、顶层渲染、Esc/返回手势关闭与焦点归还。
    node.setAttribute('closedby', 'any');
    if (!open) {
      if (node.open) node.close();
      return;
    }
    if (!node.open) node.showModal();
    setQuery('');
    setIndex(0);
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  function handleBackdropClick(event: React.MouseEvent<HTMLDialogElement>) {
    // closedby="any" 在支持浏览器中原生处理点击外部；为不支持 closedby 的浏览器保留坐标回退。
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const node = dialog.current;
    if (!node || event.target !== node) return;
    const rect = node.getBoundingClientRect();
    const outside = event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
    if (outside) onClose();
  }

  const sections = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return groups
      .map((group) => ({
        label: group.label,
        items: group.items.filter((item) => !needle || `${item.label} ${group.label} ${item.hint ?? ''} ${item.href}`.toLowerCase().includes(needle)),
      }))
      .filter((group) => group.items.length > 0);
  }, [groups, query]);
  const flat = useMemo(() => sections.flatMap((group) => group.items), [sections]);
  const current = Math.min(index, Math.max(flat.length - 1, 0));

  useEffect(() => {
    if (!open) return;
    const node = document.getElementById(`command-option-${flat[current]?.id ?? ''}`);
    node?.scrollIntoView({ block: 'nearest' });
  }, [open, current, flat]);

  function navigate(href: string) {
    onClose();
    if (href === activePath) return;
    // 守卫探测：临时 a[href] 在 document 捕获阶段的守卫监听之后被点击，
    // 若守卫已 preventDefault（含 stopImmediatePropagation 的情况），则不前进。
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.hidden = true;
    anchor.tabIndex = -1;
    anchor.setAttribute('aria-hidden', 'true');
    let probed = false;
    let blocked = false;
    anchor.addEventListener('click', (event) => {
      probed = true;
      blocked = event.defaultPrevented;
      event.preventDefault();
    });
    document.body.appendChild(anchor);
    let allowed: boolean;
    try {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true, view: window });
      anchor.dispatchEvent(event);
      allowed = probed ? !blocked : !event.defaultPrevented;
    } finally {
      anchor.remove();
    }
    if (!allowed) return;
    requestWorkspaceNavigation(href, () => router.push(href));
  }

  function handleInputKey(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!flat.length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setIndex((current + 1) % flat.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setIndex((current - 1 + flat.length) % flat.length);
    } else if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
      event.preventDefault();
      const item = flat[current];
      if (item) navigate(item.href);
    }
  }

  return (
    <dialog
      ref={dialog}
      id="command-palette-dialog"
      className="command-dialog"
      aria-label="快速跳转"
      onClose={onClose}
      onClick={handleBackdropClick}
    >
        <div className="command-search">
          <Search size={18} aria-hidden="true" />
          <input
            ref={input}
            role="combobox"
            aria-expanded="true"
            aria-controls="command-listbox"
            aria-autocomplete="list"
            aria-activedescendant={flat[current] ? `command-option-${flat[current].id}` : undefined}
            aria-label="搜索可跳转页面"
            placeholder="跳转到页面、工作区或平台管理…"
            value={query}
            onChange={(event) => { setQuery(event.target.value); setIndex(0); }}
            onKeyDown={handleInputKey}
            autoComplete="off"
            spellCheck={false}
          />
          <button type="button" className="command-close" onClick={onClose} aria-label="关闭快速跳转" title="关闭">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="command-results" id="command-listbox" role="listbox" aria-label="可跳转页面">
          {flat.length === 0 ? (
            <p className="command-empty" role="status">没有匹配的页面</p>
          ) : sections.map((section) => (
            <div key={section.label} className="command-group" role="group" aria-label={section.label}>
              <span className="command-group-label" aria-hidden="true">{section.label}</span>
              {section.items.map((item) => {
                const position = flat.indexOf(item);
                const selected = position === current;
                return (
                  <div
                    key={item.id}
                    id={`command-option-${item.id}`}
                    role="option"
                    aria-selected={selected}
                    className={selected ? 'command-option active' : 'command-option'}
                    onMouseMove={() => { if (position !== current) setIndex(position); }}
                    onClick={() => navigate(item.href)}
                  >
                    <span className="command-option-label">
                      {item.label}
                      {item.href === activePath ? <em className="command-option-here">当前</em> : null}
                    </span>
                    {item.hint ? <span className="command-option-hint">{item.hint}</span> : null}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div className="command-footer" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
          <span><CornerDownLeft size={13} /> 打开</span>
          <span><kbd>esc</kbd> 关闭</span>
        </div>
    </dialog>
  );
}
