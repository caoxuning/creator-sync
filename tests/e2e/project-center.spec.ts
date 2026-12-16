import { test, expect } from '@playwright/test';

// The shared Next dev server may finish a cold HMR reload after the load event.
test.beforeEach(async ({ page }) => {
  await page.goto('/dev/project');
  await page.waitForLoadState('networkidle');
});

test('project center reads actual catalog, roadmap dependencies and documents', async ({ page, request }) => {
  const response = await request.get('/dev/project/data');
  expect(response.ok()).toBeTruthy();
  const data = await response.json();
  await expect(page.getByRole('heading', { name: '项目中心', exact: true })).toBeVisible();
  for (const role of data.roles) await expect(page.getByLabel(`${role.name} ${role.completed}/${role.total}`, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '开发顺序', exact: true }).click();
  await expect(page.locator('[data-stage]')).toHaveCount(data.roadmap.length);
  const stage = data.roadmap.find((item: { dependencies: string[] }) => item.dependencies.length);
  await page.locator(`[data-stage="${stage.code}"]`).click();
  await page.getByRole('button', { name: `前置 ${stage.dependencies[0]}`, exact: true }).click();
  await expect(page.locator(`[data-stage="${stage.dependencies[0]}"]`)).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('region', { name: '阶段详情' }).locator('.pc-evidence button').first().click();
  await expect(page.getByRole('article', { name: '文档正文' })).not.toBeEmpty();
  await page.getByRole('button', { name: '联调验收', exact: true }).click();
  await expect(page.locator('[data-chain]')).toHaveCount(data.chains.length);
  await page.getByRole('button', { name: '文档库', exact: true }).click();
  await expect(page.locator('[data-document]')).toHaveCount(data.documents.length);
  const doc = data.documents.find((item: { path: string }) => item.path === 'README.md') ?? data.documents[0];
  await page.getByRole('searchbox', { name: '搜索文档标题或路径' }).fill(doc.path);
  await page.locator(`[data-document="${doc.id}"]`).click();
  await expect(page.getByRole('article', { name: '文档正文' })).not.toBeEmpty();
  await expect(page.getByRole('article').locator('img, script, iframe')).toHaveCount(0);
  await expect(page.getByText(doc.path, { exact: true }).last()).toBeVisible();
});

test('project center narrow layouts have no horizontal page overflow', async ({ page }) => {
  await expect(page.getByRole('heading', { name: '项目中心', exact: true })).toBeVisible();
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const view of ['总览', '开发顺序', '联调验收', '文档库']) {
      await page.getByRole('button', { name: view, exact: true }).click();
      await expect(page.getByRole('button', { name: view, exact: true })).toHaveAttribute('aria-current', 'page');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    }
    await page.getByRole('searchbox', { name: '搜索文档标题或路径' }).fill('角色权限与进度');
    await page.locator('[data-document]').first().click();
    await expect(page.getByRole('article')).not.toBeEmpty();
    await expect(page.getByRole('article').locator('table').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    await page.screenshot({ path: `.runtime/project-center-reader-${width}.png`, fullPage: true });
    await page.getByRole('searchbox', { name: '搜索文档标题或路径' }).fill('');
    await page.getByRole('button', { name: '总览', exact: true }).click();
    await page.screenshot({ path: `.runtime/project-center-${width}.png`, fullPage: true });
  }
});

test('document failures remove the previous document and allow retry', async ({ page }) => {
  await page.getByRole('button', { name: '文档库', exact: true }).click();
  await page.locator('[data-document]').first().click();
  await expect(page.getByRole('article', { name: '文档正文' })).not.toBeEmpty();
  await page.route('**/dev/project/document?*', route => route.fulfill({ status: 503, json: { error: 'unavailable' } }));
  await page.locator('[data-document]').nth(1).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('文档读取失败');
  await expect(page.getByRole('article')).toHaveCount(0);
  await page.unroute('**/dev/project/document?*');
  await page.getByRole('button', { name: '重试读取' }).click();
  await expect(page.getByRole('article', { name: '文档正文' })).not.toBeEmpty();
});

test('late document responses cannot replace the current selection', async ({ page }) => {
  await page.getByRole('button', { name: '文档库', exact: true }).click();
  await expect(page.locator('[data-document]').first()).toBeVisible();
  const ids = await page.locator('[data-document]').evaluateAll(nodes => nodes.slice(0, 2).map(node => node.getAttribute('data-document')!));
  let release!: () => void;
  let started!: () => void;
  let finish!: () => void;
  const finished = new Promise<void>(resolve => { finish = resolve; });
  const pending = new Promise<void>(resolve => { started = resolve; });
  await page.route(`**/dev/project/document?id=${ids[0]}`, async route => {
    const response = await route.fetch();
    started();
    await new Promise<void>(resolve => { release = resolve; });
    await route.fulfill({ response }).catch(() => {});
    finish();
  });
  await page.locator(`[data-document="${ids[0]}"]`).click();
  await pending;
  await page.locator(`[data-document="${ids[1]}"]`).click();
  await expect(page.getByRole('article')).not.toBeEmpty();
  const current = await page.getByRole('article').textContent();
  release();
  await finished;
  await expect(page.getByRole('article')).toHaveText(current!);
  await page.getByRole('button', { name: '文档库', exact: true }).click();
  await expect(page.getByRole('article')).toHaveText(current!);
});

test('failed refresh clears stale catalog, retries read only and preserves keyboard navigation', async ({ page }) => {
  const methods: string[] = [];
  page.on('request', request => { if (request.url().includes('/dev/project/')) methods.push(request.method()); });
  const nav = page.getByRole('button', { name: '开发顺序', exact: true });
  await nav.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-stage]')).toHaveCount(19);
  await page.route('**/dev/project/data', route => route.fulfill({ status: 503, json: { error: 'unavailable' } }));
  await page.getByRole('button', { name: '刷新项目资料' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('项目资料刷新失败');
  await expect(page.locator('[data-stage]')).toHaveCount(0);
  await page.unroute('**/dev/project/data');
  await page.getByRole('button', { name: '重试刷新' }).click();
  await expect(page.locator('[data-stage]')).toHaveCount(19);
  expect(methods.length).toBeGreaterThan(0);
  expect(methods.every(method => method === 'GET')).toBe(true);
});
