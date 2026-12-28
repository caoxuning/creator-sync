// 2026-12-28 Modern Web Guidance 前端重构回归契约：
// 原生 dialog、色彩方案同步、图片加载策略、表格语义和 tablist 键盘导航。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(new URL(path, `file://${root}`), 'utf8');

test('shared dialogs use native modal dialog behavior', () => {
  const ui = read('src/components/ui.tsx');
  for (const hook of ['<dialog', 'showModal()', 'closedby', "addEventListener('cancel'", 'role="alertdialog"', 'role="dialog"', 'aria-describedby'])
    assert.ok(ui.includes(hook), `native modal hook missing: ${hook}`);
  assert.ok(!ui.includes('@radix-ui/react-dialog'), 'Radix dialog dependency should be removed from shared UI');
});

test('theme color-scheme stays synchronized with day and night tokens', () => {
  const layout = read('src/app/layout.tsx');
  assert.ok(layout.includes('name="color-scheme"'));
  const boot = read('src/components/theme-boot.tsx');
  assert.ok(boot.includes('color-scheme'));
  const toggle = read('src/components/theme-toggle.tsx');
  assert.ok(toggle.includes('color-scheme'));
  const css = read('src/app/globals.css');
  assert.ok(css.includes('color-scheme: light dark'));
  assert.ok(css.includes('[data-theme="day"] { color-scheme: light; }'));
});

test('tablists share arrow-key navigation without changing Tab order', () => {
  const helper = read('src/lib/tablist.ts');
  for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End', 'aria-selected'])
    assert.ok(helper.includes(key), `tablist helper key missing: ${key}`);
  for (const file of [
    'src/components/finance/content.tsx',
    'src/components/inbox/page.tsx',
    'src/components/accepted-library/content.tsx',
    'src/components/resource-scheduling/content.tsx',
    'src/components/project-execution/views.tsx',
    'src/components/platform-operations/page.tsx',
  ]) {
    const source = read(file);
    assert.ok(source.includes('onKeyDown={tablistKeyDown}'), `${file} must attach shared tablist keyboard handler`);
  }
});

test('auth poster images offer responsive AVIF sources with fixed dimensions', () => {
  const form = read('src/components/auth-form.tsx');
  for (const hook of ['<picture', 'image/avif', '320w', '640w', '1400w', 'width={1400}', 'decoding="async"', 'loading="lazy"'])
    assert.ok(form.includes(hook), `auth poster image hook missing: ${hook}`);
});

test('data tables provide captions and column header scope', () => {
  for (const file of ['src/components/reporting/page.tsx', 'src/components/platform-accounts/page.tsx']) {
    const source = read(file);
    assert.ok(source.includes('<caption'), `${file} must caption its data table`);
    assert.ok(source.includes('scope="col"'), `${file} must mark column headers`);
  }
});
