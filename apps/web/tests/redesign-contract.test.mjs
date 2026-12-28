// Regression contract for the 2026-12-22 redesign (docs/design-review/界面评审与改版方案.md §5).
// Source-level checks: unified tokens, removed duplicate overrides, preserved behaviour/test hooks.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const read = p => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8');

test('unified design tokens live in globals.css with serif/mono stacks', () => {
  const css = read('src/app/globals.css');
  for (const [token, value] of [
    ['--paper', '#FBFBF8'], ['--sheet', '#FFFFFF'], ['--rail', '#F0F1EA'],
    ['--ink', '#171A15'], ['--lime', '#D8EE52'], ['--lime-ink', '#20270D'],
    ['--line', '#E1E3D9'], ['--line-strong', '#BFC5B5'],
  ]) assert.match(css, new RegExp(`${token}:\\s*${value}`, 'i'), `${token} missing`);
  assert.match(css, /--serif:/);
  assert.match(css, /--mono:/);
  assert.match(css, /"Songti SC"/);
  assert.match(css, /ui-monospace/);
  // Legacy names stay as aliases so untouched modules keep working.
  for (const legacy of ['--background', '--surface', '--surface-hover', '--foreground', '--secondary', '--muted', '--border', '--border-strong', '--green', '--green-hover', '--green-soft', '--red', '--red-soft', '--amber', '--amber-soft', '--overlay', '--shadow'])
    assert.match(css, new RegExp(`${legacy}:`), `${legacy} alias missing`);
  // Dialogs/sheets stay white (accounts.spec / plans.spec assert rgb(255, 255, 255)).
  assert.match(css, /--background:\s*var\(--sheet\)/);
});

test('brand.css and catalog.css no longer redefine the shared palette', () => {
  const brand = read('src/components/brand/brand.css');
  assert.doesNotMatch(brand, /:root\s*\{/, 'brand.css must not override global tokens');
  const catalog = read('src/components/catalog/catalog.css');
  const scope = catalog.match(/\.catalog-frame,\s*\.cat-scope\s*\{[^}]*\}/)?.[0] ?? '';
  assert.ok(scope, 'catalog scope block missing');
  for (const legacy of ['--green:', '--foreground:', '--secondary:', '--muted:', '--border:', '--border-strong:', '--surface:', '--surface-hover:', '--red:'])
    assert.ok(!scope.includes(legacy), `catalog still overrides ${legacy}`);
});

test('login keeps its behaviour and test hooks in the split layout', () => {
  const src = read('src/components/auth-form.tsx');
  for (const hook of ['auth-main', '登录后继续接受工作区邀请', '无法确认账户入口权限，请重试。', 'htmlFor="email"', 'htmlFor="password"', '显示密码', '隐藏密码', '注册并登录', 'loginDestination', '"/invite"', '10–128 个字符'])
    assert.ok(src.includes(hook), `auth hook missing: ${hook}`);
  assert.ok(!src.includes('找回密码'), 'no unimplemented password recovery');
  assert.match(src, /auth-poster/, 'split layout poster missing');
  assert.match(src, /示意/, 'sample strip must be labelled as design-only');
});

test('shell keeps every navigation hook while grouping the rail into six modules', () => {
  const src = read('src/components/shell.tsx');
  for (const hook of ['data-testid="workspace-switch"', 'aria-label="主要导航"', 'id="brand-primary-nav"', '收起侧栏', '展开侧栏', '打开导航', '关闭导航', 'section-navigation', '退出登录', 'bcp:rail-collapsed', '跳至主要内容', '当前位置'])
    assert.ok(src.includes(hook), `shell hook missing: ${hook}`);
  // 管理 is the sixth module inside the single primary navigation; no separate management rail block remains.
  assert.ok(!src.includes('id="brand-management-nav"'), 'legacy management rail block must be gone');
  assert.match(src, /rail-caption[^>]*>协作</, 'collaboration group caption missing');
});

test('workspace list becomes rows but keeps creation hooks and empty state', () => {
  const src = read('src/components/workspaces.tsx');
  for (const hook of ['data-testid="workspace-name"', 'data-testid="workspace-kind"', 'data-testid="workspace-create"', '新建工作区', '刷新工作区', '暂无工作区', 'member_count', 'created_at', 'roleLabels', 'kindLabels', '位成员', '创建于'])
    assert.ok(src.includes(hook), `workspace hook missing: ${hook}`);
  assert.match(src, /workspace-row/, 'row list missing');
  assert.match(src, /workspace-glyph/, 'first-character glyph missing');
});

test('brand home keeps regions and hooks, adds the daily lede, drops scroll-in animation', () => {
  const src = read('src/components/brand/overview.tsx');
  for (const hook of ['aria-label="首页分区"', 'home-state-running', 'home-state-pending', 'home-pending-list', 'id="home-pending"', 'id="home-projects"', 'id="home-schedule"', 'id="home-resources"', 'id="home-activity"', '进行中的内容合作', '近期内容日程', '未来两周暂无计划交付', '查看内容计划：', '刷新工作台', 'home-project-photo', '已过交期', '项已验收', 'DeadlineReminder', '工作区动态', '还有 ', '查看其他待审阅项目', 'home-overdue-link'])
    assert.ok(src.includes(hook), `home hook missing: ${hook}`);
  assert.ok(!src.includes('whileInView'), 'workbench must not animate on scroll');
  assert.match(src, /home-today-line/, 'daily lede missing');
  const css = read('src/components/brand/home.css');
  // Exact colours asserted by tests/e2e/brand.spec.ts:188-198 must survive.
  assert.match(css, /--home-warning-line:\s*#d9ac38/i);
  assert.match(css, /--home-pending-line:\s*#d98c8c/i);
  assert.match(css, /\.home-pending-list > a\s*\{[^}]*border-top:\s*1px solid var\(--home-pending-line\)/, 'pending rows keep their asserted border colour');
});

// 2026-12-23 regression: Escape on a CatalogDialog opened over a CatalogSheet must close
// only the dialog. The animated sheet keeps a force-mounted dismissable layer during its
// exit; if that layer is highest when Escape lands, Radix dismisses the sheet as well
// (tests/e2e/plans.spec.ts:81 cancel→reopen→Escape). The dialog must swallow Escape in the
// window capture phase (before document-level Radix listeners) and stop it immediately.
test('CatalogDialog stops Escape reaching lower dismissable layers', () => {
  const src = read('src/components/catalog/primitives.tsx');
  const dialog = src.slice(src.indexOf('export function CatalogDialog'), src.indexOf('export function CatalogSheet'));
  assert.match(dialog, /window\.addEventListener\("keydown", onKeyDown, true\)/, 'window capture-phase Escape guard missing');
  assert.match(dialog, /stopImmediatePropagation/, 'Escape must not reach the sheet layer');
  assert.match(dialog, /busy/, 'busy still blocks closing');
  // The busy-block behaviour stays: Escape while busy neither closes nor propagates.
  assert.match(dialog, /onEscapeKeyDown=\{\(e\) => \{\s*if \(busy\) e\.preventDefault\(\);/, 'busy escape guard missing');
});

// 2026-12-23 visual unification: module-local palettes must alias the global
// proofing-table tokens instead of redefining the retired green/grey identity.
// The design trial (trial.css) and dev-only selectors keep their own look.
test('module CSS palettes alias global tokens, no retired hardcoded greens', () => {
  const modules = [
    'src/components/inbox/inbox.css',
    'src/components/messaging/messaging.css',
    'src/components/accepted-library/library.css',
    'src/components/complaints/complaints.css',
    'src/components/reporting/reporting.css',
    'src/components/platform-accounts/platform-accounts.css',
    'src/components/public-governance/public-governance.css',
    'src/components/platform-operations/platform-operations.css',
    'src/components/project-execution/execution.css',
    'src/components/brand-workflow/workflow.css',
    'src/components/plans/plans.css',
  ];
  const retired = ['#216443', '#236445', '#28664b', '#395e4c', '#326344', '#405b49', '#375542', '#242b27', '#202624', '#252a28', '#252927', '#22251f', '#24251f'];
  for (const path of modules) {
    const css = read(path);
    for (const hex of retired)
      assert.ok(!css.toLowerCase().includes(hex), `${path} still hardcodes retired ${hex}`);
  }
  // Local alias blocks must point back at the shared palette.
  for (const [path, pairs] of [
    ['src/components/inbox/inbox.css', [['--inbox-ink', 'var(--ink)'], ['--inbox-accent', 'var(--ink)'], ['--inbox-line', 'var(--line)']]],
    ['src/components/messaging/messaging.css', [['--msg-ink', 'var(--ink)'], ['--msg-accent', 'var(--ink)'], ['--msg-line', 'var(--line)']]],
    ['src/components/accepted-library/library.css', [['--LibraryInk', 'var(--ink)'], ['--LibraryAccent', 'var(--ink)'], ['--LibraryLine', 'var(--line)']]],
    ['src/components/complaints/complaints.css', [['--cp-green', 'var(--ink)'], ['--cp-ink', 'var(--ink)']]],
    ['src/components/reporting/reporting.css', [['--report-green', 'var(--ink)'], ['--report-ink', 'var(--ink)']]],
    ['src/components/platform-accounts/platform-accounts.css', [['--pa-green', 'var(--ok)'], ['--pa-ink', 'var(--ink)']]],
    ['src/components/public-governance/public-governance.css', [['--pg-green', 'var(--ok)'], ['--pg-ink', 'var(--ink)']]],
    ['src/components/brand-workflow/workflow.css', [['--bw-complete-ink', 'var(--ok)']]],
  ]) {
    const css = read(path);
    for (const [token, value] of pairs)
      assert.ok(css.includes(`${token}:${value}`) || css.includes(`${token}: ${value}`), `${path}: ${token} must alias ${value}`);
  }
  // Semantic status washes come from the shared ok/warn/danger washes.
  const po = read('src/components/platform-operations/platform-operations.css');
  assert.match(po, /\.po\{[^}]*--text:\s*var\(--ink\)/, 'po must define its tokens from the global palette');
  assert.ok(po.includes('var(--ok-wash)') && po.includes('var(--warn-wash)'), 'po status washes must use shared tokens');
  // The three home status colours stay exactly as brand.spec asserts (guarded above too).
  const wf = read('src/components/brand-workflow/workflow.css');
  assert.match(wf, /--bw-warning-line:\s*#d9ac38/i);
  assert.match(wf, /--bw-pending-line:\s*#d98c8c/i);
});
