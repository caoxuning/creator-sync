// 2026-12-24 前端第二轮精修契约（docs/design-review/2026-12-24-前端重构审计.md §第二轮）。
// 参考 Linear（⌘K 命令层叠加在可见导航上）、Motion layoutId 滑动指示、Emil Kowalski 的入场尺度规则：
// 把「命令面板 / 滑动激活 / 分块入场 / 剩余列表成框 / 标题同一尺度」钉成可回归的结构事实，
// 同时保证日间令牌与 reduced-motion 开关不被破坏。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(new URL(path, `file://${root}`), 'utf8');

test('command palette adds a keyboard-first ⌘K jump layer beside the visible navigation', () => {
  const palette = read('src/components/command-palette.tsx');
  for (const hook of [
    'export function CommandPalette',
    'role="combobox"',
    'role="listbox"',
    'role="option"',
    'aria-selected',
    'aria-activedescendant',
    '<dialog',
    'showModal',
    'closedby',
    'onClose={onClose}',
    'isComposing',
    'keyCode !== 229',
    'aria-label="快速跳转"',
    'metaKey',
    'ctrlKey',
    "'k'",
    'ArrowDown',
    'ArrowUp',
    "'Enter'",
    '没有匹配的页面',
    'requestWorkspaceNavigation',
    'dispatchEvent',
    "document.createElement('a')",
  ]) assert.ok(palette.includes(hook), `command palette hook missing: ${hook}`);
  // Native modal dialog supplies focus containment/top layer/Esc/focus return; no duplicated ARIA modal.
  assert.ok(!palette.includes('aria-modal'), 'native dialog must not duplicate aria-modal');
  assert.ok(!palette.includes("event.key === 'Escape'"), 'native dialog handles Escape');
  // 守卫探测：先派发一次 a[href] 点击，被页面未保存守卫拦截时不跳转。
  assert.match(palette, /defaultPrevented/);
  const shell = read('src/components/shell.tsx');
  for (const hook of ['<CommandPalette', 'command-trigger', 'aria-label="快速跳转"', '<kbd', '⌘K', 'paletteGroups', 'platformItems', 'workspaceHome'])
    assert.ok(shell.includes(hook), `shell palette hook missing: ${hook}`);
  // 可见导航仍是主入口；命令层不替代它。
  assert.match(shell, /id="brand-primary-nav"/);
});

test('motion layoutId drives sliding rail and section indicators with reduced-motion respected', () => {
  const shell = read('src/components/shell.tsx');
  assert.match(shell, /from "motion\/react"/);
  assert.ok(shell.includes('MotionConfig'), 'shell must wrap in MotionConfig');
  assert.match(shell, /reducedMotion="user"/);
  assert.match(shell, /layoutId="rail-active"/);
  assert.match(shell, /layoutId="section-active"/);
  assert.match(shell, /motion\.span/);
  assert.ok(shell.includes('rail-active-pill') && shell.includes('section-active-bar'));
  const css = read('src/app/globals.css');
  assert.match(css, /\.rail-active-pill\s*\{[^}]*position:\s*absolute/);
  assert.match(css, /\.brand-frame \.sidebar \.nav-link\.active[^{]*\{[^}]*background:\s*transparent/);
  assert.match(css, /\.section-active-bar\s*\{[^}]*position:\s*absolute/);
  // 旧静态下划线保留规则名以兼容第一轮契约，但不再与滑动条重叠。
  assert.match(css, /\.section-link::after/);
  assert.match(css, /\.section-link\.active::after/);
});

test('page content staggers into blocks; palette enters from 97% (never scale(0))', () => {
  const css = read('src/app/globals.css');
  assert.match(css, /@keyframes block-rise/);
  assert.match(css, /\.brand-page-content > \*/);
  assert.match(css, /\.brand-page-content > :is\(\.brand-home, \.reporting\) > \*/);
  assert.match(css, /\.brand-page-content > \.pa > \.pa-main > \*/);
  // Native sibling-index() stagger is gated behind @supports; nth-child rules remain only as fallback.
  assert.match(css, /@supports \(animation-delay: calc\(sibling-index\(\) \* 0\.05s\)\)/);
  assert.match(css, /animation-delay: calc\(\(sibling-index\(\) - 1\) \* \.05s\)/);
  assert.match(css, /@supports not \(animation-delay: calc\(sibling-index\(\) \* 0\.05s\)\)/);
  assert.match(css, /:nth-child\(2\)[^{]*\{\s*animation-delay:\s*\.05s/);
  assert.match(css, /:nth-child\(5\)[^{]*\{\s*animation-delay:\s*\.2s/);
  assert.match(css, /@keyframes palette-in\s*\{[^}]*scale\(\.97\)/);
  assert.ok(!/scale\(0(?:\.0+)?\)/.test(css), 'no entrance may grow from scale(0)');
  assert.match(css, /\.command-dialog\s*\{/);
  assert.match(css, /\.command-dialog:modal\s*\{[^}]*overscroll-behavior:\s*contain/);
  assert.match(css, /\.command-dialog::backdrop\s*\{[^}]*overflow:\s*hidden[^}]*overscroll-behavior:\s*contain/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});

test('remaining flat lists and tables are framed; page headings share one shell scale', () => {
  const css = read('src/app/globals.css');
  // 面板选择器在第一轮基础上以独立规则补齐，第一轮子串保持原样。
  assert.match(css, /:is\(\.pg-list, \.po-queue, \.pa-list, \.complaints-list, \.coop-list\)/);
  assert.match(css, /:is\(\.plan-table, \.market-list, \.mc-list, \.bw-partner-directory\)\s*\{[^}]*background:\s*var\(--sheet\)/);
  assert.match(css, /\.app-frame \.main-content \.data-table\s*\{[^}]*background:\s*var\(--sheet\)/);
  assert.match(css, /\.app-frame \.main-content \.data-table\s*\{[^}]*border-radius:\s*12px/);
  // 页级标题统一到壳层 page-heading 的 38px 衬线尺度（详情页内部标题不动）。
  for (const scope of ['.cat-page-heading', '.coop-page', '.market-page-heading', '.reporting', '.LibraryRoot', '.MessagingRoot', '.InboxRoot', '.finance-page', '.change-heading', '.production-page', '.creative-heading', '.rs-heading', '.engagement-heading', '.brand-page-heading'])
    assert.ok(css.includes(scope), `heading scope missing: ${scope}`);
  assert.match(css, /\.brand-page-content :is\(\.cat-page-heading, \.coop-page, \.market-page-heading/);
  assert.match(css, /h1\s*\{[^}]*font-size:\s*38px/);
  assert.match(css, /h1\s*\{[^}]*font-size:\s*31px/);
  // 经营统计 / 通知 / 会话不再铺独立整页白纸。
  assert.match(css, /:is\(\.reporting, \.InboxRoot, \.MessagingRoot\)\s*\{\s*background:\s*transparent/);
  // 既有日间像素断言依赖的令牌逐字节保留。
  assert.match(css, /--sheet:\s*#FFFFFF;/);
  assert.match(css, /--paper:\s*#FBFBF8;/);
});
