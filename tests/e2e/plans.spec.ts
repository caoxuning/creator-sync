import { test, expect, type Browser } from '@playwright/test';

const origin = process.env.WEB_BASE_URL ?? 'http://127.0.0.1:3000';
const headers = { Origin: origin };
async function setup(browser: Browser, kind = 'client') {
  const context = await browser.newContext({ baseURL: origin });
  const email = `plans-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  expect(
    (
      await context.request.post('/api/v1/auth/register', {
        headers,
        data: { email, name: '计划验收用户', password: 'Local-test-pass-284!' },
      })
    ).ok(),
  ).toBeTruthy();
  const ws = await (
    await context.request.post('/api/v1/workspaces', {
      headers,
      data: { name: '品牌内容计划验收', kind, description: '' },
    })
  ).json();
  const catalog = `/api/v1/workspaces/${ws.id}/catalog`;
  const brand = await (
    await context.request.post(`${catalog}/brands`, {
      headers,
      data: {
        name: '山野验收品牌',
        description: '构造测试资料',
        guidelines: '保留原始外观',
      },
    })
  ).json();
  const product = await (
    await context.request.post(`${catalog}/products`, {
      headers,
      data: {
        name: '露营灯',
        brand_id: brand.id,
        description: '构造参数',
        category_id: null,
      },
    })
  ).json();
  const sku = await (
    await context.request.post(`${catalog}/products/${product.id}/skus`, {
      headers,
      data: {
        code: 'CAMP-GREEN',
        name: '绿色款',
        parameters: [{ key: '续航', value: '12', unit: '小时' }],
      },
    })
  ).json();
  const media = await (
    await context.request.post(`${catalog}/media`, {
      headers,
      multipart: {
        brand_id: brand.id,
        product_id: product.id,
        sku_id: sku.id,
        file: {
          name: 'reference.png',
          mimeType: 'image/png',
          buffer: Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAACAAAAAYCAIAAAAUMWhjAAAAM0lEQVR4nO3RwQ0AMAjDQMr+O6cjmE9+vgGCZF6Sadrq+njgwB8gEyETIRMhEyEToXqiDwu6Ay07tmdtAAAAAElFTkSuQmCC',
            'base64',
          ),
        },
      },
    })
  ).json();
  return { context, ws, brand, product, sku, media };
}

for (const action of [
  {initial: 'draft', target: 'active', opener: '启用计划', title: '启用计划？', confirm: '确认启用'},
  {initial: 'active', target: 'draft', opener: '转为规划中', title: '转为规划中？', confirm: '确认转为规划中'},
  {initial: 'archived', target: 'draft', opener: '恢复为规划中', title: '恢复计划？', confirm: '确认恢复计划'},
  {initial: 'draft', target: 'planned', opener: '恢复内容项 待处理内容', title: '恢复内容项？', confirm: '确认恢复内容项'},
] as const) {
  test(`plan action ${action.opener} cannot mutate data until explicitly confirmed`, async ({browser}) => {
    const {context, ws, brand} = await setup(browser);
    try {
      const base = `/api/v1/workspaces/${ws.id}/content-plans`;
      const plan = await (await context.request.post(base, {headers, data: {
        name: '关键操作验收计划', brand_id: brand.id, start_date: '2026-11-01', end_date: '2026-11-30',
      }})).json();
      const item = await (await context.request.post(`${base}/${plan.id}/items`, {headers, data: {
        title: '待处理内容', channel: 'website', content_type: 'article', quantity: 1,
        due_date: '2026-11-20', reference_media_ids: [],
      }})).json();
      if (action.target === 'planned') {
        expect((await context.request.patch(`${base}/${plan.id}/items/${item.id}`, {headers,
          data: {version: item.version, status: 'cancelled'}})).ok()).toBeTruthy();
      }
      let before = await (await context.request.get(`${base}/${plan.id}`)).json();
      if (action.initial !== 'draft') {
        expect((await context.request.patch(`${base}/${plan.id}`, {headers,
          data: {version: before.version, status: action.initial}})).ok()).toBeTruthy();
      }
      const endpoint = action.target === 'planned' ? `${base}/${plan.id}/items/${item.id}` : `${base}/${plan.id}`;
      before = await (await context.request.get(action.target === 'planned' ? `${base}/${plan.id}/items` : endpoint)).json();
      const page = await context.newPage();
      await page.goto(`/app/${ws.id}/plans?plan=${plan.id}`);
      let writes = 0;
      page.on('request', r => {if (r.method() === 'PATCH' && r.url().endsWith(endpoint)) writes++;});
      const opener = page.getByRole('button', {name: action.opener, exact: true});
      await opener.click();
      const dialog = page.getByRole('dialog', {name: action.title, exact: true});
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText(action.target === 'planned' ? '待处理内容' : plan.name, {exact: true})).toBeVisible();
      expect(writes).toBe(0);
      if (action.opener === '转为规划中') {
        for (const size of [{width:1440,height:900},{width:1024,height:768},{width:390,height:844}]) {
          await page.setViewportSize(size);
          expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
          const box = await dialog.boundingBox();
          expect(box!.x).toBeGreaterThanOrEqual(0);
          expect(box!.y).toBeGreaterThanOrEqual(0);
          expect(box!.x + box!.width).toBeLessThanOrEqual(size.width);
          await page.screenshot({path:`.runtime/roles/plan-confirm-${size.width}.png`});
        }
      }
      await dialog.getByRole('button', {name:'取消', exact:true}).click();
      await expect(dialog).toHaveCount(0);
      expect(await (await context.request.get(action.target === 'planned' ? `${base}/${plan.id}/items` : endpoint)).json()).toEqual(before);
      await expect(opener).toBeFocused();
      await opener.click();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      expect(writes).toBe(0);
      await opener.click();
      const changed = page.waitForResponse(r=>r.request().method()==='PATCH' && r.url().endsWith(endpoint));
      await dialog.getByRole('button', {name:action.confirm, exact:true}).click();
      expect((await changed).ok()).toBeTruthy();
      await expect(dialog).toHaveCount(0);
      expect(writes).toBe(1);
      const saved = await (await context.request.get(action.target === 'planned' ? `${base}/${plan.id}/items` : endpoint)).json();
      expect(action.target === 'planned' ? saved.items[0].status : saved.status).toBe(action.target);
    } finally {await context.close();}
  });
}

test('plan-to-brief confirmation allows cancellation and submits only once while busy', async ({browser}) => {
  const {context,ws,brand} = await setup(browser);
  let release = () => {};
  try {
    const base = `/api/v1/workspaces/${ws.id}`;
    const plan = await (await context.request.post(`${base}/content-plans`, {headers,data:{
      name:'创建简报确认计划',brand_id:brand.id,start_date:'2026-11-01',end_date:'2026-11-30',
    }})).json();
    const item = await (await context.request.post(`${base}/content-plans/${plan.id}/items`, {headers,data:{
      title:'主图制作',channel:'taobao',content_type:'image',quantity:3,due_date:'2026-11-20',reference_media_ids:[],
    }})).json();
    const fresh = await (await context.request.get(`${base}/content-plans/${plan.id}`)).json();
    expect((await context.request.patch(`${base}/content-plans/${plan.id}`, {headers,data:{version:fresh.version,status:'active'}})).ok()).toBeTruthy();
    const page = await context.newPage();
    await page.goto(`/app/${ws.id}/plans?plan=${plan.id}`);
    const opener = page.getByRole('button',{name:`创建需求简报 ${item.title}`,exact:true});
    await opener.click();
    const dialog = page.getByRole('dialog',{name:'创建需求简报？',exact:true});
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button',{name:'取消',exact:true}).click();
    expect((await (await context.request.get(`${base}/brand/briefs`)).json()).items).toHaveLength(0);
    await expect(page).toHaveURL(new RegExp(`/plans\\?plan=${plan.id}$`));
    const gate = new Promise<void>(r=>{release=r;});
    let writes = 0;
    await page.route('**/brand/briefs/from-plan-item',async route=>{
      writes++;
      const response = await route.fetch();
      await gate;
      await route.fulfill({response});
    });
    await opener.click();
    const confirm = dialog.getByRole('button',{name:'确认创建并打开',exact:true});
    await confirm.click();
    await expect(dialog.getByRole('button',{name:'处理中…',exact:true})).toBeDisabled();
    await expect(dialog.getByRole('button',{name:'取消',exact:true})).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    expect(writes).toBe(1);
    release();
    await expect(page).toHaveURL(/\/briefs\/[0-9a-f-]+$/);
    expect((await (await context.request.get(`${base}/brand/briefs`)).json()).items).toHaveLength(1);
  } finally {release();await context.close();}
});

test('stale plan confirmation keeps its dialog open and does not overwrite a newer revision', async ({browser}) => {
  const {context,ws,brand} = await setup(browser);
  try {
    const base = `/api/v1/workspaces/${ws.id}/content-plans`;
    const plan = await (await context.request.post(base,{headers,data:{
      name:'旧确认计划',brand_id:brand.id,start_date:'2026-11-01',end_date:'2026-11-30',
    }})).json();
    await context.request.post(`${base}/${plan.id}/items`,{headers,data:{title:'待发起项',channel:'website',content_type:'article',quantity:1,due_date:'2026-11-20',reference_media_ids:[]}});
    const page = await context.newPage();
    await page.goto(`/app/${ws.id}/plans?plan=${plan.id}`);
    await page.getByRole('button',{name:'启用计划',exact:true}).click();
    const dialog = page.getByRole('dialog',{name:'启用计划？',exact:true});
    await expect(dialog).toBeVisible();
    const fresh = await (await context.request.get(`${base}/${plan.id}`)).json();
    expect((await context.request.patch(`${base}/${plan.id}`,{headers,data:{version:fresh.version,name:'同事已修改'}})).ok()).toBeTruthy();
    await dialog.getByRole('button',{name:'确认启用',exact:true}).click();
    await expect(dialog.getByRole('alert')).toContainText('其他成员已修改');
    await expect(dialog).toBeVisible();
    const saved = await (await context.request.get(`${base}/${plan.id}`)).json();
    expect(saved.status).toBe('draft');
    expect(saved.name).toBe('同事已修改');
    await dialog.getByRole('button',{name:'取消',exact:true}).click();
  } finally {await context.close();}
});

test('brand plan persists a real SKU and picture-linked item, calendar and archive flow', async ({
  browser,
}) => {
  const { context, ws, product, sku } = await setup(browser);
  try {
    const page = await context.newPage();
    await page.goto(`/app/${ws.id}/plans`);
    await expect(
      page.getByRole('heading', { name: '内容计划', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: '新建计划', exact: true }).click();
    await page.getByLabel('计划名称', { exact: true }).fill('露营灯新品内容');
    await page.getByLabel('开始日期', { exact: true }).fill('2026-11-01');
    await page.getByLabel('结束日期', { exact: true }).fill('2026-11-30');
    await page.getByRole('button', { name: '保存计划', exact: true }).click();
    await page
      .getByRole('button', { name: '打开计划 露营灯新品内容', exact: true })
      .click();
    await page.getByRole('button', { name: '添加内容项', exact: true }).click();
    await page.getByLabel('内容标题', { exact: true }).fill('绿色款使用场景图');
    await page.getByLabel('关联商品', { exact: true }).selectOption(product.id);
    await page.getByLabel('关联 SKU', { exact: true }).selectOption(sku.id);
    await page
      .getByLabel('发布渠道', { exact: true })
      .selectOption('xiaohongshu');
    await page.getByLabel('内容类型', { exact: true }).selectOption('image');
    await page.getByLabel('制作数量', { exact: true }).fill('6');
    await page
      .getByLabel('交付规格', { exact: true })
      .fill('3:4 竖图，保留灯体结构');
    await page.getByLabel('内容用途', { exact: true }).fill('新品介绍');
    await page.getByLabel('需要日期', { exact: true }).fill('2026-11-12');
    await page
      .getByRole('checkbox', { name: '选择参考图 reference.png', exact: true })
      .check();
    await page.getByRole('button', { name: '保存内容项', exact: true }).click();
    await expect(
      page.getByText('绿色款使用场景图', { exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: '启用计划', exact: true }).click();
    await page.getByRole('dialog', {name: '启用计划？', exact: true}).getByRole('button', {name: '确认启用', exact: true}).click();
    await expect(
      page.getByText('使用中', { exact: true }).last(),
    ).toBeVisible();
    await page
      .getByRole('button', { name: '关闭计划详情', exact: true })
      .click();
    await page.reload();
    await page.getByRole('tab', { name: '计划日历', exact: true }).click();
    await page.getByLabel('计划月份', { exact: true }).fill('2026-11');
    await page
      .getByRole('button', { name: /绿色款使用场景图/ })
      .first()
      .click();
    await expect(
      page
        .getByRole('dialog')
        .getByRole('heading', { name: '露营灯新品内容', exact: true }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: '编辑内容项 绿色款使用场景图', exact: true })
      .click();
    await expect(page.getByLabel('关联 SKU', { exact: true })).toHaveValue(
      sku.id,
    );
    await expect(
      page.getByRole('checkbox', {
        name: '选择参考图 reference.png',
        exact: true,
      }),
    ).toBeChecked();
    await page.keyboard.press('Escape');
    await page
      .getByRole('button', { name: '取消内容项 绿色款使用场景图', exact: true })
      .click();
    await page
      .getByRole('button', { name: '确认取消内容项', exact: true })
      .click();
    await expect(
      page.getByText('已取消', { exact: true }).first(),
    ).toBeVisible();
    await page
      .getByRole('button', { name: '恢复内容项 绿色款使用场景图', exact: true })
      .click();
    await page.getByRole('button', {name: '确认恢复内容项', exact: true}).click();
    await expect(page.getByRole('dialog', {name:'恢复内容项？',exact:true})).toHaveCount(0);
    await page.getByRole('button', { name: '归档计划', exact: true }).click();
    await page.getByRole('button', { name: '确认归档', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('tab', { name: '计划清单', exact: true }).click();
    await page
      .getByLabel('筛选计划状态', { exact: true })
      .selectOption('archived');
    await page
      .getByRole('button', { name: '打开计划 露营灯新品内容', exact: true })
      .click();
    await page
      .getByRole('button', { name: '恢复为规划中', exact: true })
      .click();
    await page.getByRole('button', {name: '确认恢复计划', exact: true}).click();
    await expect(
      page.getByText('规划中', { exact: true }).last(),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

test('brand-only boundary, workspace switch and read-only item details are enforced', async ({
  browser,
}) => {
  const owner = await setup(browser);
  const reader = await setup(browser);
  try {
    const base = `/api/v1/workspaces/${owner.ws.id}/content-plans`;
    const made = await owner.context.request.post(base, {
      headers,
      data: {
        name: '只读计划',
        brand_id: owner.brand.id,
        start_date: '2026-11-01',
        end_date: '2026-11-30',
        description: '',
      },
    });
    expect(made.status()).toBe(201);
    const plan = await made.json();
    expect(
      (
        await owner.context.request.post(`${base}/${plan.id}/items`, {
          headers,
          data: {
            title: '产品主图',
            product_id: owner.product.id,
            sku_id: owner.sku.id,
            channel: 'taobao',
            content_type: 'image',
            quantity: 4,
            specification: '1:1',
            purpose: '上新',
            due_date: '2026-11-14',
            reference_media_ids: [owner.media.id],
          },
        })
      ).status(),
    ).toBe(201);
    const me = await (
      await reader.context.request.get('/api/v1/auth/me')
    ).json();
    const invitation = await (
      await owner.context.request.post(
        `/api/v1/workspaces/${owner.ws.id}/invitations`,
        { headers, data: { email: me.email, role: 'viewer' } },
      )
    ).json();
    expect(
      (
        await reader.context.request.post('/api/v1/invitations/accept', {
          headers,
          data: { token: invitation.token },
        })
      ).ok(),
    ).toBeTruthy();
    const page = await reader.context.newPage();
    await page.goto(`/app/${owner.ws.id}/plans`);
    await page
      .getByRole('button', { name: '打开计划 只读计划', exact: true })
      .click();
    await expect(page.getByText('产品主图', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('button', { name: '添加内容项', exact: true }),
    ).toHaveCount(0);
    await page
      .getByRole('button', { name: '查看内容项 产品主图', exact: true })
      .click();
    await expect(page.getByLabel('关联 SKU', { exact: true })).toHaveValue(
      owner.sku.id,
    );
    await expect(
      page.getByRole('checkbox', { name: '选择参考图 reference.png' }),
    ).toBeChecked();
    await expect(
      page.getByRole('button', { name: '保存内容项', exact: true }),
    ).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    expect(
      (
        await reader.context.request.patch(`${base}/${plan.id}`, {
          headers,
          data: { version: plan.version, name: '越权' },
        })
      ).status(),
    ).toBe(403);
    const creator = await (
      await reader.context.request.post('/api/v1/workspaces', {
        headers,
        data: { name: '创作者边界验收', kind: 'creator', description: '' },
      })
    ).json();
    await page.reload();
    await expect(
      page.getByRole('heading', { name: '内容计划', exact: true }),
    ).toBeVisible();
    await page.getByLabel('切换工作区').selectOption(creator.id);
    await expect(page).toHaveURL(new RegExp(`/app/${creator.id}/overview$`));
    await expect(
      page.getByRole('link', { name: '内容计划', exact: true }),
    ).toHaveCount(0);
    await page.goto(`/app/${creator.id}/plans`);
    await expect(
      page.getByText('当前是创作者工作区，不能访问品牌内部内容计划。', {
        exact: true,
      }),
    ).toBeVisible();
    expect(
      (
        await reader.context.request.get(
          `/api/v1/workspaces/${creator.id}/content-plans`,
        )
      ).status(),
    ).toBe(403);
  } finally {
    await owner.context.close();
    await reader.context.close();
  }
});

test('plan period edits cannot silently move existing items and conflicts reload fresh versions', async ({
  browser,
}) => {
  const { context, ws, brand } = await setup(browser);
  const base = `/api/v1/workspaces/${ws.id}/content-plans`;
  try {
    const plan = await (
      await context.request.post(base, {
        headers,
        data: {
          name: '日期约束计划',
          brand_id: brand.id,
          start_date: '2026-11-01',
          end_date: '2026-11-30',
          description: '',
        },
      })
    ).json();
    const page = await context.newPage();
    await page.goto(`/app/${ws.id}/plans`);
    await page
      .getByRole('button', { name: '打开计划 日期约束计划', exact: true })
      .click();
    await page.getByRole('button', { name: '启用计划', exact: true }).click();
    const enableDialog = page.getByRole('dialog', {name:'启用计划？',exact:true});
    await enableDialog.getByRole('button', {name:'确认启用',exact:true}).click();
    await expect(enableDialog.getByRole('alert')).toContainText('至少一个待发起');
    await enableDialog.getByRole('button', {name:'取消',exact:true}).click();
    expect(
      (
        await context.request.post(`${base}/${plan.id}/items`, {
          headers,
          data: {
            title: '月末内容',
            product_id: null,
            sku_id: null,
            channel: 'website',
            content_type: 'article',
            quantity: 1,
            specification: '',
            purpose: '',
            due_date: '2026-11-26',
            reference_media_ids: [],
          },
        })
      ).status(),
    ).toBe(201);
    await page.getByRole('button', { name: '关闭计划详情' }).click();
    await page
      .getByRole('button', { name: '打开计划 日期约束计划', exact: true })
      .click();
    await page.getByRole('button', { name: '编辑计划', exact: true }).click();
    await page.getByLabel('结束日期', { exact: true }).fill('2026-11-20');
    await page.getByRole('button', { name: '保存计划', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('现有待发起内容');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '编辑计划', exact: true }).click();
    const fresh = await (
      await context.request.get(`${base}/${plan.id}`)
    ).json();
    expect(
      (
        await context.request.patch(`${base}/${plan.id}`, {
          headers,
          data: { version: fresh.version, name: '其他成员已修改' },
        })
      ).ok(),
    ).toBeTruthy();
    await page.getByLabel('计划名称', { exact: true }).fill('旧页面保存');
    await page.getByRole('button', { name: '保存计划', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('其他成员已修改');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '编辑计划', exact: true }).click();
    await expect(page.getByLabel('计划名称', { exact: true })).toHaveValue(
      '其他成员已修改',
    );
  } finally {
    await context.close();
  }
});

test('plan list, month calendar and full item form fit four viewport sizes', async ({
  browser,
}) => {
  test.setTimeout(120000);
  const { context, ws, brand, product, sku, media } = await setup(browser);
  const base = `/api/v1/workspaces/${ws.id}/content-plans`;
  try {
    const planResponse = await context.request.post(base, {
      headers,
      data: {
        name: '山野十一月内容计划 · 演示',
        brand_id: brand.id,
        start_date: '2026-11-01',
        end_date: '2026-11-30',
        description: '构造计划，用于页面布局与操作验收，不是真实客户项目。',
      },
    });
    expect(planResponse.status()).toBe(201);
    const plan = await planResponse.json();
    for (const [i, type] of [
      'image',
      'detail_page',
      'short_video',
      'article',
    ].entries()) {
      expect(
        (
          await context.request.post(`${base}/${plan.id}/items`, {
            headers,
            data: {
              title: [
                '场景主图与产品细节',
                '淘宝详情页内容',
                '视频号新品短片',
                '官网产品介绍',
              ][i],
              product_id: product.id,
              sku_id: sku.id,
              channel: ['xiaohongshu', 'taobao', 'wechat_video', 'website'][i],
              content_type: type,
              quantity: i === 0 ? 6 : 1,
              specification: '保留真实外观、SKU参数与参考资料关联',
              purpose: '新品内容展示',
              due_date: `2026-11-${12 + i}`,
              reference_media_ids: [media.id],
            },
          })
        ).status(),
      ).toBe(201);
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
      await page.goto(`/app/${ws.id}/plans`);
      await expect(
        page.getByRole('button', {
          name: `打开计划 ${plan.name}`,
          exact: true,
        }),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      ).toBe(0);
      await page.screenshot({
        path: `artifacts/plans-list-${size.width}.png`,
        fullPage: true,
      });
      await page.getByRole('tab', { name: '计划日历', exact: true }).click();
      await page.getByLabel('计划月份').fill('2026-11');
      await expect(page.locator('.plan-calendar-summary')).toContainText(
        '4 个已排期',
      );
      expect(await page.locator('.plan-month-grid[role="grid"]').count()).toBe(1);
      expect(await page.locator('.plan-month-grid [role="gridcell"]').count()).toBe(42);
      expect(

        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      ).toBe(0);
      await page.screenshot({
        path: `artifacts/plans-calendar-${size.width}.png`,
        fullPage: true,
      });
      await page
        .getByRole('button', { name: /2026-11-12 场景主图与产品细节/ })
        .first()
        .click();
      await expect(
        page
          .getByRole('dialog')
          .getByRole('heading', { name: plan.name, exact: true }),
      ).toBeVisible();
      await expect(page.locator('.cat-sheet')).toHaveCSS('opacity', '1');
      await expect(page.locator('.cat-sheet')).toHaveCSS(
        'background-color',
        'rgb(255, 255, 255)',
      );
      await page.screenshot({
        path: `artifacts/plans-detail-${size.width}.png`,
      });
      await page
        .getByRole('button', {
          name: '编辑内容项 场景主图与产品细节',
          exact: true,
        })
        .click();
      await expect(
        page.getByRole('checkbox', {
          name: '选择参考图 reference.png',
          exact: true,
        }),
      ).toBeChecked();
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      ).toBe(0);
      await page.screenshot({ path: `artifacts/plans-item-${size.width}.png` });
      const form = await page.getByRole('dialog').last().boundingBox();
      expect(form!.y).toBeGreaterThanOrEqual(0);
      expect(form!.y + form!.height).toBeLessThanOrEqual(size.height);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
    }
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('slow image responses cannot silently discard compatible references on SKU change', async ({
  browser,
}) => {
  const { context, ws, brand, product, sku, media } = await setup(browser);
  const base = `/api/v1/workspaces/${ws.id}/content-plans`;
  const catalog = `/api/v1/workspaces/${ws.id}/catalog`;
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  try {
    const nextSku = await (
      await context.request.post(`${catalog}/products/${product.id}/skus`, {
        headers,
        data: { code: 'CAMP-WHITE', name: '白色款', parameters: [] },
      })
    ).json();
    const generic = await (
      await context.request.post(`${catalog}/media`, {
        headers,
        multipart: {
          brand_id: brand.id,
          product_id: product.id,
          file: {
            name: 'general.png',
            mimeType: 'image/png',
            buffer: Buffer.from(
              'iVBORw0KGgoAAAANSUhEUgAAACAAAAAYCAIAAAAUMWhjAAAAM0lEQVR4nO3RwQ0AMAjDQMr+O6cjmE9+vgGCZF6Sadrq+njgwB8gEyETIRMhEyEToXqiDwu6Ay07tmdtAAAAAElFTkSuQmCC',
              'base64',
            ),
          },
        },
      })
    ).json();
    const plan = await (
      await context.request.post(base, {
        headers,
        data: {
          name: '慢图片引用测试',
          brand_id: brand.id,
          start_date: '2026-11-01',
          end_date: '2026-11-30',
          description: '',
        },
      })
    ).json();
    const item = await (
      await context.request.post(`${base}/${plan.id}/items`, {
        headers,
        data: {
          title: '保留通用参考图',
          product_id: product.id,
          sku_id: sku.id,
          channel: 'taobao',
          content_type: 'image',
          quantity: 1,
          specification: '',
          purpose: '',
          due_date: '2026-11-12',
          reference_media_ids: [media.id, generic.id],
        },
      })
    ).json();
    const page = await context.newPage();
    await page.route('**/catalog/media?**', async (route) => {
      const response = await route.fetch();
      await gate;
      await route.fulfill({ response });
    });
    await page.goto(`/app/${ws.id}/plans`);
    await page
      .getByRole('button', { name: `打开计划 ${plan.name}`, exact: true })
      .click();
    await page
      .getByRole('button', { name: '编辑内容项 保留通用参考图', exact: true })
      .click();
    await expect(
      page
        .getByLabel('关联 SKU')
        .getByRole('option', { name: 'CAMP-WHITE · 白色款' }),
    ).toHaveCount(1);
    await expect(page.getByLabel('关联 SKU', { exact: true })).toBeDisabled();
    release();
    await expect(
      page.getByRole('checkbox', {
        name: '选择参考图 general.png',
        exact: true,
      }),
    ).toBeChecked();
    await expect(page.getByLabel('关联 SKU', { exact: true })).toBeEnabled();
    await page.getByLabel('关联 SKU', { exact: true }).selectOption(nextSku.id);
    await expect(
      page.getByRole('checkbox', {
        name: '选择参考图 general.png',
        exact: true,
      }),
    ).toBeChecked();
    await expect(
      page.getByRole('checkbox', {
        name: '选择参考图 reference.png',
        exact: true,
      }),
    ).toHaveCount(0);
    const persisted=page.waitForResponse(response=>response.request().method()==='PATCH'&&new URL(response.url()).pathname===`${base}/${plan.id}/items/${item.id}`);
    await page.getByRole('button', { name: '保存内容项', exact: true }).click();
    expect((await persisted).status()).toBe(200);
    const saved = await (
      await context.request.get(`${base}/${plan.id}/items`)
    ).json();
    expect(
      saved.items.find((i: { id: string }) => i.id === item.id)
        .reference_media_ids,
    ).toEqual([generic.id]);
  } finally {
    release();
    await context.close();
  }
});

test('calendar target is positioned even when item data arrives before the parent plan', async ({
  browser,
}) => {
  const { context, ws, brand } = await setup(browser);
  const base = `/api/v1/workspaces/${ws.id}/content-plans`;
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  try {
    const plan = await (
      await context.request.post(base, {
        headers,
        data: {
          name: '日历定位顺序测试',
          brand_id: brand.id,
          start_date: '2026-11-01',
          end_date: '2026-11-30',
          description: '',
        },
      })
    ).json();
    for (let i = 0; i < 14; i++)
      expect(
        (
          await context.request.post(`${base}/${plan.id}/items`, {
            headers,
            data: {
              title: i === 13 ? '最后一个定位目标' : `内容 ${i}`,
              product_id: null,
              sku_id: null,
              channel: 'website',
              content_type: 'article',
              quantity: 1,
              specification: '定位测试',
              purpose: '',
              due_date: '2026-11-12',
              reference_media_ids: [],
            },
          })
        ).status(),
      ).toBe(201);
    const page = await context.newPage();
    await page.route(`**/content-plans/${plan.id}`, async (route) => {
      const response = await route.fetch();
      await gate;
      await route.fulfill({ response });
    });
    await page.goto(`/app/${ws.id}/plans`);
    await page.getByRole('tab', { name: '计划日历', exact: true }).click();
    await page.getByLabel('计划月份').fill('2026-11');
    const itemsArrived = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/content-plans/${plan.id}/items`) &&
        response.status() === 200,
    );
    await page
      .getByRole('button', { name: /2026-11-12 最后一个定位目标/ })
      .first()
      .click();
    await itemsArrived;
    await expect(
      page.getByText('正在加载计划...', { exact: true }),
    ).toBeVisible();
    release();
    await expect(
      page
        .getByRole('dialog')
        .getByRole('heading', { name: plan.name, exact: true }),
    ).toBeVisible();
    await expect(page.locator('.plan-item.highlighted')).toBeInViewport();
  } finally {
    release();
    await context.close();
  }
});
