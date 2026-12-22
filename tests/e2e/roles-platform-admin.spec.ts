import {test,expect} from '@playwright/test';
import {platformFixture} from './helpers/platform-api';

test('ninth role platform admin is independent from workspace data and can operate account status', async ({browser}) => {
  test.setTimeout(120000);
  const f = await platformFixture(browser);
  try {
    const brandOwner = await f.account('Nine-role brand owner');
    const creatorOwner = await f.account('Nine-role creator owner');
    const bw = await f.json(brandOwner.context, '/workspaces', 'POST', {name: 'Nine-role brand workspace', kind: 'client'});
    const cw = await f.json(creatorOwner.context, '/workspaces', 'POST', {name: 'Nine-role creator workspace', kind: 'creator'});

    expect((await f.json(f.admin, '/auth/capabilities')).platform_admin).toBe(true);
    expect((await f.json(brandOwner.context, '/auth/capabilities')).platform_admin).toBe(false);
    expect((await f.json(creatorOwner.context, '/auth/capabilities')).platform_admin).toBe(false);
    expect((await brandOwner.context.request.get(f.apiBase + '/api/v1/platform/users')).status()).toBe(403);
    expect((await creatorOwner.context.request.get(f.apiBase + '/api/v1/platform/users')).status()).toBe(403);
    expect((await f.admin.request.get(f.apiBase + `/api/v1/workspaces/${bw.id}/catalog/brands`)).status()).toBe(404);
    expect((await f.admin.request.get(f.apiBase + `/api/v1/workspaces/${cw.id}/catalog/brands`)).status()).toBe(404);

    const users = await f.json(f.admin, '/platform/users');
    expect(users.items.some((row: {id: string}) => row.id === brandOwner.user.id)).toBe(true);
    expect(users.items.some((row: {id: string}) => row.id === creatorOwner.user.id)).toBe(true);
    const usage = await f.json(f.admin, '/platform/operations/usage');
    expect(usage.users.total).toBeGreaterThanOrEqual(3);
    expect(usage.workspaces.total).toBeGreaterThanOrEqual(2);

    const adminPage = await f.admin.newPage();
    await adminPage.goto('/login');
    await expect(adminPage).toHaveURL(/\/platform\/users$/);
    await expect(adminPage.getByRole('heading', {name: '用户管理', exact: true})).toBeVisible();
    const brandPage = await brandOwner.context.newPage();
    await brandPage.goto('/login');
    await expect(brandPage).toHaveURL(new RegExp(`/app/${bw.id}/overview$`));
    await brandPage.goto('/platform/users');
    await expect(brandPage.getByRole('region', {name: '账户列表', exact: true})).toHaveCount(0);
    await expect(brandPage.locator('.pa').getByRole('alert')).toBeVisible();

    const targetPath = `/platform/users/${brandOwner.user.id}`;
    const suspended = await f.json(f.admin, targetPath + '/status', 'POST', {
      request_id: crypto.randomUUID(), version: 0, suspended: true, reason: 'Nine-role isolated platform status',
    });
    expect(suspended.user.suspended).toBe(true);
    expect(suspended.user.status_version).toBe(1);
    expect((await brandOwner.context.request.get(f.apiBase + '/api/v1/auth/me')).status()).toBe(401);
    const blockedLogin = await brandOwner.context.request.post(f.apiBase + '/api/v1/auth/login', {
      headers: {Origin: process.env.WEB_BASE_URL ?? 'http://127.0.0.1:3000'},
      data: {email: brandOwner.email, password: f.password},
    });
    expect(blockedLogin.status()).toBe(403);
    expect((await blockedLogin.json()).error.code).toBe('account_suspended');
    const restored = await f.json(f.admin, targetPath + '/status', 'POST', {
      request_id: crypto.randomUUID(), version: 1, suspended: false, reason: 'Nine-role isolated restore',
    });
    expect(restored.user.suspended).toBe(false);
    await f.json(brandOwner.context, '/auth/login', 'POST', {email: brandOwner.email, password: f.password});
    expect((await f.json(brandOwner.context, '/auth/me')).id).toBe(brandOwner.user.id);
    expect((await f.admin.request.get(f.apiBase + `/api/v1/workspaces/${bw.id}/catalog/brands`)).status()).toBe(404);
  } finally {
    await f.close();
  }
});
