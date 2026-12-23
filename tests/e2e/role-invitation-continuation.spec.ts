import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { platformFixture } from './helpers/platform-api';
import { headers } from './helpers/roles';

type Fixture = Awaited<ReturnType<typeof platformFixture>>;
type Role = 'admin' | 'member' | 'viewer';
type Kind = 'client' | 'creator';
type Account = { email: string; context: BrowserContext; user: { id: string } };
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
): Promise<Account> {
  const account = await f.account(name);
  const issued = await inviteAccount(f, owner, workspace, account, role);
  await f.json(account.context, '/invitations/accept', 'POST', { token: issued.token });
  return account;
}

async function logout(f: Fixture, account: Account) {
  const response = await account.context.request.post(`${f.apiBase}/api/v1/auth/logout`, { headers });
  expect(response.ok()).toBeTruthy();
  const me = await account.context.request.get(`${f.apiBase}/api/v1/auth/me`, { headers });
  expect(me.status()).toBe(401);
}

async function signIn(page: Page, f: Fixture, account: Account) {
  await page.getByLabel('邮箱', { exact: true }).fill(account.email);
  await page.getByLabel(/^密码/).fill(f.password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
}

async function loginFromInvite(page: Page, f: Fixture, account: Account, token: string) {
  await page.goto(`/invite#${token}`);
  const continueLink = page.getByRole('link', { name: '登录并继续', exact: true });
  await expect(continueLink).toBeVisible();
  await continueLink.click();
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, f, account);
  await expect(page).toHaveURL(/\/invite$/);
  await expect(page.getByTestId('invite-accept')).toBeVisible();
}

async function roleInWorkspace(f: Fixture, account: Account, workspaceId: string) {
  const spaces = await f.json(account.context, '/workspaces');
  return spaces.items.find((item: { id: string }) => item.id === workspaceId)?.role as string | undefined;
}

async function acceptInvitation(page: Page, f: Fixture, account: Account, workspace: Workspace, role: Role) {
  await page.getByTestId('invite-accept').click();
  await page.getByRole('alertdialog').getByRole('button', { name: '确认加入', exact: true }).click();
  await expect(page).toHaveURL(urlEnding(`/app/${workspace.id}/members`));
  await expect(page.getByRole('heading', { name: '成员与邀请', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '邀请成员', exact: true })).toHaveCount(
    role === 'admin' ? 1 : 0,
  );
  expect(await roleInWorkspace(f, account, workspace.id)).toBe(role);
  // The invitation landing is members; the next login must enter the actual role home.
  await page.goto('/login');
  await expect(page).toHaveURL(urlEnding(roleHome(workspace.id, role)));
  await expect(page.getByRole('navigation', { name: '主要导航', exact: true })).toBeVisible();
}

async function declineInvitation(page: Page) {
  await page.getByTestId('invite-decline').click();
  await page.getByRole('alertdialog').getByRole('button', { name: '确认拒绝', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('已拒绝');
  await expect(page.getByTestId('invite-accept')).toHaveCount(0);
}

async function removeMember(f: Fixture, owner: Account, workspaceId: string, userId: string) {
  const members = await f.json(owner.context, `/workspaces/${workspaceId}/members`);
  const row = members.items.find((item: { user_id: string }) => item.user_id === userId);
  expect(row, `membership ${userId} in ${workspaceId}`).toBeTruthy();
  await f.json(owner.context, `/workspaces/${workspaceId}/members/${row.id}`, 'DELETE');
}

async function expectApiStatus(
  f: Fixture, context: BrowserContext, path: string, status: number,
) {
  const response = await context.request.get(f.apiBase + `/api/v1${path}`, { headers });
  expect(response.status(), `GET ${path}`).toBe(status);
}

async function confirmedCooperation(f: Fixture) {
  const brandOwner = await f.account('Deep-link brand owner');
  const creatorOwner = await f.account('Deep-link creator owner');
  const brand = await createWorkspace(f, brandOwner, 'client', 'Deep-link brand workspace');
  const creator = await createWorkspace(f, creatorOwner, 'creator', 'Deep-link creator workspace');
  const bp = `/workspaces/${brand.id}`;
  const cp = `/workspaces/${creator.id}`;
  let service = await f.json(creatorOwner.context, `${cp}/marketplace/listings`, 'POST', {
    kind: 'service',
    payload: {
      title: 'Deep-link continuation service', description: 'Synthetic service for login continuation',
      content_type: 'image', quantity: 1, amount_minor: 9000, delivery_days: 5, revision_limit: 1,
      due_date: '2028-06-20', options: [], media_ids: [],
    },
  });
  service = await f.json(creatorOwner.context, `${cp}/marketplace/listings/${service.id}/publish`, 'POST', {
    version: service.version, rights_confirmed: true,
  });
  const brandRow = await f.json(brandOwner.context, `${bp}/catalog/brands`, 'POST', {
    name: 'Deep-link brand',
  });
  const consultation = await f.json(brandOwner.context, `${bp}/marketplace/consultations`, 'POST', {
    service_id: service.id, service_version: service.published_version, brand_id: brandRow.id,
    title: 'Deep-link continuation demand', requirements: 'Confirmed cooperation for deep-link continuation',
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
    scope: 'Deep-link continuation scope', revision_limit: 1, notes: '',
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
  const brandCooperation = await f.json(brandOwner.context, `${bp}/cooperations/${cooperationId}`);
  const brandProject = await f.json(brandOwner.context, `${bp}/brand/projects/${projectId}`);
  const creatorProject = await f.json(creatorOwner.context, `${cp}/production/projects/${projectId}`);
  return {
    brandOwner, creatorOwner, brand, creator, cooperationId, projectId,
    cooperationTitle: brandCooperation.title as string,
    brandProjectTitle: brandProject.title as string,
    creatorProjectTitle: creatorProject.title as string,
  };
}

test('registered brand and creator accounts resume invitations after login and accept or decline', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('Invitation lifecycle brand owner');
    const creatorOwner = await f.account('Invitation lifecycle creator owner');
    const brand = await createWorkspace(f, brandOwner, 'client', 'Invitation lifecycle brand workspace');
    const creator = await createWorkspace(f, creatorOwner, 'creator', 'Invitation lifecycle creator workspace');
    const groups: { owner: Account; workspace: Workspace; roles: Role[] }[] = [
      { owner: brandOwner, workspace: brand, roles: ['admin', 'member', 'viewer'] },
      { owner: creatorOwner, workspace: creator, roles: ['admin', 'member', 'viewer'] },
    ];

    for (const group of groups) {
      for (const role of group.roles) {
        const accepting = await f.account(`Invitation ${role} accept`);
        const declining = await f.account(`Invitation ${role} decline`);
        const acceptedInvite = await inviteAccount(f, group.owner, group.workspace, accepting, role);
        const declinedInvite = await inviteAccount(f, group.owner, group.workspace, declining, role);

        await logout(f, accepting);
        const acceptPage = await accepting.context.newPage();
        await loginFromInvite(acceptPage, f, accepting, acceptedInvite.token);
        await acceptInvitation(acceptPage, f, accepting, group.workspace, role);
        const acceptedRows = await f.json(group.owner.context, `/workspaces/${group.workspace.id}/invitations`);
        expect(acceptedRows.items.find((row: { id: string }) => row.id === acceptedInvite.invitation.id).status).toBe('accepted');
        await acceptPage.close();

        await logout(f, declining);
        const declinePage = await declining.context.newPage();
        await loginFromInvite(declinePage, f, declining, declinedInvite.token);
        await declineInvitation(declinePage);
        expect((await f.json(declining.context, '/workspaces')).items).toHaveLength(0);
        const declinedRows = await f.json(group.owner.context, `/workspaces/${group.workspace.id}/invitations`);
        expect(declinedRows.items.find((row: { id: string }) => row.id === declinedInvite.invitation.id).status).toBe('declined');
        await declinePage.close();
      }
    }
  } finally {
    await f.close();
  }
});

test('registered accounts cannot join through wrong-email, revoked or invalid invitations', async ({ browser }) => {
  test.setTimeout(180000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('Invitation rejection brand owner');
    const creatorOwner = await f.account('Invitation rejection creator owner');
    const brand = await createWorkspace(f, brandOwner, 'client', 'Invitation rejection brand workspace');
    const creator = await createWorkspace(f, creatorOwner, 'creator', 'Invitation rejection creator workspace');

    const invited = await f.account('Invitation rejection invited account');
    const wrong = await f.account('Invitation rejection wrong account');
    const wrongInvite = await inviteAccount(f, brandOwner, brand, invited, 'member');
    await logout(f, wrong);
    const wrongPage = await wrong.context.newPage();
    await loginFromInvite(wrongPage, f, wrong, wrongInvite.token);
    await expect(wrongPage.locator('.invite-account')).toContainText(wrong.email);
    await wrongPage.getByTestId('invite-accept').click();
    await wrongPage.getByRole('alertdialog').getByRole('button', { name: '确认加入', exact: true }).click();
    await expect(wrongPage.getByRole('alertdialog').getByRole('alert')).toContainText('邮箱不一致');
    expect((await f.json(wrong.context, '/workspaces')).items).toHaveLength(0);
    expect((await f.json(invited.context, '/workspaces')).items).toHaveLength(0);
    const wrongRows = await f.json(brandOwner.context, `/workspaces/${brand.id}/invitations`);
    expect(wrongRows.items.find((row: { id: string }) => row.id === wrongInvite.invitation.id).status).toBe('pending');
    await wrongPage.close();

    const revokedRecipient = await f.account('Invitation rejection revoked account');
    const revoked = await inviteAccount(f, creatorOwner, creator, revokedRecipient, 'viewer');
    await f.json(creatorOwner.context, `/workspaces/${creator.id}/invitations/${revoked.invitation.id}/revoke`, 'POST');
    await logout(f, revokedRecipient);
    const revokedPage = await revokedRecipient.context.newPage();
    await revokedPage.goto(`/invite#${revoked.token}`);
    await expect(revokedPage.getByText('此邀请已被撤销', { exact: false })).toBeVisible();
    await expect(revokedPage.getByTestId('invite-accept')).toHaveCount(0);
    await expect(revokedPage.getByRole('link', { name: '登录并继续', exact: true })).toHaveCount(0);
    const creatorMembers = await f.json(creatorOwner.context, `/workspaces/${creator.id}/members`);
    expect(creatorMembers.items.some((row: { email: string }) => row.email === revokedRecipient.email)).toBe(false);
    await revokedPage.close();

    const invalid = await f.account('Invitation rejection invalid account');
    await logout(f, invalid);
    const invalidPage = await invalid.context.newPage();
    await invalidPage.goto(`/invite#invalid-invitation-${crypto.randomUUID()}`);
    await expect(invalidPage.getByText('未找到此邀请', { exact: false })).toBeVisible();
    await expect(invalidPage.getByTestId('invite-accept')).toHaveCount(0);
    await expect(invalidPage.getByRole('link', { name: '登录并继续', exact: true })).toHaveCount(0);
    await invalidPage.close();
  } finally {
    await f.close();
  }
});

test('U02-01/05 expired invitations show the real expired page and every malformed token path fails without membership', async ({ browser }) => {
  test.setTimeout(180000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('Invitation expiry brand owner');
    const brand = await createWorkspace(f, brandOwner, 'client', 'Invitation expiry brand workspace');
    const invited = await f.account('Invitation expiry invited account');
    const issued = await inviteAccount(f, brandOwner, brand, invited, 'member');

    // Test preparation inside the disposable schema moves the real expiry into
    // the past; the server clock and every guard stay authoritative.
    await f.expireInvitation(issued.invitation.id);
    const previewResponse = await invited.context.request.post(f.apiBase + '/api/v1/invitations/preview', { headers, data: { token: issued.token } });
    expect(previewResponse.ok()).toBeTruthy();
    expect((await previewResponse.json()).status).toBe('expired');
    for (const path of ['/invitations/accept', '/invitations/decline']) {
      const response = await invited.context.request.post(f.apiBase + `/api/v1${path}`, { headers, data: { token: issued.token } });
      expect(response.status(), `POST ${path}`).toBe(410);
      expect((await response.json()).error.code).toBe('invitation_expired');
    }
    const revokeResponse = await brandOwner.context.request.post(
      f.apiBase + `/api/v1/workspaces/${brand.id}/invitations/${issued.invitation.id}/revoke`, { headers });
    expect(revokeResponse.status()).toBe(410);
    expect((await revokeResponse.json()).error.code).toBe('invitation_expired');
    expect((await f.json(invited.context, '/workspaces')).items).toHaveLength(0);

    // Signed-out real page: expired notice, no accept entry and no login link.
    await logout(f, invited);
    const signedOutPage = await invited.context.newPage();
    await signedOutPage.goto(`/invite#${issued.token}`);
    await expect(signedOutPage.getByText('此邀请已过期，请联系工作区管理员重新邀请。', { exact: false })).toBeVisible();
    await expect(signedOutPage.getByTestId('invite-accept')).toHaveCount(0);
    await expect(signedOutPage.getByTestId('invite-decline')).toHaveCount(0);
    await expect(signedOutPage.getByRole('link', { name: '登录并继续', exact: true })).toHaveCount(0);
    await signedOutPage.close();
    // Signed-in invited account sees the same expired state, not an accept button.
    const signedInPage = await invited.context.newPage();
    await signedInPage.goto('/login');
    await signIn(signedInPage, f, invited);
    await signedInPage.goto(`/invite#${issued.token}`);
    await expect(signedInPage.getByText('此邀请已过期，请联系工作区管理员重新邀请。', { exact: false })).toBeVisible();
    await expect(signedInPage.getByTestId('invite-accept')).toHaveCount(0);
    await signedInPage.close();
    const expiredRows = await f.json(brandOwner.context, `/workspaces/${brand.id}/invitations`);
    expect(expiredRows.items.find((row: { id: string }) => row.id === issued.invitation.id).status).toBe('expired');

    // Re-inviting the same email retires the expired row and issues a fresh token;
    // the old token stays rejected and only the new one creates the membership.
    const reissued = await inviteAccount(f, brandOwner, brand, invited, 'member');
    expect(reissued.invitation.id).not.toBe(issued.invitation.id);
    const oldAccept = await invited.context.request.post(f.apiBase + '/api/v1/invitations/accept', { headers, data: { token: issued.token } });
    expect(oldAccept.status()).toBe(410);
    const rePage = await invited.context.newPage();
    await rePage.goto(`/invite#${reissued.token}`);
    await expect(rePage.getByTestId('invite-accept')).toBeVisible();
    await acceptInvitation(rePage, f, invited, brand, 'member');
    await rePage.close();
    const finalRows = await f.json(brandOwner.context, `/workspaces/${brand.id}/invitations`);
    expect(finalRows.items.find((row: { id: string }) => row.id === issued.invitation.id).status).toBe('expired');
    expect(finalRows.items.find((row: { id: string }) => row.id === reissued.invitation.id).status).toBe('accepted');

    // U02-05: malformed tokens (too short / too long) fail schema validation on
    // the real page with the invalid-input message and a retry, never an accept.
    const malformed = await f.account('Invitation malformed token account');
    await logout(f, malformed);
    for (const token of ['short-token', 'x'.repeat(300)]) {
      const apiResponse = await malformed.context.request.post(f.apiBase + '/api/v1/invitations/preview', { headers, data: { token } });
      expect(apiResponse.status()).toBe(422);
      expect((await apiResponse.json()).error.code).toBe('invalid_input');
      const page = await malformed.context.newPage();
      await page.goto(`/invite#${token}`);
      // The Next.js route announcer is also role=alert; scope to the visible feedback.
      await expect(page.locator('.feedback.error')).toContainText('填写的内容不符合要求，请检查后重试。');
      await expect(page.getByTestId('invite-accept')).toHaveCount(0);
      await expect(page.getByRole('link', { name: '登录并继续', exact: true })).toHaveCount(0);
      const retryReply = page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/invitations/preview'));
      await page.getByRole('button', { name: '重试', exact: true }).click();
      expect((await retryReply).status()).toBe(422);
      await expect(page.locator('.feedback.error')).toContainText('填写的内容不符合要求，请检查后重试。');
      await page.close();
    }
    // The malformed-token account stayed signed out; no membership was created.
    const finalMembers = await f.json(brandOwner.context, `/workspaces/${brand.id}/members`);
    expect(finalMembers.items.some((row: { email: string }) => row.email === malformed.email)).toBe(false);
  } finally {
    await f.close();
  }
});

test('signed-out roles resume confirmed cooperation and project links; invalid targets fall back', async ({ browser }) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const fixture = await confirmedCooperation(f);
    const { brandOwner, creatorOwner, brand, creator, cooperationId, projectId } = fixture;
    const brandAdmin = await addMember(f, brandOwner, brand, 'admin', 'Deep-link brand admin');
    const brandMember = await addMember(f, brandOwner, brand, 'member', 'Deep-link brand member');
    const brandViewer = await addMember(f, brandOwner, brand, 'viewer', 'Deep-link brand viewer');
    const creatorAdmin = await addMember(f, creatorOwner, creator, 'admin', 'Deep-link creator admin');
    const creatorMember = await addMember(f, creatorOwner, creator, 'member', 'Deep-link creator member');
    const creatorViewer = await addMember(f, creatorOwner, creator, 'viewer', 'Deep-link creator viewer');

    const authorized = [
      { name: 'brand owner', workspace: brand, role: 'owner', account: brandOwner },
      { name: 'brand admin', workspace: brand, role: 'admin', account: brandAdmin },
      { name: 'brand member', workspace: brand, role: 'member', account: brandMember },
      { name: 'brand viewer', workspace: brand, role: 'viewer', account: brandViewer },
      { name: 'creator owner', workspace: creator, role: 'owner', account: creatorOwner },
      { name: 'creator admin', workspace: creator, role: 'admin', account: creatorAdmin },
      { name: 'creator member', workspace: creator, role: 'member', account: creatorMember },
      { name: 'creator viewer', workspace: creator, role: 'viewer', account: creatorViewer },
    ];

    for (const actor of authorized) {
      await logout(f, actor.account);
      const page = await actor.account.context.newPage();
      const target = `/app/${actor.workspace.id}/cooperations/${cooperationId}`;
      await page.goto(target);
      await expect(page).toHaveURL(/\/login\?next=/);
      await signIn(page, f, actor.account);
      await expect(page).toHaveURL(urlEnding(target));
      await expect(page.getByRole('heading', { name: fixture.cooperationTitle, exact: true })).toBeVisible();
      await page.close();
    }

    for (const [workspace, account, title] of [
      [brand, brandAdmin, fixture.brandProjectTitle],
      [creator, creatorAdmin, fixture.creatorProjectTitle],
    ] as const) {
      await logout(f, account);
      const page = await account.context.newPage();
      const target = `/app/${workspace.id}/projects/${projectId}`;
      await page.goto(target);
      await expect(page).toHaveURL(/\/login\?next=/);
      await signIn(page, f, account);
      await expect(page).toHaveURL(urlEnding(target));
      await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
      await page.close();
    }

    for (const item of [
      {
        name: 'brand owner to creator cooperation',
        account: brandOwner,
        target: `/app/${creator.id}/cooperations/${cooperationId}`,
        fallback: roleHome(brand.id, 'owner'),
        apiPath: `/workspaces/${creator.id}/cooperations/${cooperationId}`,
      },
      {
        name: 'creator owner to brand project',
        account: creatorOwner,
        target: `/app/${brand.id}/projects/${projectId}`,
        fallback: roleHome(creator.id, 'owner'),
        apiPath: `/workspaces/${brand.id}/brand/projects/${projectId}`,
      },
    ]) {
      await logout(f, item.account);
      const page = await item.account.context.newPage();
      await page.goto(item.target);
      await expect(page).toHaveURL(/\/login\?next=/);
      await signIn(page, f, item.account);
      await expect(page).toHaveURL(urlEnding(item.fallback));
      await expectApiStatus(f, item.account.context, item.apiPath, 404);
      await page.close();
    }

    const fallbackBrand = await createWorkspace(f, brandOwner, 'client', 'Deep-link fallback brand workspace');
    const fallbackInvite = await inviteAccount(f, brandOwner, fallbackBrand, brandAdmin, 'admin');
    await f.json(brandAdmin.context, '/invitations/accept', 'POST', { token: fallbackInvite.token });
    await removeMember(f, brandOwner, brand.id, brandAdmin.user.id);
    await logout(f, brandAdmin);
    const brandAdminPage = await brandAdmin.context.newPage();
    const brandProjectTarget = `/app/${brand.id}/projects/${projectId}`;
    await brandAdminPage.goto(brandProjectTarget);
    await expect(brandAdminPage).toHaveURL(/\/login\?next=/);
    await signIn(brandAdminPage, f, brandAdmin);
    await expect(brandAdminPage).toHaveURL(urlEnding(roleHome(fallbackBrand.id, 'admin')));
    await expectApiStatus(f, brandAdmin.context, `/workspaces/${brand.id}/brand/projects/${projectId}`, 404);
    await brandAdminPage.close();

    await removeMember(f, creatorOwner, creator.id, creatorViewer.user.id);
    await logout(f, creatorViewer);
    const creatorViewerPage = await creatorViewer.context.newPage();
    const creatorCoopTarget = `/app/${creator.id}/cooperations/${cooperationId}`;
    await creatorViewerPage.goto(creatorCoopTarget);
    await expect(creatorViewerPage).toHaveURL(/\/login\?next=/);
    await signIn(creatorViewerPage, f, creatorViewer);
    await expect(creatorViewerPage).toHaveURL(/\/workspaces$/);
    await expectApiStatus(f, creatorViewer.context, `/workspaces/${creator.id}/cooperations/${cooperationId}`, 404);
    await creatorViewerPage.close();
  } finally {
    await f.close();
  }
});
