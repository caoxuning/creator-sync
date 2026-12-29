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

test('project center shows scope-limited closure, boundaries and non-completion instead of stale release wording', async ({ page }) => {
  await expect(page.getByRole('heading', { name: /六链范围限定正式关闭/ })).toBeVisible();
  await expect(page.locator('.pc-status-scoped')).toHaveCount(7);
  for (const stale of ['未完成双端统一放行', '待统一放行', '待整链放行', '待最终放行', '六条业务链未统一放行', '九角色未完成', '角色计数保持 0/4、0/4、0/1', '角色放行 8/9', '平台管理端 0/1', '平台管理端待主控决策', '待主控决策（未完成）', '关键流程范围限定交付（非角色完成）']) {
    await expect(page.getByText(stale, { exact: false })).toHaveCount(0);
  }
  await expect(page.locator('.pc-gate')).not.toContainText('联调验收（RAG暂停）');
  await expect(page.locator('.pc-gate')).toContainText('当前阶段：Q7 全链回归与独立确认复核已完成（第十四轮 clean）');
  await expect(page.locator('.pc-gate')).toContainText('2026-12-29 平台管理员首次公共授权、最小脱敏安全日志与 X-04 本地生产级收口完成，独立复核复审 APPROVE（0 blockers）');
  await expect(page.locator('.pc-gate')).toContainText('角色放行 9/9');
  await expect(page.locator('.pc-gate')).toContainText('品牌端 4/4、创作者端 4/4、平台管理端 1/1');
  await expect(page.locator('.pc-focus')).toContainText('292 项相关合并后端回归');
  await expect(page.locator('.pc-focus')).toContainText('独立复核首轮 3 项阻断整改后复审 APPROVE（0 blockers）');
  await expect(page.locator('.pc-focus')).toContainText('平台管理端计数上调 1/1');
  await expect(page.locator('.pc-focus')).toContainText('Q7 本轮未重跑完整容器栈');
  await expect(page.locator('.pc-focus')).toContainText('GHI H');
  for (const role of ['品牌端 4/4', '创作者端 4/4', '平台管理端 1/1']) await expect(page.getByLabel(role, { exact: true })).toBeVisible();
  await expect(page.locator('.pc-roles').getByText('已完成独立复核放行')).toHaveCount(3);
  await expect(page.locator('.pc-roles').getByText('待主控决策（未完成）')).toHaveCount(0);
  await page.getByRole('button', { name: '宏观规划', exact: true }).click();
  await expect(page.getByText('角色计数按完整验收口径记录；当前为 品牌端 4/4、创作者端 4/4、平台管理端 1/1', { exact: true })).toBeVisible();
  await expect(page.getByText('X-04 发布基础设施（本地生产级收口）', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '联调验收', exact: true }).click();
  await expect(page.locator('.pc-status-scoped')).toHaveCount(7);
  await expect(page.getByText('范围边界与未宣称', { exact: true })).toHaveCount(6);
  await expect(page.getByText('放行缺口', { exact: true })).toHaveCount(0);
  for (const id of ['U01', 'U02', 'U03', 'U04', 'U05', 'U06']) await expect(page.locator(`[data-chain="${id}"]`)).toContainText('范围限定正式关闭');
  await expect(page.locator('[data-chain="U04"]')).toContainText('不宣称双边合法来源修订');
  await expect(page.locator('[data-chain="U04"] .pc-missing h3')).toHaveText('范围边界与未宣称');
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
