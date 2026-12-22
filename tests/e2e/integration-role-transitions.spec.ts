import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { platformFixture } from './helpers/platform-api';
import { headers } from './helpers/roles';

type Fixture = Awaited<ReturnType<typeof platformFixture>>;
type Role = 'admin' | 'member' | 'viewer';
type Kind = 'client' | 'creator';
type Account = { email: string; context: BrowserContext; user: { id: string } };
type MemberAccount = Account & { name: string };
type Workspace = { id: string };

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const urlEnding = (path: string) => new RegExp(`${escapeRegExp(path)}$`);
const roleHome = (workspaceId: string, role: string) =>
  `/app/${workspaceId}/${role === 'member' ? 'work' : 'overview'}`;

async function createWorkspace(f: Fixture, owner: Account, kind: Kind, name: string): Promise<Workspace> {
  return f.json(owner.context, '/workspaces', 'POST', { name, kind });
}

async function inviteAccount(
  f: Fixture, owner: Account, workspace: Workspace, account: Account, role: Role,
) {
  return f.json(owner.context, `/workspaces/${workspace.id}/invitations`, 'POST', {
    email: account.email, role,
  });
}

async function addMember(
  f: Fixture, owner: Account, workspace: Workspace, role: Role, name: string,
): Promise<MemberAccount> {
  const account = await f.account(name);
  const issued = await inviteAccount(f, owner, workspace, account, role);
  await f.json(account.context, '/invitations/accept', 'POST', { token: issued.token });
  return { ...account, name };
}

async function membershipId(f: Fixture, owner: Account, workspaceId: string, userId: string) {
  const members = await f.json(owner.context, `/workspaces/${workspaceId}/members`);
  const row = members.items.find((item: { id: string; user_id: string }) => item.user_id === userId);
  expect(row, `membership for ${userId} in ${workspaceId}`).toBeTruthy();
  return row.id as string;
}

async function removeMemberApi(f: Fixture, owner: Account, workspaceId: string, userId: string) {
  const id = await membershipId(f, owner, workspaceId, userId);
  await f.json(owner.context, `/workspaces/${workspaceId}/members/${id}`, 'DELETE');
}

async function memberRole(f: Fixture, owner: Account, workspaceId: string, userId: string) {
  const members = await f.json(owner.context, `/workspaces/${workspaceId}/members`);
  return members.items.find((item: { user_id: string }) => item.user_id === userId)?.role as string | undefined;
}

async function workspaceRole(f: Fixture, account: Account, workspaceId: string) {
  const spaces = await f.json(account.context, '/workspaces');
  return spaces.items.find((item: { id: string }) => item.id === workspaceId)?.role as string | undefined;
}

async function logoutApi(f: Fixture, account: Account) {
  const response = await account.context.request.post(`${f.apiBase}/api/v1/auth/logout`, { headers });
  expect(response.ok()).toBeTruthy();
}

async function signIn(page: Page, f: Fixture, account: Account) {
  await page.getByLabel('邮箱', { exact: true }).fill(account.email);
  await page.getByLabel(/^密码/).fill(f.password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
}

async function loginViaUi(f: Fixture, account: Account) {
  await logoutApi(f, account);
  const page = await account.context.newPage();
  await page.goto('/login');
  await signIn(page, f, account);
  return page;
}

async function expectRoleHomeAfterLogin(
  f: Fixture, account: Account, workspaceId: string, role: string,
) {
  const page = await loginViaUi(f, account);
  await expect(page).toHaveURL(urlEnding(roleHome(workspaceId, role)));
  await expect(page.getByRole('navigation', { name: '主要导航', exact: true })).toBeVisible();
  await page.close();
}

async function expectWorkspaceChooserAfterLogin(f: Fixture, account: Account) {
  const page = await loginViaUi(f, account);
  await expect(page).toHaveURL(urlEnding('/workspaces'));
  await page.close();
}

async function openMembers(page: Page, workspaceId: string) {
  await page.goto(`/app/${workspaceId}/members`);
  await expect(page.getByRole('heading', { name: '成员与邀请', exact: true })).toBeVisible();
}

async function changeRoleViaMembers(
  page: Page, workspaceId: string, memberName: string, role: Role,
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
}

async function removeMemberViaMembers(page: Page, workspaceId: string, memberName: string) {
  await openMembers(page, workspaceId);
  await page.getByRole('button', { name: `移除 ${memberName}`, exact: true }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText(memberName);
  const deleted = page.waitForResponse(
    response => response.request().method() === 'DELETE'
      && response.url().includes(`/api/v1/workspaces/${workspaceId}/members/`),
  );
  await dialog.getByRole('button', { name: '移除成员', exact: true }).click();
  expect((await deleted).ok()).toBeTruthy();
  await expect(dialog).toHaveCount(0);
}

async function rememberedWorkspace(page: Page, userId: string) {
  return page.evaluate(key => window.localStorage.getItem(key), `bcp:last-workspace:${userId}`);
}

async function confirmedCooperation(f: Fixture) {
  const brandOwner = await f.account('P0B1 deep-link brand owner');
  const creatorOwner = await f.account('P0B1 deep-link creator owner');
  const brand = await createWorkspace(f, brandOwner, 'client', 'P0B1 deep-link brand workspace');
  const creator = await createWorkspace(f, creatorOwner, 'creator', 'P0B1 deep-link creator workspace');
  const bp = `/workspaces/${brand.id}`;
  const cp = `/workspaces/${creator.id}`;
  let service = await f.json(creatorOwner.context, `${cp}/marketplace/listings`, 'POST', {
    kind: 'service',
    payload: {
      title: 'P0B1 deep-link continuation service', description: 'Synthetic service for project deep-link continuation',
      content_type: 'image', quantity: 1, amount_minor: 9000, delivery_days: 5, revision_limit: 1,
      due_date: '2028-06-20', options: [], media_ids: [],
    },
  });
  service = await f.json(creatorOwner.context, `${cp}/marketplace/listings/${service.id}/publish`, 'POST', {
    version: service.version, rights_confirmed: true,
  });
  const brandRow = await f.json(brandOwner.context, `${bp}/catalog/brands`, 'POST', {
    name: 'P0B1 deep-link brand',
  });
  const consultation = await f.json(brandOwner.context, `${bp}/marketplace/consultations`, 'POST', {
    service_id: service.id, service_version: service.published_version, brand_id: brandRow.id,
    title: 'P0B1 deep-link continuation demand', requirements: 'Confirmed cooperation for project deep-link continuation',
    due_date: '2028-06-20', option_keys: [], request_id: crypto.randomUUID(),
  });
  let brief = await f.json(brandOwner.context, `${bp}/brand/briefs/${consultation.brief_id}`);
  brief = await f.json(brandOwner.context, `${bp}/brand/briefs/${brief.id}`, 'PATCH', {
    version: brief.version, status: 'ready',
  });
  const invited = await f.json(brandOwner.context, `${bp}/marketplace/consultations/${consultation.id}/invite`, 'POST', {
    version: consultation.version, brief_version: brief.version,
  });
  const cooperationId = invited.cooperation_id;
  let cooperation = await f.json(creatorOwner.context, `${cp}/cooperations/${cooperationId}`);
  cooperation = await f.json(creatorOwner.context, `${cp}/cooperations/${cooperationId}/respond`, 'POST', {
    version: cooperation.version, decision: 'accepted',
  });
  let quotePage = await f.json(creatorOwner.context, `${cp}/cooperations/${cooperationId}/quotes`, 'POST', {
    version: cooperation.version, quantity: 1, amount_minor: 12000, due_date: '2028-06-19',
    scope: 'P0B1 deep-link continuation scope', revision_limit: 1, notes: '',
  });
  const quote = quotePage.quotes[0];
  quotePage = await f.json(creatorOwner.context, `${cp}/cooperations/${cooperationId}/quotes/${quote.id}/submit`, 'POST', {
    version: quotePage.version,
  });
  const latestBrief = await f.json(brandOwner.context, `${bp}/brand/briefs/${brief.id}`);
  const submitted = quotePage.quotes.find((row: { id: string }) => row.id === quote.id);
  const confirmed = await f.json(brandOwner.context, `${bp}/cooperations/${cooperationId}/quotes/${quote.id}/confirm`, 'POST', {
    version: quotePage.version, brief_version: latestBrief.version, quote_version: submitted.version,
  });
  expect(confirmed.project_id).toBeTruthy();
  const projectId = confirmed.project_id;
  const brandProject = await f.json(brandOwner.context, `${bp}/brand/projects/${projectId}`);
  const creatorProject = await f.json(creatorOwner.context, `${cp}/production/projects/${projectId}`);
  return {
    brandOwner, creatorOwner, brand, creator, projectId,
    brandProjectTitle: brandProject.title as string,
    creatorProjectTitle: creatorProject.title as string,
  };
}

test('P0B1 brand owner appoints/removes admin and owner controls all brand role conversions on the real members page', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const owner = await f.account('P0B1 brand owner');
    const workspace = await createWorkspace(f, owner, 'client', 'P0B1 brand role workspace');
    const promoted = await addMember(f, owner, workspace, 'member', 'P0B1 brand promote');
    const adminToMember = await addMember(f, owner, workspace, 'admin', 'P0B1 brand admin to member');
    const adminToViewer = await addMember(f, owner, workspace, 'admin', 'P0B1 brand admin to viewer');
    const memberToViewer = await addMember(f, owner, workspace, 'member', 'P0B1 brand member to viewer');
    const viewerToMember = await addMember(f, owner, workspace, 'viewer', 'P0B1 brand viewer to member');
    const page = await loginViaUi(f, owner);

    await changeRoleViaMembers(page, workspace.id, promoted.name, 'admin');
    expect(await memberRole(f, owner, workspace.id, promoted.user.id)).toBe('admin');

    await changeRoleViaMembers(page, workspace.id, adminToMember.name, 'member');
    expect(await memberRole(f, owner, workspace.id, adminToMember.user.id)).toBe('member');

    await changeRoleViaMembers(page, workspace.id, adminToViewer.name, 'viewer');
    expect(await memberRole(f, owner, workspace.id, adminToViewer.user.id)).toBe('viewer');

    await changeRoleViaMembers(page, workspace.id, memberToViewer.name, 'viewer');
    expect(await memberRole(f, owner, workspace.id, memberToViewer.user.id)).toBe('viewer');

    await changeRoleViaMembers(page, workspace.id, viewerToMember.name, 'member');
    expect(await memberRole(f, owner, workspace.id, viewerToMember.user.id)).toBe('member');

    await expectRoleHomeAfterLogin(f, adminToMember, workspace.id, 'member');
    await expectRoleHomeAfterLogin(f, adminToViewer, workspace.id, 'viewer');
    await expectRoleHomeAfterLogin(f, memberToViewer, workspace.id, 'viewer');
    await expectRoleHomeAfterLogin(f, viewerToMember, workspace.id, 'member');

    await removeMemberViaMembers(page, workspace.id, promoted.name);
    expect(await memberRole(f, owner, workspace.id, promoted.user.id)).toBeUndefined();
    await expectWorkspaceChooserAfterLogin(f, promoted);
    await page.close();
  } finally {
    await f.close();
  }
});

test('P0B1 creator owner appoints/removes admin and owner controls creator role conversions on the real members page', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const owner = await f.account('P0B1 creator owner');
    const workspace = await createWorkspace(f, owner, 'creator', 'P0B1 creator role workspace');
    const promoted = await addMember(f, owner, workspace, 'member', 'P0B1 creator promote');
    const adminToMember = await addMember(f, owner, workspace, 'admin', 'P0B1 creator admin to member');
    const memberToViewer = await addMember(f, owner, workspace, 'member', 'P0B1 creator member to viewer');
    const viewerToMember = await addMember(f, owner, workspace, 'viewer', 'P0B1 creator viewer to member');
    const page = await loginViaUi(f, owner);

    await changeRoleViaMembers(page, workspace.id, promoted.name, 'admin');
    expect(await memberRole(f, owner, workspace.id, promoted.user.id)).toBe('admin');

    await changeRoleViaMembers(page, workspace.id, adminToMember.name, 'member');
    expect(await memberRole(f, owner, workspace.id, adminToMember.user.id)).toBe('member');

    await changeRoleViaMembers(page, workspace.id, memberToViewer.name, 'viewer');
    expect(await memberRole(f, owner, workspace.id, memberToViewer.user.id)).toBe('viewer');

    await changeRoleViaMembers(page, workspace.id, viewerToMember.name, 'member');
    expect(await memberRole(f, owner, workspace.id, viewerToMember.user.id)).toBe('member');

    await expectRoleHomeAfterLogin(f, adminToMember, workspace.id, 'member');
    await expectRoleHomeAfterLogin(f, memberToViewer, workspace.id, 'viewer');
    await expectRoleHomeAfterLogin(f, viewerToMember, workspace.id, 'member');

    await removeMemberViaMembers(page, workspace.id, promoted.name);
    expect(await memberRole(f, owner, workspace.id, promoted.user.id)).toBeUndefined();
    await expectWorkspaceChooserAfterLogin(f, promoted);
    await page.close();
  } finally {
    await f.close();
  }
});

test('P0B1 mixed-type and mixed-role multi-workspace account remembers the creator member home and falls back to its brand owner home', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const multi = await f.account('P0B1 mixed owner member');
    const brand = await createWorkspace(f, multi, 'client', 'P0B1 mixed brand owned');
    const creatorOwner = await f.account('P0B1 mixed creator owner');
    const creator = await createWorkspace(f, creatorOwner, 'creator', 'P0B1 mixed creator workspace');
    const issued = await inviteAccount(f, creatorOwner, creator, multi, 'member');
    await f.json(multi.context, '/invitations/accept', 'POST', { token: issued.token });

    expect(await workspaceRole(f, multi, brand.id)).toBe('owner');
    expect(await workspaceRole(f, multi, creator.id)).toBe('member');

    let page = await loginViaUi(f, multi);
    await expect(page).toHaveURL(urlEnding('/workspaces'));
    await page.goto(roleHome(creator.id, 'member'));
    await expect(page).toHaveURL(urlEnding(roleHome(creator.id, 'member')));
    await expect(page.getByRole('navigation', { name: '主要导航', exact: true })).toBeVisible();
    await expect.poll(() => rememberedWorkspace(page, multi.user.id)).toBe(creator.id);
    await page.close();

    page = await loginViaUi(f, multi);
    await expect(page).toHaveURL(urlEnding(roleHome(creator.id, 'member')));
    await expect(page.getByRole('navigation', { name: '主要导航', exact: true })).toBeVisible();
    await page.close();

    await removeMemberApi(f, creatorOwner, creator.id, multi.user.id);
    page = await loginViaUi(f, multi);
    await expect(page).toHaveURL(urlEnding(roleHome(brand.id, 'owner')));
    await expect(page.getByRole('navigation', { name: '主要导航', exact: true })).toBeVisible();
    await page.close();
  } finally {
    await f.close();
  }
});

test('P0B1 owner, member and viewer can resume confirmed project deep links after login on both sides', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const fixture = await confirmedCooperation(f);
    const brandMember = await addMember(f, fixture.brandOwner, fixture.brand, 'member', 'P0B1 deep-link brand member');
    const brandViewer = await addMember(f, fixture.brandOwner, fixture.brand, 'viewer', 'P0B1 deep-link brand viewer');
    const creatorMember = await addMember(f, fixture.creatorOwner, fixture.creator, 'member', 'P0B1 deep-link creator member');
    const creatorViewer = await addMember(f, fixture.creatorOwner, fixture.creator, 'viewer', 'P0B1 deep-link creator viewer');
    const cases = [
      { label: 'brand owner', account: fixture.brandOwner, target: `/app/${fixture.brand.id}/projects/${fixture.projectId}`, title: fixture.brandProjectTitle },
      { label: 'brand member', account: brandMember, target: `/app/${fixture.brand.id}/projects/${fixture.projectId}`, title: fixture.brandProjectTitle },
      { label: 'brand viewer', account: brandViewer, target: `/app/${fixture.brand.id}/projects/${fixture.projectId}`, title: fixture.brandProjectTitle },
      { label: 'creator owner', account: fixture.creatorOwner, target: `/app/${fixture.creator.id}/projects/${fixture.projectId}`, title: fixture.creatorProjectTitle },
      { label: 'creator member', account: creatorMember, target: `/app/${fixture.creator.id}/projects/${fixture.projectId}`, title: fixture.creatorProjectTitle },
      { label: 'creator viewer', account: creatorViewer, target: `/app/${fixture.creator.id}/projects/${fixture.projectId}`, title: fixture.creatorProjectTitle },
    ];
    for (const item of cases) {
      await logoutApi(f, item.account);
      const page = await item.account.context.newPage();
      await page.goto(item.target);
      await expect(page).toHaveURL(/\/login\?next=/, `${item.label} should require login`);
      await signIn(page, f, item.account);
      await expect(page).toHaveURL(urlEnding(item.target), `${item.label} should resume ${item.target}`);
      await expect(page.getByRole('heading', { name: item.title, exact: true })).toBeVisible();
      await page.close();
    }
  } finally {
    await f.close();
  }
});
