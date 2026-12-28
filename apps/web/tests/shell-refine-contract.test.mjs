// 2026-12-24 前端壳层与视觉逻辑重构契约。
// 目的：把「唯一持久壳层 / 平台页并入壳层 / 统一分格 / 昼夜页面动效」钉成可回归的结构事实，
// 同时守住既有像素断言依赖的日间令牌。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(new URL(path, `file://${root}`), 'utf8');

test('one persistent protected shell wraps every protected route', () => {
  const layout = read('src/app/(protected)/layout.tsx');
  assert.match(layout, /ProtectedShell/);
  assert.match(layout, /<Protected>/);
  const workspaceLayout = read('src/app/(protected)/app/[workspaceId]/layout.tsx');
  assert.ok(!workspaceLayout.includes('WorkspaceShell'), 'workspace layout must not remount the shell per workspace');
  const shell = read('src/components/shell.tsx');
  assert.match(shell, /export function ProtectedShell/);
  assert.match(shell, /usePathname\(\)/);
  assert.match(shell, /\/app\\\/\(\[\^\/\]\+\)/, 'workspace id must be derived from the pathname');
  assert.match(shell, /WorkspaceContext\.Provider/);
  // Personal-space pages no longer mount their own shell instance.
  for (const path of ['src/components/workspaces.tsx', 'src/components/account.tsx']) {
    const src = read(path);
    assert.ok(!src.includes('<Shell'), `${path} must rely on the shared shell`);
  }
});

test('platform routes share the shell navigation and a single platform heading', () => {
  const shell = read('src/components/shell.tsx');
  for (const hook of ['平台管理', '/platform/users', '/platform/content', '/platform/complaints', '/platform/operations'])
    assert.ok(shell.includes(hook), `shell platform hook missing: ${hook}`);
  assert.match(shell, /platformRoute/);
  const nav = read('src/components/platform-nav.tsx');
  assert.match(nav, /aria-label="平台导航"/);
  for (const hook of ['用户管理', '公开内容', '投诉受理', '运行与用量', '账户', '退出登录', 'aria-current="page"', 'export function PlatformHeading', 'export function PlatformNav', 'onLogout'])
    assert.ok(nav.includes(hook), `platform nav hook missing: ${hook}`);
  for (const path of [
    'src/components/platform-accounts/page.tsx',
    'src/components/public-governance/page.tsx',
    'src/components/platform-operations/page.tsx',
    'src/components/complaints/page.tsx',
  ]) {
    const src = read(path);
    assert.ok(src.includes('PlatformHeading'), `${path} must use the shared platform heading`);
    if (path.includes('platform-')) assert.ok(!src.includes('<main'), `${path} must not nest a <main> inside the shell`);
    if (path.endsWith('complaints/page.tsx')) assert.ok(!src.includes('<main className="complaints"'), 'complaints must not nest a <main> inside the shell');
  }
});

test('platform page CSS no longer paints an independent full-page white sheet', () => {
  const pa = read('src/components/platform-accounts/platform-accounts.css');
  assert.match(pa, /\.pa\s*\{[^}]*background:\s*transparent/);
  assert.match(pa, /\.pa-main\s*\{[^}]*padding:\s*0/);
  const pg = read('src/components/public-governance/public-governance.css');
  assert.match(pg, /\.pg\s*\{[^}]*background:\s*transparent/);
  assert.match(pg, /\.pg\s*\{[^}]*min-height:\s*0/);
  assert.match(pg, /\.pg\s*\{[^}]*padding:\s*0/);
  const po = read('src/components/platform-operations/platform-operations.css');
  assert.match(po, /\.po\{[^}]*--text:\s*var\(--ink\)/);
  assert.match(po, /\.po\{[^}]*padding:\s*0/);
  const complaints = read('src/components/complaints/complaints.css');
  assert.match(complaints, /\.complaints\s*\{[^}]*background:\s*transparent/);
  assert.match(complaints, /\.complaints\s*\{[^}]*min-height:\s*0/);
});

test('shared shell refinements: sticky topbar, panels, empty-state frames, day/night page motion', () => {
  const css = read('src/app/globals.css');
  // Day/night tokens for the new surface layer; original sheet/paper stay byte-identical.
  assert.match(css, /--sheet:\s*#FFFFFF;/);
  assert.match(css, /--paper:\s*#FBFBF8;/);
  assert.match(css, /--panel-shadow:/);
  assert.match(css, /--topbar-veil:/);
  assert.match(css, /\[data-theme="night"\]\s*\{[^}]*--panel-shadow:/);
  // Topbar anchors long pages instead of scrolling away.
  assert.match(css, /\.app-frame \.topbar\s*\{[^}]*position:\s*sticky/);
  assert.match(css, /\.app-frame \.topbar\s*\{[^}]*backdrop-filter:/);
  // Content enters with F physics: day rise (seed/mist) and night lumen (tidepool glow).
  assert.match(css, /@keyframes page-rise/);
  assert.match(css, /@keyframes page-lumen/);
  assert.match(css, /\.brand-page-content\s*\{[^}]*animation:\s*page-rise/);
  assert.match(css, /\[data-theme="night"\] \.brand-page-content\s*\{[^}]*animation:\s*page-lumen/);
  // Section tabs slide their underline instead of snapping.
  assert.match(css, /\.section-link::after/);
  assert.match(css, /\.section-link\.active::after/);
  // Lists share one framed surface; empty states get a dashed frame instead of bare whitespace.
  assert.match(css, /:is\(\.pg-list, \.po-queue, \.pa-list, \.complaints-list, \.coop-list\)/);
  assert.match(css, /\.brand-page-content :is\(\.empty, \.brand-empty, \.cat-empty/);
  assert.match(css, /border:\s*1px dashed var\(--line-strong\)/);
  // Dialog entrance motion.
  assert.match(css, /@keyframes modal-in/);
  // Reduced-motion kill switch stays in force.
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});
