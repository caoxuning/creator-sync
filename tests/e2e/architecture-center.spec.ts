import {test, expect, type Page} from '@playwright/test';

async function openDocument(page: Page, suffix: string) {
  const response = await page.request.get('/dev/project/data');
  expect(response.ok()).toBeTruthy();
  const data = await response.json();
  const doc = data.documents.find((item: {path: string}) => item.path.endsWith(suffix));
  expect(doc, suffix).toBeTruthy();
  await page.getByRole('button', {name: '文档库', exact: true}).click();
  await page.getByRole('searchbox', {name: '搜索文档标题或路径'}).fill(suffix);
  await page.locator(`[data-document="${doc.id}"]`).click();
  await expect(page.getByRole('article')).not.toBeEmpty();
  return doc;
}

test.beforeEach(async ({page}) => {await page.goto('/dev/project'); await page.waitForLoadState('networkidle');});

test('A current diagrams render as inert images; zoom, keyboard close and PNG export work', async ({page}) => {
  test.setTimeout(120000);
  await openDocument(page, '05-current-diagrams.md');
  await expect(page.locator('.pc-diagram')).toHaveCount(7);
  await expect(page.locator('.pc-diagram[data-diagram-state="ready"]')).toHaveCount(7, {timeout: 60000});
  await expect(page.getByRole('article').locator('svg:not(.lucide), iframe, script')).toHaveCount(0);
  const images = page.locator('.pc-diagram-image');
  for (let i = 0; i < 7; i++) {
    const ink = await images.nth(i).evaluate(async (element: HTMLImageElement) => {
      await element.decode();
      const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 300;
      const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 400, 300); ctx.drawImage(element, 0, 0, 400, 300);
      const pixels = ctx.getImageData(0, 0, 400, 300).data; let count = 0;
      for (let p = 0; p < pixels.length; p += 4) if (Math.min(pixels[p], pixels[p + 1], pixels[p + 2]) < 210) count++;
      return {width: element.naturalWidth, height: element.naturalHeight, fraction: count / 120000};
    });
    expect(ink.width).toBeGreaterThan(100); expect(ink.height).toBeGreaterThan(100); expect(ink.fraction).toBeGreaterThan(.005);
  }
  const opener = page.getByRole('button', {name: '放大查看图表', exact: true}).first();
  await opener.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('img', {name: '架构与业务设计图（放大）', exact: true})).toBeVisible();
  await dialog.getByRole('button', {name: '放大图表', exact: true}).click(); await expect(dialog.locator('output')).toHaveText('125%');
  await dialog.getByRole('button', {name: '恢复原比例'}).click(); await expect(dialog.locator('output')).toHaveText('100%');
  await page.keyboard.press('Escape'); await expect(dialog).toHaveCount(0); await expect(opener).toBeFocused();
  const saved = page.waitForEvent('download'); await page.getByRole('button', {name: '下载图表 PNG', exact: true}).first().click();
  const download = await saved; expect(download.suggestedFilename()).toMatch(/\.png$/); expect(await download.failure()).toBeNull();
  await download.saveAs('.runtime/a-completion/diagram-export.png');
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({width, height: 1000});
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    await images.first().scrollIntoViewIfNeeded();
    await page.screenshot({path: `.runtime/a-completion/diagrams-${width}.png`, fullPage: false});
    await opener.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    await page.keyboard.press('Escape');
  }
});

test('generated relational diagrams and architecture document links are navigable', async ({page}) => {
  test.setTimeout(120000);
  await openDocument(page, '00-current-architecture.md');
  await page.getByRole('article').getByRole('button', {name: '数据字典', exact: true}).click();
  await expect(page.getByRole('article').getByRole('heading', {name: 'Current Model Data Dictionary', exact: true})).toBeVisible();
  await openDocument(page, 'generated/05-domain-er.md');
  const count = await page.locator('.pc-diagram').count(); expect(count).toBeGreaterThan(1);
  await expect(page.locator('.pc-diagram[data-diagram-state="ready"]')).toHaveCount(count, {timeout: 60000});
  await expect(page.getByRole('article').getByRole('alert')).toHaveCount(0);
});

test('diagram directives cannot change security settings or inject active markup', async ({page}) => {
  const data = await (await page.request.get('/dev/project/data')).json();
  const doc = data.documents.find((item: {path: string}) => item.path.endsWith('05-current-diagrams.md'));
  await page.route(`**/dev/project/document?id=${doc.id}`, route => route.fulfill({json: {document: doc, content: '# Invalid diagram\n```mermaid\n%%{init: {"securityLevel":"loose"}}%%\nflowchart LR\n A-->B\n```\n<script>alert(1)</script>'}}));
  await openDocument(page, '05-current-diagrams.md');
  await expect(page.locator('.pc-diagram[data-diagram-state="error"]')).toHaveCount(1);
  await expect(page.getByRole('article').locator('img, svg:not(.lucide), script')).toHaveCount(0);
  await expect(page.getByRole('article').getByRole('alert')).toContainText('图表暂时无法绘制');
});
