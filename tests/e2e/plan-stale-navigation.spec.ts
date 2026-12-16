import { test, expect } from "@playwright/test";

const origin = process.env.WEB_BASE_URL ?? "http://127.0.0.1:3000";
const headers = { Origin: origin };

for (const destination of ["another workspace", "a reopened plan"] as const) {
  test(`a late successful plan-to-brief response cannot leave ${destination}`, async ({
    context,
    page,
  }) => {
    async function post(path: string, data: unknown) {
      const response = await context.request.post(`/api/v1${path}`, {
        headers,
        data,
      });
      expect(response.ok()).toBeTruthy();
      return response.json();
    }

    await post("/auth/register", {
      email: `plan-stale-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`,
      name: "计划迟到响应验收",
      password: "Local-test-pass-284!",
    });
    const workspace = await post("/workspaces", {
      name: "原计划工作区",
      kind: "client",
      description: "",
    });
    const other = await post("/workspaces", {
      name: "切换目标工作区",
      kind: "client",
      description: "",
    });
    const workspaceBase = `/workspaces/${workspace.id}`;
    const brand = await post(`${workspaceBase}/catalog/brands`, {
      name: "迟到响应品牌",
      description: "",
      guidelines: "",
    });
    const plans = `${workspaceBase}/content-plans`;
    const plan = await post(plans, {
      brand_id: brand.id,
      name: "迟到响应计划",
      description: "",
      start_date: "2026-11-01",
      end_date: "2026-11-30",
    });
    const item = await post(`${plans}/${plan.id}/items`, {
      title: "迟到响应内容项",
      channel: "website",
      content_type: "image",
      quantity: 1,
      specification: "保留服务端已保存的简报",
      purpose: "",
      due_date: "2026-11-20",
      reference_media_ids: [],
    });
    const latest = await (
      await context.request.get(`/api/v1${plans}/${plan.id}`)
    ).json();
    expect(
      (
        await context.request.patch(`/api/v1${plans}/${plan.id}`, {
          headers,
          data: { version: latest.version, status: "active" },
        })
      ).ok(),
    ).toBeTruthy();

    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (/unmounted|state update/i.test(message.text())) errors.push(message.text());
    });
    await page.goto(`/app/${workspace.id}/plans`);
    const openPlan = page.getByRole("button", {
      name: `打开计划 ${plan.name}`,
      exact: true,
    });
    await openPlan.click();
    const sheet = page.getByRole("dialog", { name: plan.name, exact: true });
    const createBrief = sheet.getByRole("button", {
      name: `创建需求简报 ${item.title}`,
      exact: true,
    });
    const endpoint = `/api/v1${workspaceBase}/brand/briefs/from-plan-item`;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let fetched!: (result: { status: number; id: string }) => void;
    let fetchFailed!: (reason: unknown) => void;
    const committed = new Promise<{ status: number; id: string }>(
      (resolve, reject) => {
        fetched = resolve;
        fetchFailed = reject;
      },
    );
    let requests = 0;
    await page.route(`**${endpoint}`, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      requests += 1;
      try {
        // The real transaction completes before only its browser response is gated.
        const response = await route.fetch();
        const brief = await response.json();
        fetched({ status: response.status(), id: brief.id });
        await gate;
        await route.fulfill({ response });
      } catch (error) {
        fetchFailed(error);
        throw error;
      }
    });

    async function savedBriefs() {
      const response = await context.request.get(
        `/api/v1${workspaceBase}/brand/briefs`,
      );
      expect(response.ok()).toBeTruthy();
      return (await response.json()).items;
    }

    try {
      await createBrief.click();
      const confirmation = page.getByRole("dialog", {name:"创建需求简报？",exact:true});
      await confirmation.getByRole("button", {name:"确认创建并打开",exact:true}).click();
      const brief = await committed;
      expect(brief.status).toBeGreaterThanOrEqual(200);
      expect(brief.status).toBeLessThan(300);
      expect(brief.id).toBeTruthy();
      expect(
        (await savedBriefs()).map((saved: { id: string }) => saved.id),
      ).toEqual([brief.id]);
      await expect(confirmation.getByRole("button", {name:"处理中…",exact:true})).toBeDisabled();
      await expect(
        page.locator('.cat-sheet').getByRole("button", { name: "关闭计划详情", exact: true, includeHidden:true }),
      ).toBeDisabled();
      await page.keyboard.press("Escape");
      await expect(confirmation).toBeVisible();

      await page.goBack();
      await expect(sheet).toHaveCount(0);
      await expect(page).toHaveURL(`${origin}/app/${workspace.id}/plans`);
      if (destination === "another workspace") {
        await page.getByTestId("workspace-switch").selectOption(other.id);
        await expect(page).toHaveURL(new RegExp(`/app/${other.id}/plans$`));
        await expect(
          page.getByRole("heading", { name: "内容计划", exact: true }),
        ).toBeVisible();
      } else {
        await openPlan.click();
        await expect(sheet).toBeVisible();
        await expect(sheet.getByRole('link',{name:'查看关联简报',exact:true})).toHaveAttribute('href',`/app/${workspace.id}/briefs/${brief.id}`);
      }
      const destinationUrl = page.url();
      const delivered = page.waitForResponse(
        (response) =>
          response.url().endsWith(endpoint) && response.request().method() === "POST",
      );
      release();
      expect(await (await delivered).finished()).toBeNull();
      // Observe the absence of a late router transition after response delivery.
      const navigated = await page
        .waitForURL((url) => url.href !== destinationUrl, { timeout: 1500 })
        .then(
          () => true,
          (error) => {
            if (error.name !== "TimeoutError") throw error;
            return false;
          },
        );
      expect(
        navigated,
        "the old response must not navigate away from the current context",
      ).toBe(false);
      await expect(page).toHaveURL(destinationUrl);
      await expect(page.locator('.feedback.error[role="alert"]')).toHaveCount(0);
      expect(errors).toEqual([]);
      expect(requests).toBe(1);
      expect(
        (await savedBriefs()).map((saved: { id: string }) => saved.id),
      ).toEqual([brief.id]);
      if (destination === "a reopened plan") await expect(sheet.getByRole('link',{name:'查看关联简报',exact:true})).toHaveAttribute('href',`/app/${workspace.id}/briefs/${brief.id}`);
    } finally {
      release();
      await page.unrouteAll({ behavior: "wait" });
    }
  });
}
