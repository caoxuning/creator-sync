import { test, expect, type Browser } from '@playwright/test';

const origin = process.env.WEB_BASE_URL ?? 'http://127.0.0.1:3000';
async function setup(browser: Browser) {
  const context = await browser.newContext({ baseURL: origin });
  const email = `catalog-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  expect(
    (
      await context.request.post('/api/v1/auth/register', {
        headers: { Origin: origin },
        data: { name: '资料验收用户', email, password: 'Local-test-pass-284!' },
      })
    ).ok(),
  ).toBeTruthy();
  const response = await context.request.post('/api/v1/workspaces', {
    headers: { Origin: origin },
    data: { name: '商品资料验收', kind: 'client', description: '' },
  });
  expect(response.ok()).toBeTruthy();
  return { context, ws: await response.json() };
}

test('catalog real create, SKU, image, reload and archive workflow', async ({
  browser,
}) => {
  const { context, ws } = await setup(browser);
  try {
    const page = await context.newPage();
    await page.goto(`/app/${ws.id}/catalog`);
    await expect(
      page.getByRole('heading', { name: '品牌与商品', exact: true }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: '新建品牌', exact: true })
      .first()
      .click();
    await page.getByLabel('品牌名称', { exact: true }).fill('山野');
    await page
      .getByLabel('品牌简介', { exact: true })
      .fill('构造资料，仅用于自动验收');
    await page.getByLabel('品牌规范', { exact: true }).fill('使用真实商品照片');
    await page.getByRole('button', { name: '保存品牌', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: '新建商品', exact: true }).click();
    await page.getByLabel('商品名称', { exact: true }).fill('轻行露营灯');
    await page.getByLabel('商品说明', { exact: true }).fill('可调节亮度');
    await page.getByRole('button', { name: '保存商品', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: '轻行露营灯', exact: true }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: '查看 轻行露营灯', exact: true })
      .click();
    await page.getByRole('tab', { name: 'SKU 与参数', exact: true }).click();
    await page.getByRole('button', { name: '新增 SKU', exact: true }).click();
    await page.getByLabel('SKU 编码', { exact: true }).fill('camp-m');
    await page.getByLabel('规格名称', { exact: true }).fill('薄荷绿');
    await page.getByRole('button', { name: '添加参数', exact: true }).click();
    await page.getByLabel('参数名 1', { exact: true }).fill('续航');
    await page.getByLabel('参数值 1', { exact: true }).fill('12');
    await page.getByLabel('单位 1', { exact: true }).fill('小时');
    await page.getByRole('button', { name: '保存 SKU', exact: true }).click();
    await expect(page.getByText('CAMP-M', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '新增 SKU', exact: true }).click();
    await page.getByLabel('SKU 编码', { exact: true }).fill('camp-w');
    await page.getByLabel('规格名称', { exact: true }).fill('白色款');
    await page.getByRole('button', { name: '保存 SKU', exact: true }).click();
    await expect(page.getByText('CAMP-W', { exact: true })).toBeVisible();
    await page.getByRole('tab', { name: '图片资料', exact: true }).click();
    await page
      .getByLabel('图片关联规格')
      .selectOption({ label: 'CAMP-M · 薄荷绿' });
    await page
      .getByLabel('上传图片', { exact: true })
      .setInputFiles({
        name: 'sample.png',
        mimeType: 'image/png',
        buffer: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAACAAAAAYCAIAAAAUMWhjAAAAM0lEQVR4nO3RwQ0AMAjDQMr+O6cjmE9+vgGCZF6Sadrq+njgwB8gEyETIRMhEyEToXqiDwu6Ay07tmdtAAAAAElFTkSuQmCC',
          'base64',
        ),
      });
    await expect(
      page.getByRole('img', { name: 'sample.png', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: '预览 sample.png' }).click();
    await expect(
      page.getByRole('img', { name: '预览：sample.png' }),
    ).toBeVisible();
    await expect
      .poll(async () => {
        const rect = await page.locator('.cat-preview').boundingBox();
        const size = page.viewportSize()!;
        return Boolean(
          rect &&
            rect.x >= 0 &&
            rect.y >= 0 &&
            rect.x + rect.width <= size.width &&
            rect.y + rect.height <= size.height,
        );
      })
      .toBeTruthy();
    await page.keyboard.press('Escape');
    await page
      .getByRole('button', { name: '关闭商品详情', exact: true })
      .click();
    await page.reload();
    await page
      .getByRole('button', { name: '查看 轻行露营灯', exact: true })
      .click();
    await page.getByRole('tab', { name: 'SKU 与参数', exact: true }).click();
    await expect(page.getByText('CAMP-M', { exact: true })).toBeVisible();
    await expect(page.getByText('CAMP-W', { exact: true })).toBeVisible();
    await expect(page.getByText('12 小时', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '归档商品', exact: true }).click();
    await page.getByRole('button', { name: '确认归档', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: '查看 轻行露营灯', exact: true }),
    ).toHaveCount(0);
    await page.getByRole('tab', { name: '已归档', exact: true }).click();
    await page
      .getByRole('button', { name: '查看 轻行露营灯', exact: true })
      .click();
    await page.getByRole('button', { name: '恢复商品', exact: true }).click();
    await page.getByRole('button', { name: '确认恢复', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('category management, filtering, workspace switching and stale edits stay consistent', async ({
  browser,
}) => {
  const { context, ws } = await setup(browser);
  const headers = { Origin: origin };
  const base = `/api/v1/workspaces/${ws.id}/catalog`;
  try {
    const brand = await (
      await context.request.post(`${base}/brands`, {
        headers,
        data: { name: '测试品牌', description: '', guidelines: '' },
      })
    ).json();
    const page = await context.newPage();
    await page.goto(`/app/${ws.id}/catalog`);
    await page.getByRole('button', { name: '管理分类' }).click();
    await page.getByLabel('新分类名称').fill('户外用品');
    await page.getByRole('button', { name: '添加分类', exact: true }).click();
    await expect(
      page.getByRole('dialog').getByText('户外用品', { exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: '关闭对话框' }).click();
    await page.getByRole('button', { name: '新建商品', exact: true }).click();
    await page.getByLabel('商品名称').fill('检索测试商品');
    await page.getByLabel('商品分类').selectOption({ label: '户外用品' });
    await page.getByRole('button', { name: '保存商品', exact: true }).click();
    await expect(
      page.getByRole('button', { name: '查看 检索测试商品' }),
    ).toBeVisible();
    await page.getByLabel('搜索商品').fill('不存在的结果');
    await expect(
      page.getByRole('heading', { name: '没有符合条件的商品' }),
    ).toBeVisible();
    await page.getByLabel('搜索商品').clear();
    await expect(
      page.getByRole('button', { name: '查看 检索测试商品' }),
    ).toBeVisible();
    await page.getByRole('button', { name: '管理分类' }).click();
    await page.getByRole('button', { name: '删除分类 户外用品' }).click();
    await expect(page.getByRole('alert')).toContainText('仍有商品');
    await page.getByRole('button', { name: '关闭对话框' }).click();
    await page.getByRole('button', { name: '查看 检索测试商品' }).click();
    await page.getByRole('button', { name: '编辑商品', exact: true }).click();
    const list = await (await context.request.get(`${base}/products`)).json();
    const p = list.items[0];
    expect(
      (
        await context.request.patch(`${base}/products/${p.id}`, {
          headers,
          data: { version: p.version, name: '后台已更新' },
        })
      ).ok(),
    ).toBeTruthy();
    await page.getByLabel('商品名称', { exact: true }).fill('旧页面修改');
    await page.getByRole('button', { name: '保存商品', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('其他成员已修改');
    await page.getByRole('button', { name: '关闭对话框' }).click();
    await page.getByRole('button', { name: '编辑商品', exact: true }).click();
    await expect(page.getByLabel('商品名称', { exact: true })).toHaveValue(
      '后台已更新',
    );
    await page.getByLabel('商品名称', { exact: true }).fill('重新核对后保存');
    await page.getByRole('button', { name: '保存商品', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: '重新核对后保存', exact: true }).last(),
    ).toBeVisible();
    await page.getByRole('button', { name: '关闭商品详情' }).click();
    await expect(
      page.getByRole('button', { name: '查看 重新核对后保存', exact: true }),
    ).toBeFocused();
    const second = await (
      await context.request.post('/api/v1/workspaces', {
        headers,
        data: { name: '空白工作区', kind: 'creator', description: '' },
      })
    ).json();
    await page.reload();
    await page.getByLabel('切换工作区').selectOption(second.id);
    await expect(page).toHaveURL(new RegExp(`/app/${second.id}/overview$`));
    await expect(
      page.getByRole('heading', { name: '工作台', exact:true }),
    ).toBeVisible();
    expect(
      (
        await context.request.post(
          `/api/v1/workspaces/${second.id}/catalog/products`,
          {
            headers,
            data: {
              name: '越界引用',
              brand_id: brand.id,
              description: '',
              category_id: null,
            },
          },
        )
      ).status(),
    ).toBe(403);
  } finally {
    await context.close();
  }
});

test('catalog visual proof at four sizes with real uploaded images and keyboard dialogs', async ({
  browser,
}) => {
  test.setTimeout(120000);
  const { context, ws } = await setup(browser);
  const headers = { Origin: origin };
  const base = `/api/v1/workspaces/${ws.id}/catalog`;
  try {
    const brandResponse = await context.request.post(`${base}/brands`, {
      headers,
      data: {
        name: '山野生活',
        description: '自动验收构造品牌，不是真实客户资料。',
        guidelines: '保留产品的真实色彩与结构。',
      },
    });
    expect(brandResponse.ok()).toBeTruthy();
    const brand = await brandResponse.json();
    const category = await (
      await context.request.post(`${base}/categories`, {
        headers,
        data: { name: '户外生活' },
      })
    ).json();
    for (const [i, image] of [
      'mountain',
      'forest',
      'camp',
      'weekend',
    ].entries()) {
      const productResponse = await context.request.post(`${base}/products`, {
        headers,
        data: {
          name: ['山野轻量帐篷', '林间随行背包', '营地折叠桌', '周末露营套装'][
            i
          ],
          brand_id: brand.id,
          category_id: category.id,
          description: '构造商品，仅用于页面与上传验收。',
        },
      });
      expect(productResponse.ok()).toBeTruthy();
      const p = await productResponse.json();
      const upload = await context.request.post(`${base}/media`, {
        headers,
        multipart: {
          brand_id: brand.id,
          product_id: p.id,
          file: await import('node:fs/promises')
            .then((fs) =>
              fs.readFile(`apps/web/public/design-lab/${image}.jpg`),
            )
            .then((buffer) => ({
              name: `${image}.jpg`,
              mimeType: 'image/jpeg',
              buffer,
            })),
        },
      });
      expect(upload.status()).toBe(201);
    }
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const size of [
      { width: 1920, height: 1080 },
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(size);
      await page.goto(`/app/${ws.id}/catalog`);
      await expect(
        page.getByRole('button', { name: '查看 山野轻量帐篷' }),
      ).toBeVisible();
      await expect
        .poll(() =>
          page
            .locator('.cat-product-image img')
            .evaluateAll(
              (images) =>
                images.length === 4 &&
                images.every(
                  (img) =>
                    (img as HTMLImageElement).complete &&
                    (img as HTMLImageElement).naturalWidth > 0,
                ),
            ),
        )
        .toBeTruthy();
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      ).toBe(0);
      await page.screenshot({
        path: `artifacts/catalog-${size.width}.png`,
        fullPage: true,
      });
      await page.getByRole('button', { name: '查看 山野轻量帐篷' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      ).toBe(0);
      await page.screenshot({
        path: `artifacts/catalog-detail-${size.width}.png`,
      });
      await page.getByRole('tab', { name: 'SKU 与参数', exact: true }).click();
      await page.getByRole('button', { name: '新增 SKU', exact: true }).click();
      await page.getByRole('button', { name: '添加参数', exact: true }).click();
      await page.getByLabel('参数名 1', { exact: true }).fill('材质');
      await page.getByLabel('参数值 1', { exact: true }).fill('验收参数');
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      ).toBe(0);
      await page.screenshot({
        path: `artifacts/catalog-sku-${size.width}.png`,
      });
      await page.keyboard.press('Escape');
      await page.getByRole('tab', { name: '图片资料', exact: true }).click();
      await expect(page.locator('.cat-image-frame img')).toBeVisible();
      await page.screenshot({
        path: `artifacts/catalog-media-${size.width}.png`,
      });
      await page.locator('.cat-image-open').click();
      await expect(page.locator('.cat-preview img')).toBeVisible();
      const preview = await page.locator('.cat-preview').boundingBox();
      expect(preview).not.toBeNull();
      expect(preview!.x).toBeGreaterThanOrEqual(0);
      expect(preview!.y).toBeGreaterThanOrEqual(0);
      expect(preview!.x + preview!.width).toBeLessThanOrEqual(size.width);
      expect(preview!.y + preview!.height).toBeLessThanOrEqual(size.height);
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      ).toBe(0);
      await page.screenshot({
        path: `artifacts/catalog-preview-${size.width}.png`,
      });
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.getByRole('button', { name: '新建商品', exact: true }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Tab');
      await expect(page.getByLabel('所属品牌')).toBeFocused();
      const form = await page.getByRole('dialog').boundingBox();
      expect(form).not.toBeNull();
      expect(form!.y).toBeGreaterThanOrEqual(0);
      expect(form!.y + form!.height).toBeLessThanOrEqual(size.height);
      await page.screenshot({
        path: `artifacts/catalog-form-${size.width}.png`,
      });
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      ).toBe(0);
      await page.keyboard.press('Escape');
    }
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('viewer sees real catalog but cannot mutate or keep access after removal', async ({
  browser,
}) => {
  const owner = await setup(browser);
  const reader = await setup(browser);
  const headers = { Origin: origin };
  const base = `/api/v1/workspaces/${owner.ws.id}/catalog`;
  try {
    const identity = await (
      await reader.context.request.get('/api/v1/auth/me')
    ).json();
    const issued = await (
      await owner.context.request.post(
        `/api/v1/workspaces/${owner.ws.id}/invitations`,
        { headers, data: { email: identity.email, role: 'viewer' } },
      )
    ).json();
    expect(
      (
        await reader.context.request.post('/api/v1/invitations/accept', {
          headers,
          data: { token: issued.token },
        })
      ).ok(),
    ).toBeTruthy();
    const b = await (
      await owner.context.request.post(`${base}/brands`, {
        headers,
        data: { name: '只读测试品牌', description: '', guidelines: '' },
      })
    ).json();
    const p = await (
      await owner.context.request.post(`${base}/products`, {
        headers,
        data: {
          name: '可查看商品',
          brand_id: b.id,
          description: '',
          category_id: null,
        },
      })
    ).json();
    const page = await reader.context.newPage();
    await page.goto(`/app/${owner.ws.id}/catalog`);
    await expect(
      page.getByRole('button', { name: '查看 可查看商品' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: '新建商品' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '新建品牌' })).toHaveCount(0);
    await page.getByRole('button', { name: '查看 可查看商品' }).click();
    await expect(
      page
        .getByRole('dialog')
        .getByRole('heading', { name: '可查看商品', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: '编辑商品' })).toHaveCount(0);
    expect(
      (
        await reader.context.request.patch(`${base}/products/${p.id}`, {
          headers,
          data: { version: p.version, name: '越权修改' },
        })
      ).status(),
    ).toBe(403);
    await page.getByRole('button', { name: '关闭商品详情' }).click();
    const members = await (
      await owner.context.request.get(
        `/api/v1/workspaces/${owner.ws.id}/members`,
      )
    ).json();
    const membership = members.items.find(
      (m: { email: string }) => m.email === identity.email,
    );
    expect(
      (
        await owner.context.request.delete(
          `/api/v1/workspaces/${owner.ws.id}/members/${membership.id}`,
          { headers },
        )
      ).ok(),
    ).toBeTruthy();
    await page.getByRole('button', { name: '查看 可查看商品' }).click();
    await expect(page.getByRole('alert')).toContainText('工作区不存在');
    expect(
      (await reader.context.request.get(`${base}/products/${p.id}`)).status(),
    ).toBe(404);
  } finally {
    await owner.context.close();
    await reader.context.close();
  }
});

test('shrinking the last page resets pagination and archived brand filters cannot preselect invalid parents', async ({
  browser,
}) => {
  const { context, ws } = await setup(browser);
  const headers = { Origin: origin };
  const base = `/api/v1/workspaces/${ws.id}/catalog`;
  try {
    const brand = await (
      await context.request.post(`${base}/brands`, {
        headers,
        data: { name: '使用中品牌', description: '', guidelines: '' },
      })
    ).json();
    const old = await (
      await context.request.post(`${base}/brands`, {
        headers,
        data: { name: '归档品牌', description: '', guidelines: '' },
      })
    ).json();
    expect(
      (
        await context.request.patch(`${base}/brands/${old.id}`, {
          headers,
          data: { version: old.version, archived: true },
        })
      ).ok(),
    ).toBeTruthy();
    for (let i = 0; i < 25; i++) {
      expect(
        (
          await context.request.post(`${base}/products`, {
            headers,
            data: {
              name: `分页商品 ${i + 1}`,
              brand_id: brand.id,
              category_id: null,
              description: '',
            },
          })
        ).ok(),
      ).toBeTruthy();
    }
    const page = await context.newPage();
    await page.goto(`/app/${ws.id}/catalog`);
    await page.getByRole('button', { name: '下一页', exact: true }).click();
    await expect(page.locator('.cat-product')).toHaveCount(1);
    await page.locator('.cat-product-open').click();
    await page.getByRole('button', { name: '归档商品', exact: true }).click();
    await page.getByRole('button', { name: '确认归档', exact: true }).click();
    await expect(page.locator('.cat-product')).toHaveCount(24);
    await page.getByLabel('筛选品牌').selectOption(old.id);
    await page.getByRole('button', { name: '新建商品', exact: true }).click();
    await expect(page.getByLabel('所属品牌')).toHaveValue(brand.id);
    await expect(
      page.getByLabel('所属品牌').getByRole('option', { name: '归档品牌' }),
    ).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('brand archive and restore gate product restoration in the live UI', async ({
  browser,
}) => {
  const { context, ws } = await setup(browser);
  const headers = { Origin: origin };
  const base = `/api/v1/workspaces/${ws.id}/catalog`;
  try {
    const b = await (
      await context.request.post(`${base}/brands`, {
        headers,
        data: { name: '品牌归档验收', description: '', guidelines: '' },
      })
    ).json();
    const p = await (
      await context.request.post(`${base}/products`, {
        headers,
        data: {
          name: '归档商品验收',
          brand_id: b.id,
          category_id: null,
          description: '',
        },
      })
    ).json();
    expect(
      (
        await context.request.patch(`${base}/products/${p.id}`, {
          headers,
          data: { version: p.version, archived: true },
        })
      ).ok(),
    ).toBeTruthy();
    const page = await context.newPage();
    await page.goto(`/app/${ws.id}/catalog`);
    await page.getByRole('tab', { name: '品牌档案', exact: true }).click();
    await page
      .getByRole('button', { name: '归档品牌 品牌归档验收', exact: true })
      .click();
    await page.getByRole('button', { name: '确认归档', exact: true }).click();
    await expect(
      page.getByRole('button', { name: '恢复品牌 品牌归档验收', exact: true }),
    ).toBeVisible();
    await page.getByRole('tab', { name: '已归档', exact: true }).click();
    await page
      .getByRole('button', { name: '查看 归档商品验收', exact: true })
      .click();
    await expect(
      page
        .getByRole('dialog')
        .getByRole('heading', { name: '归档商品验收', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: '恢复商品', exact: true }),
    ).toHaveCount(0);
    await page.getByRole('button', { name: '关闭商品详情' }).click();
    await page.getByRole('tab', { name: '品牌档案', exact: true }).click();
    await page
      .getByRole('button', { name: '恢复品牌 品牌归档验收', exact: true })
      .click();
    await page.getByRole('button', { name: '确认恢复', exact: true }).click();
    await expect(
      page.getByRole('button', { name: '归档品牌 品牌归档验收', exact: true }),
    ).toBeVisible();
    await page.getByRole('tab', { name: '已归档', exact: true }).click();
    await page
      .getByRole('button', { name: '查看 归档商品验收', exact: true })
      .click();
    await page.getByRole('button', { name: '恢复商品', exact: true }).click();
    await page.getByRole('button', { name: '确认恢复', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
