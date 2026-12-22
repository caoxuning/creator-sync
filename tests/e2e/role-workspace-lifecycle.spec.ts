import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { platformFixture } from './helpers/platform-api';
import { headers } from './helpers/roles';

type Fixture = Awaited<ReturnType<typeof platformFixture>>;
type Role = 'admin' | 'member' | 'viewer';
type Kind = 'client' | 'creator';
type Account = { email: string; context: BrowserContext; user: { id: string } };
type Workspace = { id: string };

const roleHome = (workspaceId: string, role: string) =>
  `/app/${workspaceId}/${role === 'member' ? 'work' : 'overview'}`;
const roleHomePattern = (workspaceId: string, role: string) =>
  new RegExp(`${roleHome(workspaceId, role).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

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
  await f.json(owner.context, `/workspaces/${workspaceId}/members/${id}`, 'DELETE');
}

async function expectApiError(
  f: Fixture, context: BrowserContext, method: string, path: string, status: number, code?: string,
) {
  const response = await context.request.fetch(f.apiBase + `/api/v1${path}`, { method, headers });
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

async function openHome(page: Page, workspaceId: string, role: string) {
  await page.goto(roleHome(workspaceId, role));
  await expect(page.getByRole('navigation', { name: '主要导航', exact: true })).toBeVisible();
}

async function rememberedWorkspace(page: Page, userId: string) {
  return page.evaluate(
    key => window.localStorage.getItem(key),
    `bcp:last-workspace:${userId}`,
  );
}

async function twoWorkspaceTeam(f: Fixture, kind: Kind, label: string) {
  const owner = await f.account(`T2 ${label} owner`);
  const first = await createWorkspace(f, owner, `T2 ${label} first`, kind);
  const second = await createWorkspace(f, owner, `T2 ${label} second`, kind);
  const people: { role: Role; account: Account }[] = [];
  for (const role of ['admin', 'member', 'viewer'] as const) {
    const account = await f.account(`T2 ${label} ${role}`);
    await invite(f, owner, first, account, role);
    await invite(f, owner, second, account, role);
    people.push({ role, account });
  }
  return { owner, first, second, people };
}

async function exerciseRememberedWorkspace(
  f: Fixture, owner: Account, first: Workspace, second: Workspace,
  people: { role: Role; account: Account }[],
) {
  for (const { role, account } of people) {
    const page = await account.context.newPage();
    // First use of a multi-workspace account must choose a workspace.
    await page.goto('/login');
    await expect(page).toHaveURL(/\/workspaces$/);
    // Visiting the second workspace sets the per-account remembered preference.
    await openHome(page, second.id, role);
    await expect.poll(() => rememberedWorkspace(page, account.user.id)).toBe(second.id);
    await logout(page);
    await signIn(page, f, account);
    await expect(page).toHaveURL(roleHomePattern(second.id, role));
    // Removing the remembered workspace falls back to the remaining membership.
    await removeMember(f, owner, second.id, account.user.id);
    await logout(page);
    await signIn(page, f, account);
    await expect(page).toHaveURL(roleHomePattern(first.id, role));
    // With no memberships left the account returns to workspace selection.
    await removeMember(f, owner, first.id, account.user.id);
    await logout(page);
    await signIn(page, f, account);
    await expect(page).toHaveURL(/\/workspaces$/);
    await page.close();
  }
}

test('T1 non-owner roles lose their only workspace and land on /workspaces', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('T1 brand owner');
    const creatorOwner = await f.account('T1 creator owner');
    const brand = await createWorkspace(f, brandOwner, 'T1 brand workspace', 'client');
    const creator = await createWorkspace(f, creatorOwner, 'T1 creator workspace', 'creator');
    const cases: { label: string; owner: Account; workspace: Workspace; role: Role }[] = [
      { label: 'brand admin', owner: brandOwner, workspace: brand, role: 'admin' },
      { label: 'brand member', owner: brandOwner, workspace: brand, role: 'member' },
      { label: 'brand viewer', owner: brandOwner, workspace: brand, role: 'viewer' },
      { label: 'creator admin', owner: creatorOwner, workspace: creator, role: 'admin' },
      { label: 'creator member', owner: creatorOwner, workspace: creator, role: 'member' },
      { label: 'creator viewer', owner: creatorOwner, workspace: creator, role: 'viewer' },
    ];

    for (const item of cases) {
      const account = await f.account(`T1 ${item.label}`);
      await invite(f, item.owner, item.workspace, account, item.role);
      const page = await account.context.newPage();
      await page.goto('/login');
      await expect(page).toHaveURL(roleHomePattern(item.workspace.id, item.role));
      await expect(page.getByRole('navigation', { name: '主要导航', exact: true })).toBeVisible();
      await removeMember(f, item.owner, item.workspace.id, account.user.id);
      await logout(page);
      await signIn(page, f, account);
      await expect(page).toHaveURL(/\/workspaces$/);
      await expectApiError(f, account.context, 'GET', `/workspaces/${item.workspace.id}`, 404);
      await page.goto(`/app/${item.workspace.id}/overview`);
      await expect(page.getByText('工作区不存在，或你已没有访问权限。', { exact: true })).toBeVisible();
      await page.close();
    }
  } finally {
    await f.close();
  }
});

test('T2 brand roles remember the second workspace and fall back after removal', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const team = await twoWorkspaceTeam(f, 'client', 'brand');
    await exerciseRememberedWorkspace(f, team.owner, team.first, team.second, team.people);
  } finally {
    await f.close();
  }
});

test('T2 creator roles remember the second workspace and fall back after removal', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const team = await twoWorkspaceTeam(f, 'creator', 'creator');
    await exerciseRememberedWorkspace(f, team.owner, team.first, team.second, team.people);
  } finally {
    await f.close();
  }
});

test('owner removal and leave are structurally unavailable; owner two-workspace preference works', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    for (const [kind, label] of [['client', 'brand'], ['creator', 'creator']] as const) {
      const owner = await f.account(`T2 ${label} owner`);
      const first = await createWorkspace(f, owner, `T2 ${label} owner first`, kind);
      const second = await createWorkspace(f, owner, `T2 ${label} owner second`, kind);
      const admin = await f.account(`T2 ${label} owner-check admin`);
      await invite(f, owner, first, admin, 'admin');
      const ownerMembership = await membershipId(f, owner, first.id, owner.user.id);

      // An owner cannot be removed by an admin, by itself, or leave the workspace.
      // This verifies the structural N/A branch; it is not a passed removal branch.
      await expectApiError(
        f, admin.context, 'DELETE',
        `/workspaces/${first.id}/members/${ownerMembership}`, 403, 'forbidden',
      );
      await expectApiError(
        f, owner.context, 'DELETE',
        `/workspaces/${first.id}/members/${ownerMembership}`, 403, 'forbidden',
      );
      await expectApiError(f, owner.context, 'POST', `/workspaces/${first.id}/leave`, 403, 'owner_cannot_leave');

      const page = await owner.context.newPage();
      await page.goto('/login');
      await expect(page).toHaveURL(/\/workspaces$/);
      await openHome(page, second.id, 'owner');
      await expect.poll(() => rememberedWorkspace(page, owner.user.id)).toBe(second.id);
      await logout(page);
      await signIn(page, f, owner);
      await expect(page).toHaveURL(roleHomePattern(second.id, 'owner'));
      await page.close();
    }
  } finally {
    await f.close();
  }
});
