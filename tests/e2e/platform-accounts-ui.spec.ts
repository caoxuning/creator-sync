import { test, expect, type Page } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
let harness: { origin: string; close: () => Promise<void> };
const uid = '11111111-1111-4111-8111-111111111111', actor = '22222222-2222-4222-8222-222222222222';
const user = { id: uid, name: '林青', email: 'long.account.for.platform.verification@example.test', created_at: '2026-11-04T00:00:00Z', suspended: false, status_version: 0, is_platform_admin: false };
test.beforeAll(async () => { const m = await new Function('u', 'return import(u)')(pathToFileURL(path.resolve('apps/web/tests/platform-accounts.test.mjs')).href); harness = await m.startPlatformAccountsHarness(); });
test.afterAll(async () => { await harness?.close(); });
test.beforeEach(({ page }) => { page.on('pageerror', e => { throw e; }); });
async function fixture(page: Page) {
  const writes: string[] = [], reads: string[] = []; let cap = true, fail = 0, unknown = false, conflict = false, protectedUser = false;
  let current = { ...user };
  await page.route('**/api/v1/**', async route => {
    const req = route.request(), u = new URL(req.url()); reads.push(u.pathname + u.search);
    if (u.pathname.endsWith('/auth/capabilities')) return route.fulfill({ json: { platform_admin: cap } });
    if (fail) return route.fulfill({ status: fail, json: { error: { code: 'test_failure' } } });
    if (req.method() === 'POST') {
      writes.push(req.postData()!); if (unknown && writes.length === 1) return route.abort('failed');
      const body = req.postDataJSON();
      if (conflict) { conflict = false; current = { ...current, suspended: true, status_version: 2 }; return route.fulfill({ status: 409, json: { error: { code: 'platform_account_version_conflict' } } }); }
      current = { ...current, suspended: unknown ? false : body.suspended, status_version: unknown ? 2 : 1 };
      return route.fulfill({ json: { user: current, operation: { id: actor, actor_id: actor, target_user_id: uid, request_id: body.request_id, previous_suspended: !body.suspended, suspended: body.suspended, reason: body.reason, created_at: user.created_at } } });
    }
    if (u.pathname.endsWith('/actions')) { const offset = Number(u.searchParams.get('offset')); return route.fulfill({ json: { total: 25, items: Array.from({ length: offset ? 1 : 24 }, (_, i) => ({ id: actor, actor_id: actor, target_user_id: uid, request_id: actor, previous_suspended: false, suspended: true, reason: `历史办理 ${offset + i}`, created_at: user.created_at })) } }); }
    if (u.pathname.endsWith(`/users/${uid}`)) return route.fulfill({ json: { ...current, is_platform_admin: protectedUser } });
    const offset = Number(u.searchParams.get('offset')); return route.fulfill({ json: { total: 25, items: [{ ...current, name: offset ? '第二页账户' : user.name, is_platform_admin: protectedUser }] } });
  });
  return { writes, reads, deny: (n: number) => { fail = n; }, noGrant: () => { cap = false; }, unknown: () => { unknown = true; }, conflict: () => { conflict = true; }, protect: () => { protectedUser = true; } };
}
async function open(page: Page) { await page.goto(harness.origin); }
async function detail(page: Page) { await page.getByRole('button', { name: '查看详情 林青', exact: true }).click(); await expect(page.getByRole('region', { name: '账户详情', exact: true })).toBeVisible(); await expect(page.getByRole('heading', { name: '林青', exact: true })).toBeFocused(); }
async function prepare(page: Page) { await page.getByLabel('办理原因', { exact: true }).fill('核查异常登录'); await page.getByRole('button', { name: '暂停账户', exact: true }).click(); await expect(page.getByRole('alertdialog')).toBeVisible(); }
test('capability denied has zero users requests', async ({ page }) => { const f = await fixture(page); f.noGrant(); await open(page); await expect(page.getByRole('alert')).toContainText('清空'); expect(f.reads.filter(p => p.includes('/platform/'))).toHaveLength(0); });
test('confirmation cancel is zero writes; current status and historical receipt are separate', async ({ page }) => {
  const f = await fixture(page); f.unknown(); await open(page); await detail(page); await prepare(page); await page.getByRole('button', { name: '取消', exact: true }).click(); expect(f.writes).toHaveLength(0);
  await prepare(page); await page.getByRole('button', { name: '确认暂停', exact: true }).click(); await expect(page.getByRole('button', { name: '原请求重试', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '取消', exact: true }).click(); await page.getByRole('button', { name: '历史下一页', exact: true }).click(); await expect(page.getByText('历史办理 24', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '原请求重试', exact: true }).click(); await expect(page.getByLabel('办理回执')).toContainText('历史办理结果：暂停'); await expect(page.getByLabel('当前账户状态')).toHaveText('有效'); expect(f.writes[0]).toBe(f.writes[1]);
});
test('409 reconciles fresh snapshot before further edits', async ({ page }) => { const f = await fixture(page); f.conflict(); await open(page); await detail(page); await prepare(page); await page.getByRole('button', { name: '确认暂停', exact: true }).click(); await expect(page.getByLabel('当前账户状态')).toHaveText('暂停'); await expect(page.getByLabel('办理原因', { exact: true })).toHaveValue(''); await expect(page.getByRole('button', { name: '恢复账户', exact: true })).toBeVisible(); });
for (const status of [401, 403, 404]) test(`current ${status} clears all private state`, async ({ page }) => { const f = await fixture(page); await open(page); await detail(page); await prepare(page); await page.getByRole('button', { name: '取消', exact: true }).click(); f.deny(status); await page.getByRole('button', { name: '历史下一页', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('清空'); await expect(page.getByRole('region', { name: '账户详情', exact: true })).toHaveCount(0); await expect(page.getByText(user.email, { exact: true })).toHaveCount(0); });
test('protected administrator is read-only', async ({ page }) => { const f = await fixture(page); f.protect(); await open(page); await detail(page); await expect(page.getByText('平台管理员受保护', { exact: true })).toBeVisible(); await expect(page.getByLabel('办理原因', { exact: true })).toHaveCount(0); expect(f.writes).toHaveLength(0); });
test('search and pagination use applied server query, full identity remains read-only', async ({ page }) => { const f = await fixture(page); await open(page); await page.getByRole('button', { name: '下一页', exact: true }).click(); await expect(page.getByText('第二页账户', { exact: true })).toBeVisible(); await page.getByLabel('搜索账户', { exact: true }).fill('林青'); await page.getByRole('button', { name: '搜索', exact: true }).click(); await expect(page.getByRole('button', { name: '查看详情 林青', exact: true })).toBeVisible(); expect(f.reads.at(-1)).toContain('offset=0'); await detail(page); await expect(page.getByText(uid, { exact: true })).toBeVisible(); await expect(page.locator('input[type=email]')).toHaveCount(0); });
for (const width of [390, 1024, 1440, 1920]) test(`actual React HTTP ${width}: detail, keyboard confirmation, no overflow`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1000 }); await fixture(page); await open(page); await detail(page); await prepare(page);
  await expect(page.getByRole('alertdialog')).toHaveCSS('opacity', '1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await page.screenshot({ path: `apps/web/src/components/platform-accounts/__screenshots__/confirmation-${width}.png` });
  await expect(page.getByRole('button', { name: '取消', exact: true })).toBeFocused(); await page.keyboard.press('Escape'); await expect(page.getByRole('alertdialog')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await page.screenshot({ path: `apps/web/src/components/platform-accounts/__screenshots__/accounts-${width}.png`, fullPage: true });
});
for (const status of [200, 401, 403, 404]) test(`late identity ${status} cannot contaminate replacement`, async ({ page }) => {
  await fixture(page); let release!: () => void, seen = 0; const gate = new Promise<void>(r => { release = r; });
  await page.route('**/auth/capabilities', async route => { if (++seen > 1) return route.fallback(); await gate; await route.fulfill({ status, json: status === 200 ? { platform_admin: false } : {} }).catch(() => {}); });
  try { await open(page); await expect.poll(() => seen).toBe(1); await page.evaluate(() => window.dispatchEvent(new CustomEvent('fixture-context', { detail: { user: { id: '33333333-3333-4333-8333-333333333333', name: '替换身份', email: 'replacement@example.test' } } }))); await expect(page.getByRole('button', { name: '查看详情 林青', exact: true })).toBeVisible(); release(); await page.waitForTimeout(80); await expect(page.getByRole('button', { name: '查看详情 林青', exact: true })).toBeVisible(); await expect(page.getByRole('alert')).toHaveCount(0); } finally { release(); }
});
for (const status of [200, 401, 403, 404]) test(`late query/page ${status} cannot clear fresh list`, async ({ page }) => {
  await fixture(page); await open(page); await expect(page.getByRole('button', { name: '查看详情 林青', exact: true })).toBeVisible();
  let release!: () => void, seen = 0; const gate = new Promise<void>(r => { release = r; });
  await page.route('**/platform/users?**', async route => { if (++seen > 1) return route.fallback(); await gate; await route.fulfill({ status, json: status === 200 ? { items: [], total: 0 } : {} }).catch(() => {}); });
  try { await page.getByRole('button', { name: '下一页', exact: true }).click(); await expect.poll(() => seen).toBe(1); await page.getByLabel('搜索账户', { exact: true }).fill('new'); await page.getByRole('button', { name: '搜索', exact: true }).click(); await expect(page.getByRole('button', { name: '查看详情 林青', exact: true })).toBeVisible(); release(); await page.waitForTimeout(80); await expect(page.getByRole('alert')).toHaveCount(0); await expect(page.getByRole('button', { name: '查看详情 林青', exact: true })).toBeVisible(); } finally { release(); }
});
test('null identity unmounts and clears unknown command; replacement cannot replay it', async ({ page }) => {
  const f = await fixture(page); f.unknown(); await open(page); await detail(page); await prepare(page); await page.getByRole('button', { name: '确认暂停', exact: true }).click(); await expect(page.getByRole('button', { name: '原请求重试', exact: true })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('fixture-context', { detail: { user: null } }))); await expect(page.getByRole('region', { name: '账户详情', exact: true })).toHaveCount(0); await expect(page.getByRole('alertdialog')).toHaveCount(0); await expect(page.getByRole('button', { name: '原请求重试', exact: true })).toHaveCount(0); expect(f.writes).toHaveLength(1);
});
test('dirty leave can be cancelled; busy and unknown prevent navigation and duplicate posts', async ({ page }) => {
  const f = await fixture(page); await open(page); await detail(page); await page.getByLabel('办理原因', { exact: true }).fill('未提交原因'); let dialogs = 0;
  page.on('dialog', async dialog => { dialogs++; await dialog.dismiss(); }); await page.getByRole('link', { name: '账户', exact: true }).click(); expect(dialogs).toBe(1); await expect(page.getByLabel('办理原因', { exact: true })).toHaveValue('未提交原因');
  let release!: () => void; const gate = new Promise<void>(r => { release = r; }); let posts = 0;
  await page.route('**/users/*/status', async route => { posts++; await gate; await route.abort('failed').catch(() => {}); });
  try { await page.getByRole('button', { name: '暂停账户', exact: true }).click(); await page.getByRole('button', { name: '确认暂停', exact: true }).click(); await expect.poll(() => posts).toBe(1); await expect(page.getByRole('button', { name: '处理中...', exact: true })).toBeDisabled(); await page.keyboard.press('Escape'); await expect(page.getByRole('alertdialog')).toBeVisible(); release(); await expect(page.getByRole('button', { name: '原请求重试', exact: true })).toBeVisible(); await page.getByRole('button', { name: '取消', exact: true }).click(); await page.getByRole('link', { name: '账户', exact: true }).click(); expect(page.url()).toBe(`${harness.origin}/`); expect(posts).toBe(1); expect(f.writes).toHaveLength(0); } finally { release(); }
});
test('null list is a visible failure, never a false empty success; retry works', async ({ page }) => {
  await fixture(page); await page.route('**/platform/users?**', route => route.fulfill({ json: null })); await open(page); await expect(page.getByRole('alert')).toContainText('契约'); await expect(page.getByText('没有符合条件的账户。', { exact: true })).toHaveCount(0);
  await page.unroute('**/platform/users?**'); await page.getByRole('button', { name: '重试', exact: true }).click(); await expect(page.getByRole('button', { name: '查看详情 林青', exact: true })).toBeVisible();
});
test('same-document browser back cancelled by dirty guard preserves platform URL and input', async ({ page }) => {
  await page.addInitScript(() => { history.replaceState({ previous: true }, '', '/previous'); history.pushState({ platform: true }, '', '/'); });
  await fixture(page); await open(page); await detail(page); await page.getByLabel('办理原因', { exact: true }).fill('保留原因'); let dialogs = 0; page.on('dialog', async dialog => { dialogs++; await dialog.dismiss(); });
  await page.evaluate(() => history.back()); await expect.poll(() => dialogs).toBe(1); await expect.poll(() => new URL(page.url()).pathname).toBe('/'); await expect(page.getByLabel('办理原因', { exact: true })).toHaveValue('保留原因');
});
test('actual status filter and empty/error states use server results, not local placeholder data', async ({ page }) => {
  const f = await fixture(page); await open(page); await expect(page.getByRole('button', { name: '查看详情 林青', exact: true })).toBeVisible(); await page.getByLabel('账户状态', { exact: true }).selectOption('true'); await expect.poll(() => f.reads.at(-1)).toContain('suspended=true');
  await page.route('**/platform/users?**', route => route.fulfill({ json: { items: [], total: 0 } })); await page.getByRole('button', { name: '刷新账户', exact: true }).click(); await expect(page.getByText('没有符合条件的账户。', { exact: true })).toBeVisible(); await expect(page.getByRole('alert')).toHaveCount(0);
  await page.unroute('**/platform/users?**'); f.deny(503); await page.getByRole('button', { name: '刷新账户', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('失败'); await expect(page.getByText('没有符合条件的账户。', { exact: true })).toHaveCount(0);
});
