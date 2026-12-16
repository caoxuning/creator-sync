import { expect, test } from '@playwright/test';

test('design trial is clearly separated from the live workspace', async ({ page }) => {
  const writes: string[] = [];
  page.on('request', request => {
    if (request.url().includes('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) writes.push(request.url());
  });
  await page.goto('/design-lab');
  await expect(page.getByRole('heading', { name: '周末，向山而行。' })).toBeVisible({ timeout: 3000 });
  await expect(page.getByText('设计试样 · 示例数据', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '返回正式工作台' })).toHaveAttribute('href', '/workspaces');
  expect(writes).toEqual([]);
});

test('filter, collection and animated tabs use working local state', async ({ page }) => {
  await page.goto('/design-lab');
  await expect(page.getByTestId('work-item')).toHaveCount(4);
  await page.getByRole('textbox', { name: '搜索作品' }).fill('林间');
  await expect(page.getByTestId('work-item')).toHaveCount(1);
  await page.getByRole('textbox', { name: '搜索作品' }).fill('');
  await page.getByRole('button', { name: '收藏 山野之间' }).click();
  await page.getByRole('button', { name: '我的收藏' }).click();
  await expect(page.getByTestId('work-item')).toHaveCount(1);
  await page.getByRole('button', { name: '全部作品' }).click();
  await page.getByRole('tab', { name: '项目资料' }).click();
  await expect(page.getByRole('tabpanel')).toContainText('创作要求');
  await page.getByRole('tab', { name: '项目资料' }).press('ArrowLeft');
  await expect(page.getByRole('tab', { name: '作品集' })).toBeFocused();
});

test('image preview and brief panel close with Escape and restore focus', async ({ page }) => {
  await page.goto('/design-lab');
  const trigger = page.getByRole('button', { name: '查看 山野之间' });
  await trigger.click();
  const preview = page.getByRole('dialog');
  await expect(preview.getByRole('heading', { name: '山野之间' })).toBeVisible();
  await expect(preview.getByRole('img', { name: '山野之间' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(preview).toHaveCount(0);
  await expect(trigger).toBeFocused();
  const brief = page.getByRole('button', { name: '项目简报' });
  await brief.click();
  await expect(page.getByRole('dialog')).toContainText('交付清单');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(brief).toBeFocused();
});

test('navigation collapses and reduced motion leaves content accessible', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/design-lab');
  await page.getByRole('button', { name: '收起侧栏' }).click();
  await expect(page.getByRole('button', { name: '展开侧栏' })).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('button', { name: '展开侧栏' }).click();
  await page.getByRole('tab', { name: '项目资料' }).click();
  await expect(page.getByRole('tabpanel')).toContainText('创作要求');
});

test('sidebar expansion has actual intermediate animation frames', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/design-lab');
  await page.getByRole('button', { name: '收起侧栏' }).click();
  await expect.poll(() => page.locator('.lab-sidebar').evaluate(element => Math.round(element.getBoundingClientRect().width))).toBe(76);
  const widths = await page.getByRole('button', { name: '展开侧栏' }).evaluate(async button => {
    const values: number[] = [];
    (button as HTMLButtonElement).click();
    for (let frame = 0; frame < 24; frame++) {
      await new Promise(requestAnimationFrame);
      values.push(document.querySelector('.lab-sidebar')!.getBoundingClientRect().width);
    }
    return values;
  });
  expect(widths.some(width => width > 78 && width < 222)).toBe(true);
});

test('mobile preview isolates moving media from its caption', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/design-lab');
  await page.getByRole('button', { name: '查看 山野之间' }).click();
  expect(await page.locator('.lab-preview-image').evaluate(element => getComputedStyle(element).overflow)).toBe('hidden');
  expect(await page.locator('.lab-preview-bottom').evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgb(255, 255, 255)');
});

test('desktop and mobile trial layouts, media and dialogs fit', async ({ page }) => {
  for (const [width, height] of [[1920,1080],[1440,900],[1024,768],[390,844]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/design-lab');
    await expect(page.getByTestId('work-item')).toHaveCount(4);
    await expect.poll(() => page.locator('.lab-work-image').evaluateAll(images => images.every(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    await page.screenshot({ path: `artifacts/design-lab-${width}.png`, fullPage: true, animations: 'disabled' });
    await page.getByRole('button', { name: '项目简报' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const rect = await page.getByRole('dialog').boundingBox();
    expect(rect!.x).toBeGreaterThanOrEqual(0);
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(width + 1);
    await page.screenshot({ path: `artifacts/design-brief-${width}.png`, animations: 'disabled' });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '查看 山野之间' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveAttribute('data-preview-ready', 'true');
    await page.screenshot({ path: `artifacts/design-preview-${width}.png`, animations: 'disabled' });
    await page.keyboard.press('Escape');
  }
});
