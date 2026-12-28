import {
  test,
  expect,
  type Browser,
  type BrowserContext,
} from "@playwright/test";
import { readFile } from "node:fs/promises";

const origin = process.env.WEB_BASE_URL ?? "http://127.0.0.1:3000";
const headers = { Origin: origin };
async function setupBrand(browser: Browser) {
  const context = await browser.newContext({ baseURL: origin });
  const response = await context.request.post("/api/v1/auth/register", {
    headers,
    data: {
      email: `brand-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`,
      name: "品牌验收用户",
      password: "Local-test-pass-284!",
    },
  });
  expect(response.ok()).toBeTruthy();
  const user = await response.json();
  const ws = await (
    await context.request.post("/api/v1/workspaces", {
      headers,
      data: { name: "山野品牌内容团队", kind: "client", description: "" },
    })
  ).json();
  const brand = await (
    await context.request.post(`/api/v1/workspaces/${ws.id}/catalog/brands`, {
      headers,
      data: {
        name: "山野户外",
        description: "浏览器构造验收资料",
        guidelines: "保留商品真实外观",
      },
    })
  ).json();
  return { context, ws, brand, user };
}
async function upload(
  context: BrowserContext,
  wid: string,
  brandId: string,
  name = "camp-reference.jpg",
  sourceFile = "mountain.jpg",
) {
  const response = await context.request.post(
    `/api/v1/workspaces/${wid}/catalog/media`,
    {
      headers,
      multipart: {
        brand_id: brandId,
        file: {
          name,
          mimeType: "image/jpeg",
          buffer: await readFile(`apps/web/public/design-lab/${sourceFile}`),
        },
      },
    },
  );
  expect(response.status()).toBe(201);
  return response.json();
}
async function createProject(
  context: BrowserContext,
  wid: string,
  brandId: string,
) {
  const base = `/api/v1/workspaces/${wid}/brand`;
  async function post(path: string, data: unknown) {
    const r = await context.request.post(`${base}${path}`, { headers, data });
    expect(r.ok()).toBeTruthy();
    return r.json();
  }
  const partner = await post("/partners", {
    name: "山野影像工作室",
    kind: "team",
    specialty: "户外影像与商品视觉",
    contact: "",
    notes: "自动化构造记录",
  });
  let brief = await post("/briefs", {
    brand_id: brandId,
    title: "周末，向山而行。",
    objective: "为新品制作户外内容",
    audience: "周末露营用户",
    requirements: "保留真实外观，交付主视觉与生活方式图片",
    channel: "xiaohongshu",
    content_type: "image",
    quantity: 4,
    due_date: "2026-12-20",
    budget_minor: 300000,
  });
  const ready = await context.request.patch(`${base}/briefs/${brief.id}`, {
    headers,
    data: { version: brief.version, status: "ready" },
  });
  expect(ready.ok()).toBeTruthy();
  brief = await ready.json();
  const proposal = await post(`/briefs/${brief.id}/proposals`, {
    partner_id: partner.id,
    amount_minor: 240000,
    due_date: "2026-12-20",
    notes: "两组场景构图",
  });
  const current = await (
    await context.request.get(`${base}/briefs/${brief.id}`)
  ).json();
  const project = await post(`/briefs/${brief.id}/start-project`, {
    version: current.version,
    proposal_id: proposal.id,
    proposal_version: proposal.version,
  });
  return { base, partner, brief, project, post };
}

test("formal brand shell adopts the approved design and exposes real brand destinations", async ({
  browser,
}) => {
  const { context, ws } = await setupBrand(browser);
  try {
    const page = await context.newPage();
    await page.goto(`/app/${ws.id}/overview`);
    await expect(
      page.getByRole("heading", { name: "工作台", exact: true }),
    ).toBeVisible();
    for (const name of [
      "工作台",
      "聊天",
      "市场",
      "合作",
      "资料",
      "管理",
    ]) {
      await expect(
        page
          .getByRole("navigation", { name: "主要导航" })
          .getByRole("link", { name, exact: true }),
      ).toBeVisible();
    }
    await page.getByRole("button", { name: "收起侧栏", exact: true }).click();
    await expect(page.locator(".app-frame")).toHaveAttribute(
      "data-collapsed",
      "true",
    );
    await page.getByRole("button", { name: "展开侧栏", exact: true }).click();
    await page
      .getByRole("navigation", { name: "主要导航" })
      .getByRole("link", { name: "资料", exact: true })
      .click();
    await page
      .getByRole("navigation", { name: "资料页面", exact: true })
      .getByRole("link", { name: "资料库", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "资料库", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("还没有图片资料", { exact: true }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

test("brand home uses real project imagery, pending work and a scrollable schedule with full-page links", async ({
  browser,
}) => {
  const { context, ws, brand } = await setupBrand(browser);
  try {
    const { project, post } = await createProject(context, ws.id, brand.id);
    const media = await upload(context, ws.id, brand.id);
    const task = await post(`/projects/${project.id}/tasks`, {
      title: "首页审阅任务",
      deliverable_id: project.deliverables[0].id,
      specification: "保留产品外观",
      assignee_id: null,
      due_date: project.due_date,
    });
    await post(`/projects/${project.id}/tasks/${task.id}/submissions`, {
      version: task.version,
      note: "等待审阅的真实测试记录",
      media_ids: [media.id],
    });
    const page = await context.newPage();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/app/${ws.id}/overview`);
    const projects = page.getByRole("region", { name: "进行中的内容合作" });
    await expect(projects).toBeVisible();
    await expect(
      page
        .getByRole("navigation", { name: "首页分区" })
        .locator(".home-state-running"),
    ).toHaveCSS("border-top-color", "rgb(217, 172, 56)");
    await expect(
      page
        .getByRole("navigation", { name: "首页分区" })
        .locator(".home-state-pending"),
    ).toHaveCSS("border-top-color", "rgb(217, 140, 140)");
    await expect(page.locator(".home-pending-list > a").first()).toHaveCSS(
      "border-top-color",
      "rgb(217, 140, 140)",
    );
    const cover = projects.locator("img").first();
    await expect(cover).toBeVisible();
    await expect
      .poll(() => cover.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    await expect(
      projects.getByRole("link").filter({ hasText: project.title }),
    ).toHaveAttribute("href", `/app/${ws.id}/projects/${project.id}`);
    await page
      .getByRole("region", { name: "近期内容日程" })
      .scrollIntoViewIfNeeded();
    await expect(
      page.getByRole("heading", { name: "近期内容日程", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("未来两周暂无计划交付", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("region", { name: "待你处理" })
      .getByRole("link")
      .filter({ hasText: "首页审阅任务" })
      .click();
    await expect(page).toHaveURL(
      new RegExp(`/projects/${project.id}\\?task=${task.id}$`),
    );
    await expect(page.locator("#bw-task-title")).toHaveText("首页审阅任务");
    await expect(page.locator(".cat-sheet")).toHaveCount(0);
    await expect(
      page
        .getByRole("navigation", { name: "主要导航" })
        .getByRole("link", { name: "合作", exact: true }),
    ).toHaveAttribute("aria-current", "location");
  } finally {
    await context.close();
  }
});

test("home schedule opens its own plan item and survives reload and back", async ({
  browser,
}) => {
  const { context, ws, brand } = await setupBrand(browser);
  try {
    const page = await context.newPage();
    const today = await page.evaluate(() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    });
    const base = `/api/v1/workspaces/${ws.id}/content-plans`;
    const planResponse = await context.request.post(base, {
      headers,
      data: {
        brand_id: brand.id,
        name: "首页目标计划",
        description: "",
        start_date: today,
        end_date: today,
      },
    });
    expect(planResponse.status()).toBe(201);
    const plan = await planResponse.json();
    const itemResponse = await context.request.post(
      `${base}/${plan.id}/items`,
      {
        headers,
        data: {
          title: "首页指定内容项",
          channel: "website",
          content_type: "image",
          quantity: 1,
          specification: "首页日程定位",
          purpose: "真实跳转验证",
          due_date: today,
          reference_media_ids: [],
        },
      },
    );
    expect(itemResponse.status()).toBe(201);
    const item = await itemResponse.json();
    await page.goto(`/app/${ws.id}/overview`);
    const reminder = page.getByRole("dialog", {
      name: "内容计划交期提醒",
      exact: true,
    });
    await expect(reminder).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(reminder).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "查看交期提醒", exact: true }),
    ).toBeFocused();
    await page
      .getByRole("button", { name: "查看交期提醒", exact: true })
      .click();
    await expect(
      reminder.getByText("首页指定内容项", { exact: true }),
    ).toBeVisible();
    await reminder
      .getByRole("button", { name: "关闭提醒", exact: true })
      .click();
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "近期内容日程", exact: true }),
    ).toBeVisible();
    await expect(reminder).toHaveCount(0);
    await page
      .getByRole("button", { name: "查看交期提醒", exact: true })
      .click();
    await expect(reminder).toBeVisible();
    for (const size of [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(size);
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      ).toBe(0);
      const box = await reminder.boundingBox();
      expect(box?.width).toBeLessThanOrEqual(size.width);
      await page.screenshot({
        path: `artifacts/brand-deadline-reminder-${size.width}.png`,
      });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await reminder
      .getByRole("button", { name: "关闭提醒", exact: true })
      .click();
    await page
      .getByRole("link", { name: "查看内容计划：首页指定内容项", exact: true })
      .click();
    await expect
      .poll(() => new URL(page.url()).searchParams.get("plan"))
      .toBe(plan.id);
    await expect
      .poll(() => new URL(page.url()).searchParams.get("item"))
      .toBe(item.id);
    await expect(
      page
        .getByRole("dialog")
        .getByRole("heading", { name: plan.name, exact: true }),
    ).toBeVisible();
    await expect(
      page.locator(`[data-plan-item-id="${item.id}"]`),
    ).toBeInViewport();
    await page.reload();
    await expect(
      page
        .getByRole("dialog")
        .getByRole("heading", { name: plan.name, exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "关闭计划详情", exact: true })
      .click();
    await page.reload();
    await expect
      .poll(() => new URL(page.url()).searchParams.get("plan"))
      .toBe(null);
    await page.goBack();
    await expect(
      page
        .getByRole("dialog")
        .getByRole("heading", { name: plan.name, exact: true }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

test("deadline reminder follows a new local day without a page reload", async ({
  browser,
}) => {
  const { context, ws, brand } = await setupBrand(browser);
  try {
    const page = await context.newPage();
    const start = new Date(2026, 9, 27, 12);
    await page.clock.install({ time: start });
    const base = `/api/v1/workspaces/${ws.id}/content-plans`;
    const plan = await (
      await context.request.post(base, {
        headers,
        data: {
          brand_id: brand.id,
          name: "跨日交期计划",
          description: "",
          start_date: "2026-10-27",
          end_date: "2026-11-03",
        },
      })
    ).json();
    const items = [];
    for (const [title, date] of [
      ["第一天交付", "2026-10-27"],
      ["第四天交付", "2026-10-31"],
    ]) {
      const response = await context.request.post(`${base}/${plan.id}/items`, {
        headers,
        data: {
          title,
          channel: "website",
          content_type: "image",
          quantity: 1,
          specification: "",
          purpose: "跨日提醒验证",
          due_date: date,
          reference_media_ids: [],
        },
      });
      expect(response.status()).toBe(201);
      items.push(await response.json());
    }
    await page.goto(`/app/${ws.id}/overview`);
    const reminder = page.getByRole("dialog", {
      name: "内容计划交期提醒",
      exact: true,
    });
    await expect(
      reminder.getByText("第一天交付", { exact: true }),
    ).toBeVisible();
    await expect(reminder.getByText("第四天交付", { exact: true })).toHaveCount(
      0,
    );
    await reminder
      .getByRole("button", { name: "关闭提醒", exact: true })
      .click();
    await page.clock.setSystemTime(new Date(start.getTime() + 86400000));
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(
      reminder.getByText("第四天交付", { exact: true }),
    ).toBeVisible();
    await expect(reminder.getByText("第一天交付", { exact: true })).toHaveCount(
      0,
    );
    await reminder.getByRole("link").filter({ hasText: "第四天交付" }).click();
    await expect
      .poll(() => new URL(page.url()).searchParams.get("item"))
      .toBe(items[1].id);
    await expect(
      page
        .getByRole("dialog")
        .getByRole("heading", { name: plan.name, exact: true }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

test("project list filters and search survive opening and returning from a detail", async ({
  browser,
}) => {
  const { context, ws, brand } = await setupBrand(browser);
  try {
    const { base, project, post } = await createProject(
      context,
      ws.id,
      brand.id,
    );
    const media = await upload(context, ws.id, brand.id);
    const task = await post(`/projects/${project.id}/tasks`, {
      title: "可归档交付",
      deliverable_id: project.deliverables[0].id,
      specification: "",
      assignee_id: null,
      due_date: project.due_date,
    });
    const remainingProofs = [];
    for (const source of ['camp.jpg','forest.jpg','weekend.jpg']) remainingProofs.push((await upload(context,ws.id,brand.id,`archive-${source}`,source)).id);
    const submission = await post(
      `/projects/${project.id}/tasks/${task.id}/submissions`,
      { version: task.version, note: "完成四张图片归档前验收", media_ids: [media.id,...remainingProofs], declared_quantity:4 },
    );
    const currentTask = await (
      await context.request.get(`${base}/projects/${project.id}/tasks`)
    ).json();
    await post(
      `/projects/${project.id}/tasks/${task.id}/submissions/${submission.id}/review`,
      {
        version: currentTask.items[0].version,
        decision: "accepted",
        comment: "",
      },
    );
    const current = await (
      await context.request.get(`${base}/projects/${project.id}`)
    ).json();
    await post(`/projects/${project.id}/archive`, { version: current.version });
    const page = await context.newPage();
    await page.goto(`/app/${ws.id}/projects`);
    await page
      .getByLabel("筛选项目状态", { exact: true })
      .selectOption("archived");
    await page.getByLabel("搜索名称", { exact: true }).fill("向山");
    const entry = page.getByRole("link", {
      name: `打开项目 ${project.title}`,
      exact: true,
    });
    await expect(entry).toBeVisible();
    await entry.click();
    await expect(
      page.getByRole("heading", { name: project.title, exact: true }),
    ).toBeVisible();
    await page.getByRole("link", { name: "返回合作项目", exact: true }).click();
    await expect(page.getByLabel("筛选项目状态", { exact: true })).toHaveValue(
      "archived",
    );
    await expect(page.getByLabel("搜索名称", { exact: true })).toHaveValue(
      "向山",
    );
    await expect(entry).toBeVisible();
    await entry.click();
    await expect(
      page.getByRole("heading", { name: project.title, exact: true }),
    ).toBeVisible();
    await page.goBack();
    await expect(page.getByLabel("筛选项目状态", { exact: true })).toHaveValue(
      "archived",
    );
    await expect(page.getByLabel("搜索名称", { exact: true })).toHaveValue(
      "向山",
    );
  } finally {
    await context.close();
  }
});

test("brand internal chain records a proposal, delivers revised work, approves scope and archives", async ({
  browser,
}) => {
  const { context, ws, brand } = await setupBrand(browser);
  try {
    await upload(context, ws.id, brand.id);
    await upload(context, ws.id, brand.id, 'square-delivery.jpg','camp.jpg');
    const page = await context.newPage();
    await page.goto(`/app/${ws.id}/partners`);
    await page.getByRole("button", { name: "新建合作方", exact: true }).click();
    await page.getByLabel("合作方名称", { exact: true }).fill("山野影像团队");
    await page.getByLabel("合作方类型", { exact: true }).selectOption("team");
    await page.getByLabel("擅长领域", { exact: true }).fill("户外商品摄影");
    await page.getByRole("button", { name: "保存合作方", exact: true }).click();
    await expect(page.getByText("山野影像团队", { exact: true })).toBeVisible();
    await page.goto(`/app/${ws.id}/briefs`);
    await page.getByRole("button", { name: "新建简报", exact: true }).click();
    await page.getByLabel("品牌", { exact: true }).selectOption(brand.id);
    await page.getByLabel("简报标题", { exact: true }).fill("露营灯新品主视觉");
    await page
      .getByLabel("内容目标", { exact: true })
      .fill("展示露营灯的真实使用场景");
    await page.getByLabel("目标受众", { exact: true }).fill("周末露营用户");
    await page
      .getByLabel("交付要求", { exact: true })
      .fill("一张横版主视觉，保留灯具真实外观与色温");
    await page.getByLabel("截止日期", { exact: true }).fill("2026-12-20");
    await page.getByLabel("预算（元）", { exact: true }).fill("3000");
    await page.getByRole("button", { name: "创建简报", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "露营灯新品主视觉", exact: true }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/briefs\/[0-9a-f-]+$/);
    const briefId = new URL(page.url()).pathname.split("/").at(-1)!;
    await page.getByRole("button", { name: "标记待立项", exact: true }).click();
    await page
      .getByRole("dialog")
      .last()
      .getByRole("button", { name: "确认", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "退回草稿", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "录入报价", exact: true }).click();
    const partnerPage = await (
      await context.request.get(`/api/v1/workspaces/${ws.id}/brand/partners`)
    ).json();
    await page
      .getByRole("dialog")
      .last()
      .getByRole("combobox", { name: "合作方", exact: true })
      .selectOption(partnerPage.items[0].id);
    await page.getByLabel("报价金额（元）", { exact: true }).fill("2000");
    await page.getByLabel("承接数量（张）", { exact: true }).fill("1");
    await page
      .getByRole("dialog")
      .last()
      .getByRole("button", { name: "保存报价", exact: true })
      .click();
    await page
      .getByRole("button", { name: "内部确认并立项", exact: true })
      .click();
    await page.getByRole("button", { name: "确认立项", exact: true }).click();
    await page.getByRole("link", { name: "查看合作项目", exact: true }).click();
    await expect(page).toHaveURL(/\/projects\/[0-9a-f-]+$/);
    await expect(
      page.getByRole("heading", { name: "露营灯新品主视觉", exact: true }),
    ).toBeVisible();
    const projectId = new URL(page.url()).pathname.split("/").at(-1)!;
    await page.getByRole("button", { name: "新建任务", exact: true }).click();
    await page.getByLabel("任务标题", { exact: true }).fill("主视觉图片交付");
    await page
      .getByLabel("任务要求", { exact: true })
      .fill("提交白天使用场景版本");
    await page.getByRole("button", { name: "保存任务", exact: true }).click();
    await page
      .getByRole("button", { name: "打开任务 主视觉图片交付", exact: true })
      .click();
    for (const [round, note] of [
      [1, "第一版，白天露营场景"],
      [2, "第二版，已按意见保留产品完整外观"],
    ] as const) {
      await page
        .getByRole("button", { name: "提交新版本", exact: true })
        .click();
      await page.getByLabel("交付说明", { exact: true }).fill(note);
      await page
        .getByRole("checkbox", {
          name: "选择图片 camp-reference.jpg",
          exact: true,
        })
        .check();
      await page
        .getByRole("dialog")
        .last()
        .getByRole("button", { name: "提交版本", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: `版本 ${round}`, exact: true }),
      ).toBeVisible();
      if (round === 1) {
        await page
          .getByRole("button", { name: "退回修改", exact: true })
          .click();
        await page
          .getByLabel("审核意见", { exact: true })
          .fill("请保留产品完整外观，不要裁切灯具顶部");
        await page
          .getByRole("button", { name: "确认退回", exact: true })
          .click();
        await expect(
          page.getByRole("button", { name: "提交新版本", exact: true }),
        ).toBeVisible();
      } else {
        await page
          .getByRole("button", { name: "验收通过", exact: true })
          .click();
        await page
          .getByRole("button", { name: "确认验收", exact: true })
          .click();
      }
    }
    await expect(
      page.getByText("请保留产品完整外观，不要裁切灯具顶部", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("navigation", { name: "项目详情分区" })
      .getByRole("link", { name: "范围与变更", exact: true })
      .click();
    await page
      .getByRole("button", { name: "发起范围变更", exact: true })
      .click();
    await page.getByLabel("变更标题", { exact: true }).fill("增加方形适配图");
    await page
      .getByLabel("变更原因", { exact: true })
      .fill("品牌确认增加一个方形渠道版本");
    await page
      .getByLabel("变更后范围", { exact: true })
      .fill("横版主视觉与方形适配图各一张");
    await page
      .getByLabel("金额调整（元，可为负数）", { exact: true })
      .fill("500");
    await page.getByRole('button',{name:'添加交付项',exact:true}).click();
    await page.getByLabel('交付项名称 1',{exact:true}).fill('新增方形适配图');
    await page.getByRole("button", { name: "提交变更", exact: true }).click();
    await page.getByRole("button", { name: "批准变更", exact: true }).click();
    await page.getByRole("button", { name: "确认批准", exact: true }).click();
    await expect(page.getByText("已批准", { exact: true })).toBeVisible();
    await page
      .getByRole("navigation", { name: "项目详情分区" })
      .getByRole("link", { name: "任务与交付", exact: true })
      .click();
    await page.getByRole("button", { name: "新建任务", exact: true }).click();
    await page.getByLabel("任务标题", { exact: true }).fill("新增方形适配图");
    const deliveryProject=await (await context.request.get(`/api/v1/workspaces/${ws.id}/brand/projects/${projectId}`)).json();
    await page.getByLabel('关联交付项',{exact:true}).selectOption(deliveryProject.deliverables.find((item:{title:string})=>item.title==='新增方形适配图').id);
    await page.getByRole("button", { name: "保存任务", exact: true }).click();
    await page
      .getByRole("button", { name: "打开任务 新增方形适配图", exact: true })
      .click();
    await page.getByRole("button", { name: "提交新版本", exact: true }).click();
    await page
      .getByLabel("交付说明", { exact: true })
      .fill("按批准范围提交方形适配图");
    await page
      .getByRole("checkbox", {
        name: "选择图片 square-delivery.jpg",
        exact: true,
      })
      .check();
    await page.getByRole("button", { name: "提交版本", exact: true }).click();
    await page.getByRole("button", { name: "验收通过", exact: true }).click();
    await page.getByRole("button", { name: "确认验收", exact: true }).click();
    await page.getByRole("button", { name: "归档项目", exact: true }).click();
    await page
      .getByRole("dialog")
      .last()
      .getByRole("button", { name: "归档项目", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "恢复项目", exact: true }),
    ).toBeVisible();
    const base = `/api/v1/workspaces/${ws.id}/brand`;
    const finalProject = await context.request.get(
      `${base}/projects/${projectId}`,
    );
    expect(finalProject.status()).toBe(200);
    const p = await finalProject.json();
    expect(p.status).toBe("archived");
    expect(p.amount_minor).toBe(250000);
    expect(JSON.stringify(p.scope_snapshot)).toContain("一张横版主视觉");
    expect(JSON.stringify(p.scope_snapshot)).not.toContain("方形适配图");
    const brief = await (
      await context.request.get(`${base}/briefs/${briefId}`)
    ).json();
    expect(brief.project_id).toBe(projectId);
    const taskPage = await (
      await context.request.get(`${base}/projects/${projectId}/tasks`)
    ).json();
    const originalTask = taskPage.items.find(
      (t: { title: string }) => t.title === "主视觉图片交付",
    );
    const versions = await (
      await context.request.get(
        `${base}/projects/${projectId}/tasks/${originalTask.id}/submissions`,
      )
    ).json();
    expect(versions.items).toHaveLength(2);
    expect(
      versions.items.map((v: { decision: string }) => v.decision).sort(),
    ).toEqual(["accepted", "changes_requested"]);
    await page.reload();
    await expect(
      page.getByRole("button", { name: "恢复项目", exact: true }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

test("brand library uploads authenticated images and persists personal favorites", async ({
  browser,
}) => {
  const { context, ws } = await setupBrand(browser);
  let releaseImage: () => void = () => {};
  const imageGate = new Promise<void>((resolve) => { releaseImage = resolve; });
  let imageHeld = false;
  try {
    const page = await context.newPage();
    await page.route(`**/api/v1/workspaces/${ws.id}/catalog/media/*/content`, async (route) => {
      imageHeld = true;
      await imageGate;
      await route.continue();
    });
    await page.goto(`/app/${ws.id}/assets`);
    await page.getByRole("button", { name: "上传图片", exact: true }).click();
    await page.getByLabel("图片文件", { exact: true }).setInputFiles({
      name: "新品场景.jpg",
      mimeType: "image/jpeg",
      buffer: await readFile("apps/web/public/design-lab/forest.jpg"),
    });
    await page.getByRole("button", { name: "开始上传", exact: true }).click();
    const image = page.getByRole("button", {
      name: "预览资料 新品场景.jpg",
      exact: true,
    });
    await expect(image).toBeVisible();
    await expect.poll(() => imageHeld).toBe(true);
    expect(await image.locator("img").evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(false);
    releaseImage();
    await expect.poll(() => image.locator("img").evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBeTruthy();
    await page
      .getByRole("button", { name: "收藏 新品场景.jpg", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "取消收藏 新品场景.jpg", exact: true }),
    ).toBeVisible();
    await page.getByRole("tab", { name: "我的收藏", exact: true }).click();
    await expect(image).toBeVisible();
    await page.reload();
    await page.getByRole("tab", { name: "我的收藏", exact: true }).click();
    await expect(image).toBeVisible();
    await image.click();
    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "下载原图", exact: true }).click();
    expect((await download).suggestedFilename()).toBe("新品场景.jpg");
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: "取消收藏 新品场景.jpg", exact: true })
      .click();
    await expect(
      page.getByText("还没有收藏资料", { exact: true }),
    ).toBeVisible();
  } finally {
    releaseImage();
    await context.close();
  }
});

test("a content-plan item creates one persistent brief and does not mutate planning", async ({
  browser,
}) => {
  const { context, ws, brand } = await setupBrand(browser);
  try {
    const plans = `/api/v1/workspaces/${ws.id}/content-plans`;
    const plan = await (
      await context.request.post(plans, {
        headers,
        data: {
          brand_id: brand.id,
          name: "新品计划",
          description: "",
          start_date: "2026-11-01",
          end_date: "2026-11-30",
        },
      })
    ).json();
    const item = await (
      await context.request.post(`${plans}/${plan.id}/items`, {
        headers,
        data: {
          title: "场景主图",
          channel: "xiaohongshu",
          content_type: "image",
          quantity: 3,
          specification: "保留真实外观",
          purpose: "新品展示",
          due_date: "2026-11-20",
          reference_media_ids: [],
        },
      })
    ).json();
    const latest = await (
      await context.request.get(`${plans}/${plan.id}`)
    ).json();
    expect(
      (
        await context.request.patch(`${plans}/${plan.id}`, {
          headers,
          data: { version: latest.version, status: "active" },
        })
      ).ok(),
    ).toBeTruthy();
    const page = await context.newPage();
    await page.goto(`/app/${ws.id}/plans`);
    await page
      .getByRole("button", { name: "打开计划 新品计划", exact: true })
      .click();
    await page
      .getByRole("button", { name: "创建需求简报 场景主图", exact: true })
      .click();
    await page.getByRole("button", {name:"确认创建并打开",exact:true}).click();
    await expect(page).toHaveURL(/\/briefs\/[0-9a-f-]+$/);
    await expect(
      page.getByRole("heading", { name: "场景主图", exact: true }),
    ).toBeVisible();
    const briefId = new URL(page.url()).pathname.split("/").at(-1);
    const repeat = await context.request.post(
      `/api/v1/workspaces/${ws.id}/brand/briefs/from-plan-item`,
      { headers, data: { item_id: item.id } },
    );
    expect(repeat.ok()).toBeTruthy();
    expect((await repeat.json()).id).toBe(briefId);
    const items = await (
      await context.request.get(`${plans}/${plan.id}/items`)
    ).json();
    expect(items.items[0].status).toBe("planned");
    expect(items.items[0].quantity).toBe(3);
    await page.reload();
    await expect(page.getByText("保留真实外观", { exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});

test("brand data remains private and read-only members cannot run business actions", async ({
  browser,
}) => {
  const { context, ws, brand } = await setupBrand(browser);
  const viewer = await browser.newContext({ baseURL: origin });
  const outsider = await browser.newContext({ baseURL: origin });
  try {
    const email = `viewer-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
    expect(
      (
        await viewer.request.post("/api/v1/auth/register", {
          headers,
          data: {
            email,
            name: "只读验收用户",
            password: "Local-test-pass-284!",
          },
        })
      ).ok(),
    ).toBeTruthy();
    expect(
      (
        await outsider.request.post("/api/v1/auth/register", {
          headers,
          data: {
            email: `out-${email}`,
            name: "外部用户",
            password: "Local-test-pass-284!",
          },
        })
      ).ok(),
    ).toBeTruthy();
    const invite = await (
      await context.request.post(`/api/v1/workspaces/${ws.id}/invitations`, {
        headers,
        data: { email, role: "viewer" },
      })
    ).json();
    expect(
      (
        await viewer.request.post("/api/v1/invitations/accept", {
          headers,
          data: { token: invite.token },
        })
      ).ok(),
    ).toBeTruthy();
    const { base, project, partner } = await createProject(context, ws.id, brand.id);
    const media = await upload(context, ws.id, brand.id);
    const p = await viewer.newPage();
    await p.goto(`/app/${ws.id}/partners`);
    const directory = p.getByRole("list", { name: "合作方名录", exact: true });
    await expect(directory.getByRole("heading", { name: partner.name, exact: true })).toBeVisible();
    await expect(directory.getByRole("button")).toHaveCount(0);
    await expect(p.getByRole("button", { name: "新建合作方", exact: true })).toHaveCount(0);
    await p.goto(`/app/${ws.id}/projects?id=${project.id}`);
    await expect(
      p.getByRole("heading", { name: project.title, exact: true }),
    ).toBeVisible();
    await expect(
      p.getByRole("button", { name: "新建任务", exact: true }),
    ).toHaveCount(0);
    expect(
      (
        await viewer.request.post(`${base}/projects/${project.id}/tasks`, {
          headers,
          data: {
            title: "越权任务",
            deliverable_id: project.deliverables[0].id,
            specification: "",
            assignee_id: null,
            due_date: project.due_date,
          },
        })
      ).status(),
    ).toBe(403);
    expect(
      (await outsider.request.get(`${base}/projects/${project.id}`)).status(),
    ).toBe(404);
    expect((await outsider.request.get(media.content_url)).status()).toBe(404);
    expect(
      (
        await viewer.request.put(`${base}/assets/${media.id}/favorite`, {
          headers,
          data: { starred: true },
        })
      ).ok(),
    ).toBeTruthy();
    expect(
      (
        await (
          await context.request.get(`${base}/assets?favorites=true`)
        ).json()
      ).total,
    ).toBe(0);
    const creator = await (
      await context.request.post("/api/v1/workspaces", {
        headers,
        data: { name: "创作者验收空间", kind: "creator", description: "" },
      })
    ).json();
    expect(
      (
        await context.request.get(
          `/api/v1/workspaces/${creator.id}/brand/overview`,
        )
      ).status(),
    ).toBe(403);
    const ownerPage = await context.newPage();
    await ownerPage.goto(`/app/${ws.id}/assets`);
    await ownerPage.getByTestId("workspace-switch").selectOption(creator.id);
    await expect(ownerPage).toHaveURL(
      new RegExp(`/app/${creator.id}/overview$`),
    );
  } finally {
    await context.close();
    await viewer.close();
    await outsider.close();
  }
});

test("partner directory preserves fixed identity, note editing, search and archive", async ({ browser }) => {
  const { context, ws } = await setupBrand(browser);
  try {
    const base = `/api/v1/workspaces/${ws.id}/brand/partners`;
    const specialty = "商品视觉策划、生活方式摄影与多渠道内容适配。".repeat(5);
    const contact = "联系人：林同学；邮箱：studio@example.com；工作日10:00—18:00";
    const notes = "【构造测试资料】不是已验证的外部创作者账号。".repeat(6);
    const response = await context.request.post(base, { headers, data: {
      name: "松间影像工作室", kind: "team", specialty, contact, notes,
    }});
    expect(response.ok()).toBeTruthy();
    const partner = await response.json();
    expect((await context.request.post(base, { headers, data: {
      name: "林川视觉", kind: "person", specialty: "商品摄影\n平面设计\n包装视觉\n交付适配", contact: "", notes: "",
    }})).ok()).toBeTruthy();
    const page = await context.newPage();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/app/${ws.id}/partners`);
    const directory = page.getByRole("list", { name: "合作方名录", exact: true });
    await expect(directory).toBeVisible();
    const shortMultiline = directory.getByRole("listitem").filter({ hasText: "林川视觉" });
    await expect(shortMultiline.getByText("完整专长", { exact: true })).toBeVisible();
    const row = directory.locator(`[data-partner-id="${partner.id}"]`);
    await expect(row.getByRole("heading", { name: partner.name, exact: true })).toBeVisible();
    await expect(row).toContainText(contact);
    await row.getByText("完整专长", { exact: true }).click();
    await expect(row.locator('details[open] .cat-prose')).toHaveText(specialty);
    await row.getByText("完整专长", { exact: true }).click();
    await row.getByText("查看备注", { exact: true }).click();
    await expect(row.getByText(notes, { exact: true })).toBeVisible();
    await row.getByText("查看备注", { exact: true }).click();
    for (const size of [
      { width: 1920, height: 1080 }, { width: 1440, height: 900 },
      { width: 1024, height: 768 }, { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(size);
      await expect(row).toBeVisible();
      const summary = row.locator('.bw-partner-specialty');
      const box = await summary.evaluate((el) => ({height: el.getBoundingClientRect().height, line: parseFloat(getComputedStyle(el).lineHeight)}));
      expect(box.height).toBeLessThanOrEqual(box.line * 3 + 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      await page.evaluate(() => window.scrollTo({top: 0, behavior: "instant"}));
      await page.screenshot({ path: `artifacts/partner-directory-${size.width}.png`, fullPage: true });
    }
    await row.getByRole("button", { name: `编辑备注 ${partner.name}`, exact: true }).click();
    const editor = page.getByRole("dialog", { name: "编辑备注", exact: true });
    await expect(editor.getByLabel("合作方名称", { exact: true })).toHaveCount(0);
    await editor.getByLabel("备注", { exact: true }).fill("更新本方备注，不更改合作方身份");
    await editor.getByRole("button", { name: "保存备注", exact: true }).click();
    await expect(editor).toHaveCount(0);
    await expect(row.getByRole("heading", { name: "松间影像工作室", exact: true })).toBeVisible();
    await page.getByRole("textbox", { name: "搜索名称", exact: true }).fill("松间影像");
    await expect(directory.getByRole("listitem")).toHaveCount(1);
    await row.getByRole("button", { name: "归档合作方 松间影像工作室", exact: true }).click();
    await page.getByRole("dialog", { name: "归档合作方", exact: true }).getByRole("button", { name: "归档合作方", exact: true }).click();
    await expect(row).toHaveCount(0);
    await page.getByRole("combobox", { name: "筛选合作方状态", exact: true }).selectOption("true");
    await expect(row).toContainText("已归档");
    await expect(row.getByRole("button", { name: "编辑备注 松间影像工作室", exact: true })).toHaveCount(0);
    await row.getByRole("button", { name: "恢复合作方 松间影像工作室", exact: true }).click();
    await page.getByRole("dialog", { name: "恢复合作方", exact: true }).getByRole("button", { name: "恢复合作方", exact: true }).click();
    await expect(row).toHaveCount(0);
    await page.getByRole("combobox", { name: "筛选合作方状态", exact: true }).selectOption("false");
    await expect(row).toBeVisible();
  } finally { await context.close(); }
});

test("long project task text stays readable without stretching the list", async ({
  browser,
}) => {
  const { context, ws, brand, user } = await setupBrand(browser);
  try {
    const { project, post } = await createProject(context, ws.id, brand.id);
    const title = "商品细节与材质图制作及渠道主视觉适配";
    const specification = "【构造测试资料】人物、报价与审阅仅用于浏览器验证，不代表真实合作。保留商品完整外观、真实材质和已有规格；不添加未确认的性能声明。".repeat(5);
    const task = await post(`/projects/${project.id}/tasks`, {
      title,
      specification,
      deliverable_id: project.deliverables[0].id,
      assignee_id: user.id,
      due_date: project.due_date,
    });
    const page = await context.newPage();
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const width of [1920, 1440, 1366, 1280, 1101, 1024, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/app/${ws.id}/projects/${project.id}`);
      const row = page.locator(`[data-task-id="${task.id}"]`);
      await expect(row).toBeVisible();
      const summary = row.locator(".bw-task-specification");
      const metrics = await summary.evaluate((el) => {
        const style = getComputedStyle(el);
        return {
          height: el.getBoundingClientRect().height,
          lineHeight: parseFloat(style.lineHeight),
          fontSize: parseFloat(style.fontSize),
          text: el.textContent,
        };
      });
      expect(metrics.text).toBe(specification);
      expect(metrics.height).toBeLessThanOrEqual(metrics.lineHeight * 2 + 1);
      expect(metrics.fontSize).toBeGreaterThanOrEqual(13);
      const titleButton = row.getByRole("button", { name: `打开任务 ${title}`, exact: true });
      expect(await titleButton.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(15);
      const actions = row.locator('[data-label="操作"] button');
      const edit = await actions.nth(0).boundingBox();
      const cancel = await actions.nth(1).boundingBox();
      expect(edit).not.toBeNull();
      expect(cancel).not.toBeNull();
      expect(Math.abs(edit!.y - cancel!.y)).toBeLessThan(2);
      if (width >= 1101) {
        const titleCell = row.locator('[data-label="任务"]');
        expect(await titleCell.evaluate((el) => el.getBoundingClientRect().width)).toBeGreaterThan(300);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      await row.scrollIntoViewIfNeeded();
      await row.screenshot({ path: `artifacts/project-task-typography-${width}.png` });
      if ([1440, 1280, 1024, 390].includes(width)) {
        await page.screenshot({ path: `artifacts/project-task-context-${width}.png` });
      }
    }
    await page.getByRole("button", { name: `打开任务 ${title}`, exact: true }).click();
    await expect(page.locator('#bw-task-detail .cat-description-list')).toContainText(specification);
    await expect(page).toHaveURL(new RegExp(`task=${task.id}`));
  } finally {
    await context.close();
  }
});

test("brief and project workspaces organize actual content, constraints and private reference imagery", async ({
  browser,
}) => {
  const { context, ws, brand } = await setupBrand(browser);
  try {
    const { brief, project, post } = await createProject(
      context,
      ws.id,
      brand.id,
    );
    await upload(context, ws.id, brand.id, "brief-reference.jpg");
    await post(`/projects/${project.id}/tasks`, {
      title: "场景图制作",
      deliverable_id: project.deliverables[0].id,
      specification: "保留商品完整外观",
      assignee_id: null,
      due_date: project.due_date,
    });
    const page = await context.newPage();
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const size of [
      { width: 1920, height: 1080 },
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(size);
      await page.goto(`/app/${ws.id}/briefs/${brief.id}`);
      await expect(
        page.getByRole("region", { name: "需求内容", exact: true }),
      ).toContainText("为新品制作户外内容");
      await expect(
        page.getByRole("region", { name: "简报概况", exact: true }),
      ).toBeVisible();
      const reference = page.getByRole("complementary", {
        name: "简报资料",
        exact: true,
      });
      await reference.scrollIntoViewIfNeeded();
      const image = reference.locator("img").first();
      await expect(image).toBeVisible();
      await expect
        .poll(() =>
          image.evaluate(
            (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
          ),
        )
        .toBeTruthy();
      await expect(
        page.getByRole("heading", { name: "已录入报价", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("table", { name: "已录入报价", exact: true })
          .getByRole("columnheader", { name: "操作", exact: true }),
      ).toHaveCount(0);
      await expect(
        page.locator('#bw-brief-proposals [data-label="操作"]'),
      ).toHaveCount(0);
      await page.evaluate(() =>
        window.scrollTo({ top: 0, behavior: "instant" }),
      );
      await page.screenshot({
        path: `artifacts/workflow-brief-detail-${size.width}.png`,
        fullPage: true,
      });
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      ).toBe(0);
      await page.goto(`/app/${ws.id}/projects/${project.id}`);
      await expect(
        page.getByRole("region", { name: "项目交付进度", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "打开任务 场景图制作", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("complementary", { name: "项目资料", exact: true }),
      ).toBeVisible();
      const projectImage = page
        .getByRole("complementary", { name: "项目资料", exact: true })
        .locator("img")
        .first();
      await projectImage.scrollIntoViewIfNeeded();
      await expect
        .poll(() =>
          projectImage.evaluate(
            (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
          ),
        )
        .toBeTruthy();
      await page.evaluate(() =>
        window.scrollTo({ top: 0, behavior: "instant" }),
      );
      await page.screenshot({
        path: `artifacts/workflow-project-detail-${size.width}.png`,
        fullPage: true,
      });
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      ).toBe(0);
    }
  } finally {
    await context.close();
  }
});

test("brand pages, private asset gallery and project details fit four viewports", async ({
  browser,
}) => {
  const { context, ws, brand } = await setupBrand(browser);
  try {
    const { base, project, post } = await createProject(
      context,
      ws.id,
      brand.id,
    );
    const media = await upload(context, ws.id, brand.id, "山野之间.jpg");
    for (const [file, name] of [
      ["forest", "林间来信"],
      ["weekend", "周末出发"],
      ["camp", "日落以后"],
    ]) {
      expect(
        (
          await context.request.post(
            `/api/v1/workspaces/${ws.id}/catalog/media`,
            {
              headers,
              multipart: {
                brand_id: brand.id,
                file: {
                  name: `${name}.jpg`,
                  mimeType: "image/jpeg",
                  buffer: await readFile(
                    `apps/web/public/design-lab/${file}.jpg`,
                  ),
                },
              },
            },
          )
        ).status(),
      ).toBe(201);
    }
    const task = await post(`/projects/${project.id}/tasks`, {
      title: "品牌主视觉 · 初版审阅",
      deliverable_id: project.deliverables[0].id,
      specification: "自然光线，保留产品完整外观",
      assignee_id: null,
      due_date: "2026-12-10",
    });
    await post(`/projects/${project.id}/tasks/${task.id}/submissions`, {
      version: task.version,
      note: "第一版构图，请核对视觉方向",
      media_ids: [media.id],
    });
    await post(`/projects/${project.id}/tasks`, {
      title: "生活方式影像 · 场景制作",
      deliverable_id: project.deliverables[0].id,
      specification: "补充林间露营场景",
      assignee_id: null,
      due_date: "2026-12-15",
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const size of [
      { width: 1920, height: 1080 },
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(size);
      for (const [leaf, title] of [
        ["overview", "工作台"],
        ["assets", "资料库"],
        ["briefs", "需求简报"],
        ["partners", "合作方"],
        ["projects", "合作项目"],
      ]) {
        await page.goto(`/app/${ws.id}/${leaf}`);
        await expect(
          page.getByRole("heading", { name: title, exact: true }),
        ).toBeVisible();
        if (leaf === "assets") {
          await expect(page.locator(".brand-asset")).toHaveCount(4);
          await expect
            .poll(() =>
              page
                .locator(".brand-asset img")
                .evaluateAll((imgs) =>
                  imgs.every(
                    (img) =>
                      (img as HTMLImageElement).complete &&
                      (img as HTMLImageElement).naturalWidth > 0,
                  ),
                ),
            )
            .toBeTruthy();
        } else if (leaf === "projects") {
          await expect(
            page.getByRole("link", {
              name: `打开项目 ${project.title}`,
              exact: true,
            }),
          ).toBeVisible();
        } else if (leaf === "partners") {
          await expect(
            page.getByText("山野影像工作室", { exact: true }),
          ).toBeVisible();
        } else if (leaf === "briefs") {
          await expect(
            page.getByRole("link", {
              name: `打开简报 ${project.title}`,
              exact: true,
            }),
          ).toBeVisible();
        } else {
          await expect(
            page.getByText("品牌主视觉 · 初版审阅", { exact: true }),
          ).toBeVisible();
          const preview = page.locator(".home-project-photo img").first();
          await expect(preview).toBeVisible();
          await expect
            .poll(() =>
              preview.evaluate(
                (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
              ),
            )
            .toBeTruthy();
          await expect(page.locator(".home-activity li").first()).toBeVisible();
        }
        expect(
          await page.evaluate(
            () =>
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
          ),
        ).toBe(0);
        await page.screenshot({
          path: `artifacts/brand-${leaf}-${size.width}.png`,
          fullPage: true,
        });
      }
      await page
        .getByRole("link", { name: `打开项目 ${project.title}`, exact: true })
        .click();
      await expect(page).toHaveURL(new RegExp(`/projects/${project.id}$`));
      await expect(page.locator(".cat-sheet")).toHaveCount(0);
      await expect(
        page.getByRole("button", {
          name: "打开任务 品牌主视觉 · 初版审阅",
          exact: true,
        }),
      ).toBeVisible();
      await page.screenshot({
        path: `artifacts/brand-project-detail-${size.width}.png`,
      });
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      ).toBe(0);
      await page
        .getByRole("button", {
          name: "打开任务 品牌主视觉 · 初版审阅",
          exact: true,
        })
        .click();
      await expect(
        page.getByRole("heading", { name: "版本 1", exact: true }),
      ).toBeVisible();
      await page
        .getByRole("heading", { name: "版本 1", exact: true })
        .scrollIntoViewIfNeeded();
      const reviewImage = page.getByRole("img", {
        name: "版本 1 图片 1",
        exact: true,
      });
      await reviewImage.scrollIntoViewIfNeeded();
      await expect
        .poll(() =>
          reviewImage.evaluate(
            (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
          ),
        )
        .toBeTruthy();
      await page.screenshot({
        path: `artifacts/brand-review-${size.width}.png`,
      });
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      ).toBe(0);
      await page
        .getByRole("link", { name: "返回合作项目", exact: true })
        .click();
      await expect(page).toHaveURL(new RegExp(`/app/${ws.id}/projects$`));
      if (size.width === 390) {
        await page
          .getByRole("button", { name: "打开导航", exact: true })
          .click();
        await page
          .getByRole("navigation", { name: "主要导航" })
          .getByRole("link", { name: "资料", exact: true })
          .click();
        await expect(page).toHaveURL(new RegExp(`/app/${ws.id}/catalog$`));
        await page
          .getByRole("navigation", { name: "资料页面", exact: true })
          .getByRole("link", { name: "资料库", exact: true })
          .click();
        await expect(
          page.getByRole("heading", { name: "资料库", exact: true }),
        ).toBeVisible();
        await expect(
          page.getByRole("button", { name: "打开导航", exact: true }),
        ).toHaveAttribute("aria-expanded", "false");
      }
    }
    expect(
      (await context.request.get(`${base}/overview?as_of=2026-12-01`)).ok(),
    ).toBeTruthy();
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test("brief deep links, history and stale edit recovery preserve the latest saved version", async ({
  browser,
}) => {
  const { context, ws, brand } = await setupBrand(browser);
  try {
    const base = `/api/v1/workspaces/${ws.id}/brand`;
    const response = await context.request.post(`${base}/briefs`, {
      headers,
      data: {
        brand_id: brand.id,
        title: "版本核对简报",
        objective: "展示产品外观",
        audience: "",
        requirements: "白天露营图",
        channel: "website",
        content_type: "image",
        quantity: 1,
        due_date: "2026-12-20",
        budget_minor: 0,
      },
    });
    expect(response.status()).toBe(201);
    const brief = await response.json();
    const a = await context.newPage();
    const b = await context.newPage();
    await a.goto(`/app/${ws.id}/briefs`);
    await a
      .getByRole("link", { name: "打开简报 版本核对简报", exact: true })
      .click();
    await expect(
      a.getByRole("heading", { name: brief.title, exact: true }),
    ).toBeVisible();
    await expect(a).toHaveURL(new RegExp(`/briefs/${brief.id}$`));
    await a.goBack();
    await expect(
      a.getByRole("heading", { name: "需求简报", exact: true }),
    ).toBeVisible();
    await a.goForward();
    await expect(
      a.getByRole("heading", { name: brief.title, exact: true }),
    ).toBeVisible();
    await b.goto(`/app/${ws.id}/briefs?id=${brief.id}`);
    for (const p of [a, b])
      await p.getByRole("button", { name: "编辑简报", exact: true }).click();
    await a
      .getByLabel("内容目标", { exact: true })
      .fill("A页面已确认的最新目标");
    await a.getByRole("button", { name: "保存简报", exact: true }).click();
    await expect(
      a.getByText("A页面已确认的最新目标", { exact: true }),
    ).toBeVisible();
    await b.getByLabel("内容目标", { exact: true }).fill("旧页面的覆盖内容");
    await b.getByRole("button", { name: "保存简报", exact: true }).click();
    await expect(b.getByRole("dialog").last().getByRole("alert")).toContainText(
      "其他成员已修改",
    );
    await b
      .getByRole("button", { name: "关闭并核对最新资料", exact: true })
      .click();
    await expect(
      b.getByText("A页面已确认的最新目标", { exact: true }),
    ).toBeVisible();
    await b.getByRole("button", { name: "编辑简报", exact: true }).click();
    await expect(b.getByLabel("内容目标", { exact: true })).toHaveValue(
      "A页面已确认的最新目标",
    );
    await b.keyboard.press("Escape");
    const current = await (
      await context.request.get(`${base}/briefs/${brief.id}`)
    ).json();
    expect(current.objective).toBe("A页面已确认的最新目标");
  } finally {
    await context.close();
  }
});

test("a delayed favorite response cannot reopen a dismissed asset preview", async ({
  browser,
}) => {
  const { context, ws, brand } = await setupBrand(browser);
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  try {
    const media = await upload(context, ws.id, brand.id);
    const page = await context.newPage();
    await page.goto(`/app/${ws.id}/assets`);
    let started = () => {};
    const pending = new Promise<void>((resolve) => {
      started = resolve;
    });
    await page.route(`**/brand/assets/${media.id}/favorite`, async (route) => {
      const response = await route.fetch();
      started();
      await gate;
      await route.fulfill({ response });
    });
    await page
      .getByRole("button", { name: "预览资料 camp-reference.jpg", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "收藏", exact: true })
      .click();
    await pending;
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    release();
    await expect(
      page.getByRole("button", {
        name: "取消收藏 camp-reference.jpg",
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  } finally {
    release();
    await context.close();
  }
});

test("project task selection, close and browser history use the same deep link", async ({
  browser,
}) => {
  const { context, ws, brand } = await setupBrand(browser);
  try {
    const { project, post } = await createProject(context, ws.id, brand.id);
    const a = await post(`/projects/${project.id}/tasks`, {
      title: "第一项任务",
      deliverable_id: project.deliverables[0].id,
      specification: "",
      assignee_id: null,
      due_date: project.due_date,
    });
    const b = await post(`/projects/${project.id}/tasks`, {
      title: "第二项任务",
      deliverable_id: project.deliverables[0].id,
      specification: "",
      assignee_id: null,
      due_date: project.due_date,
    });
    const page = await context.newPage();
    await page.goto(`/app/${ws.id}/projects?id=${project.id}&task=${a.id}`);
    await expect(page.locator("#bw-task-title")).toHaveText("第一项任务");
    await page
      .getByRole("button", { name: "打开任务 第二项任务", exact: true })
      .click();
    await expect
      .poll(() => new URL(page.url()).searchParams.get("task"))
      .toBe(b.id);
    await page.reload();
    await expect(page.locator("#bw-task-title")).toHaveText("第二项任务");
    await page
      .getByRole("button", { name: "关闭任务详情", exact: true })
      .click();
    await expect
      .poll(() => new URL(page.url()).searchParams.get("task"))
      .toBe(null);
    await page.goBack();
    await expect(page.locator("#bw-task-title")).toHaveText("第二项任务");
    await page.getByRole("link", { name: "返回合作项目", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/app/${ws.id}/projects$`));
    expect(new URL(page.url()).searchParams.get("id")).toBe(null);
    expect(new URL(page.url()).searchParams.get("task")).toBe(null);
    await page.goBack();
    await expect(page.locator("#bw-task-title")).toHaveText("第二项任务");
  } finally {
    await context.close();
  }
});
