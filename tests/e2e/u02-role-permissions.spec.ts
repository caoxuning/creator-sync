import { test, expect, type BrowserContext } from '@playwright/test';
import { platformFixture } from './helpers/platform-api';
import { headers } from './helpers/roles';

type Fixture = Awaited<ReturnType<typeof platformFixture>>;
type Role = 'admin' | 'member' | 'viewer';
type Kind = 'client' | 'creator';
type Account = { email: string; context: BrowserContext; user: { id: string } };
type Workspace = { id: string };

const SERVICE_PAYLOAD = {
  title: 'U02 role service',
  description: 'U02 role permission service',
  content_type: 'image',
  quantity: 1,
  amount_minor: 12000,
  delivery_days: 7,
  revision_limit: 1,
  due_date: '2028-04-20',
  options: [],
  media_ids: [],
};

async function createWorkspace(f: Fixture, owner: Account, name: string, kind: Kind): Promise<Workspace> {
  return f.json(owner.context, '/workspaces', 'POST', { name, kind });
}

async function invite(f: Fixture, owner: Account, workspace: Workspace, account: Account, role: Role) {
  const issued = await f.json(owner.context, `/workspaces/${workspace.id}/invitations`, 'POST', {
    email: account.email, role,
  });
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

async function expectApiError(
  f: Fixture, context: BrowserContext, method: string, path: string, data: unknown, status: number, code?: string,
) {
  const response = await context.request.fetch(f.apiBase + `/api/v1${path}`, { method, headers, data });
  expect(response.status(), `${method} ${path}`).toBe(status);
  if (code) expect((await response.json()).error.code).toBe(code);
}

async function logout(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: '退出登录', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
}

async function signIn(page: import('@playwright/test').Page, f: Fixture, account: Account) {
  await page.getByLabel('邮箱', { exact: true }).fill(account.email);
  await page.getByLabel(/^密码/).fill(f.password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
}

async function expectEmptyWorkspaceChooser(page: import('@playwright/test').Page) {
  await expect(page).toHaveURL(/\/workspaces$/);
  await expect(page.getByText('暂无工作区', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '新建工作区', exact: true })).toBeVisible();
}

async function expectPageAlert(page: import('@playwright/test').Page, text: string) {
  await expect(page.getByRole('alert').filter({ hasText: text }).first()).toBeVisible();
}

async function readyBrief(f: Fixture, actor: Account, base: string, briefId: string) {
  const brief = await f.json(actor.context, `${base}/brand/briefs/${briefId}`);
  return f.json(actor.context, `${base}/brand/briefs/${briefId}`, 'PATCH', { version: brief.version, status: 'ready' });
}

function consultationInput(service: { id: string; published_version: number }, brandId: string, title: string) {
  return {
    service_id: service.id, service_version: service.published_version, brand_id: brandId, title,
    requirements: `U02 ${title}`, due_date: '2028-04-20', option_keys: [], request_id: crypto.randomUUID(),
  };
}

async function publishService(f: Fixture, creatorAdmin: Account, cp: string, title: string) {
  const created = await f.json(creatorAdmin.context, `${cp}/marketplace/listings`, 'POST', {
    kind: 'service', payload: { ...SERVICE_PAYLOAD, title },
  });
  return f.json(creatorAdmin.context, `${cp}/marketplace/listings/${created.id}/publish`, 'POST', {
    version: created.version, rights_confirmed: true,
  });
}

test('U02 brand roles lose old pages, writes, notifications and cooperation after removal; re-login returns to the workspace chooser', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('U02-role brand owner');
    const creatorOwner = await f.account('U02-role creator owner');
    const brandAdmin = await f.account('U02-role brand admin');
    const brandMember = await f.account('U02-role brand member');
    const brandViewer = await f.account('U02-role brand viewer');
    const creatorAdmin = await f.account('U02-role creator admin');
    const bw = await createWorkspace(f, brandOwner, 'U02-role brand workspace', 'client');
    const cw = await createWorkspace(f, creatorOwner, 'U02-role creator workspace', 'creator');
    const bp = `/workspaces/${bw.id}`;
    const cp = `/workspaces/${cw.id}`;
    await invite(f, brandOwner, bw, brandAdmin, 'admin');
    await invite(f, brandOwner, bw, brandMember, 'member');
    await invite(f, brandOwner, bw, brandViewer, 'viewer');
    await invite(f, creatorOwner, cw, creatorAdmin, 'admin');

    const service = await publishService(f, creatorAdmin, cp, 'U02 role service');
    expect(service.status).toBe('published');
    const brandRow = await f.json(brandOwner.context, `${bp}/catalog/brands`, 'POST', { name: 'U02 role brand' });

    // Brand admin creates and invites the main demand; member creates a private demand; viewer cannot write.
    const mainConsultation = await f.json(brandAdmin.context, `${bp}/marketplace/consultations`, 'POST', consultationInput(service, brandRow.id, 'U02 main demand'));
    expect(mainConsultation.cooperation_id).toBeNull();
    const mainBrief = await readyBrief(f, brandAdmin, bp, mainConsultation.brief_id);
    const invited = await f.json(brandAdmin.context, `${bp}/marketplace/consultations/${mainConsultation.id}/invite`, 'POST', {
      version: mainConsultation.version, brief_version: mainBrief.version,
    });
    expect(invited.cooperation_id).toBeTruthy();
    const cooperationId = invited.cooperation_id as string;
    // Admin keeps one ready, uninvited demand for a stale-page confirm attempt after removal.
    const targetConsultation = await f.json(brandAdmin.context, `${bp}/marketplace/consultations`, 'POST', consultationInput(service, brandRow.id, 'U02 admin invite target'));
    const targetBrief = await readyBrief(f, brandAdmin, bp, targetConsultation.brief_id);
    const memberConsultation = await f.json(brandMember.context, `${bp}/marketplace/consultations`, 'POST', consultationInput(service, brandRow.id, 'U02 member demand'));
    const memberBrief = await f.json(brandMember.context, `${bp}/brand/briefs/${memberConsultation.brief_id}`);
    expect(memberBrief.status).toBe('draft');
    await expectApiError(f, brandViewer.context, 'POST', `${bp}/marketplace/consultations`, consultationInput(service, brandRow.id, 'U02 viewer demand'), 403, 'forbidden');

    let cooperation = await f.json(creatorAdmin.context, `${cp}/cooperations/${cooperationId}`);
    expect(cooperation.status).toBe('pending');
    cooperation = await f.json(creatorAdmin.context, `${cp}/cooperations/${cooperationId}/respond`, 'POST', { version: cooperation.version, decision: 'accepted' });
    expect(cooperation.status).toBe('accepted');

    const brandCases: { label: Role; account: Account; owned: { consultation: { id: string }; brief: { id: string } } | null }[] = [
      { label: 'admin', account: brandAdmin, owned: { consultation: targetConsultation, brief: targetBrief } },
      { label: 'member', account: brandMember, owned: { consultation: memberConsultation, brief: memberBrief } },
      { label: 'viewer', account: brandViewer, owned: null },
    ];
    for (const item of brandCases) {
      const { account } = item;
      const coopPage = await account.context.newPage();
      await coopPage.goto(`/app/${bw.id}/cooperations/${cooperationId}`);
      await expect(coopPage.getByRole('heading', { name: 'U02 main demand', exact: true }), `${item.label} cooperation`).toBeVisible();
      await expect(coopPage.locator('.coop-heading .coop-status')).toHaveText('已接受');
      const notificationPage = await account.context.newPage();
      await notificationPage.goto(`/app/${bw.id}/notifications`);
      const inboxBefore = await f.json(account.context, `${bp}/inbox/notifications`);
      const isManager = item.label === 'admin';
      if (isManager) {
        // Cooperation notifications are manager-visible; the admin has one from the accepted invite.
        await expect(notificationPage.getByRole('article').first(), `${item.label} notification`).toBeVisible();
        expect(inboxBefore.items.length, `${item.label} notifications before removal`).toBeGreaterThan(0);
      } else {
        // Non-manager roles never received cooperation notifications; the inbox still read as an authorized member.
        await expect(notificationPage.getByText('暂无通知', { exact: true })).toBeVisible();
        expect(inboxBefore.items, `${item.label} notifications before removal`).toEqual([]);
      }
      const noticeId = inboxBefore.items[0]?.id as string | undefined;
      const consultPage = item.label === 'admin' ? await account.context.newPage() : null;
      if (consultPage) {
        await consultPage.goto(`/app/${bw.id}/marketplace?tab=consultations`);
        await expect(consultPage.getByRole('button', { name: '邀请报价 U02 admin invite target', exact: true })).toBeVisible();
      }

      await removeMember(f, brandOwner, bw.id, account.user.id);

      // A page opened before removal denies its next refresh with a real inbox 404.
      const refreshNotice = notificationPage.getByRole('button', { name: '刷新通知与待办', exact: true });
      if (await refreshNotice.isEnabled()) await refreshNotice.click();
      await expectPageAlert(notificationPage, '当前通知不可访问，请重新核对工作区权限。');
      await expect(notificationPage.getByRole('article')).toHaveCount(0);

      // Admin's stale U02 page still confirms an invite; the real server returns 404 because the membership is gone.
      if (consultPage) {
        await consultPage.getByRole('button', { name: '邀请报价 U02 admin invite target', exact: true }).click();
        const staleDialog = consultPage.getByRole('alertdialog');
        await expect(staleDialog).toBeVisible();
        const inviteReply = consultPage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/marketplace/consultations/${targetConsultation.id}/invite`));
        await staleDialog.getByRole('button', { name: '确认邀请报价', exact: true }).click();
        const inviteResponse = await inviteReply;
        expect(inviteResponse.status()).toBe(404);
        expect((await inviteResponse.json()).error.code).toBe('workspace_not_found');
        await expect(staleDialog.getByRole('alert')).toContainText('工作区不存在，或你已没有访问权限。');
        await expect(staleDialog).toBeVisible();
        await staleDialog.getByRole('button', { name: '取消', exact: true }).click();
        await expect(staleDialog).toHaveCount(0);
        await expectPageAlert(consultPage, '工作区不存在，或你已没有访问权限。');
        await consultPage.close();
        const targetAfter = await f.json(brandOwner.context, `${bp}/marketplace/consultations/${targetConsultation.id}`);
        expect(targetAfter.cooperation_id, 'stale invite must not create a cooperation').toBeNull();
      }

      // The open cooperation page fails its refresh and its retry with the real access error.
      const coopReply = coopPage.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith(`/cooperations/${cooperationId}`));
      await coopPage.getByRole('button', { name: '刷新合作详情', exact: true }).click();
      expect((await coopReply).status()).toBe(404);
      await expectPageAlert(coopPage, '工作区不存在，或你已没有访问权限。');
      const retryReply = coopPage.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith(`/cooperations/${cooperationId}`));
      await coopPage.getByRole('button', { name: '重试', exact: true }).click();
      expect((await retryReply).status()).toBe(404);
      await expectPageAlert(coopPage, '工作区不存在，或你已没有访问权限。');
      await expect(coopPage.getByRole('heading', { name: 'U02 main demand', exact: true })).toHaveCount(0);

      // Reloading goes through the shell workspace lookup and lands on the access fallback.
      await notificationPage.reload();
      await expectPageAlert(notificationPage, '工作区不存在，或你已没有访问权限。');
      await notificationPage.close();
      await coopPage.reload();
      await expectPageAlert(coopPage, '工作区不存在，或你已没有访问权限。');
      await expect(coopPage.getByRole('link', { name: '返回工作区列表', exact: true })).toBeVisible();

      // Old U02 reads and writes are revoked for the removed role.
      await expectApiError(f, account.context, 'GET', `${bp}/cooperations/${cooperationId}`, undefined, 404, 'workspace_not_found');
      await expectApiError(f, account.context, 'GET', `${bp}/marketplace/consultations/${mainConsultation.id}`, undefined, 404, 'workspace_not_found');
      await expectApiError(f, account.context, 'GET', `${bp}/brand/briefs/${mainBrief.id}`, undefined, 404, 'workspace_not_found');
      if (item.owned) {
        await expectApiError(f, account.context, 'GET', `${bp}/marketplace/consultations/${item.owned.consultation.id}`, undefined, 404, 'workspace_not_found');
        await expectApiError(f, account.context, 'GET', `${bp}/brand/briefs/${item.owned.brief.id}`, undefined, 404, 'workspace_not_found');
      } else {
        await expectApiError(f, account.context, 'GET', `${bp}/marketplace/listings?kind=service`, undefined, 404, 'workspace_not_found');
      }
      await expectApiError(f, account.context, 'GET', `${bp}/inbox/notifications`, undefined, 404, 'inbox_not_found');
      if (noticeId) await expectApiError(f, account.context, 'POST', `${bp}/inbox/notifications/${noticeId}/read`, {}, 404, 'inbox_not_found');
      await expectApiError(f, account.context, 'POST', `${bp}/marketplace/consultations`, consultationInput(service, brandRow.id, 'U02 removed role demand'), 404, 'workspace_not_found');
      await expectApiError(f, account.context, 'POST', `${bp}/marketplace/consultations/${targetConsultation.id}/invite`, { version: targetConsultation.version, brief_version: targetBrief.version }, 404, 'workspace_not_found');
      await expectApiError(f, account.context, 'GET', bp, undefined, 404, 'workspace_not_found');
      const spaces = await f.json(account.context, '/workspaces');
      expect(spaces.items.some((row: { id: string }) => row.id === bw.id), `${item.label} workspace list`).toBe(false);

      await logout(coopPage);
      await signIn(coopPage, f, account);
      await expectEmptyWorkspaceChooser(coopPage);
      await coopPage.close();
    }

    // The owner remains able to read the cooperation and the uninvited target after all removals.
    expect((await f.json(brandOwner.context, `${bp}/cooperations/${cooperationId}`)).status).toBe('accepted');
    expect((await f.json(brandOwner.context, `${bp}/marketplace/consultations/${targetConsultation.id}`)).cooperation_id).toBeNull();
  } finally {
    await f.close();
  }
});

test('U02 creator viewer removal and creator admin demotion revoke U02 writes, keep read-only pages and preserve stale input on a real 403', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('U02-role2 brand owner');
    const creatorOwner = await f.account('U02-role2 creator owner');
    const creatorAdmin = await f.account('U02-role2 creator admin');
    const creatorViewer = await f.account('U02-role2 creator viewer');
    const bw = await createWorkspace(f, brandOwner, 'U02-role2 brand workspace', 'client');
    const cw = await createWorkspace(f, creatorOwner, 'U02-role2 creator workspace', 'creator');
    const bp = `/workspaces/${bw.id}`;
    const cp = `/workspaces/${cw.id}`;
    await invite(f, creatorOwner, cw, creatorAdmin, 'admin');
    await invite(f, creatorOwner, cw, creatorViewer, 'viewer');

    const adminProfile = await f.json(creatorAdmin.context, `${cp}/marketplace/profile`, 'PUT', {
      version: 0,
      payload: { display_name: 'U02 admin profile draft', description: 'U02 creator profile', specialties: ['Photography'] },
    });
    expect(adminProfile.draft.display_name).toBe('U02 admin profile draft');
    const service = await publishService(f, creatorAdmin, cp, 'U02 creator service');
    expect(service.status).toBe('published');
    const brandRow = await f.json(brandOwner.context, `${bp}/catalog/brands`, 'POST', { name: 'U02 role2 brand' });
    const consultation = await f.json(brandOwner.context, `${bp}/marketplace/consultations`, 'POST', consultationInput(service, brandRow.id, 'U02 creator demand'));
    const brief = await readyBrief(f, brandOwner, bp, consultation.brief_id);
    const invited = await f.json(brandOwner.context, `${bp}/marketplace/consultations/${consultation.id}/invite`, 'POST', {
      version: consultation.version, brief_version: brief.version,
    });
    const cooperationId = invited.cooperation_id as string;
    let cooperation = await f.json(creatorAdmin.context, `${cp}/cooperations/${cooperationId}`);
    cooperation = await f.json(creatorAdmin.context, `${cp}/cooperations/${cooperationId}/respond`, 'POST', { version: cooperation.version, decision: 'accepted' });
    expect(cooperation.status).toBe('accepted');

    // Creator viewer can read U02 lists and cooperation, but every write is forbidden; cooperation notifications stay manager-only.
    expect((await f.json(creatorViewer.context, `${cp}/marketplace/listings?kind=service`)).items.some((row: { id: string }) => row.id === service.id)).toBe(true);
    expect((await f.json(creatorViewer.context, `${cp}/cooperations/${cooperationId}`)).id).toBe(cooperationId);
    await expectApiError(f, creatorViewer.context, 'PUT', `${cp}/marketplace/profile`, { version: 0, payload: { display_name: 'U02 viewer attempt', description: '', specialties: [] } }, 403, 'forbidden');
    await expectApiError(f, creatorViewer.context, 'POST', `${cp}/marketplace/listings`, { kind: 'work', payload: { ...SERVICE_PAYLOAD, title: 'U02 viewer work' } }, 403, 'forbidden');
    await expectApiError(f, creatorViewer.context, 'POST', `${cp}/cooperations/${cooperationId}/respond`, { version: cooperation.version, decision: 'accepted' }, 403, 'forbidden');
    const viewerInbox = await f.json(creatorViewer.context, `${cp}/inbox/notifications`);
    expect(viewerInbox.items).toEqual([]);

    const viewerServicePage = await creatorViewer.context.newPage();
    await viewerServicePage.goto(`/app/${cw.id}/marketplace?tab=service`);
    await expect(viewerServicePage.getByText('U02 creator service', { exact: true })).toBeVisible();
    await expect(viewerServicePage.getByText('团队内可见 · 只读', { exact: true })).toBeVisible();
    await expect(viewerServicePage.getByRole('button', { name: '新建服务套餐', exact: true })).toHaveCount(0);
    const viewerCoopPage = await creatorViewer.context.newPage();
    await viewerCoopPage.goto(`/app/${cw.id}/cooperations/${cooperationId}`);
    await expect(viewerCoopPage.getByRole('heading', { name: 'U02 creator demand', exact: true })).toBeVisible();
    await expect(viewerCoopPage.locator('.coop-heading .coop-status')).toHaveText('已接受');
    const viewerNoticePage = await creatorViewer.context.newPage();
    await viewerNoticePage.goto(`/app/${cw.id}/notifications`);
    await expect(viewerNoticePage.getByText('暂无通知', { exact: true })).toBeVisible();

    await removeMember(f, creatorOwner, cw.id, creatorViewer.user.id);

    // The open marketplace page fails its refresh and its retry against the real server.
    const serviceReply = viewerServicePage.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith('/marketplace/listings'));
    await viewerServicePage.getByRole('button', { name: '刷新服务套餐列表', exact: true }).click();
    expect((await serviceReply).status()).toBe(404);
    await expectPageAlert(viewerServicePage, '工作区不存在，或你已没有访问权限。');
    const serviceRetry = viewerServicePage.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith('/marketplace/listings'));
    await viewerServicePage.getByRole('button', { name: '重试', exact: true }).click();
    expect((await serviceRetry).status()).toBe(404);
    await expectPageAlert(viewerServicePage, '工作区不存在，或你已没有访问权限。');
    await expect(viewerServicePage.getByText('U02 creator service', { exact: true })).toHaveCount(0);

    // The open notification page denies its next refresh with a real inbox 404.
    const noticeRefresh = viewerNoticePage.getByRole('button', { name: '刷新通知与待办', exact: true });
    if (await noticeRefresh.isEnabled()) await noticeRefresh.click();
    await expectPageAlert(viewerNoticePage, '当前通知不可访问，请重新核对工作区权限。');
    await expect(viewerNoticePage.getByRole('article')).toHaveCount(0);

    // The open cooperation page fails its refresh against the real server.
    const viewerCoopReply = viewerCoopPage.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith(`/cooperations/${cooperationId}`));
    await viewerCoopPage.getByRole('button', { name: '刷新合作详情', exact: true }).click();
    expect((await viewerCoopReply).status()).toBe(404);
    await expectPageAlert(viewerCoopPage, '工作区不存在，或你已没有访问权限。');

    await viewerNoticePage.reload();
    await expectPageAlert(viewerNoticePage, '工作区不存在，或你已没有访问权限。');
    await viewerNoticePage.close();
    await viewerServicePage.reload();
    await expectPageAlert(viewerServicePage, '工作区不存在，或你已没有访问权限。');
    await expect(viewerServicePage.getByRole('link', { name: '返回工作区列表', exact: true })).toBeVisible();

    await expectApiError(f, creatorViewer.context, 'GET', `${cp}/cooperations/${cooperationId}`, undefined, 404, 'workspace_not_found');
    await expectApiError(f, creatorViewer.context, 'GET', `${cp}/marketplace/listings?kind=service`, undefined, 404, 'workspace_not_found');
    await expectApiError(f, creatorViewer.context, 'GET', `${cp}/marketplace/profile`, undefined, 404, 'workspace_not_found');
    await expectApiError(f, creatorViewer.context, 'GET', `${cp}/inbox/notifications`, undefined, 404, 'inbox_not_found');
    await expectApiError(f, creatorViewer.context, 'PUT', `${cp}/marketplace/profile`, { version: 0, payload: { display_name: 'U02 removed viewer edit', description: '', specialties: [] } }, 404, 'workspace_not_found');
    await expectApiError(f, creatorViewer.context, 'POST', `${cp}/marketplace/listings`, { kind: 'work', payload: { ...SERVICE_PAYLOAD, title: 'U02 removed viewer work' } }, 404, 'workspace_not_found');
    await expectApiError(f, creatorViewer.context, 'POST', `${cp}/cooperations/${cooperationId}/respond`, { version: cooperation.version, decision: 'accepted' }, 404, 'workspace_not_found');
    await expectApiError(f, creatorViewer.context, 'GET', cp, undefined, 404, 'workspace_not_found');
    expect((await f.json(creatorViewer.context, '/workspaces')).items.some((row: { id: string }) => row.id === cw.id)).toBe(false);

    await logout(viewerCoopPage);
    await signIn(viewerCoopPage, f, creatorViewer);
    await expectEmptyWorkspaceChooser(viewerCoopPage);
    await viewerCoopPage.close();

    // The admin can read cooperation notifications before demotion; that visibility is manager-only.
    const adminInbox = await f.json(creatorAdmin.context, `${cp}/inbox/notifications`);
    expect(adminInbox.items.length).toBeGreaterThan(0);
    const adminNoticeId = adminInbox.items[0].id as string;

    // Creator admin still holds an open profile editor with manager controls before demotion.
    const adminPage = await creatorAdmin.context.newPage();
    await adminPage.goto(`/app/${cw.id}/marketplace?tab=profile`);
    await expect(adminPage.locator('.workspace-identity')).toContainText('管理员');
    await expect(adminPage.getByLabel('公开名称', { exact: true })).toHaveValue('U02 admin profile draft');
    await expect(adminPage.getByRole('button', { name: '保存草稿', exact: true })).toBeEnabled();
    await adminPage.getByLabel('公开名称', { exact: true }).fill('U02 demoted admin edit');

    const adminMembership = await membershipId(f, creatorOwner, cw.id, creatorAdmin.user.id);
    const demoted = await f.json(creatorOwner.context, `${cp}/members/${adminMembership}`, 'PATCH', { role: 'viewer' });
    expect(demoted.role).toBe('viewer');
    expect((await f.json(creatorAdmin.context, cp)).role).toBe('viewer');

    // The stale admin page confirms the save; the real server rejects it with 403 and the page keeps the typed value.
    await expect(adminPage.locator('.workspace-identity')).toContainText('管理员');
    await adminPage.getByRole('button', { name: '保存草稿', exact: true }).click();
    const saveDialog = adminPage.getByRole('alertdialog');
    await expect(saveDialog).toBeVisible();
    const saveReply = adminPage.waitForResponse(r => r.request().method() === 'PUT' && new URL(r.url()).pathname.endsWith('/marketplace/profile'));
    await saveDialog.getByRole('button', { name: '确认保存', exact: true }).click();
    const saveResponse = await saveReply;
    expect(saveResponse.status()).toBe(403);
    expect((await saveResponse.json()).error.code).toBe('forbidden');
    await expect(saveDialog.getByRole('alert')).toContainText('你没有执行此操作的权限。');
    await expect(adminPage.getByLabel('公开名称', { exact: true })).toHaveValue('U02 demoted admin edit');
    await saveDialog.getByRole('button', { name: '取消', exact: true }).click();
    await expect(saveDialog).toHaveCount(0);
    await expect(adminPage.getByLabel('公开名称', { exact: true })).toHaveValue('U02 demoted admin edit');
    const profileAfterDenied = await f.json(creatorOwner.context, `${cp}/marketplace/profile`);
    expect(profileAfterDenied.draft.display_name).toBe('U02 admin profile draft');
    expect(profileAfterDenied.version).toBe(adminProfile.version);

    // Reloading resolves the new viewer role: read-only profile, read-only service list, and no cooperation notifications.
    await adminPage.reload();
    await expect(adminPage.locator('.workspace-identity')).toContainText('只读成员');
    await expect(adminPage.getByLabel('公开名称', { exact: true })).toBeDisabled();
    await expect(adminPage.getByLabel('公开名称', { exact: true })).toHaveValue('U02 admin profile draft');
    await expect(adminPage.getByRole('button', { name: '保存草稿', exact: true })).toHaveCount(0);
    await expect(adminPage.getByRole('button', { name: '发布已保存草稿', exact: true })).toHaveCount(0);
    await adminPage.goto(`/app/${cw.id}/marketplace?tab=service`);
    await expect(adminPage.getByText('U02 creator service', { exact: true })).toBeVisible();
    await expect(adminPage.getByText('团队内可见 · 只读', { exact: true })).toBeVisible();
    await expect(adminPage.getByRole('button', { name: '新建服务套餐', exact: true })).toHaveCount(0);
    await expect(adminPage.getByRole('button', { name: '发布U02 creator service', exact: true })).toHaveCount(0);
    await expect(adminPage.getByRole('button', { name: '下架U02 creator service', exact: true })).toHaveCount(0);
    await adminPage.goto(`/app/${cw.id}/notifications`);
    await expect(adminPage.getByText('暂无通知', { exact: true })).toBeVisible();
    await expect(adminPage.getByRole('article')).toHaveCount(0);

    // U02 reads stay available; writes now return 403 and the manager-only notification is no longer readable.
    expect((await f.json(creatorAdmin.context, `${cp}/cooperations/${cooperationId}`)).status).toBe('accepted');
    expect((await f.json(creatorAdmin.context, `${cp}/marketplace/listings?kind=service`)).items.some((row: { id: string }) => row.id === service.id)).toBe(true);
    expect((await f.json(creatorAdmin.context, `${cp}/marketplace/profile`)).draft.display_name).toBe('U02 admin profile draft');
    expect((await f.json(creatorAdmin.context, `${cp}/inbox/notifications`)).items).toEqual([]);
    await expectApiError(f, creatorAdmin.context, 'POST', `${cp}/inbox/notifications/${adminNoticeId}/read`, {}, 404, 'inbox_not_found');
    await expectApiError(f, creatorAdmin.context, 'PUT', `${cp}/marketplace/profile`, { version: adminProfile.version, payload: { display_name: 'U02 demoted admin write', description: '', specialties: [] } }, 403, 'forbidden');
    await expectApiError(f, creatorAdmin.context, 'POST', `${cp}/marketplace/profile/publish`, { version: adminProfile.version, rights_confirmed: true }, 403, 'forbidden');
    await expectApiError(f, creatorAdmin.context, 'POST', `${cp}/marketplace/listings`, { kind: 'work', payload: { ...SERVICE_PAYLOAD, title: 'U02 demoted admin work' } }, 403, 'forbidden');
    await expectApiError(f, creatorAdmin.context, 'POST', `${cp}/marketplace/listings/${service.id}/publish`, { version: service.version, rights_confirmed: true }, 403, 'forbidden');
    await expectApiError(f, creatorAdmin.context, 'POST', `${cp}/cooperations/${cooperationId}/respond`, { version: cooperation.version, decision: 'accepted' }, 403, 'forbidden');
    expect((await f.json(creatorAdmin.context, `${cp}/marketplace/profile`)).draft.display_name).toBe('U02 admin profile draft');

    // Re-login lands on the viewer home and drops manager navigation.
    await logout(adminPage);
    await signIn(adminPage, f, creatorAdmin);
    await expect(adminPage).toHaveURL(new RegExp(`/app/${cw.id}/overview$`));
    await expect(adminPage.locator('.workspace-identity')).toContainText('只读成员');
    await expect(adminPage.getByRole('navigation', { name: '主要导航', exact: true }).getByRole('link', { name: '工作台', exact: true })).toBeVisible();
    await adminPage.goto(`/app/${cw.id}/members`);
    await expect(adminPage.locator('.workspace-identity')).toContainText('只读成员');
    const management = adminPage.getByRole('navigation', { name: '工作区管理页面', exact: true });
    await expect(management.getByRole('link', { name: '预算与收支', exact: true })).toHaveCount(0);
    await expect(management.getByRole('link', { name: '经营统计', exact: true })).toHaveCount(0);
    await expect(management.getByRole('link', { name: '操作记录', exact: true })).toHaveCount(0);
    await expect(management.getByRole('link', { name: '成员与邀请', exact: true })).toBeVisible();
    await adminPage.close();
  } finally {
    await f.close();
  }
});

test('U02 remaining pages: quote editor, works, legacy profile and cooperation lists lose permission with real 403/404 and keep typed input', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('U02-role3 brand owner');
    const creatorOwner = await f.account('U02-role3 creator owner');
    const creatorMember = await f.account('U02-role3 creator member');
    const creatorAdmin = await f.account('U02-role3 creator admin');
    const bw = await createWorkspace(f, brandOwner, 'U02-role3 brand workspace', 'client');
    const cw = await createWorkspace(f, creatorOwner, 'U02-role3 creator workspace', 'creator');
    const bp = `/workspaces/${bw.id}`;
    const cp = `/workspaces/${cw.id}`;
    await invite(f, creatorOwner, cw, creatorMember, 'member');
    await invite(f, creatorOwner, cw, creatorAdmin, 'admin');

    // A pending accepted cooperation without a confirmed quote keeps the quote editor active.
    const service = await publishService(f, creatorAdmin, cp, 'U02 role3 service');
    const brandRow = await f.json(brandOwner.context, `${bp}/catalog/brands`, 'POST', { name: 'U02 role3 brand' });
    const consultation = await f.json(brandOwner.context, `${bp}/marketplace/consultations`, 'POST', consultationInput(service, brandRow.id, 'U02 role3 demand'));
    const brief = await readyBrief(f, brandOwner, bp, consultation.brief_id);
    const invited = await f.json(brandOwner.context, `${bp}/marketplace/consultations/${consultation.id}/invite`, 'POST', {
      version: consultation.version, brief_version: brief.version,
    });
    const cooperationId = invited.cooperation_id as string;
    let cooperation = await f.json(creatorAdmin.context, `${cp}/cooperations/${cooperationId}`);
    cooperation = await f.json(creatorAdmin.context, `${cp}/cooperations/${cooperationId}/respond`, 'POST', { version: cooperation.version, decision: 'accepted' });
    expect(cooperation.status).toBe('accepted');
    expect(cooperation.project_id).toBeNull();

    // The member may draft quotes and edit work drafts, but may not publish or edit the legacy profile.
    const work = await f.json(creatorMember.context, `${cp}/marketplace/listings`, 'POST', {
      kind: 'work', payload: { ...SERVICE_PAYLOAD, title: 'U02 role3 work', media_ids: [] },
    });
    expect(work.status).toBe('draft');
    await expectApiError(f, creatorMember.context, 'PUT', `${cp}/creator-profile`, { version: 1, specialty: 'member attempt', bio: '', contact_email: '' }, 403, 'forbidden');
    await expectApiError(f, creatorMember.context, 'POST', `${cp}/marketplace/listings/${work.id}/publish`, { version: work.version, rights_confirmed: true }, 403, 'forbidden');

    // Open real pages before any role change: quote editor (member), works tab (member),
    // legacy creator profile (admin), cooperation list and detail (admin).
    const quotePage = await creatorMember.context.newPage();
    await quotePage.goto(`/app/${cw.id}/cooperations/${cooperationId}`);
    await expect(quotePage.getByRole('heading', { name: '方案草稿', exact: true })).toBeVisible();
    await quotePage.getByLabel('方案说明', { exact: true }).fill('U02 role3 member scope kept after demotion');
    await quotePage.getByLabel('报价备注', { exact: true }).fill('U02 role3 typed notes');
    await expect(quotePage.getByRole('button', { name: '保存方案草稿', exact: true })).toBeEnabled();

    const workPage = await creatorMember.context.newPage();
    await workPage.goto(`/app/${cw.id}/marketplace?tab=work`);
    await expect(workPage.getByText('U02 role3 work', { exact: true })).toBeVisible();
    await expect(workPage.getByText('可维护作品草稿 · 发布由负责人确认', { exact: true })).toBeVisible();
    await workPage.getByRole('button', { name: '编辑U02 role3 work', exact: true }).click();
    const workDialog = workPage.getByRole('dialog', { name: '编辑作品', exact: true });
    await expect(workDialog).toBeVisible();
    await workDialog.getByLabel('标题', { exact: true }).fill('U02 role3 work edited before demotion');

    const profilePage = await creatorAdmin.context.newPage();
    await profilePage.goto(`/app/${cw.id}/profile`);
    await expect(profilePage.getByRole('heading', { name: '创作者档案', exact: true })).toBeVisible();
    await expect(profilePage.getByRole('button', { name: '保存档案', exact: true })).toBeEnabled();
    await profilePage.getByLabel('专长', { exact: true }).fill('U02 role3 admin specialty kept');

    const coopListPage = await creatorAdmin.context.newPage();
    await coopListPage.goto(`/app/${cw.id}/cooperations/list`);
    await expect(coopListPage.getByRole('heading', { name: 'U02 role3 demand', exact: true })).toBeVisible();
    const coopDetailPage = await creatorAdmin.context.newPage();
    await coopDetailPage.goto(`/app/${cw.id}/cooperations/${cooperationId}`);
    await expect(coopDetailPage.getByRole('heading', { name: 'U02 role3 demand', exact: true })).toBeVisible();

    // Demote the member to viewer and the admin to viewer while their pages stay open.
    const memberMembership = await membershipId(f, creatorOwner, cw.id, creatorMember.user.id);
    expect((await f.json(creatorOwner.context, `${cp}/members/${memberMembership}`, 'PATCH', { role: 'viewer' })).role).toBe('viewer');
    const adminMembership = await membershipId(f, creatorOwner, cw.id, creatorAdmin.user.id);
    expect((await f.json(creatorOwner.context, `${cp}/members/${adminMembership}`, 'PATCH', { role: 'viewer' })).role).toBe('viewer');

    // The stale quote page still submits its save; the real server answers 403 and the typed scope/notes stay.
    const quoteReply = quotePage.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(`/cooperations/${cooperationId}/quotes`));
    await quotePage.getByRole('button', { name: '保存方案草稿', exact: true }).click();
    const quoteResponse = await quoteReply;
    expect(quoteResponse.status()).toBe(403);
    expect((await quoteResponse.json()).error.code).toBe('forbidden');
    await expectPageAlert(quotePage, '你没有执行此操作的权限。');
    await expect(quotePage.getByLabel('方案说明', { exact: true })).toHaveValue('U02 role3 member scope kept after demotion');
    await expect(quotePage.getByLabel('报价备注', { exact: true })).toHaveValue('U02 role3 typed notes');
    expect((await f.json(creatorOwner.context, `${cp}/cooperations/${cooperationId}`)).quotes).toHaveLength(0);

    // Reloading resolves the viewer role: the unsaved quote survives as a read-only copy with no save button.
    await quotePage.reload();
    await expect(quotePage.getByRole('heading', { name: 'U02 role3 demand', exact: true })).toBeVisible();
    await expect(quotePage.getByRole('button', { name: '保存方案草稿', exact: true })).toHaveCount(0);
    await expect(quotePage.getByRole('button', { name: '正式提交报价', exact: true })).toHaveCount(0);

    // The stale work editor still submits; the real server answers 403 and keeps the typed title.
    const workReply = workPage.waitForResponse(r => r.request().method() === 'PATCH' && new URL(r.url()).pathname.endsWith(`/marketplace/listings/${work.id}`));
    await workDialog.getByRole('button', { name: '保存草稿', exact: true }).click();
    const workResponse = await workReply;
    expect(workResponse.status()).toBe(403);
    expect((await workResponse.json()).error.code).toBe('forbidden');
    await expect(workDialog.getByRole('alert')).toContainText('你没有执行此操作的权限。');
    await expect(workDialog.getByLabel('标题', { exact: true })).toHaveValue('U02 role3 work edited before demotion');
    await workDialog.getByRole('button', { name: '取消', exact: true }).click();
    await expect(workDialog).toHaveCount(0);
    expect((await f.json(creatorOwner.context, `${cp}/marketplace/listings/${work.id}`)).draft.title).toBe('U02 role3 work');

    // Reloading the works tab resolves the viewer role: read-only with no edit or create affordance.
    await workPage.reload();
    await expect(workPage.getByText('U02 role3 work', { exact: true })).toBeVisible();
    await expect(workPage.getByText('团队内可见 · 只读', { exact: true })).toBeVisible();
    await expect(workPage.getByRole('button', { name: '新建作品', exact: true })).toHaveCount(0);
    await expect(workPage.getByRole('button', { name: '编辑U02 role3 work', exact: true })).toHaveCount(0);

    // The stale legacy profile page still saves; the real server answers 403 and keeps the typed specialty.
    const profileReply = profilePage.waitForResponse(r => r.request().method() === 'PUT' && new URL(r.url()).pathname.endsWith('/creator-profile'));
    await profilePage.getByRole('button', { name: '保存档案', exact: true }).click();
    const profileResponse = await profileReply;
    expect(profileResponse.status()).toBe(403);
    expect((await profileResponse.json()).error.code).toBe('forbidden');
    await expectPageAlert(profilePage, '你没有执行此操作的权限。');
    await expect(profilePage.getByLabel('专长', { exact: true })).toHaveValue('U02 role3 admin specialty kept');
    // Reloading resolves the read-only profile without any save affordance.
    await profilePage.reload();
    await expect(profilePage.getByRole('heading', { name: '创作者档案', exact: true })).toBeVisible();
    await expect(profilePage.getByRole('button', { name: '保存档案', exact: true })).toHaveCount(0);
    await expect(profilePage.getByLabel('专长', { exact: true })).toHaveCount(0);
    await profilePage.close();

    // The stale cooperation list and detail refresh keep read access as a viewer.
    const listReply = coopListPage.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith('/cooperations'));
    await coopListPage.getByRole('button', { name: '刷新合作邀请', exact: true }).click();
    expect((await listReply).ok()).toBeTruthy();
    await expect(coopListPage.getByRole('heading', { name: 'U02 role3 demand', exact: true })).toBeVisible();
    const detailReply = coopDetailPage.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith(`/cooperations/${cooperationId}`));
    await coopDetailPage.getByRole('button', { name: '刷新合作详情', exact: true }).click();
    expect((await detailReply).ok()).toBeTruthy();
    await expect(coopDetailPage.getByRole('button', { name: '正式提交报价', exact: true })).toHaveCount(0);
    await expect(coopDetailPage.getByRole('button', { name: '接受邀请', exact: true })).toHaveCount(0);

    // Backend authority after demotion: reads stay, every write is a real 403.
    await expectApiError(f, creatorMember.context, 'POST', `${cp}/cooperations/${cooperationId}/quotes`, { version: cooperation.version, amount_minor: 12000, due_date: '2028-04-20', scope: 'U02 demoted scope', revision_limit: 1, notes: '' }, 403, 'forbidden');
    await expectApiError(f, creatorMember.context, 'PATCH', `${cp}/marketplace/listings/${work.id}`, { version: work.version, payload: { ...SERVICE_PAYLOAD, title: 'U02 demoted work write', media_ids: [] } }, 403, 'forbidden');
    await expectApiError(f, creatorAdmin.context, 'PUT', `${cp}/creator-profile`, { version: 1, specialty: 'U02 demoted specialty', bio: '', contact_email: '' }, 403, 'forbidden');
    await expectApiError(f, creatorAdmin.context, 'POST', `${cp}/cooperations/${cooperationId}/respond`, { version: cooperation.version, decision: 'accepted' }, 403, 'forbidden');
    expect((await f.json(creatorMember.context, `${cp}/cooperations/${cooperationId}`)).status).toBe('accepted');
    expect((await f.json(creatorAdmin.context, `${cp}/creator-profile`)).specialty).not.toBe('U02 demoted specialty');

    // Now remove the demoted member entirely: the open quote page denies refresh AND reload with real 404s.
    await removeMember(f, creatorOwner, cw.id, creatorMember.user.id);
    const removedReply = quotePage.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith(`/cooperations/${cooperationId}`));
    await quotePage.getByRole('button', { name: '刷新合作详情', exact: true }).click();
    expect((await removedReply).status()).toBe(404);
    await expectPageAlert(quotePage, '工作区不存在，或你已没有访问权限。');
    await quotePage.reload();
    await expectPageAlert(quotePage, '工作区不存在，或你已没有访问权限。');
    const removedWorkReply = workPage.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith('/marketplace/listings'));
    await workPage.getByRole('button', { name: '刷新作品列表', exact: true }).click();
    expect((await removedWorkReply).status()).toBe(404);
    await expectPageAlert(workPage, '工作区不存在，或你已没有访问权限。');
    await expect(workPage.getByText('U02 role3 work', { exact: true })).toHaveCount(0);
    await expectApiError(f, creatorMember.context, 'GET', `${cp}/cooperations/${cooperationId}`, undefined, 404, 'workspace_not_found');
    await expectApiError(f, creatorMember.context, 'GET', `${cp}/cooperations`, undefined, 404, 'workspace_not_found');
    await expectApiError(f, creatorMember.context, 'GET', `${cp}/creator-profile`, undefined, 404, 'workspace_not_found');
    await expectApiError(f, creatorMember.context, 'GET', `${cp}/marketplace/listings?kind=work`, undefined, 404, 'workspace_not_found');
    await quotePage.close();
    await workPage.close();

    // The demoted admin keeps viewer read access on list and detail; the owner still sees the untouched records.
    expect((await f.json(creatorAdmin.context, `${cp}/cooperations`)).items.some((row: { id: string }) => row.id === cooperationId)).toBe(true);
    expect((await f.json(creatorOwner.context, `${cp}/cooperations/${cooperationId}`)).quotes).toHaveLength(0);
    expect((await f.json(creatorOwner.context, `${cp}/marketplace/listings/${work.id}`)).draft.title).toBe('U02 role3 work');
    await coopListPage.close();
    await coopDetailPage.close();
  } finally {
    await f.close();
  }
});
