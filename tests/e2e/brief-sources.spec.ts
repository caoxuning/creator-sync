import {
  test,
  expect,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";

const origin = process.env.WEB_BASE_URL ?? "http://127.0.0.1:9001";
const headers = { Origin: origin };
const image = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAACAAAAAYCAIAAAAUMWhjAAAAM0lEQVR4nO3RwQ0AMAjDQMr+O6cjmE9+vgGCZF6Sadrq+njgwB8gEyETIRMhEyEToXqiDwu6Ay07tmdtAAAAAElFTkSuQmCC",
  "base64",
);

async function setup(browser: Browser) {
  const context = await browser.newContext({
    baseURL: origin,
    reducedMotion: "reduce",
  });
  async function post(path: string, data: unknown) {
    const response = await context.request.post("/api/v1" + path, {
      headers,
      data,
    });
    expect(response.ok(), `POST ${path}: ${response.status()}`).toBeTruthy();
    return response.json();
  }
  await post("/auth/register", {
    email: `brief-source-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`,
    password: "Local-test-pass-284!",
    name: "需求资料测试",
  });
  const ws = await post("/workspaces", {
    name: "需求资料验收",
    kind: "client",
    description: "",
  });
  const root = `/workspaces/${ws.id}`;
  const catalog = root + "/catalog";
  const brand = await post(catalog + "/brands", {
    name: "来源品牌",
    description: "",
    guidelines: "保留真实商品外观",
  });
  const product = await post(catalog + "/products", {
    brand_id: brand.id,
    name: "露营灯",
    description: "真实商品说明",
  });
  const other = await post(catalog + "/products", {
    brand_id: brand.id,
    name: "背包",
    description: "",
  });
  const sku = await post(`${catalog}/products/${product.id}/skus`, {
    code: "GREEN",
    name: "绿色款",
    parameters: [{ key: "续航", value: "12", unit: "小时" }],
  });
  const secondSku = await post(`${catalog}/products/${product.id}/skus`, {
    code: "WHITE",
    name: "白色款",
    parameters: [],
  });
  const page = await context.newPage();
  async function upload(
    filename: string,
    product_id?: string,
    sku_id?: string,
  ) {
    const response = await context.request.post(
      "/api/v1" + catalog + "/media",
      {
        headers,
        multipart: {
          brand_id: brand.id,
          ...(product_id ? { product_id } : {}),
          ...(sku_id ? { sku_id } : {}),
          file: { name: filename, mimeType: "image/png", buffer: image },
        },
      },
    );
    expect(response.ok()).toBeTruthy();
    return response.json();
  }
  async function openNew() {
    await page.goto(
      `/app/${ws.id}/briefs?new=1&brand_id=${brand.id}&product_id=${product.id}`,
    );
    return page.getByRole("dialog", { name: "新建简报", exact: true });
  }
  async function create() {
    const dialog = page.getByRole("dialog", { name: "新建简报", exact: true });
    await dialog.getByLabel("简报标题", { exact: true }).fill("商品图片需求");
    await dialog.getByLabel("内容目标", { exact: true }).fill("展示真实外观");
    await dialog.getByLabel("交付要求", { exact: true }).fill("三张商品图片");
    const response = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        r.url().endsWith(root + "/brand/briefs"),
    );
    await dialog.getByRole("button", { name: "创建简报", exact: true }).click();
    const saved = await response;
    expect(saved.ok()).toBeTruthy();
    const brief = await saved.json();
    await expect(page).toHaveURL(new RegExp(`/briefs/${brief.id}`));
    return brief;
  }
  return {
    context,
    post,
    ws,
    root,
    catalog,
    brand,
    product,
    other,
    sku,
    secondSku,
    page,
    upload,
    openNew,
    create,
  };
}

async function noOverflow(page: Page, name: string) {
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => document.fonts.ready);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
      `${name} ${width}px`,
    ).toBe(0);
    await page.screenshot({
      path: `.runtime/brief-sources/${name}-${width}.png`,
      fullPage: true,
      animations: "disabled",
    });
  }
}

test("catalog action opens an owned product prefill and preserves route context", async ({
  browser,
}) => {
  const f = await setup(browser);
  try {
    await f.page.goto(`/app/${f.ws.id}/catalog`);
    await f.page
      .getByRole("button", { name: "查看 露营灯", exact: true })
      .click();
    const action = f.page.getByRole("link", {
      name: "为此商品创建需求",
      exact: true,
    });
    await expect(action).toHaveAttribute(
      "href",
      `/app/${f.ws.id}/briefs?new=1&brand_id=${f.brand.id}&product_id=${f.product.id}`,
    );
    await noOverflow(f.page, "catalog");
    await action.click();
    await expect(f.page.getByLabel("关联商品", { exact: true })).toHaveValue(
      f.product.id,
    );
    await expect(f.page).not.toHaveURL(/new=1/);
    await expect(f.page).toHaveURL(new RegExp(`brand_id=${f.brand.id}`));
    await noOverflow(f.page, "create");
  } finally {
    await f.context.close();
  }
});

test("source snapshot and exact SKU media selection persist after refresh and text-only editing", async ({
  browser,
}) => {
  const f = await setup(browser);
  try {
    const publicMedia = await f.upload("品牌参考.png");
    const generic = await f.upload("商品通用.png", f.product.id);
    const selected = await f.upload("绿色规格.png", f.product.id, f.sku.id);
    await f.upload("白色规格.png", f.product.id, f.secondSku.id);
    await f.upload("其他商品.png", f.other.id);
    const dialog = await f.openNew();
    await dialog.getByLabel("关联 SKU", { exact: true }).selectOption(f.sku.id);
    for (const filename of ["品牌参考.png", "商品通用.png", "绿色规格.png"])
      await dialog
        .getByRole("checkbox", { name: filename, exact: true })
        .check();
    await expect(
      dialog.getByRole("checkbox", { name: "白色规格.png", exact: true }),
    ).toHaveCount(0);
    await expect(
      dialog.getByRole("checkbox", { name: "其他商品.png", exact: true }),
    ).toHaveCount(0);
    const brief = await f.create();
    expect(
      brief.product_id,
      "backend must expose the new source contract",
    ).toBe(f.product.id);
    expect(brief.sku_id).toBe(f.sku.id);
    expect(brief.reference_media_ids.sort()).toEqual(
      [publicMedia.id, generic.id, selected.id].sort(),
    );
    await f.page.reload();
    const summary = f.page.getByRole("region", {
      name: "需求关联资料",
      exact: true,
    });
    await expect(summary).toContainText("露营灯");
    await expect(summary).toContainText("GREEN");
    await expect(summary).toContainText("修订 1");
    await expect(summary.getByRole("img")).toHaveCount(3);
    await noOverflow(f.page, "detail");
    expect(
      (
        await f.context.request.patch(
          "/api/v1" + f.catalog + "/products/" + f.product.id,
          {
            headers,
            data: {
              version: f.product.version,
              description: "商品新说明，不应覆盖需求快照",
            },
          },
        )
      ).ok(),
    ).toBeTruthy();
    await f.page.getByRole("button", { name: "编辑简报", exact: true }).click();
    await f.page
      .getByLabel("简报标题", { exact: true })
      .fill("修改文字保留来源");
    const patch = f.page.waitForRequest(
      (r) => r.method() === "PATCH" && r.url().endsWith(`/briefs/${brief.id}`),
    );
    await f.page.getByRole("button", { name: "保存简报", exact: true }).click();
    const body = (await patch).postDataJSON();
    expect(body).not.toHaveProperty("product_id");
    expect(body).not.toHaveProperty("reference_media_ids");
    await expect(f.page.getByRole("dialog")).toHaveCount(0);
    await f.page.reload();
    await expect(summary).toContainText("GREEN");
    await expect(summary).toContainText("真实商品说明");
    await expect(summary).not.toContainText("商品新说明");
    await expect(summary.getByRole("img")).toHaveCount(3);
    await f.page
      .getByRole("button", { name: "编辑关联资料", exact: true })
      .click();
    await f.page.getByLabel("关联商品", { exact: true }).selectOption("");
    const clearing = f.page.waitForRequest(
      (r) => r.method() === "PATCH" && r.url().endsWith(`/briefs/${brief.id}`),
    );
    await f.page
      .getByRole("button", { name: "保存关联资料", exact: true })
      .click();
    expect((await clearing).postDataJSON()).toEqual({
      version: brief.version + 1,
      product_id: null,
      sku_id: null,
      reference_media_ids: [publicMedia.id],
    });
    await expect(f.page.getByRole("dialog")).toHaveCount(0);
    await f.page.reload();
    await expect(summary).not.toContainText("露营灯");
  } finally {
    await f.context.close();
  }
});

test("SKU and product changes clear incompatible images but keep public references", async ({
  browser,
}) => {
  const f = await setup(browser);
  try {
    await f.upload("品牌参考.png");
    await f.upload("商品通用.png", f.product.id);
    await f.upload("绿色规格.png", f.product.id, f.sku.id);
    const dialog = await f.openNew();
    await dialog.getByLabel("关联 SKU", { exact: true }).selectOption(f.sku.id);
    for (const name of ["品牌参考.png", "商品通用.png", "绿色规格.png"])
      await dialog.getByRole("checkbox", { name, exact: true }).check();
    await dialog
      .getByLabel("关联 SKU", { exact: true })
      .selectOption(f.secondSku.id);
    await expect(
      dialog.getByRole("checkbox", { name: "商品通用.png", exact: true }),
    ).toBeChecked();
    await expect(
      dialog.getByRole("checkbox", { name: "绿色规格.png", exact: true }),
    ).toHaveCount(0);
    await dialog
      .getByLabel("关联商品", { exact: true })
      .selectOption(f.other.id);
    await expect(dialog.getByLabel("关联 SKU", { exact: true })).toHaveValue(
      "",
    );
    await expect(
      dialog.getByRole("checkbox", { name: "品牌参考.png", exact: true }),
    ).toBeChecked();
    await expect(
      dialog.getByRole("checkbox", { name: "商品通用.png", exact: true }),
    ).toHaveCount(0);
  } finally {
    await f.context.close();
  }
});

test("paginated product search preserves the selected product outside the current page", async ({
  browser,
}) => {
  const f = await setup(browser);
  test.setTimeout(90000);
  try {
    for (let i = 0; i < 25; i++)
      await f.post(f.catalog + "/products", {
        brand_id: f.brand.id,
        name: `分页商品${String(i).padStart(2, "0")}`,
        description: "",
      });
    const dialog = await f.openNew();
    await expect(dialog.getByLabel("关联商品", { exact: true })).toHaveValue(
      f.product.id,
    );
    await dialog
      .getByRole("button", { name: "下一页商品", exact: true })
      .click();
    await expect(dialog.getByLabel("关联商品", { exact: true })).toHaveValue(
      f.product.id,
    );
    await dialog.getByLabel("搜索关联商品", { exact: true }).fill("分页商品24");
    await expect(
      dialog.getByLabel("关联商品", { exact: true }).locator("option"),
    ).toContainText(["仅品牌需求", "露营灯", "分页商品24"]);
    await expect(dialog.getByLabel("关联商品", { exact: true })).toHaveValue(
      f.product.id,
    );
  } finally {
    await f.context.close();
  }
});

test("invalid or foreign prefill is recoverable and never silently binds another product", async ({
  browser,
}) => {
  const f = await setup(browser);
  try {
    const otherWs = await f.post("/workspaces", {
      name: "隔离团队",
      kind: "client",
      description: "",
    });
    const otherBrand = await f.post(
      `/workspaces/${otherWs.id}/catalog/brands`,
      { name: "隔离品牌", description: "", guidelines: "" },
    );
    const foreign = await f.post(`/workspaces/${otherWs.id}/catalog/products`, {
      brand_id: otherBrand.id,
      name: "不可预填商品",
      description: "",
    });
    for (const id of ["not-a-uuid", foreign.id]) {
      await f.page.goto(
        `/app/${f.ws.id}/briefs?new=1&brand_id=${f.brand.id}&product_id=${id}`,
      );
      const dialog = f.page.getByRole("dialog", {
        name: "新建简报",
        exact: true,
      });
      await expect(dialog.getByRole("alert")).toContainText("预填");
      await expect(dialog.getByLabel("关联商品", { exact: true })).toHaveValue(
        "",
      );
      await dialog
        .getByRole("button", { name: "清除预填资料", exact: true })
        .click();
      await expect(dialog.getByRole("alert")).toHaveCount(0);
    }
  } finally {
    await f.context.close();
  }
});

test("manual brand-only creation remains available", async ({ browser }) => {
  const f = await setup(browser);
  try {
    await f.page.goto(`/app/${f.ws.id}/briefs?new=1`);
    await f.page.getByLabel("品牌", { exact: true }).selectOption(f.brand.id);
    const brief = await f.create();
    expect(brief.product_id).toBeNull();
    expect(brief.sku_id).toBeNull();
    expect(brief.reference_media_ids).toEqual([]);
  } finally {
    await f.context.close();
  }
});

test("create remains disabled until the prefilled product has been independently validated", async ({browser}) => {
  const f = await setup(browser);
  let release = () => {};
  try {
    let calls = 0;
    let held!: () => void;
    const pending = new Promise<void>(resolve => {held = resolve;});
    const gate = new Promise<void>(resolve => {release = resolve;});
    await f.page.route(`**/api/v1${f.catalog}/products/${f.product.id}`,async route => {
      const response = await route.fetch();
      calls++;
      if (calls === 2) {held(); await gate;}
      await route.fulfill({response});
    });
    const dialog = await f.openNew();
    await pending;
    await expect(dialog.getByRole('button',{name:'创建简报',exact:true})).toBeDisabled();
    release();
    await expect(dialog.getByRole('button',{name:'创建简报',exact:true})).toBeEnabled();
    await f.create();
  } finally {release();await f.page.unrouteAll({behavior:'wait'});await f.context.close();}
});

test("brand changes clear bindings and the reference image cap is reversible", async ({
  browser,
}) => {
  const f = await setup(browser);
  try {
    const secondBrand = await f.post(f.catalog + "/brands", {
      name: "另一品牌",
      description: "",
      guidelines: "",
    });
    for (let i = 0; i < 11; i++) await f.upload(`参考${i}.png`);
    const dialog = await f.openNew();
    const checkboxes = dialog.getByRole("checkbox");
    await expect(checkboxes).toHaveCount(11);
    for (let i = 0; i < 10; i++) await checkboxes.nth(i).check();
    await expect(checkboxes.nth(10)).toBeDisabled();
    await checkboxes.nth(0).uncheck();
    await expect(checkboxes.nth(10)).toBeEnabled();
    await checkboxes.nth(10).check();
    await dialog
      .getByLabel("品牌", { exact: true })
      .selectOption(secondBrand.id);
    await expect(dialog.getByLabel("关联商品", { exact: true })).toHaveValue(
      "",
    );
    await expect(dialog.getByLabel("关联 SKU", { exact: true })).toHaveValue(
      "",
    );
    await expect(dialog.getByRole("checkbox")).toHaveCount(0);
    await expect(
      dialog.getByRole("heading", { name: "参考图片 · 0/10", exact: true }),
    ).toBeVisible();
  } finally {
    await f.context.close();
  }
});

test("creation and return-to-list links retain the selected list filters", async ({
  browser,
}) => {
  const f = await setup(browser);
  try {
    await f.page.goto(
      `/app/${f.ws.id}/briefs?new=1&q=商品&status=draft&brand_id=${f.brand.id}&product_id=${f.product.id}`,
    );
    await expect(f.page.getByLabel("关联商品", { exact: true })).toHaveValue(
      f.product.id,
    );
    await f.create();
    const back = f.page.getByRole("link", {
      name: "返回需求简报",
      exact: true,
    });
    await expect(back).toHaveAttribute(
      "href",
      `/app/${f.ws.id}/briefs?q=${encodeURIComponent("商品")}&brand_id=${f.brand.id}&status=draft`,
    );
    await back.click();
    await expect(f.page.getByLabel("搜索名称", { exact: true })).toHaveValue(
      "商品",
    );
    await expect(
      f.page.getByLabel("筛选简报状态", { exact: true }),
    ).toHaveValue("draft");
  } finally {
    await f.context.close();
  }
});

test("late product search responses cannot discard product, SKU or selected images", async ({
  browser,
}) => {
  const f = await setup(browser);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let fetched!: () => void;
  const pending = new Promise<void>((resolve) => {
    fetched = resolve;
  });
  try {
    await f.upload("绿色规格.png", f.product.id, f.sku.id);
    const dialog = await f.openNew();
    await dialog.getByLabel("关联 SKU", { exact: true }).selectOption(f.sku.id);
    await dialog
      .getByRole("checkbox", { name: "绿色规格.png", exact: true })
      .check();
    await f.page.route(
      "**/api/v1" + f.catalog + "/products?**",
      async (route) => {
        if (new URL(route.request().url()).searchParams.get("q") !== "背包")
          return route.continue();
        const response = await route.fetch();
        fetched();
        await gate;
        await route.fulfill({ response });
      },
    );
    await dialog.getByLabel("搜索关联商品", { exact: true }).fill("背包");
    await pending;
    await expect(dialog.getByLabel("关联商品", { exact: true })).toHaveValue(
      f.product.id,
    );
    release();
    await expect(
      dialog.getByLabel("关联商品", { exact: true }).locator("option"),
    ).toContainText(["露营灯", "背包"]);
    await expect(dialog.getByLabel("关联 SKU", { exact: true })).toHaveValue(
      f.sku.id,
    );
    await expect(
      dialog.getByRole("checkbox", { name: "绿色规格.png", exact: true }),
    ).toBeChecked();
  } finally {
    release();
    await f.context.close();
  }
});

test("viewer sees no product create action or brief source editing action", async ({
  browser,
}) => {
  const f = await setup(browser);
  let viewer: BrowserContext | undefined;
  try {
    const brief = await f.post(f.root + "/brand/briefs", {
      brand_id: f.brand.id,
      title: "只读需求",
      objective: "",
      audience: "",
      requirements: "",
      channel: "website",
      content_type: "image",
      quantity: 1,
      due_date: "2028-01-01",
      budget_minor: 0,
    });
    viewer = await browser.newContext({ baseURL: origin });
    const email = `brief-viewer-${Date.now()}@example.com`;
    expect(
      (
        await viewer.request.post("/api/v1/auth/register", {
          headers,
          data: { email, password: "Local-test-pass-284!", name: "只读测试" },
        })
      ).ok(),
    ).toBeTruthy();
    const invitation = await f.post(f.root + "/invitations", {
      email,
      role: "viewer",
    });
    expect(
      (
        await viewer.request.post("/api/v1/invitations/accept", {
          headers,
          data: { token: invitation.token },
        })
      ).ok(),
    ).toBeTruthy();
    const page = await viewer.newPage();
    await page.goto(`/app/${f.ws.id}/catalog`);
    await page
      .getByRole("button", { name: "查看 露营灯", exact: true })
      .click();
    await expect(page.getByText("真实商品说明", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("link", { name: "为此商品创建需求", exact: true }),
    ).toHaveCount(0);
    await page.goto(`/app/${f.ws.id}/briefs/${brief.id}`);
    await expect(page.getByText("只读访问", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "编辑关联资料", exact: true }),
    ).toHaveCount(0);
  } finally {
    await viewer?.close();
    await f.context.close();
  }
});

test("manual creation response does not navigate after leaving the brief view", async ({
  browser,
}) => {
  const f = await setup(browser);
  const other = await f.post('/workspaces',{name:'迟到响应目标团队',kind:'client',description:''});
  let createdId = '';
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let committed!: () => void;
  const saved = new Promise<void>((resolve) => {
    committed = resolve;
  });
  try {
    await f.page.route(
      "**/api/v1" + f.root + "/brand/briefs",
      async (route) => {
        if (route.request().method() !== "POST") return route.continue();
        const response = await route.fetch();
        expect(response.ok()).toBeTruthy();
        createdId = (await response.json()).id;
        committed();
        await gate;
        await route.fulfill({ response });
      },
    );
    await f.page.goto(`/app/${f.ws.id}/plans`);
    await f.page.getByRole("link", { name: "需求简报", exact: true }).click();
    await f.page.getByRole("button", { name: "新建简报", exact: true }).click();
    await f.page.getByLabel("品牌", { exact: true }).selectOption(f.brand.id);
    await f.page.getByLabel("简报标题", { exact: true }).fill("迟到响应");
    await f.page.getByRole("button", { name: "创建简报", exact: true }).click();
    await saved;
    await f.page.goBack();
    await expect(f.page.getByRole("dialog")).toHaveCount(0);
    await f.page.getByRole("navigation", { name: "主要导航" }).getByRole("link", { name: "资料", exact: true }).click();
    await expect(f.page).toHaveURL(`${origin}/app/${f.ws.id}/catalog`);
    await f.page.getByTestId('workspace-switch').selectOption(other.id);
    await expect(f.page).toHaveURL(`${origin}/app/${other.id}/catalog`);
    const destination = f.page.url();
    const delivered = f.page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        r.url().endsWith(f.root + "/brand/briefs"),
    );
    release();
    await (await delivered).finished();
    const changed = await f.page
      .waitForURL((url) => url.href !== destination, { timeout: 1500 })
      .then(
        () => true,
        (error) => {
          if (error.name !== "TimeoutError") throw error;
          return false;
        },
      );
    expect(changed).toBe(false);
    expect((await f.context.request.get(`/api/v1${f.root}/brand/briefs/${createdId}`)).status()).toBe(200);
  } finally {
    release();
    await f.context.close();
  }
});
