import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { platformFixture } from './helpers/platform-api';
import { headers } from './helpers/roles';

// P0-X01 cross-chain permission invalidation (first batch).
// Each test uses its own isolated platformFixture (real PostgreSQL schema + isolated API + browser)
// and pattern from tests/e2e/u02-role-permissions.spec.ts:
// old real page -> member removed/demoted -> stale confirmation/refresh rejected by the real server
// -> old read/write revoked -> reload/re-login landing. No route mocks and no production writes.

type Fixture = Awaited<ReturnType<typeof platformFixture>>;
type Role = 'admin' | 'member' | 'viewer';
type Kind = 'client' | 'creator';
type Account = { email: string; context: BrowserContext; user: { id: string } };
type Workspace = { id: string };

async function createWorkspace(f: Fixture, owner: Account, name: string, kind: Kind): Promise<Workspace> {
  return f.json(owner.context, '/workspaces', 'POST', { name, kind });
}

async function invite(f: Fixture, owner: Account, workspace: Workspace, account: Account, role: Role) {
  const issued = await f.json(owner.context, `/workspaces/${workspace.id}/invitations`, 'POST', { email: account.email, role });
  await f.json(account.context, '/invitations/accept', 'POST', { token: issued.token });
}

async function membershipId(f: Fixture, owner: Account, workspaceId: string, userId: string) {
  const members = await f.json(owner.context, `/workspaces/${workspaceId}/members`);
  const row = members.items.find((item: { id: string; user_id: string }) => item.user_id === userId);
  expect(row, `membership for ${userId} in ${workspaceId}`).toBeTruthy();
  return row.id as string;
}

async function removeMember(f: Fixture, owner: Account, workspaceId: string, userId: string) {
  const id = await membershipId(f, owner, workspaceId, userId);
  const result = await f.json(owner.context, `/workspaces/${workspaceId}/members/${id}`, 'DELETE');
  expect(result.ok).toBe(true);
}

async function setMemberRole(f: Fixture, owner: Account, workspaceId: string, userId: string, role: Role) {
  const id = await membershipId(f, owner, workspaceId, userId);
  const result = await f.json(owner.context, `/workspaces/${workspaceId}/members/${id}`, 'PATCH', { role });
  expect(result.role).toBe(role);
  return result;
}

async function expectApiError(
  f: Fixture, context: BrowserContext, method: string, path: string, data: unknown, status: number, code?: string,
) {
  const response = await context.request.fetch(f.apiBase + `/api/v1${path}`, { method, headers, data });
  expect(response.status(), `${method} ${path}`).toBe(status);
  if (code) expect((await response.json()).error.code).toBe(code);
}

async function logout(page: Page) {
  await page.getByRole('button', { name: '退出登录', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
}

async function signIn(page: Page, f: Fixture, account: Account) {
  await page.getByLabel('邮箱', { exact: true }).fill(account.email);
  await page.getByLabel(/^密码/).fill(f.password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
}

async function expectEmptyWorkspaceChooser(page: Page) {
  await expect(page).toHaveURL(/\/workspaces$/);
  await expect(page.getByText('暂无工作区', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '新建工作区', exact: true })).toBeVisible();
}

async function expectPageAlert(page: Page, text: string) {
  await expect(page.getByRole('alert').filter({ hasText: text }).first()).toBeVisible();
}

async function expectViewerHome(page: Page, f: Fixture, account: Account, workspaceId: string, homeLabel: string) {
  await logout(page);
  await signIn(page, f, account);
  await expect(page).toHaveURL(new RegExp(`/app/${workspaceId}/overview$`));
  await expect(page.locator('.workspace-identity')).toContainText('只读成员');
  await expect(page.getByRole('navigation', { name: '主要导航', exact: true }).getByRole('link', { name: homeLabel, exact: true })).toBeVisible();
}

async function readyBrief(f: Fixture, actor: Account, base: string, briefId: string) {
  const brief = await f.json(actor.context, `${base}/brand/briefs/${briefId}`);
  return f.json(actor.context, `${base}/brand/briefs/${briefId}`, 'PATCH', { version: brief.version, status: 'ready' });
}

// Shared U01/U03/U04/U05/U06 setup: brand owner + creator owner build an accepted cooperation and confirmed project.
async function createProject(
  f: Fixture, brandOwner: Account, creatorOwner: Account, bw: Workspace, cw: Workspace, label: string,
  options: { contentType: 'image' | 'detail_page'; quantity: number; product?: boolean; catalogImage?: boolean },
) {
  const bp = `/workspaces/${bw.id}`;
  const cp = `/workspaces/${cw.id}`;
  const brandRow = await f.json(brandOwner.context, `${bp}/catalog/brands`, 'POST', { name: `${label} brand` });
  let product: { id: string } | null = null;
  let image: { id: string } | null = null;
  if (options.product) {
    product = await f.json(brandOwner.context, `${bp}/catalog/products`, 'POST', {
      brand_id: brandRow.id, name: `${label} product`, description: `${label} synthetic product`,
    });
  }
  if (options.catalogImage) {
    const uploaded = await brandOwner.context.request.post(f.apiBase + `/api/v1${bp}/catalog/media`, {
      headers,
      multipart: {
        brand_id: brandRow.id, product_id: product!.id,
        file: { name: `${label}-reference.jpg`, mimeType: 'image/jpeg', buffer: await readFile('apps/web/public/design-lab/mountain.jpg') },
      },
    });
    expect(uploaded.status()).toBe(201);
    image = await uploaded.json();
  }
  const partner = await f.json(brandOwner.context, `${bp}/brand/partners`, 'POST', {
    name: `${label} studio`, kind: 'team', specialty: '', contact: '', notes: '',
  });
  let brief = await f.json(brandOwner.context, `${bp}/brand/briefs`, 'POST', {
    brand_id: brandRow.id,
    ...(product ? { product_id: product.id } : {}),
    ...(image ? { reference_media_ids: [image.id] } : {}),
    title: `${label} brief`, objective: `${label} objective`, requirements: `${label} shared source requirements`,
    audience: '', channel: 'website', content_type: options.contentType, quantity: options.quantity,
    due_date: '2028-01-20', budget_minor: 20000,
  });
  brief = await f.json(brandOwner.context, `${bp}/brand/briefs/${brief.id}`, 'PATCH', { version: brief.version, status: 'ready' });
  let cooperation = await f.json(brandOwner.context, `${bp}/cooperations`, 'POST', {
    brief_id: brief.id, partner_id: partner.id, creator_workspace_id: cw.id, brief_version: brief.version,
    share_product_facts: false, shared_media_ids: image ? [image.id] : [],
  });
  const creatorCoopPath = `${cp}/cooperations/${cooperation.id}`;
  cooperation = await f.json(creatorOwner.context, creatorCoopPath + '/respond', 'POST', {
    version: cooperation.version, decision: 'accepted',
  });
  cooperation = await f.json(creatorOwner.context, creatorCoopPath + '/quotes', 'POST', {
    version: cooperation.version, quantity: options.quantity, amount_minor: 15000, due_date: '2028-01-19',
    scope: `${label} scope`, revision_limit: 2, notes: '',
  });
  cooperation = await f.json(creatorOwner.context, creatorCoopPath + `/quotes/${cooperation.quotes[0].id}/submit`, 'POST', {
    version: cooperation.version,
  });
  const quote = cooperation.quotes[0];
  cooperation = await f.json(brandOwner.context, `${bp}/cooperations/${cooperation.id}/quotes/${quote.id}/confirm`, 'POST', {
    version: cooperation.version, brief_version: brief.version, quote_version: quote.version,
  });
  const projectId = cooperation.project_id as string;
  return {
    bp, cp, brandRow, product, image, brandProjectPath: `${bp}/brand/projects/${projectId}`,
    creatorProjectPath: `${cp}/production/projects/${projectId}`, projectId, creatorCoopPath,
    brandCoopPath: `${bp}/cooperations/${cooperation.id}`, cooperationId: cooperation.id as string,
  };
}

test('P0-X01 U01: removed brand admin stale demand unpublish and plans page are denied, old writes 404 and re-login returns to the workspace chooser', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('X01-U01 brand owner');
    const brandAdmin = await f.account('X01-U01 brand admin');
    const bw = await createWorkspace(f, brandOwner, 'X01-U01 brand workspace', 'client');
    const bp = `/workspaces/${bw.id}`;
    await invite(f, brandOwner, bw, brandAdmin, 'admin');

    // U01 business source: a ready brief, a published public demand and a content plan.
    const brandRow = await f.json(brandOwner.context, `${bp}/catalog/brands`, 'POST', { name: 'X01-U01 brand' });
    let brief = await f.json(brandOwner.context, `${bp}/brand/briefs`, 'POST', {
      brand_id: brandRow.id, title: 'X01-U01 demand brief', objective: 'X01-U01 public demand', requirements: 'X01-U01 requirements',
      audience: '', channel: 'website', content_type: 'image', quantity: 1, due_date: '2028-04-20', budget_minor: 10000,
    });
    brief = await f.json(brandOwner.context, `${bp}/brand/briefs/${brief.id}`, 'PATCH', { version: brief.version, status: 'ready' });
    let demand = await f.json(brandOwner.context, `${bp}/marketplace/listings`, 'POST', {
      kind: 'demand', brief_id: brief.id, payload: {
        title: 'X01-U01 public demand', description: 'X01-U01 public demand summary', content_type: 'image', quantity: 1,
        amount_minor: 10000, delivery_days: 7, revision_limit: 1, due_date: '2028-04-20', options: [], media_ids: [],
      },
    });
    demand = await f.json(brandOwner.context, `${bp}/marketplace/listings/${demand.id}/publish`, 'POST', {
      version: demand.version, rights_confirmed: true,
    });
    expect(demand.status).toBe('published');
    const plan = await f.json(brandOwner.context, `${bp}/content-plans`, 'POST', {
      brand_id: brandRow.id, name: 'X01-U01 plan', start_date: '2028-01-01', end_date: '2028-01-31',
    });

    // Brand admin opens the real U01 marketplace and plans pages before losing the membership.
    const marketPage = await brandAdmin.context.newPage();
    await marketPage.goto(`/app/${bw.id}/marketplace?tab=demands`);
    await expect(marketPage.getByRole('heading', { name: 'X01-U01 public demand', exact: true })).toBeVisible();
    await expect(marketPage.getByRole('button', { name: '下架需求 X01-U01 public demand', exact: true })).toBeVisible();
    const plansPage = await brandAdmin.context.newPage();
    await plansPage.goto(`/app/${bw.id}/plans`);
    await expect(plansPage.getByRole('button', { name: '打开计划 X01-U01 plan', exact: true })).toBeVisible();

    await removeMember(f, brandOwner, bw.id, brandAdmin.user.id);

    // Stale page: confirming the unpublish goes to the real server and is rejected with workspace_not_found.
    await marketPage.getByRole('button', { name: '下架需求 X01-U01 public demand', exact: true }).click();
    const staleDialog = marketPage.getByRole('alertdialog');
    await expect(staleDialog).toContainText('下架公开需求');
    const unpublishReply = marketPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/marketplace/listings/${demand.id}/unpublish`));
    await staleDialog.getByRole('button', { name: '确认下架需求', exact: true }).click();
    const unpublishResponse = await unpublishReply;
    expect(unpublishResponse.status()).toBe(404);
    expect((await unpublishResponse.json()).error.code).toBe('workspace_not_found');
    await expect(staleDialog.getByRole('alert')).toContainText('工作区不存在，或你已没有访问权限。');
    await expect(staleDialog).toBeVisible();
    await staleDialog.getByRole('button', { name: '取消', exact: true }).click();
    await expect(staleDialog).toHaveCount(0);
    await expectPageAlert(marketPage, '工作区不存在，或你已没有访问权限。');

    // The rejected stale write did not mutate the demand.
    expect((await f.json(brandOwner.context, `${bp}/marketplace/listings/${demand.id}`)).status).toBe('published');

    // Old U01 reads and writes are revoked for the removed brand admin.
    await expectApiError(f, brandAdmin.context, 'GET', `${bp}/marketplace/listings?kind=demand`, undefined, 404, 'workspace_not_found');
    await expectApiError(f, brandAdmin.context, 'GET', `${bp}/marketplace/listings/${demand.id}`, undefined, 404, 'workspace_not_found');
    await expectApiError(f, brandAdmin.context, 'GET', `${bp}/brand/briefs/${brief.id}`, undefined, 404, 'workspace_not_found');
    await expectApiError(f, brandAdmin.context, 'POST', `${bp}/marketplace/listings/${demand.id}/unpublish`, { version: demand.version }, 404, 'workspace_not_found');
    await expectApiError(f, brandAdmin.context, 'POST', `${bp}/marketplace/listings`, {
      kind: 'demand', brief_id: brief.id, payload: {
        title: 'X01-U01 stale demand', description: 'X01-U01 stale', content_type: 'image', quantity: 1,
        amount_minor: 10000, delivery_days: 7, revision_limit: 1, due_date: '2028-04-20', options: [], media_ids: [],
      },
    }, 404, 'workspace_not_found');
    await expectApiError(f, brandAdmin.context, 'GET', `${bp}/content-plans?limit=24&offset=0`, undefined, 404, 'workspace_not_found');
    await expectApiError(f, brandAdmin.context, 'GET', bp, undefined, 404, 'workspace_not_found');
    expect((await f.json(brandAdmin.context, '/workspaces')).items.some((row: { id: string }) => row.id === bw.id)).toBe(false);

    // Both old U01 pages reload through the shell and land on the access fallback.
    await marketPage.reload();
    await expectPageAlert(marketPage, '工作区不存在，或你已没有访问权限。');
    await expect(marketPage.getByRole('link', { name: '返回工作区列表', exact: true })).toBeVisible();
    await expect(marketPage.getByRole('heading', { name: 'X01-U01 public demand', exact: true })).toHaveCount(0);
    await plansPage.reload();
    await expectPageAlert(plansPage, '工作区不存在，或你已没有访问权限。');
    await expect(plansPage.getByRole('button', { name: '打开计划 X01-U01 plan', exact: true })).toHaveCount(0);

    await logout(marketPage);
    await signIn(marketPage, f, brandAdmin);
    await expectEmptyWorkspaceChooser(marketPage);
    await marketPage.close();
    await plansPage.close();

    // Owner still sees the untouched demand and plan.
    expect((await f.json(brandOwner.context, `${bp}/marketplace/listings/${demand.id}`)).status).toBe('published');
    expect((await f.json(brandOwner.context, `${bp}/content-plans?limit=24&offset=0`)).items.some((row: { id: string }) => row.id === plan.id)).toBe(true);
  } finally {
    await f.close();
  }
});

test('P0-X01 U03: demoted creator admin stale creative submit gets a real 403, page turns read-only on refresh, old writes 403 and re-login lands on the viewer home', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('X01-U03 brand owner');
    const creatorOwner = await f.account('X01-U03 creator owner');
    const creatorAdmin = await f.account('X01-U03 creator admin');
    const bw = await createWorkspace(f, brandOwner, 'X01-U03 brand workspace', 'client');
    const cw = await createWorkspace(f, creatorOwner, 'X01-U03 creator workspace', 'creator');
    const bp = `/workspaces/${bw.id}`;
    const cp = `/workspaces/${cw.id}`;
    await invite(f, creatorOwner, cw, creatorAdmin, 'admin');

    const project = await createProject(f, brandOwner, creatorOwner, bw, cw, 'X01-U03', {
      contentType: 'image', quantity: 2, product: true, catalogImage: true,
    });
    const creativePath = `${project.creatorProjectPath}/creative`;

    // A saved creative draft is ready to submit before the demotion.
    const sectionId = crypto.randomUUID();
    const shotId = crypto.randomUUID();
    const content = {
      title: 'X01-U03 creative plan', concept: 'X01-U03 manual storyboard for the real product',
      sections: [{ id: sectionId, title: 'Opening', copy: 'Show the product in context', voiceover: 'X01-U03 voiceover' }],
      shots: [{ id: shotId, title: 'Hero shot', visual: 'Keep the real product appearance', voiceover: '', duration_seconds: 5, section_id: sectionId, media_ids: [project.image!.id] }],
    };
    let creative = await f.json(creatorAdmin.context, creativePath);
    creative = await f.json(creatorAdmin.context, creativePath + '/draft', 'POST', {
      version: creative.version, project_version: creative.project_version, source_version: creative.source_version, content,
    });
    expect(creative.draft.title).toBe('X01-U03 creative plan');

    const creativePage = await creatorAdmin.context.newPage();
    await creativePage.goto(`/app/${cw.id}/projects/${project.projectId}/creative`);
    await expect(creativePage.getByRole('heading', { name: '策划与分镜', exact: true })).toBeVisible();
    await expect(creativePage.getByRole('button', { name: '提交品牌审核', exact: true })).toBeEnabled();

    await setMemberRole(f, creatorOwner, cw.id, creatorAdmin.user.id, 'viewer');
    expect((await f.json(creatorAdmin.context, cp)).role).toBe('viewer');

    // Stale confirmation on the open page: the real server rejects the submit with 403 forbidden.
    await creativePage.getByRole('button', { name: '提交品牌审核', exact: true }).click();
    const staleDialog = creativePage.getByRole('alertdialog');
    await expect(staleDialog).toContainText('将正式提交已保存的');
    const submitReply = creativePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/creative/submit'));
    await staleDialog.getByRole('button', { name: '确认提交', exact: true }).click();
    const submitResponse = await submitReply;
    expect(submitResponse.status()).toBe(403);
    expect((await submitResponse.json()).error.code).toBe('forbidden');
    // The page refreshes authority and drops the stale submit/draft controls without a reload.
    await expect(staleDialog).toHaveCount(0);
    await expect(creativePage.getByRole('button', { name: '提交品牌审核', exact: true })).toHaveCount(0);
    await expect(creativePage.getByRole('button', { name: '保存草稿', exact: true })).toHaveCount(0);
    await expect(creativePage.getByRole('button', { name: '预览草稿', exact: true })).toBeVisible();

    // The old write did not create a submitted revision; the draft remains private.
    let ownerCreative = await f.json(creatorOwner.context, creativePath);
    expect(ownerCreative.revisions).toHaveLength(0);
    expect(ownerCreative.draft.title).toBe('X01-U03 creative plan');
    ownerCreative = await f.json(creatorAdmin.context, creativePath);
    expect(ownerCreative.can_edit).toBe(false);
    expect(ownerCreative.can_submit).toBe(false);

    // Reload resolves the new viewer role: read-only draft plus a working read refresh.
    await creativePage.reload();
    await expect(creativePage.locator('.workspace-identity')).toContainText('只读成员');
    await expect(creativePage.getByRole('heading', { name: '策划与分镜', exact: true })).toBeVisible();
    await expect(creativePage.getByRole('button', { name: '提交品牌审核', exact: true })).toHaveCount(0);
    await expect(creativePage.getByRole('button', { name: '保存草稿', exact: true })).toHaveCount(0);
    const refreshReply = creativePage.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith('/creative'));
    await creativePage.getByRole('button', { name: '刷新策划', exact: true }).click();
    expect((await refreshReply).status()).toBe(200);
    await expect(creativePage.getByRole('button', { name: '提交品牌审核', exact: true })).toHaveCount(0);
    await expect(creativePage.getByRole('button', { name: '预览草稿', exact: true })).toBeVisible();

    // Reads stay available for the viewer; every creative write now returns 403.
    const viewerWorkspace = await f.json(creatorAdmin.context, creativePath);
    await expectApiError(f, creatorAdmin.context, 'POST', creativePath + '/draft', {
      version: viewerWorkspace.version, project_version: viewerWorkspace.project_version, source_version: viewerWorkspace.source_version, content,
    }, 403, 'forbidden');
    await expectApiError(f, creatorAdmin.context, 'POST', creativePath + '/submit', {
      version: viewerWorkspace.version, project_version: viewerWorkspace.project_version, source_version: viewerWorkspace.source_version, request_id: crypto.randomUUID(),
    }, 403, 'forbidden');
    await expectApiError(f, creatorAdmin.context, 'POST', creativePath + '/links', {
      version: viewerWorkspace.version, project_version: viewerWorkspace.project_version, revision_id: crypto.randomUUID(), item_id: shotId, task_id: crypto.randomUUID(),
    }, 403, 'forbidden');
    expect((await f.json(creatorAdmin.context, creativePath)).revisions).toHaveLength(0);

    await expectViewerHome(creativePage, f, creatorAdmin, cw.id, '工作台');
    await creativePage.goto(`/app/${cw.id}/members`);
    const management = creativePage.getByRole('navigation', { name: '工作区管理页面', exact: true });
    await expect(management.getByRole('link', { name: '预算与收支', exact: true })).toHaveCount(0);
    await expect(management.getByRole('link', { name: '经营统计', exact: true })).toHaveCount(0);
    await expect(management.getByRole('link', { name: '操作记录', exact: true })).toHaveCount(0);
    await creativePage.close();
  } finally {
    await f.close();
  }
});

test('P0-X01 U04: removed brand member stale feedback write gets a real 404, panel and page clear private data, old writes 404 and re-login returns to the workspace chooser', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('X01-U04 brand owner');
    const creatorOwner = await f.account('X01-U04 creator owner');
    const brandMember = await f.account('X01-U04 brand member');
    const bw = await createWorkspace(f, brandOwner, 'X01-U04 brand workspace', 'client');
    const cw = await createWorkspace(f, creatorOwner, 'X01-U04 creator workspace', 'creator');
    const bp = `/workspaces/${bw.id}`;
    await invite(f, brandOwner, bw, brandMember, 'member');

    const project = await createProject(f, brandOwner, creatorOwner, bw, cw, 'X01-U04', {
      contentType: 'detail_page', quantity: 1, product: true, catalogImage: true,
    });
    const projectState = await f.json(creatorOwner.context, project.creatorProjectPath);
    const task = await f.json(creatorOwner.context, project.creatorProjectPath + '/tasks', 'POST', {
      project_version: projectState.version, title: 'X01-U04 detail page task', specification: 'Use X01-U04 shared sources',
      assignee_id: creatorOwner.user.id, due_date: '2028-01-18', deliverable_id: projectState.deliverables[0].id,
    });
    const pagePath = `${project.creatorProjectPath}/tasks/${task.id}/page`;
    const pageCommand = (state: any) => ({
      version: state.version, task_version: state.task_version, project_version: state.project_version, source_version: state.source_version,
    });
    const pageContent = {
      title: 'X01-U04 detail page', blocks: [
        { id: crypto.randomUUID(), type: 'heading', text: 'X01-U04 heading', level: 2 },
        { id: crypto.randomUUID(), type: 'text', text: 'X01-U04 original text' },
        { id: crypto.randomUUID(), type: 'image', kind: 'shared', media_id: project.image!.id, alt: 'X01-U04 shared source', caption: 'X01-U04 caption' },
        { id: crypto.randomUUID(), type: 'parameters', rows: [{ key: '材质', value: 'X01-U04 source only', unit: '' }] },
      ],
    };
    let pageState = await f.json(creatorOwner.context, pagePath);
    pageState = await f.json(creatorOwner.context, pagePath + '/draft', 'POST', {
      ...pageCommand(pageState), content: pageContent,
    });
    pageState = await f.json(creatorOwner.context, pagePath);
    let versioned = await f.json(creatorOwner.context, pagePath + '/versions', 'POST', {
      ...pageCommand(pageState), request_id: crypto.randomUUID(),
    });
    const versionId = versioned.versions[0].id as string;
    pageState = await f.json(creatorOwner.context, pagePath);
    await f.json(creatorOwner.context, `${pagePath}/versions/${versionId}/submit`, 'POST', {
      ...pageCommand(pageState), request_id: crypto.randomUUID(), note: 'X01-U04 formal page',
    });
    const submittedProject = await f.json(creatorOwner.context, project.creatorProjectPath);
    const submittedTask = submittedProject.tasks.find((row: { id: string }) => row.id === task.id);
    const brandTaskId = submittedTask.brand_task_id as string;
    const submissionId = submittedTask.submissions[submittedTask.submissions.length - 1].id as string;
    const brandFeedbackPath = `${project.brandProjectPath}/tasks/${brandTaskId}/submissions/${submissionId}/feedback`;

    // One existing feedback item; the stale write must not add a second one.
    const feedbackBefore = await f.json(brandOwner.context, brandFeedbackPath);
    await f.json(brandOwner.context, brandFeedbackPath, 'POST', {
      task_version: feedbackBefore.task_version, project_version: feedbackBefore.project_version, request_id: crypto.randomUUID(),
      target: { kind: 'block', block_id: feedbackBefore.blocks[0].id }, comment: 'X01-U04 existing feedback',
    });

    const feedbackPage = await brandMember.context.newPage();
    await feedbackPage.goto(`/app/${bw.id}/projects/${project.projectId}?task=${brandTaskId}`);
    await feedbackPage.getByRole('button', { name: '批注与处理', exact: true }).click();
    const feedbackPanel = feedbackPage.getByRole('region', { name: '交付版本批注', exact: true });
    await expect(feedbackPanel.getByText('X01-U04 existing feedback', { exact: true })).toBeVisible();
    await feedbackPanel.getByLabel('批注目标', { exact: true }).selectOption('block');
    await feedbackPanel.getByLabel('批注区块', { exact: true }).selectOption(feedbackBefore.blocks[0].id);
    await feedbackPanel.getByLabel('批注意见', { exact: true }).fill('X01-U04 stale member feedback');
    await expect(feedbackPanel.getByRole('button', { name: '添加批注', exact: true })).toBeEnabled();

    await removeMember(f, brandOwner, bw.id, brandMember.user.id);

    // Stale confirmation: the real POST returns 404 workspace_not_found and the panel refreshes into the failure state.
    await feedbackPanel.getByRole('button', { name: '添加批注', exact: true }).click();
    const staleDialog = feedbackPage.getByRole('alertdialog');
    await expect(staleDialog).toContainText('X01-U04 stale member feedback');
    const feedbackReply = feedbackPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/feedback'));
    await staleDialog.getByRole('button', { name: '确认添加批注', exact: true }).click();
    const feedbackResponse = await feedbackReply;
    expect(feedbackResponse.status()).toBe(404);
    // Feedback deliberately hides workspace/membership existence behind feedback_not_found.
    expect((await feedbackResponse.json()).error.code).toBe('feedback_not_found');
    await expect(staleDialog.getByRole('alert')).toContainText('内容不存在或已无法访问。');
    await expect(staleDialog).toBeVisible();
    await staleDialog.getByRole('button', { name: '取消', exact: true }).click();
    await expect(staleDialog).toHaveCount(0);
    await expectPageAlert(feedbackPage, '内容不存在或已无法访问。');
    await expect(feedbackPanel.getByText('X01-U04 existing feedback', { exact: true })).toHaveCount(0);
    await expect(feedbackPanel.getByLabel('批注意见', { exact: true })).toHaveCount(0);

    // The stale write did not land; the existing feedback item is untouched.
    const feedbackAfter = await f.json(brandOwner.context, brandFeedbackPath);
    expect(feedbackAfter.items).toHaveLength(1);
    expect(feedbackAfter.items[0].comment).toBe('X01-U04 existing feedback');

    // Old U04 reads and writes are revoked for the removed brand member.
    await expectApiError(f, brandMember.context, 'GET', brandFeedbackPath, undefined, 404, 'feedback_not_found');
    await expectApiError(f, brandMember.context, 'POST', brandFeedbackPath, {
      task_version: feedbackBefore.task_version, project_version: feedbackBefore.project_version, request_id: crypto.randomUUID(),
      target: { kind: 'block', block_id: feedbackBefore.blocks[0].id }, comment: 'X01-U04 removed member feedback',
    }, 404, 'feedback_not_found');
    await expectApiError(f, brandMember.context, 'GET', project.brandProjectPath, undefined, 404, 'workspace_not_found');
    await expectApiError(f, brandMember.context, 'GET', `${project.brandProjectPath}/tasks/${brandTaskId}/submissions/${submissionId}/feedback`, undefined, 404, 'feedback_not_found');
    await expectApiError(f, brandMember.context, 'POST', `${project.brandProjectPath}/tasks/${brandTaskId}/submissions/${submissionId}/review`, {
      version: 1, decision: 'accepted', comment: 'X01-U04 removed member review',
    }, 404, 'workspace_not_found');
    await expectApiError(f, brandMember.context, 'GET', bp, undefined, 404, 'workspace_not_found');
    expect((await f.json(brandMember.context, '/workspaces')).items.some((row: { id: string }) => row.id === bw.id)).toBe(false);

    // Reloading the old page goes through the shell and lands on the access fallback.
    await feedbackPage.reload();
    await expectPageAlert(feedbackPage, '工作区不存在，或你已没有访问权限。');
    await expect(feedbackPage.getByRole('link', { name: '返回工作区列表', exact: true })).toBeVisible();
    await expect(feedbackPage.getByText('X01-U04 existing feedback', { exact: true })).toHaveCount(0);

    await logout(feedbackPage);
    await signIn(feedbackPage, f, brandMember);
    await expectEmptyWorkspaceChooser(feedbackPage);
    await feedbackPage.close();

    // Owner still reads the project and the single feedback item.
    expect((await f.json(brandOwner.context, project.brandProjectPath)).id).toBe(project.projectId);
    expect((await f.json(brandOwner.context, brandFeedbackPath)).items).toHaveLength(1);
  } finally {
    await f.close();
  }
});

test('P0-X01 U05: removed brand admin stale change confirmation 404s, change and finance pages fail refresh, private ledger clears and re-login returns to the workspace chooser', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('X01-U05 brand owner');
    const creatorOwner = await f.account('X01-U05 creator owner');
    const brandAdmin = await f.account('X01-U05 brand admin');
    const bw = await createWorkspace(f, brandOwner, 'X01-U05 brand workspace', 'client');
    const cw = await createWorkspace(f, creatorOwner, 'X01-U05 creator workspace', 'creator');
    const bp = `/workspaces/${bw.id}`;
    const cp = `/workspaces/${cw.id}`;
    await invite(f, brandOwner, bw, brandAdmin, 'admin');

    const project = await createProject(f, brandOwner, creatorOwner, bw, cw, 'X01-U05', {
      contentType: 'image', quantity: 2, product: false, catalogImage: false,
    });
    const financePath = `${bp}/finance/projects/${project.projectId}`;
    await f.json(brandAdmin.context, financePath + '/budget', 'PUT', {
      version: 0, categories: { outsourcing: 0, production: 100000, licensing: 0, other: 0 }, notes: 'X01-U05 private budget',
    });
    await f.json(brandAdmin.context, financePath + '/entries', 'POST', {
      request_id: crypto.randomUUID(), kind: 'payable', category: 'production', title: 'X01-U05 private fee',
      amount_minor: 30000, due_date: '2028-02-01', counterparty: 'X01-U05 studio', notes: '',
    });
    // A pending creator-proposed bilateral change that brand admin could confirm before removal.
    const creatorTerms = await f.json(creatorOwner.context, `${project.creatorCoopPath}/changes`);
    const pendingChange = await f.json(creatorOwner.context, `${project.creatorCoopPath}/changes`, 'POST', {
      base_terms_version: creatorTerms.terms_version, title: 'X01-U05 pending change', reason: 'X01-U05 scope request',
      scope: 'X01-U05 updated scope', delta_amount_minor: 1000, new_due_date: '2028-01-23', deliverables: [],
    });
    expect(pendingChange.status).toBe('pending');

    const changePage = await brandAdmin.context.newPage();
    await changePage.goto(`/app/${bw.id}/cooperations/${project.cooperationId}/changes`);
    await expect(changePage.getByRole('heading', { name: '合作变更', exact: true })).toBeVisible();
    await expect(changePage.getByRole('heading', { name: 'X01-U05 pending change', exact: true })).toBeVisible();
    const financePage = await brandAdmin.context.newPage();
    await financePage.goto(`/app/${bw.id}/finance?project_id=${project.projectId}`);
    await expect(financePage.getByRole('heading', { name: '财务台账', exact: true })).toBeVisible();
    await expect(financePage.getByText('X01-U05 private fee', { exact: true })).toBeVisible();

    await removeMember(f, brandOwner, bw.id, brandAdmin.user.id);

    // Stale confirmation of the creator's pending change: real server returns 404 workspace_not_found.
    await changePage.getByRole('button', { name: '确认本方同意', exact: true }).click();
    const staleDialog = changePage.getByRole('alertdialog');
    await expect(staleDialog).toContainText('确认本方同意变更');
    const confirmReply = changePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/cooperations/${project.cooperationId}/changes/${pendingChange.id}/confirm`));
    await staleDialog.getByRole('button', { name: '确认本方同意', exact: true }).click();
    const confirmResponse = await confirmReply;
    expect(confirmResponse.status()).toBe(404);
    expect((await confirmResponse.json()).error.code).toBe('workspace_not_found');
    await expect(staleDialog.getByRole('alert')).toContainText('工作区不存在，或你已没有访问权限。');
    await expect(staleDialog).toBeVisible();
    await staleDialog.getByRole('button', { name: '取消', exact: true }).click();
    await expect(staleDialog).toHaveCount(0);

    // The rejected stale write did not confirm or apply the change.
    const ownerChanges = await f.json(brandOwner.context, `${project.brandCoopPath}/changes`);
    const changeAfter = ownerChanges.items.find((row: { id: string }) => row.id === pendingChange.id);
    expect(changeAfter.status).toBe('pending');
    expect(changeAfter.brand_confirmed_at).toBeNull();

    // Refresh/retry on the old U05 change page keeps failing with the real 404.
    const changesReply = changePage.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith(`/cooperations/${project.cooperationId}/changes`));
    await changePage.getByRole('button', { name: '刷新变更记录', exact: true }).click();
    expect((await changesReply).status()).toBe(404);
    await expectPageAlert(changePage, '工作区不存在，或你已没有访问权限。');
    const retryReply = changePage.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith(`/cooperations/${project.cooperationId}/changes`));
    await changePage.getByRole('button', { name: '重试', exact: true }).click();
    expect((await retryReply).status()).toBe(404);
    await expectPageAlert(changePage, '工作区不存在，或你已没有访问权限。');
    await expect(changePage.getByRole('heading', { name: 'X01-U05 pending change', exact: true })).toHaveCount(0);

    // Old finance page refresh gets a real 404 and clears the private ledger from the open page.
    const financeReply = financePage.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith(`/finance/projects/${project.projectId}`));
    await financePage.getByRole('button', { name: '刷新台账', exact: true }).click();
    expect((await financeReply).status()).toBe(404);
    await expectPageAlert(financePage, '当前项目不存在或已不可访问，内部财务数据已清空。');
    await expect(financePage.getByRole('heading', { name: '财务台账', exact: true })).toBeVisible();
    await expect(financePage.getByText('X01-U05 private fee', { exact: true })).toHaveCount(0);
    await expect(financePage.getByText('X01-U05 private budget', { exact: true })).toHaveCount(0);

    // Old U05 reads and writes are revoked for the removed brand admin.
    await expectApiError(f, brandAdmin.context, 'GET', `${project.brandCoopPath}/changes`, undefined, 404, 'workspace_not_found');
    await expectApiError(f, brandAdmin.context, 'POST', `${project.brandCoopPath}/changes/${pendingChange.id}/confirm`, { version: pendingChange.version }, 404, 'workspace_not_found');
    await expectApiError(f, brandAdmin.context, 'POST', `${project.brandCoopPath}/changes`, {
      base_terms_version: creatorTerms.terms_version, title: 'X01-U05 stale change', reason: 'X01-U05 stale', scope: 'X01-U05 stale scope',
      delta_amount_minor: 0, new_due_date: null, deliverables: [],
    }, 404, 'workspace_not_found');
    // Finance hides workspace existence behind finance_not_found.
    await expectApiError(f, brandAdmin.context, 'GET', financePath, undefined, 404, 'finance_not_found');
    await expectApiError(f, brandAdmin.context, 'POST', financePath + '/entries', {
      request_id: crypto.randomUUID(), kind: 'payable', category: 'production', title: 'X01-U05 stale fee',
      amount_minor: 1000, due_date: '2028-02-01', counterparty: 'X01-U05 studio', notes: '',
    }, 404, 'finance_not_found');
    await expectApiError(f, brandAdmin.context, 'GET', `${project.brandCoopPath}/disputes`, undefined, 404, 'workspace_not_found');
    await expectApiError(f, brandAdmin.context, 'GET', bp, undefined, 404, 'workspace_not_found');
    expect((await f.json(brandAdmin.context, '/workspaces')).items.some((row: { id: string }) => row.id === bw.id)).toBe(false);

    // Reloading either old page goes through the shell and lands on the access fallback.
    await changePage.reload();
    await expectPageAlert(changePage, '工作区不存在，或你已没有访问权限。');
    await expect(changePage.getByRole('link', { name: '返回工作区列表', exact: true })).toBeVisible();
    await financePage.reload();
    await expectPageAlert(financePage, '工作区不存在，或你已没有访问权限。');
    await expect(financePage.getByText('X01-U05 private fee', { exact: true })).toHaveCount(0);

    await logout(changePage);
    await signIn(changePage, f, brandAdmin);
    await expectEmptyWorkspaceChooser(changePage);
    await changePage.close();
    await financePage.close();

    // Owner still sees the pending change and the private ledger entry.
    expect((await f.json(brandOwner.context, `${project.brandCoopPath}/changes`)).items.find((row: { id: string }) => row.id === pendingChange.id).status).toBe('pending');
    expect((await f.json(brandOwner.context, financePath)).entries.some((entry: { title: string }) => entry.title === 'X01-U05 private fee')).toBe(true);
  } finally {
    await f.close();
  }
});

test('P0-X01 U06: demoted brand admin stale library archive gets a real 403, library clears private data, viewer reload is read-only and re-login lands on the viewer home', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('X01-U06 brand owner');
    const creatorOwner = await f.account('X01-U06 creator owner');
    const brandAdmin = await f.account('X01-U06 brand admin');
    const bw = await createWorkspace(f, brandOwner, 'X01-U06 brand workspace', 'client');
    const cw = await createWorkspace(f, creatorOwner, 'X01-U06 creator workspace', 'creator');
    const bp = `/workspaces/${bw.id}`;
    const cp = `/workspaces/${cw.id}`;
    await invite(f, brandOwner, bw, brandAdmin, 'admin');

    const project = await createProject(f, brandOwner, creatorOwner, bw, cw, 'X01-U06', {
      contentType: 'image', quantity: 1, product: true, catalogImage: false,
    });
    const projectState = await f.json(creatorOwner.context, project.creatorProjectPath);
    const task = await f.json(creatorOwner.context, project.creatorProjectPath + '/tasks', 'POST', {
      project_version: projectState.version, title: 'X01-U06 accepted image task', specification: 'X01-U06 image delivery',
      assignee_id: creatorOwner.user.id, due_date: '2028-01-18', deliverable_id: projectState.deliverables[0].id,
    });
    const uploaded = await creatorOwner.context.request.post(f.apiBase + `/api/v1${project.creatorProjectPath}/uploads`, {
      headers, multipart: { file: { name: 'x01-u06-accepted.jpg', mimeType: 'image/jpeg', buffer: await readFile('apps/web/public/design-lab/forest.jpg') } },
    });
    expect(uploaded.status()).toBe(201);
    const image = await uploaded.json();
    let taskState = await f.json(creatorOwner.context, `${project.creatorProjectPath}/tasks/${task.id}/draft`, 'POST', {
      version: task.version, note: 'X01-U06 formal proof', declared_quantity: 1, media_ids: [image.id],
    });
    taskState = await f.json(creatorOwner.context, `${project.creatorProjectPath}/tasks/${task.id}/submit`, 'POST', { version: taskState.version });
    const brandTasks = await f.json(brandOwner.context, `${project.brandProjectPath}/tasks`);
    const brandTask = brandTasks.items.find((row: { id: string }) => row.id === taskState.brand_task_id);
    const submissionId = taskState.submissions[taskState.submissions.length - 1].id as string;
    await f.json(brandOwner.context, `${project.brandProjectPath}/tasks/${brandTask.id}/submissions/${submissionId}/review`, 'POST', {
      version: brandTask.version, decision: 'accepted', comment: 'X01-U06 accepted source',
    });
    const asset = await f.json(brandAdmin.context, `${bp}/library/assets`, 'POST', {
      request_id: crypto.randomUUID(), submission_id: submissionId, title: 'X01-U06 asset', category: 'photography',
      tags: ['X01-U06'], usage_scope: 'X01-U06 only', allowed_channels: ['website'], rights_confirmed: true,
    });

    const libraryPage = await brandAdmin.context.newPage();
    await libraryPage.goto(`/app/${bw.id}/library`);
    await expect(libraryPage.getByRole('heading', { name: '成果资产', exact: true })).toBeVisible();
    await expect(libraryPage.getByRole('button', { name: '登记成果', exact: true })).toBeVisible();
    await libraryPage.getByRole('button', { name: '查看 X01-U06 asset', exact: true }).click();
    const assetDetail = libraryPage.getByRole('region', { name: '成果完整详情', exact: true });
    await expect(assetDetail).toContainText('X01-U06 asset');
    await assetDetail.getByRole('button', { name: '归档成果', exact: true }).click();
    await libraryPage.getByRole('button', { name: '核对办理', exact: true }).click();
    const staleDialog = libraryPage.getByRole('alertdialog');
    await expect(staleDialog).toContainText('归档「X01-U06 asset」');

    await setMemberRole(f, brandOwner, bw.id, brandAdmin.user.id, 'viewer');
    expect((await f.json(brandAdmin.context, bp)).role).toBe('viewer');

    // Stale confirmation: the real PATCH returns 403 forbidden and the library clears its private data.
    const archiveReply = libraryPage.waitForResponse(r => r.request().method() === 'PATCH' && new URL(r.url()).pathname.endsWith(`/library/assets/${asset.id}`));
    await staleDialog.getByRole('button', { name: '确认提交', exact: true }).click();
    const archiveResponse = await archiveReply;
    expect(archiveResponse.status()).toBe(403);
    expect((await archiveResponse.json()).error.code).toBe('forbidden');
    await expect(libraryPage.getByRole('alert').filter({ hasText: '当前内容或权限已失效，私有数据已清空。' }).first()).toBeVisible();
    await expect(staleDialog).toHaveCount(0);
    await expect(libraryPage.getByRole('button', { name: '查看 X01-U06 asset', exact: true })).toHaveCount(0);
    await expect(libraryPage.getByRole('button', { name: '登记成果', exact: true })).toHaveCount(0);
    await expect(libraryPage.getByText('X01-U06 asset', { exact: true })).toHaveCount(0);
    expect((await f.json(brandOwner.context, `${bp}/library/assets/${asset.id}`)).archived).toBe(false);

    // Reload resolves the viewer role: read-only library with working read refresh, no manager controls.
    await libraryPage.reload();
    await expect(libraryPage.locator('.workspace-identity')).toContainText('只读成员');
    await expect(libraryPage.getByRole('heading', { name: '成果资产', exact: true })).toBeVisible();
    await expect(libraryPage.getByRole('button', { name: '登记成果', exact: true })).toHaveCount(0);
    await expect(libraryPage.getByRole('button', { name: '查看 X01-U06 asset', exact: true })).toBeVisible();
    await expect(libraryPage.getByRole('article').getByRole('heading', { name: 'X01-U06 asset', exact: true })).toBeVisible();
    const refreshReply = libraryPage.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith('/library/assets'));
    await libraryPage.getByRole('button', { name: '刷新成果目录', exact: true }).click();
    expect((await refreshReply).status()).toBe(200);
    await expect(libraryPage.getByRole('button', { name: '登记成果', exact: true })).toHaveCount(0);
    await libraryPage.getByRole('button', { name: '查看 X01-U06 asset', exact: true }).click();
    const viewerDetail = libraryPage.getByRole('region', { name: '成果完整详情', exact: true });
    await expect(viewerDetail).toContainText('X01-U06 asset');
    await expect(viewerDetail.getByRole('button', { name: '归档成果', exact: true })).toHaveCount(0);
    await expect(viewerDetail.getByRole('button', { name: '修订成果政策', exact: true })).toHaveCount(0);
    await expect(viewerDetail.getByRole('button', { name: '申请复用', exact: true })).toHaveCount(0);

    // Viewer reads stay available; every old library write now returns 403.
    expect((await f.json(brandAdmin.context, `${bp}/library/assets/${asset.id}`)).id).toBe(asset.id);
    await expectApiError(f, brandAdmin.context, 'PATCH', `${bp}/library/assets/${asset.id}`, { version: asset.version, archived: true }, 403, 'forbidden');
    await expectApiError(f, brandAdmin.context, 'POST', `${bp}/library/assets`, {
      request_id: crypto.randomUUID(), submission_id: submissionId, title: 'X01-U06 stale asset', category: 'photography',
      tags: ['X01-U06'], usage_scope: 'X01-U06 stale', allowed_channels: ['website'], rights_confirmed: true,
    }, 403, 'forbidden');
    const reuseTarget = (await f.json(brandOwner.context, `${bp}/library/targets?kind=project`)).items.find((row: { id: string }) => row.id === project.projectId);
    await expectApiError(f, brandAdmin.context, 'POST', `${bp}/library/reuses`, {
      request_id: crypto.randomUUID(), asset_id: asset.id, asset_version: asset.version, target_kind: 'project',
      target_id: project.projectId, target_version: reuseTarget.version, channel: 'website', purpose: 'X01-U06 stale reuse',
    }, 403, 'forbidden');
    expect((await f.json(brandOwner.context, `${bp}/library/assets/${asset.id}`)).archived).toBe(false);

    await expectViewerHome(libraryPage, f, brandAdmin, bw.id, '品牌概览');
    await libraryPage.goto(`/app/${bw.id}/members`);
    const management = libraryPage.getByRole('navigation', { name: '工作区管理页面', exact: true });
    await expect(management.getByRole('link', { name: '操作记录', exact: true })).toHaveCount(0);
    await expect(management.getByRole('link', { name: '预算与收支', exact: true })).toHaveCount(0);
    await libraryPage.close();
  } finally {
    await f.close();
  }
});

test('P0-X01 U01 demotion: demoted brand admin stale demand unpublish gets a real 403, marketplace and plans pages become read-only and re-login lands on the viewer home', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('X01-U01d brand owner');
    const brandAdmin = await f.account('X01-U01d brand admin');
    const bw = await createWorkspace(f, brandOwner, 'X01-U01d brand workspace', 'client');
    const bp = `/workspaces/${bw.id}`;
    await invite(f, brandOwner, bw, brandAdmin, 'admin');

    const brandRow = await f.json(brandOwner.context, `${bp}/catalog/brands`, 'POST', { name: 'X01-U01d brand' });
    let brief = await f.json(brandOwner.context, `${bp}/brand/briefs`, 'POST', {
      brand_id: brandRow.id, title: 'X01-U01d demand brief', objective: 'X01-U01d public demand', requirements: 'X01-U01d requirements',
      audience: '', channel: 'website', content_type: 'image', quantity: 1, due_date: '2028-04-20', budget_minor: 10000,
    });
    brief = await f.json(brandOwner.context, `${bp}/brand/briefs/${brief.id}`, 'PATCH', { version: brief.version, status: 'ready' });
    let demand = await f.json(brandOwner.context, `${bp}/marketplace/listings`, 'POST', {
      kind: 'demand', brief_id: brief.id, payload: {
        title: 'X01-U01d public demand', description: 'X01-U01d public demand summary', content_type: 'image', quantity: 1,
        amount_minor: 10000, delivery_days: 7, revision_limit: 1, due_date: '2028-04-20', options: [], media_ids: [],
      },
    });
    demand = await f.json(brandOwner.context, `${bp}/marketplace/listings/${demand.id}/publish`, 'POST', {
      version: demand.version, rights_confirmed: true,
    });
    expect(demand.status).toBe('published');
    const plan = await f.json(brandOwner.context, `${bp}/content-plans`, 'POST', {
      brand_id: brandRow.id, name: 'X01-U01d plan', start_date: '2028-01-01', end_date: '2028-01-31',
    });

    const marketPage = await brandAdmin.context.newPage();
    await marketPage.goto(`/app/${bw.id}/marketplace?tab=demands`);
    await expect(marketPage.getByRole('heading', { name: 'X01-U01d public demand', exact: true })).toBeVisible();
    await expect(marketPage.getByRole('button', { name: '下架需求 X01-U01d public demand', exact: true })).toBeVisible();
    const plansPage = await brandAdmin.context.newPage();
    await plansPage.goto(`/app/${bw.id}/plans`);
    await expect(plansPage.getByRole('button', { name: '打开计划 X01-U01d plan', exact: true })).toBeVisible();

    await setMemberRole(f, brandOwner, bw.id, brandAdmin.user.id, 'viewer');
    expect((await f.json(brandAdmin.context, bp)).role).toBe('viewer');

    // Stale confirmation on the old page: the real server rejects the write with 403 forbidden.
    await marketPage.getByRole('button', { name: '下架需求 X01-U01d public demand', exact: true }).click();
    const staleDialog = marketPage.getByRole('alertdialog');
    const unpublishReply = marketPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/marketplace/listings/${demand.id}/unpublish`));
    await staleDialog.getByRole('button', { name: '确认下架需求', exact: true }).click();
    const unpublishResponse = await unpublishReply;
    expect(unpublishResponse.status()).toBe(403);
    expect((await unpublishResponse.json()).error.code).toBe('forbidden');
    await expect(staleDialog.getByRole('alert')).toContainText('你没有执行此操作的权限。');
    await staleDialog.getByRole('button', { name: '取消', exact: true }).click();
    await expect(staleDialog).toHaveCount(0);
    await expectPageAlert(marketPage, '你没有执行此操作的权限。');
    expect((await f.json(brandOwner.context, `${bp}/marketplace/listings/${demand.id}`)).status).toBe('published');

    // Reload resolves the viewer role: readable pages, no manager copy/write controls.
    await marketPage.reload();
    await expect(marketPage.locator('.workspace-identity')).toContainText('只读成员');
    await expect(marketPage.getByRole('heading', { name: 'X01-U01d public demand', exact: true })).toBeVisible();
    await expect(marketPage.getByRole('button', { name: '下架需求 X01-U01d public demand', exact: true })).toHaveCount(0);
    await expect(marketPage.getByRole('button', { name: '新建公开需求', exact: true })).toHaveCount(0);
    await expect(marketPage.getByRole('button', { name: '编辑公开需求 X01-U01d public demand', exact: true })).toHaveCount(0);
    await plansPage.reload();
    await expect(plansPage.locator('.workspace-identity')).toContainText('只读成员');
    await expect(plansPage.getByRole('button', { name: '打开计划 X01-U01d plan', exact: true })).toBeVisible();
    await expect(plansPage.getByRole('button', { name: '新建计划', exact: true })).toHaveCount(0);

    // Viewer reads stay available; every old U01 write now returns 403.
    expect((await f.json(brandAdmin.context, `${bp}/marketplace/listings?kind=demand`)).items.some((row: { id: string }) => row.id === demand.id)).toBe(true);
    await expectApiError(f, brandAdmin.context, 'POST', `${bp}/marketplace/listings/${demand.id}/unpublish`, { version: demand.version }, 403, 'forbidden');
    await expectApiError(f, brandAdmin.context, 'POST', `${bp}/marketplace/listings`, {
      kind: 'demand', brief_id: brief.id, payload: {
        title: 'X01-U01d stale demand', description: 'X01-U01d stale', content_type: 'image', quantity: 1,
        amount_minor: 10000, delivery_days: 7, revision_limit: 1, due_date: '2028-04-20', options: [], media_ids: [],
      },
    }, 403, 'forbidden');
    expect((await f.json(brandOwner.context, `${bp}/marketplace/listings/${demand.id}`)).status).toBe('published');

    await expectViewerHome(marketPage, f, brandAdmin, bw.id, '品牌概览');
    await marketPage.goto(`/app/${bw.id}/members`);
    const management = marketPage.getByRole('navigation', { name: '工作区管理页面', exact: true });
    await expect(management.getByRole('link', { name: '操作记录', exact: true })).toHaveCount(0);
    await expect(management.getByRole('link', { name: '预算与收支', exact: true })).toHaveCount(0);
    await marketPage.close();
    await plansPage.close();
    expect((await f.json(brandOwner.context, `${bp}/content-plans?limit=24&offset=0`)).items.some((row: { id: string }) => row.id === plan.id)).toBe(true);
  } finally {
    await f.close();
  }
});

test('P0-X01 U03 removal: removed creator member stale creative draft 404s, old page refresh and retry fail and re-login returns to the workspace chooser', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('X01-U03r brand owner');
    const creatorOwner = await f.account('X01-U03r creator owner');
    const creatorMember = await f.account('X01-U03r creator member');
    const bw = await createWorkspace(f, brandOwner, 'X01-U03r brand workspace', 'client');
    const cw = await createWorkspace(f, creatorOwner, 'X01-U03r creator workspace', 'creator');
    const bp = `/workspaces/${bw.id}`;
    const cp = `/workspaces/${cw.id}`;
    await invite(f, creatorOwner, cw, creatorMember, 'member');

    const project = await createProject(f, brandOwner, creatorOwner, bw, cw, 'X01-U03r', {
      contentType: 'image', quantity: 2, product: true, catalogImage: true,
    });
    const creativePath = `${project.creatorProjectPath}/creative`;
    const sectionId = crypto.randomUUID();
    const shotId = crypto.randomUUID();
    const content = {
      title: 'X01-U03r creative plan', concept: 'X01-U03r storyboard for the real product',
      sections: [{ id: sectionId, title: 'Opening', copy: 'Show the product in context', voiceover: 'X01-U03r voiceover' }],
      shots: [{ id: shotId, title: 'Hero shot', visual: 'Keep the real product appearance', voiceover: '', duration_seconds: 5, section_id: sectionId, media_ids: [project.image!.id] }],
    };
    let creative = await f.json(creatorOwner.context, creativePath);
    creative = await f.json(creatorOwner.context, creativePath + '/draft', 'POST', {
      version: creative.version, project_version: creative.project_version, source_version: creative.source_version, content,
    });
    expect(creative.draft.title).toBe('X01-U03r creative plan');
    const beforeRemoval = await f.json(creatorOwner.context, creativePath);

    const creativePage = await creatorMember.context.newPage();
    await creativePage.goto(`/app/${cw.id}/projects/${project.projectId}/creative`);
    await expect(creativePage.getByRole('heading', { name: '策划与分镜', exact: true })).toBeVisible();
    await expect(creativePage.getByRole('button', { name: '保存草稿', exact: true })).toBeVisible();
    await expect(creativePage.getByRole('button', { name: '提交品牌审核', exact: true })).toHaveCount(0);
    await creativePage.getByLabel('方案标题', { exact: true }).fill('X01-U03r removed member edit');

    await removeMember(f, creatorOwner, cw.id, creatorMember.user.id);

    // Stale confirmation: the real POST returns 404 workspace_not_found; the panel loads the real error.
    await creativePage.getByRole('button', { name: '保存草稿', exact: true }).click();
    const staleDialog = creativePage.getByRole('alertdialog');
    await expect(staleDialog).toContainText('保存策划草稿');
    const draftReply = creativePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/creative/draft'));
    await staleDialog.getByRole('button', { name: '确认保存', exact: true }).click();
    const draftResponse = await draftReply;
    expect(draftResponse.status()).toBe(404);
    expect((await draftResponse.json()).error.code).toBe('workspace_not_found');
    await expect(staleDialog).toHaveCount(0);
    await expectPageAlert(creativePage, '工作区不存在，或你已没有访问权限。');
    await expect(creativePage.getByRole('heading', { name: '策划与分镜', exact: true })).toBeVisible();
    await expect(creativePage.getByLabel('方案标题', { exact: true })).toHaveCount(0);

    // Retry on the old page re-reads the real server and keeps failing.
    const retryReply = creativePage.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith('/creative'));
    await creativePage.getByRole('button', { name: '重试', exact: true }).click();
    expect((await retryReply).status()).toBe(404);
    await expectPageAlert(creativePage, '工作区不存在，或你已没有访问权限。');

    // The stale save did not overwrite the draft.
    expect((await f.json(creatorOwner.context, creativePath)).draft.title).toBe('X01-U03r creative plan');
    expect((await f.json(creatorOwner.context, creativePath)).revisions).toHaveLength(0);

    // Old U03 reads and writes are revoked for the removed creator member.
    await expectApiError(f, creatorMember.context, 'GET', creativePath, undefined, 404, 'workspace_not_found');
    await expectApiError(f, creatorMember.context, 'POST', creativePath + '/draft', {
      version: beforeRemoval.version, project_version: beforeRemoval.project_version, source_version: beforeRemoval.source_version,
      content: { ...content, title: 'X01-U03r removed member edit' },
    }, 404, 'workspace_not_found');
    await expectApiError(f, creatorMember.context, 'POST', creativePath + '/submit', {
      version: beforeRemoval.version, project_version: beforeRemoval.project_version, source_version: beforeRemoval.source_version,
      request_id: crypto.randomUUID(),
    }, 404, 'workspace_not_found');
    await expectApiError(f, creatorMember.context, 'GET', project.creatorProjectPath, undefined, 404, 'workspace_not_found');
    await expectApiError(f, creatorMember.context, 'GET', cp, undefined, 404, 'workspace_not_found');
    expect((await f.json(creatorMember.context, '/workspaces')).items.some((row: { id: string }) => row.id === cw.id)).toBe(false);

    // Reloading the old page goes through the shell and lands on the access fallback.
    await creativePage.reload();
    await expectPageAlert(creativePage, '工作区不存在，或你已没有访问权限。');
    await expect(creativePage.getByRole('link', { name: '返回工作区列表', exact: true })).toBeVisible();
    await expect(creativePage.getByRole('heading', { name: '策划与分镜', exact: true })).toHaveCount(0);

    await logout(creativePage);
    await signIn(creativePage, f, creatorMember);
    await expectEmptyWorkspaceChooser(creativePage);
    await creativePage.close();
  } finally {
    await f.close();
  }
});

test('P0-X01 U04 demotion: demoted brand member stale feedback write gets a real 403, the panel turns read-only with existing feedback kept and re-login lands on the viewer home', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('X01-U04d brand owner');
    const creatorOwner = await f.account('X01-U04d creator owner');
    const brandMember = await f.account('X01-U04d brand member');
    const bw = await createWorkspace(f, brandOwner, 'X01-U04d brand workspace', 'client');
    const cw = await createWorkspace(f, creatorOwner, 'X01-U04d creator workspace', 'creator');
    const bp = `/workspaces/${bw.id}`;
    await invite(f, brandOwner, bw, brandMember, 'member');

    const project = await createProject(f, brandOwner, creatorOwner, bw, cw, 'X01-U04d', {
      contentType: 'detail_page', quantity: 1, product: true, catalogImage: true,
    });
    const projectState = await f.json(creatorOwner.context, project.creatorProjectPath);
    const task = await f.json(creatorOwner.context, project.creatorProjectPath + '/tasks', 'POST', {
      project_version: projectState.version, title: 'X01-U04d detail page task', specification: 'Use X01-U04d shared sources',
      assignee_id: creatorOwner.user.id, due_date: '2028-01-18', deliverable_id: projectState.deliverables[0].id,
    });
    const pagePath = `${project.creatorProjectPath}/tasks/${task.id}/page`;
    const pageCommand = (state: any) => ({
      version: state.version, task_version: state.task_version, project_version: state.project_version, source_version: state.source_version,
    });
    const pageContent = {
      title: 'X01-U04d detail page', blocks: [
        { id: crypto.randomUUID(), type: 'heading', text: 'X01-U04d heading', level: 2 },
        { id: crypto.randomUUID(), type: 'text', text: 'X01-U04d original text' },
        { id: crypto.randomUUID(), type: 'image', kind: 'shared', media_id: project.image!.id, alt: 'X01-U04d shared source', caption: 'X01-U04d caption' },
        { id: crypto.randomUUID(), type: 'parameters', rows: [{ key: '材质', value: 'X01-U04d source only', unit: '' }] },
      ],
    };
    let pageState = await f.json(creatorOwner.context, pagePath);
    pageState = await f.json(creatorOwner.context, pagePath + '/draft', 'POST', { ...pageCommand(pageState), content: pageContent });
    pageState = await f.json(creatorOwner.context, pagePath);
    const versioned = await f.json(creatorOwner.context, pagePath + '/versions', 'POST', { ...pageCommand(pageState), request_id: crypto.randomUUID() });
    const versionId = versioned.versions[0].id as string;
    pageState = await f.json(creatorOwner.context, pagePath);
    await f.json(creatorOwner.context, `${pagePath}/versions/${versionId}/submit`, 'POST', {
      ...pageCommand(pageState), request_id: crypto.randomUUID(), note: 'X01-U04d formal page',
    });
    const submittedProject = await f.json(creatorOwner.context, project.creatorProjectPath);
    const submittedTask = submittedProject.tasks.find((row: { id: string }) => row.id === task.id);
    const brandTaskId = submittedTask.brand_task_id as string;
    const submissionId = submittedTask.submissions[submittedTask.submissions.length - 1].id as string;
    const brandFeedbackPath = `${project.brandProjectPath}/tasks/${brandTaskId}/submissions/${submissionId}/feedback`;
    const feedbackBefore = await f.json(brandOwner.context, brandFeedbackPath);
    await f.json(brandOwner.context, brandFeedbackPath, 'POST', {
      task_version: feedbackBefore.task_version, project_version: feedbackBefore.project_version, request_id: crypto.randomUUID(),
      target: { kind: 'block', block_id: feedbackBefore.blocks[0].id }, comment: 'X01-U04d existing feedback',
    });

    const feedbackPage = await brandMember.context.newPage();
    await feedbackPage.goto(`/app/${bw.id}/projects/${project.projectId}?task=${brandTaskId}`);
    await feedbackPage.getByRole('button', { name: '批注与处理', exact: true }).click();
    const feedbackPanel = feedbackPage.getByRole('region', { name: '交付版本批注', exact: true });
    await expect(feedbackPanel.getByText('X01-U04d existing feedback', { exact: true })).toBeVisible();
    await feedbackPanel.getByLabel('批注目标', { exact: true }).selectOption('block');
    await feedbackPanel.getByLabel('批注区块', { exact: true }).selectOption(feedbackBefore.blocks[0].id);
    await feedbackPanel.getByLabel('批注意见', { exact: true }).fill('X01-U04d stale demoted feedback');

    await setMemberRole(f, brandOwner, bw.id, brandMember.user.id, 'viewer');

    await feedbackPanel.getByRole('button', { name: '添加批注', exact: true }).click();
    const staleDialog = feedbackPage.getByRole('alertdialog');
    const feedbackReply = feedbackPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/feedback'));
    await staleDialog.getByRole('button', { name: '确认添加批注', exact: true }).click();
    const feedbackResponse = await feedbackReply;
    expect(feedbackResponse.status()).toBe(403);
    expect((await feedbackResponse.json()).error.code).toBe('forbidden');
    await expect(staleDialog.getByRole('alert')).toContainText('你没有执行此操作的权限。');
    await staleDialog.getByRole('button', { name: '取消', exact: true }).click();
    await expect(staleDialog).toHaveCount(0);
    // The panel refreshes into the read-only state; private feedback stays visible for the viewer.
    await expect(feedbackPanel.getByText('此版本只读', { exact: true })).toBeVisible();
    await expect(feedbackPanel.getByText('X01-U04d existing feedback', { exact: true })).toBeVisible();
    await expect(feedbackPanel.getByRole('button', { name: '添加批注', exact: true })).toHaveCount(0);
    await expect(feedbackPanel.getByLabel('批注意见', { exact: true })).toHaveCount(0);

    // The stale write did not land.
    const feedbackAfter = await f.json(brandOwner.context, brandFeedbackPath);
    expect(feedbackAfter.items).toHaveLength(1);
    expect(feedbackAfter.items[0].comment).toBe('X01-U04d existing feedback');
    const viewerFeedback = await f.json(brandMember.context, brandFeedbackPath);
    expect(viewerFeedback.can_write).toBe(false);
    expect(viewerFeedback.items).toHaveLength(1);

    // Viewer reads stay available; old U04 writes now return 403.
    expect((await f.json(brandMember.context, project.brandProjectPath)).id).toBe(project.projectId);
    await expectApiError(f, brandMember.context, 'POST', brandFeedbackPath, {
      task_version: viewerFeedback.task_version, project_version: viewerFeedback.project_version, request_id: crypto.randomUUID(),
      target: { kind: 'block', block_id: feedbackBefore.blocks[0].id }, comment: 'X01-U04d demoted member feedback',
    }, 403, 'forbidden');
    await expectApiError(f, brandMember.context, 'POST', `${brandFeedbackPath}/${viewerFeedback.items[0].id}/status`, {
      task_version: viewerFeedback.task_version, project_version: viewerFeedback.project_version,
      version: viewerFeedback.items[0].version, status: 'resolved', note: 'X01-U04d demoted resolve',
    }, 403, 'forbidden');
    expect((await f.json(brandOwner.context, brandFeedbackPath)).items).toHaveLength(1);

    // Reload resolves the viewer role: feedback panel is read-only and still shows the existing item.
    await feedbackPage.reload();
    await expect(feedbackPage.locator('.workspace-identity')).toContainText('只读成员');
    await feedbackPage.getByRole('button', { name: '批注与处理', exact: true }).click();
    const reloadedPanel = feedbackPage.getByRole('region', { name: '交付版本批注', exact: true });
    await expect(reloadedPanel.getByText('此版本只读', { exact: true })).toBeVisible();
    await expect(reloadedPanel.getByText('X01-U04d existing feedback', { exact: true })).toBeVisible();
    await expect(reloadedPanel.getByRole('button', { name: '添加批注', exact: true })).toHaveCount(0);
    await expect(reloadedPanel.getByRole('button', { name: '解决批注', exact: true })).toHaveCount(0);

    await expectViewerHome(feedbackPage, f, brandMember, bw.id, '品牌概览');
    await feedbackPage.goto(`/app/${bw.id}/members`);
    const management = feedbackPage.getByRole('navigation', { name: '工作区管理页面', exact: true });
    await expect(management.getByRole('link', { name: '操作记录', exact: true })).toHaveCount(0);
    await expect(management.getByRole('link', { name: '预算与收支', exact: true })).toHaveCount(0);
    await feedbackPage.close();
  } finally {
    await f.close();
  }
});

test('P0-X01 U05 demotion: demoted brand admin stale change confirmation and finance refresh get real 403s, private ledger clears, pages turn read-only and re-login lands on the viewer home', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('X01-U05d brand owner');
    const creatorOwner = await f.account('X01-U05d creator owner');
    const brandAdmin = await f.account('X01-U05d brand admin');
    const bw = await createWorkspace(f, brandOwner, 'X01-U05d brand workspace', 'client');
    const cw = await createWorkspace(f, creatorOwner, 'X01-U05d creator workspace', 'creator');
    const bp = `/workspaces/${bw.id}`;
    const cp = `/workspaces/${cw.id}`;
    await invite(f, brandOwner, bw, brandAdmin, 'admin');

    const project = await createProject(f, brandOwner, creatorOwner, bw, cw, 'X01-U05d', {
      contentType: 'image', quantity: 2, product: false, catalogImage: false,
    });
    const financePath = `${bp}/finance/projects/${project.projectId}`;
    await f.json(brandAdmin.context, financePath + '/budget', 'PUT', {
      version: 0, categories: { outsourcing: 0, production: 100000, licensing: 0, other: 0 }, notes: 'X01-U05d private budget',
    });
    await f.json(brandAdmin.context, financePath + '/entries', 'POST', {
      request_id: crypto.randomUUID(), kind: 'payable', category: 'production', title: 'X01-U05d private fee',
      amount_minor: 30000, due_date: '2028-02-01', counterparty: 'X01-U05d studio', notes: '',
    });
    const creatorTerms = await f.json(creatorOwner.context, `${project.creatorCoopPath}/changes`);
    const pendingChange = await f.json(creatorOwner.context, `${project.creatorCoopPath}/changes`, 'POST', {
      base_terms_version: creatorTerms.terms_version, title: 'X01-U05d pending change', reason: 'X01-U05d scope request',
      scope: 'X01-U05d updated scope', delta_amount_minor: 1000, new_due_date: '2028-01-23', deliverables: [],
    });
    expect(pendingChange.status).toBe('pending');

    const changePage = await brandAdmin.context.newPage();
    await changePage.goto(`/app/${bw.id}/cooperations/${project.cooperationId}/changes`);
    await expect(changePage.getByRole('heading', { name: 'X01-U05d pending change', exact: true })).toBeVisible();
    const financePage = await brandAdmin.context.newPage();
    await financePage.goto(`/app/${bw.id}/finance?project_id=${project.projectId}`);
    await expect(financePage.getByText('X01-U05d private fee', { exact: true })).toBeVisible();

    await setMemberRole(f, brandOwner, bw.id, brandAdmin.user.id, 'viewer');

    // Stale confirmation on the old change page: the real server returns 403 forbidden.
    await changePage.getByRole('button', { name: '确认本方同意', exact: true }).click();
    const staleDialog = changePage.getByRole('alertdialog');
    const confirmReply = changePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/cooperations/${project.cooperationId}/changes/${pendingChange.id}/confirm`));
    await staleDialog.getByRole('button', { name: '确认本方同意', exact: true }).click();
    const confirmResponse = await confirmReply;
    expect(confirmResponse.status()).toBe(403);
    expect((await confirmResponse.json()).error.code).toBe('forbidden');
    await expect(staleDialog.getByRole('alert')).toContainText('你没有执行此操作的权限。');
    await staleDialog.getByRole('button', { name: '取消', exact: true }).click();
    await expect(staleDialog).toHaveCount(0);
    expect((await f.json(brandOwner.context, `${project.brandCoopPath}/changes`)).items.find((row: { id: string }) => row.id === pendingChange.id).status).toBe('pending');

    // Reload resolves the viewer role: changes remain readable, write controls are gone.
    await changePage.reload();
    await expect(changePage.locator('.workspace-identity')).toContainText('只读成员');
    await expect(changePage.getByRole('heading', { name: '合作变更', exact: true })).toBeVisible();
    await expect(changePage.getByRole('heading', { name: 'X01-U05d pending change', exact: true })).toBeVisible();
    await expect(changePage.getByRole('button', { name: '确认本方同意', exact: true })).toHaveCount(0);
    await expect(changePage.getByRole('button', { name: '提出变更', exact: true })).toHaveCount(0);

    // Old finance page refresh gets a real 403 and clears the private ledger from the open page.
    const financeReply = financePage.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith(`/finance/projects/${project.projectId}`));
    await financePage.getByRole('button', { name: '刷新台账', exact: true }).click();
    expect((await financeReply).status()).toBe(403);
    await expectPageAlert(financePage, '权限已失效，内部财务数据已清空。请重新核对管理权限。');
    await expect(financePage.getByText('X01-U05d private fee', { exact: true })).toHaveCount(0);
    await expect(financePage.getByText('X01-U05d private budget', { exact: true })).toHaveCount(0);
    await financePage.reload();
    await expect(financePage.locator('.workspace-identity')).toContainText('只读成员');
    await expect(financePage.getByRole('heading', { name: '财务台账', exact: true })).toBeVisible();
    await expectPageAlert(financePage, '仅本方管理者（所有者、管理员）可访问内部财务台账。');
    await expect(financePage.getByText('X01-U05d private fee', { exact: true })).toHaveCount(0);

    // Viewer reads stay available; every old U05 write now returns 403.
    expect((await f.json(brandAdmin.context, `${project.brandCoopPath}/changes`)).items.find((row: { id: string }) => row.id === pendingChange.id).status).toBe('pending');
    await expectApiError(f, brandAdmin.context, 'GET', financePath, undefined, 403, 'forbidden');
    await expectApiError(f, brandAdmin.context, 'POST', financePath + '/entries', {
      request_id: crypto.randomUUID(), kind: 'payable', category: 'production', title: 'X01-U05d stale fee',
      amount_minor: 1000, due_date: '2028-02-01', counterparty: 'X01-U05d studio', notes: '',
    }, 403, 'forbidden');
    await expectApiError(f, brandAdmin.context, 'POST', `${project.brandCoopPath}/changes/${pendingChange.id}/confirm`, { version: pendingChange.version }, 403, 'forbidden');
    await expectApiError(f, brandAdmin.context, 'POST', `${project.brandCoopPath}/changes`, {
      base_terms_version: creatorTerms.terms_version, title: 'X01-U05d stale change', reason: 'X01-U05d stale', scope: 'X01-U05d stale scope',
      delta_amount_minor: 0, new_due_date: null, deliverables: [],
    }, 403, 'forbidden');
    expect((await f.json(brandOwner.context, financePath)).entries.some((entry: { title: string }) => entry.title === 'X01-U05d private fee')).toBe(true);

    await expectViewerHome(changePage, f, brandAdmin, bw.id, '品牌概览');
    await changePage.goto(`/app/${bw.id}/members`);
    const management = changePage.getByRole('navigation', { name: '工作区管理页面', exact: true });
    await expect(management.getByRole('link', { name: '操作记录', exact: true })).toHaveCount(0);
    await expect(management.getByRole('link', { name: '预算与收支', exact: true })).toHaveCount(0);
    await changePage.close();
    await financePage.close();
  } finally {
    await f.close();
  }
});

test('P0-X01 U06 removal: removed brand admin stale library archive 404s, library clears private data, old writes 404 and re-login returns to the workspace chooser', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('X01-U06r brand owner');
    const creatorOwner = await f.account('X01-U06r creator owner');
    const brandAdmin = await f.account('X01-U06r brand admin');
    const bw = await createWorkspace(f, brandOwner, 'X01-U06r brand workspace', 'client');
    const cw = await createWorkspace(f, creatorOwner, 'X01-U06r creator workspace', 'creator');
    const bp = `/workspaces/${bw.id}`;
    const cp = `/workspaces/${cw.id}`;
    await invite(f, brandOwner, bw, brandAdmin, 'admin');

    const project = await createProject(f, brandOwner, creatorOwner, bw, cw, 'X01-U06r', {
      contentType: 'image', quantity: 1, product: true, catalogImage: false,
    });
    const projectState = await f.json(creatorOwner.context, project.creatorProjectPath);
    const task = await f.json(creatorOwner.context, project.creatorProjectPath + '/tasks', 'POST', {
      project_version: projectState.version, title: 'X01-U06r accepted image task', specification: 'X01-U06r image delivery',
      assignee_id: creatorOwner.user.id, due_date: '2028-01-18', deliverable_id: projectState.deliverables[0].id,
    });
    const uploaded = await creatorOwner.context.request.post(f.apiBase + `/api/v1${project.creatorProjectPath}/uploads`, {
      headers, multipart: { file: { name: 'x01-u06r-accepted.jpg', mimeType: 'image/jpeg', buffer: await readFile('apps/web/public/design-lab/forest.jpg') } },
    });
    expect(uploaded.status()).toBe(201);
    const image = await uploaded.json();
    let taskState = await f.json(creatorOwner.context, `${project.creatorProjectPath}/tasks/${task.id}/draft`, 'POST', {
      version: task.version, note: 'X01-U06r formal proof', declared_quantity: 1, media_ids: [image.id],
    });
    taskState = await f.json(creatorOwner.context, `${project.creatorProjectPath}/tasks/${task.id}/submit`, 'POST', { version: taskState.version });
    const brandTasks = await f.json(brandOwner.context, `${project.brandProjectPath}/tasks`);
    const brandTask = brandTasks.items.find((row: { id: string }) => row.id === taskState.brand_task_id);
    const submissionId = taskState.submissions[taskState.submissions.length - 1].id as string;
    await f.json(brandOwner.context, `${project.brandProjectPath}/tasks/${brandTask.id}/submissions/${submissionId}/review`, 'POST', {
      version: brandTask.version, decision: 'accepted', comment: 'X01-U06r accepted source',
    });
    const asset = await f.json(brandAdmin.context, `${bp}/library/assets`, 'POST', {
      request_id: crypto.randomUUID(), submission_id: submissionId, title: 'X01-U06r asset', category: 'photography',
      tags: ['X01-U06r'], usage_scope: 'X01-U06r only', allowed_channels: ['website'], rights_confirmed: true,
    });

    const libraryPage = await brandAdmin.context.newPage();
    await libraryPage.goto(`/app/${bw.id}/library`);
    await expect(libraryPage.getByRole('heading', { name: '成果资产', exact: true })).toBeVisible();
    await libraryPage.getByRole('button', { name: '查看 X01-U06r asset', exact: true }).click();
    const assetDetail = libraryPage.getByRole('region', { name: '成果完整详情', exact: true });
    await assetDetail.getByRole('button', { name: '归档成果', exact: true }).click();
    await libraryPage.getByRole('button', { name: '核对办理', exact: true }).click();
    const staleDialog = libraryPage.getByRole('alertdialog');
    await expect(staleDialog).toContainText('归档「X01-U06r asset」');

    await removeMember(f, brandOwner, bw.id, brandAdmin.user.id);

    // Stale confirmation: the real PATCH returns 404 workspace_not_found and the library clears private data.
    const archiveReply = libraryPage.waitForResponse(r => r.request().method() === 'PATCH' && new URL(r.url()).pathname.endsWith(`/library/assets/${asset.id}`));
    await staleDialog.getByRole('button', { name: '确认提交', exact: true }).click();
    const archiveResponse = await archiveReply;
    expect(archiveResponse.status()).toBe(404);
    expect((await archiveResponse.json()).error.code).toBe('workspace_not_found');
    await expect(libraryPage.getByRole('alert').filter({ hasText: '当前内容或权限已失效，私有数据已清空。' }).first()).toBeVisible();
    await expect(staleDialog).toHaveCount(0);
    await expect(libraryPage.getByRole('button', { name: '查看 X01-U06r asset', exact: true })).toHaveCount(0);
    await expect(libraryPage.getByText('X01-U06r asset', { exact: true })).toHaveCount(0);
    expect((await f.json(brandOwner.context, `${bp}/library/assets/${asset.id}`)).archived).toBe(false);

    // Old U06 reads and writes are revoked for the removed brand admin.
    await expectApiError(f, brandAdmin.context, 'GET', `${bp}/library/assets`, undefined, 404, 'workspace_not_found');
    await expectApiError(f, brandAdmin.context, 'GET', `${bp}/library/assets/${asset.id}`, undefined, 404, 'workspace_not_found');
    await expectApiError(f, brandAdmin.context, 'PATCH', `${bp}/library/assets/${asset.id}`, { version: asset.version, archived: true }, 404, 'workspace_not_found');
    await expectApiError(f, brandAdmin.context, 'POST', `${bp}/library/assets`, {
      request_id: crypto.randomUUID(), submission_id: submissionId, title: 'X01-U06r stale asset', category: 'photography',
      tags: ['X01-U06r'], usage_scope: 'X01-U06r stale', allowed_channels: ['website'], rights_confirmed: true,
    }, 404, 'workspace_not_found');
    await expectApiError(f, brandAdmin.context, 'GET', bp, undefined, 404, 'workspace_not_found');
    expect((await f.json(brandAdmin.context, '/workspaces')).items.some((row: { id: string }) => row.id === bw.id)).toBe(false);

    await libraryPage.reload();
    await expectPageAlert(libraryPage, '工作区不存在，或你已没有访问权限。');
    await expect(libraryPage.getByRole('link', { name: '返回工作区列表', exact: true })).toBeVisible();
    await expect(libraryPage.getByRole('heading', { name: '成果资产', exact: true })).toHaveCount(0);

    await logout(libraryPage);
    await signIn(libraryPage, f, brandAdmin);
    await expectEmptyWorkspaceChooser(libraryPage);
    await libraryPage.close();
    expect((await f.json(brandOwner.context, `${bp}/library/assets/${asset.id}`)).archived).toBe(false);
  } finally {
    await f.close();
  }
});
