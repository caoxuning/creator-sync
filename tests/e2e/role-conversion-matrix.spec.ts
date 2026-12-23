import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { platformFixture } from './helpers/platform-api';
import { headers } from './helpers/roles';

// X-02 role-conversion matrix gaps on the REAL members page and REAL API:
// - brand admin→member/viewer, viewer→admin appointment, member→viewer (owner actor);
// - creator admin→viewer, member→viewer, viewer→member (owner actor);
// - admin-as-actor conversions and denials (cannot manage owner/other admin/self,
//   UI shows 所有者/无操作/本人, API answers real 403);
// - viewer/member cannot manage anyone (UI 无操作 + API 403);
// - a demoted admin's already-open members page loses write access on refresh;
// - workspace memory survives a ROLE change (not just removal), for same-kind
//   two-workspace accounts and mixed brand/creator memberships.
// Owner structural non-removability and removal→chooser fallbacks are covered by
// role-workspace-lifecycle.spec.ts / integration-role-transitions.spec.ts and are
// NOT re-counted here as removal passes. No route mocks; every write is a real
// isolated-PostgreSQL response.
type Fixture = Awaited<ReturnType<typeof platformFixture>>;
type Role = 'admin' | 'member' | 'viewer';
type Kind = 'client' | 'creator';
type Account = { email: string; context: BrowserContext; user: { id: string } };
type Workspace = { id: string };

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const roleHome = (workspaceId: string, role: string) =>
  `/app/${workspaceId}/${role === 'member' ? 'work' : 'overview'}`;
const roleHomePattern = (workspaceId: string, role: string) =>
  new RegExp(`${escapeRegExp(roleHome(workspaceId, role))}$`);
const roleLabels: Record<string, string> = { owner: '所有者', admin: '管理员', member: '成员', viewer: '只读成员' };

async function createWorkspace(f: Fixture, owner: Account, name: string, kind: Kind): Promise<Workspace> {
  return f.json(owner.context, '/workspaces', 'POST', { name, kind });
}

async function addMember(
  f: Fixture, owner: Account, workspace: Workspace, role: Role, name: string,
): Promise<Account> {
  const account = await f.account(name);
  const issued = await f.json(owner.context, `/workspaces/${workspace.id}/invitations`, 'POST', {
    email: account.email, role,
  });
  await f.json(account.context, '/invitations/accept', 'POST', { token: issued.token });
  return account;
}

async function membershipId(f: Fixture, reader: Account, workspaceId: string, userId: string) {
  const members = await f.json(reader.context, `/workspaces/${workspaceId}/members`);
  const row = members.items.find((item: { id: string; user_id: string }) => item.user_id === userId);
  expect(row, `membership for ${userId} in ${workspaceId}`).toBeTruthy();
  return row.id as string;
}

async function memberRole(f: Fixture, reader: Account, workspaceId: string, userId: string) {
  const members = await f.json(reader.context, `/workspaces/${workspaceId}/members`);
  return members.items.find((item: { user_id: string }) => item.user_id === userId)?.role as string | undefined;
}

async function expectApiError(
  f: Fixture, context: BrowserContext, method: string, path: string,
  data: unknown, status: number, code?: string,
) {
  const response = await context.request.fetch(f.apiBase + `/api/v1${path}`, { method, headers, data });
  expect(response.status(), `${method} ${path}`).toBe(status);
  if (code) expect((await response.json()).error.code).toBe(code);
}

async function signIn(page: Page, f: Fixture, account: Account) {
  await page.getByLabel('邮箱', { exact: true }).fill(account.email);
  await page.getByLabel(/^密码/).fill(f.password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
}

async function loginViaUi(f: Fixture, account: Account) {
  const response = await account.context.request.post(`${f.apiBase}/api/v1/auth/logout`, { headers });
  expect(response.ok()).toBeTruthy();
  const page = await account.context.newPage();
  await page.goto('/login');
  await signIn(page, f, account);
  return page;
}

async function openMembers(page: Page, workspaceId: string) {
  await page.goto(`/app/${workspaceId}/members`);
  await expect(page.getByRole('heading', { name: '成员与邀请', exact: true })).toBeVisible();
}

async function memberRow(page: Page, name: string) {
  const row = page.locator('tr').filter({ hasText: name });
  await expect(row).toHaveCount(1);
  return row;
}

async function changeRoleViaMembers(
  page: Page, f: Fixture, workspaceId: string, memberName: string,
  targetUserId: string, role: Role,
) {
  await openMembers(page, workspaceId);
  await page.getByRole('button', { name: `修改 ${memberName} 的角色`, exact: true }).click();
  await expect(page.locator('#member-role')).toBeVisible();
  await page.locator('#member-role').selectOption(role);
  const saved = page.waitForResponse(
    response => response.request().method() === 'PATCH'
      && response.url().includes(`/api/v1/workspaces/${workspaceId}/members/`),
  );
  await page.getByRole('button', { name: '保存角色', exact: true }).click();
  expect((await saved).ok()).toBeTruthy();
  await expect(page.locator('#member-role')).toHaveCount(0);
  await expect(page.getByText('成员角色已更新。', { exact: true })).toBeVisible();
  await expect((await memberRow(page, memberName)).getByText(roleLabels[role], { exact: true })).toBeVisible();
}

// A role change through the real page must be the same role in the real API.
async function expectRoleEverywhere(
  f: Fixture, owner: Account, workspaceId: string, account: Account, role: Role,
) {
  expect(await memberRole(f, owner, workspaceId, account.user.id)).toBe(role);
  const spaces = await f.json(account.context, '/workspaces');
  expect(spaces.items.find((item: { id: string }) => item.id === workspaceId)?.role).toBe(role);
}

async function rememberedWorkspace(page: Page, userId: string) {
  return page.evaluate(key => window.localStorage.getItem(key), `bcp:last-workspace:${userId}`);
}

async function rememberSecondWorkspace(page: Page, account: Account, workspaceId: string, role: string) {
  await page.goto(roleHome(workspaceId, role));
  await expect(page.getByRole('navigation', { name: '主要导航', exact: true })).toBeVisible();
  await expect.poll(() => rememberedWorkspace(page, account.user.id)).toBe(workspaceId);
}

test('X-02 owner-driven conversion matrix on both real members pages', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('X02 brand owner');
    const creatorOwner = await f.account('X02 creator owner');
    const bw = await createWorkspace(f, brandOwner, 'X02 brand workspace', 'client');
    const cw = await createWorkspace(f, creatorOwner, 'X02 creator workspace', 'creator');

    const brandAdmin = await addMember(f, brandOwner, bw, 'admin', 'X02 brand admin');
    const brandMember = await addMember(f, brandOwner, bw, 'member', 'X02 brand member');
    const brandViewer = await addMember(f, brandOwner, bw, 'viewer', 'X02 brand viewer');
    const creatorAdmin = await addMember(f, creatorOwner, cw, 'admin', 'X02 creator admin');
    const creatorMember = await addMember(f, creatorOwner, cw, 'member', 'X02 creator member');
    const creatorViewer = await addMember(f, creatorOwner, cw, 'viewer', 'X02 creator viewer');

    const brandPage = await brandOwner.context.newPage();
    // Brand: admin→member→viewer, then owner appoints viewer→admin.
    await changeRoleViaMembers(brandPage, f, bw.id, 'X02 brand admin', brandAdmin.user.id, 'member');
    await expectRoleEverywhere(f, brandOwner, bw.id, brandAdmin, 'member');
    await changeRoleViaMembers(brandPage, f, bw.id, 'X02 brand admin', brandAdmin.user.id, 'viewer');
    await expectRoleEverywhere(f, brandOwner, bw.id, brandAdmin, 'viewer');
    await changeRoleViaMembers(brandPage, f, bw.id, 'X02 brand member', brandMember.user.id, 'viewer');
    await expectRoleEverywhere(f, brandOwner, bw.id, brandMember, 'viewer');
    await changeRoleViaMembers(brandPage, f, bw.id, 'X02 brand viewer', brandViewer.user.id, 'admin');
    await expectRoleEverywhere(f, brandOwner, bw.id, brandViewer, 'admin');
    // The newly appointed admin logs in through the real form and lands on the admin home.
    const appointedPage = await loginViaUi(f, brandViewer);
    await expect(appointedPage).toHaveURL(roleHomePattern(bw.id, 'admin'));
    await appointedPage.close();
    await brandPage.close();

    const creatorPage = await creatorOwner.context.newPage();
    // Creator: admin→viewer, member→viewer, viewer→member.
    await changeRoleViaMembers(creatorPage, f, cw.id, 'X02 creator admin', creatorAdmin.user.id, 'viewer');
    await expectRoleEverywhere(f, creatorOwner, cw.id, creatorAdmin, 'viewer');
    await changeRoleViaMembers(creatorPage, f, cw.id, 'X02 creator member', creatorMember.user.id, 'viewer');
    await expectRoleEverywhere(f, creatorOwner, cw.id, creatorMember, 'viewer');
    await changeRoleViaMembers(creatorPage, f, cw.id, 'X02 creator viewer', creatorViewer.user.id, 'member');
    await expectRoleEverywhere(f, creatorOwner, cw.id, creatorViewer, 'member');
    const promotedPage = await loginViaUi(f, creatorViewer);
    await expect(promotedPage).toHaveURL(roleHomePattern(cw.id, 'member'));
    await promotedPage.close();
    await creatorPage.close();
  } finally {
    await f.close();
  }
});

test('X-02 admin actor: conversions allowed, owner/admin/self denied on page and API', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('X02A brand owner');
    const bw = await createWorkspace(f, brandOwner, 'X02A brand workspace', 'client');
    const admin = await addMember(f, brandOwner, bw, 'admin', 'X02A acting admin');
    const admin2 = await addMember(f, brandOwner, bw, 'admin', 'X02A other admin');
    const member = await addMember(f, brandOwner, bw, 'member', 'X02A managed member');
    const viewer = await addMember(f, brandOwner, bw, 'viewer', 'X02A managed viewer');
    const outsider = await f.account('X02A invitation outsider');

    const adminPage = await admin.context.newPage();
    await openMembers(adminPage, bw.id);
    // The acting admin sees no management actions for owner, the other admin, or self.
    // The owner row shows 所有者 twice (role badge + actions cell); assert the actions cell.
    await expect((await memberRow(adminPage, 'X02A brand owner')).locator('.actions-cell')).toHaveText('所有者');
    await expect((await memberRow(adminPage, 'X02A other admin')).locator('.actions-cell')).toHaveText('无操作');
    await expect((await memberRow(adminPage, 'X02A acting admin')).locator('.actions-cell')).toHaveText('本人');
    await expect(adminPage.getByRole('button', { name: '修改 X02A brand owner 的角色', exact: true })).toHaveCount(0);
    await expect(adminPage.getByRole('button', { name: '移除 X02A other admin', exact: true })).toHaveCount(0);
    await expect(adminPage.getByRole('button', { name: '修改 X02A acting admin 的角色', exact: true })).toHaveCount(0);

    // Real API denials for the same three targets (change AND remove).
    const ownerMid = await membershipId(f, admin, bw.id, brandOwner.user.id);
    const admin2Mid = await membershipId(f, admin, bw.id, admin2.user.id);
    const selfMid = await membershipId(f, admin, bw.id, admin.user.id);
    const memberMid = await membershipId(f, admin, bw.id, member.user.id);
    const mp = `/workspaces/${bw.id}/members`;
    for (const mid of [ownerMid, admin2Mid, selfMid]) {
      await expectApiError(f, admin.context, 'PATCH', `${mp}/${mid}`, { role: 'viewer' }, 403, 'forbidden');
      await expectApiError(f, admin.context, 'DELETE', `${mp}/${mid}`, undefined, 403, 'forbidden');
    }
    // An admin cannot grant admin either.
    await expectApiError(f, admin.context, 'PATCH', `${mp}/${memberMid}`, { role: 'admin' }, 403, 'forbidden');
    await expectApiError(f, admin.context, 'POST', `/workspaces/${bw.id}/invitations`, { email: outsider.email, role: 'admin' }, 403, 'forbidden');

    // Allowed conversions by the admin on the real page: member↔viewer.
    await changeRoleViaMembers(adminPage, f, bw.id, 'X02A managed member', member.user.id, 'viewer');
    await expectRoleEverywhere(f, brandOwner, bw.id, member, 'viewer');
    await changeRoleViaMembers(adminPage, f, bw.id, 'X02A managed viewer', viewer.user.id, 'member');
    await expectRoleEverywhere(f, brandOwner, bw.id, viewer, 'member');

    // Owner demotes the acting admin while its members page is open; after a real
    // refresh the page shows 本人 without actions and the API refuses its writes.
    const ownerPage = await brandOwner.context.newPage();
    await changeRoleViaMembers(ownerPage, f, bw.id, 'X02A acting admin', admin.user.id, 'member');
    await expectRoleEverywhere(f, brandOwner, bw.id, admin, 'member');
    await openMembers(adminPage, bw.id);
    await expect((await memberRow(adminPage, 'X02A acting admin')).locator('.actions-cell')).toHaveText('本人');
    await expect(adminPage.getByRole('button', { name: '修改 X02A managed viewer 的角色', exact: true })).toHaveCount(0);
    await expect((await memberRow(adminPage, 'X02A managed viewer')).locator('.actions-cell')).toHaveText('无操作');
    const viewerMid = await membershipId(f, brandOwner, bw.id, viewer.user.id);
    await expectApiError(f, admin.context, 'PATCH', `${mp}/${viewerMid}`, { role: 'viewer' }, 403, 'forbidden');

    // A plain viewer has no management surface at all. The managed member was
    // already demoted to viewer above, so no further role write is needed here.
    expect(await memberRole(f, brandOwner, bw.id, member.user.id)).toBe('viewer');
    const viewerPage = await member.context.newPage();
    await openMembers(viewerPage, bw.id);
    await expect(viewerPage.getByRole('button', { name: /^修改 .+ 的角色$/, exact: true })).toHaveCount(0);
    await expect(viewerPage.getByRole('button', { name: /^移除 /, exact: true })).toHaveCount(0);
    await expectApiError(f, member.context, 'PATCH', `${mp}/${viewerMid}`, { role: 'member' }, 403, 'forbidden');
    await viewerPage.close();
    await ownerPage.close();
    await adminPage.close();
  } finally {
    await f.close();
  }
});

test('X-02 workspace memory survives role changes, including mixed brand/creator memberships', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    // Same-kind pair: remembered second workspace keeps winning after demotion/promotion.
    const owner = await f.account('X02M creator owner');
    const first = await createWorkspace(f, owner, 'X02M first creator', 'creator');
    const second = await createWorkspace(f, owner, 'X02M second creator', 'creator');
    const person = await f.account('X02M remembered member');
    for (const ws of [first, second]) {
      const issued = await f.json(owner.context, `/workspaces/${ws.id}/invitations`, 'POST', { email: person.email, role: 'member' });
      await f.json(person.context, '/invitations/accept', 'POST', { token: issued.token });
    }
    const page = await loginViaUi(f, person);
    // Multi-workspace first login chooses; visiting the second remembers it.
    await expect(page).toHaveURL(/\/workspaces$/);
    await rememberSecondWorkspace(page, person, second.id, 'member');
    const ownerPage = await owner.context.newPage();
    await changeRoleViaMembers(ownerPage, f, second.id, 'X02M remembered member', person.user.id, 'viewer');
    await expectRoleEverywhere(f, owner, second.id, person, 'viewer');
    // Memory survives the role change: re-login lands on the SAME workspace, new role home.
    expect(await rememberedWorkspace(page, person.user.id)).toBe(second.id);
    const viewerLogin = await loginViaUi(f, person);
    await expect(viewerLogin).toHaveURL(roleHomePattern(second.id, 'viewer'));
    expect(await rememberedWorkspace(viewerLogin, person.user.id)).toBe(second.id);
    await viewerLogin.close();
    await changeRoleViaMembers(ownerPage, f, second.id, 'X02M remembered member', person.user.id, 'member');
    const memberLogin = await loginViaUi(f, person);
    await expect(memberLogin).toHaveURL(roleHomePattern(second.id, 'member'));
    await memberLogin.close();
    await page.close();

    // Mixed memberships: a brand-side demotion must not disturb the remembered creator workspace.
    const brandOwner = await f.account('X02M brand owner');
    const bw = await createWorkspace(f, brandOwner, 'X02M brand workspace', 'client');
    const mixed = await f.account('X02M mixed person');
    const brandInvite = await f.json(brandOwner.context, `/workspaces/${bw.id}/invitations`, 'POST', { email: mixed.email, role: 'admin' });
    await f.json(mixed.context, '/invitations/accept', 'POST', { token: brandInvite.token });
    const creatorInvite = await f.json(owner.context, `/workspaces/${first.id}/invitations`, 'POST', { email: mixed.email, role: 'member' });
    await f.json(mixed.context, '/invitations/accept', 'POST', { token: creatorInvite.token });
    const mixedPage = await loginViaUi(f, mixed);
    await expect(mixedPage).toHaveURL(/\/workspaces$/);
    await rememberSecondWorkspace(mixedPage, mixed, first.id, 'member');
    const brandPage = await brandOwner.context.newPage();
    await changeRoleViaMembers(brandPage, f, bw.id, 'X02M mixed person', mixed.user.id, 'viewer');
    await expectRoleEverywhere(f, brandOwner, bw.id, mixed, 'viewer');
    expect(await memberRole(f, owner, first.id, mixed.user.id)).toBe('member');
    const mixedLogin = await loginViaUi(f, mixed);
    await expect(mixedLogin).toHaveURL(roleHomePattern(first.id, 'member'));
    await mixedLogin.close();
    // Now demote the remembered creator side too: same workspace, viewer home.
    await changeRoleViaMembers(ownerPage, f, first.id, 'X02M mixed person', mixed.user.id, 'viewer');
    const mixedViewerLogin = await loginViaUi(f, mixed);
    await expect(mixedViewerLogin).toHaveURL(roleHomePattern(first.id, 'viewer'));
    await mixedViewerLogin.close();
    await mixedPage.close();
    await brandPage.close();
    await ownerPage.close();
  } finally {
    await f.close();
  }
});
