// Nine-role shared prerequisite matrix (docs/acceptance/2026-12-18-U01-U06-nine-role-closure-review.md §4.1).
// Per role: no-workspace landing, multi-workspace memory/fallback, invitation continuation,
// login?next= deep-link continuation, permission downgrade/removal landing, and page-level
// loading / failure+retry / version-conflict / duplicate-submit evidence.
// Every test runs against its own isolated real PostgreSQL schema via platformFixture;
// no fixture data touches the public schema or the developer's own workspace data.
// Each person keeps one API context (stable session for fixture writes) plus a separate
// browser context whose sessions are logged in/out through the real login form.
import {test, expect, type BrowserContext, type Page, type Route} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';

type Fixture = Awaited<ReturnType<typeof platformFixture>>;

const esc = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const homePath = (id: string, role: string) => `/app/${id}/${role === 'member' ? 'work' : 'overview'}`;
const memoryKey = (userId: string) => `bcp:last-workspace:${userId}`;

async function loginOn(page: Page, f: Fixture, email: string) {
  await page.goto('/login');
  // A still-live client session auto-forwards off /login; wait for the form to settle.
  const emailField = page.getByLabel('邮箱', {exact: true});
  await expect(emailField).toBeVisible({timeout: 20000});
  await emailField.fill(email);
  await page.getByLabel(/^密码/).fill(f.password);
  await page.getByRole('button', {name: '登录', exact: true}).click();
}
// End the browser session through the real shell logout, so client session state is
// cleared too (an API-only logout would leave the SPA thinking it is still signed in).
// On auth pages there is no shell button; the direct API call is enough there.
async function logout(f: Fixture, ctx: BrowserContext, page?: Page) {
  if (page && !new URL(page.url()).pathname.startsWith('/login')) {
    const button = page.getByRole('button', {name: '退出登录', exact: true});
    if (await button.count()) {
      await button.click();
      await expect(page).toHaveURL(/\/login$/, {timeout: 20000});
      return;
    }
  }
  const response = await ctx.request.post(f.apiBase + '/api/v1/auth/logout', {headers});
  expect([200, 401]).toContain(response.status());
}
async function setMemory(page: Page, userId: string, value: string | null) {
  await page.evaluate(([key, item]) => {
    if (item === null) localStorage.removeItem(key);
    else localStorage.setItem(key, item);
  }, [memoryKey(userId), value] as const);
}
async function expectUrl(page: Page, path: string) {
  await expect(page).toHaveURL(new RegExp(esc(path) + '$'), {timeout: 20000});
}

// Workspace shell loading state, then a real 503 failure with visible retry that recovers.
// Delay/failure live inside one handler: the context-level fixture route keeps running,
// so unrouting mid-flight must never race an already-dispatched request.
async function loadingFailureRetry(page: Page, workspaceId: string, heading: string) {
  const pattern = `**/api/v1/workspaces/${workspaceId}`;
  let phase: 'slow' | 'fail' | 'off' = 'slow';
  await page.route(pattern, async (route: Route) => {
    if (route.request().method() !== 'GET' || phase === 'off') return route.fallback();
    if (phase === 'slow') await new Promise(done => setTimeout(done, 1200));
    if (phase === 'fail') return route.fulfill({status: 503, contentType: 'application/json', body: JSON.stringify({error: {code: 'service_unavailable', message: 'unavailable'}})});
    return route.fallback();
  });
  await page.reload({waitUntil: 'commit'});
  await expect(page.getByRole('status').filter({hasText: '正在加载工作区'})).toBeVisible({timeout: 5000});
  await expect(page.getByRole('heading', {name: heading, exact: true})).toBeVisible({timeout: 20000});

  phase = 'fail';
  await page.reload();
  await expect(page.getByText('服务暂时不可用，请稍后重试。', {exact: true})).toBeVisible({timeout: 20000});
  await expect(page.getByRole('link', {name: '返回工作区列表', exact: true})).toBeVisible();
  phase = 'off';
  await page.getByRole('button', {name: '重试', exact: true}).click();
  await expect(page.getByRole('heading', {name: heading, exact: true})).toBeVisible({timeout: 20000});
  await page.unroute(pattern);
}

const workPayload = {
  title: '矩阵作品草稿', description: '仅团队内可见的草稿', content_type: 'image', quantity: 1,
  amount_minor: 0, delivery_days: 7, revision_limit: 2, due_date: null, options: [], media_ids: [],
};

for (const kind of ['brand', 'creator'] as const) {
  for (const role of ['owner', 'admin', 'member', 'viewer'] as const) {
    test(`${kind} ${role}: prerequisite landing, invitation continuation, permission loss and page states`, async ({browser}) => {
      test.setTimeout(300000);
      const f = await platformFixture(browser);
      try {
        const owner = await f.account('矩阵负责人');
        const person = role === 'owner' ? owner : await f.account(`矩阵${kind === 'brand' ? '品牌' : '创作者'}${role}`);
        const ui = await f.context(); // anonymous browser context, independent of the API session
        const page = await ui.newPage();

        // (a) No workspace yet: login lands on the workspace list with its empty state.
        await loginOn(page, f, person.email);
        await expectUrl(page, '/workspaces');
        await expect(page.getByText('暂无工作区', {exact: true})).toBeVisible();
        await expect(page.getByRole('button', {name: '新建工作区', exact: true})).toBeVisible();
        await logout(f, ui, page);

        const ws1 = await f.json(owner.context, '/workspaces', 'POST', {name: '矩阵一号工作区', kind: kind === 'brand' ? 'client' : 'creator'});
        const p1 = `/workspaces/${ws1.id}`;

        // (b) Invitation continuation: anonymous invite link -> 登录并继续 -> login returns to /invite -> accept.
        let inviteToken: string | null = null;
        if (role !== 'owner') {
          const issued = await f.json(owner.context, `${p1}/invitations`, 'POST', {email: person.email, role});
          inviteToken = issued.token;
          await page.goto(`/invite#${encodeURIComponent(inviteToken!)}`);
          await page.getByRole('link', {name: /登录并继续/}).click();
          await expect(page.getByText('登录后继续接受工作区邀请', {exact: true})).toBeVisible();
          await page.getByLabel('邮箱', {exact: true}).fill(person.email);
          await page.getByLabel(/^密码/).fill(f.password);
          await page.getByRole('button', {name: '登录', exact: true}).click();
          await expectUrl(page, '/invite');
          await page.getByTestId('invite-accept').click();
          await page.getByRole('alertdialog').getByRole('button', {name: '确认加入', exact: true}).click();
          await expectUrl(page, `/app/${ws1.id}/members`);
          // Accepting clears the pending-invitation capture so later logins land normally.
          expect(await page.evaluate(() => sessionStorage.getItem('bcp.pending-invitation'))).toBeNull();
        } else {
          // The owner reaches the same first workspace by creating it, then logging in.
          await loginOn(page, f, person.email);
          await expectUrl(page, homePath(ws1.id, 'owner'));
        }

        // (c) Multi-workspace: remembered workspace wins; without memory the list shows;
        // a stale remembered id falls back to the list.
        const ws2 = await f.json(owner.context, '/workspaces', 'POST', {name: '矩阵二号工作区', kind: kind === 'brand' ? 'client' : 'creator'});
        if (role !== 'owner') {
          const second = await f.json(owner.context, `/workspaces/${ws2.id}/invitations`, 'POST', {email: person.email, role});
          await f.json(person.context, '/invitations/accept', 'POST', {token: second.token});
        }
        await logout(f, ui, page);
        await loginOn(page, f, person.email);
        await expectUrl(page, homePath(ws1.id, role)); // remembered ws1 beats the two-workspace list
        await setMemory(page, person.user.id, null);
        await logout(f, ui, page);
        await loginOn(page, f, person.email);
        await expectUrl(page, '/workspaces');
        await expect(page.locator('.workspace-row', {hasText: '矩阵一号工作区'})).toBeVisible();
        await expect(page.locator('.workspace-row', {hasText: '矩阵二号工作区'})).toBeVisible();
        await page.locator('.workspace-row', {hasText: '矩阵二号工作区'}).click();
        await expectUrl(page, homePath(ws2.id, role));
        await logout(f, ui, page);
        await loginOn(page, f, person.email);
        await expectUrl(page, homePath(ws2.id, role)); // visiting ws2 remembered it
        await setMemory(page, person.user.id, randomUUID());
        await logout(f, ui, page);
        await loginOn(page, f, person.email);
        await expectUrl(page, '/workspaces'); // stale memory falls back to the list

        // (d) login?next= deep link continues the original protected operation after login.
        await logout(f, ui, page);
        await page.goto(`/app/${ws1.id}/members`);
        await expectUrl(page, `/login?next=${encodeURIComponent(`/app/${ws1.id}/members`)}`);
        await page.getByLabel('邮箱', {exact: true}).fill(person.email);
        await page.getByLabel(/^密码/).fill(f.password);
        await page.getByRole('button', {name: '登录', exact: true}).click();
        await expectUrl(page, `/app/${ws1.id}/members`);
        await expect(page.getByRole('heading', {name: '成员与邀请', exact: true})).toBeVisible({timeout: 20000});

        // (e) Page-level loading, failure and retry on the members page.
        await loadingFailureRetry(page, ws1.id, '成员与邀请');

        // (f) Role-specific version conflict / write refusal on a real page.
        if (kind === 'brand') {
          const brand = await f.json(owner.context, `${p1}/catalog/brands`, 'POST', {name: '矩阵品牌', description: '', guidelines: ''});
          if (role === 'owner' || role === 'admin') {
            await page.goto(`/app/${ws1.id}/catalog`);
            await page.getByRole('tab', {name: '品牌档案', exact: true}).click();
            await page.getByRole('button', {name: '编辑品牌 矩阵品牌', exact: true}).click();
            await f.json(owner.context, `${p1}/catalog/brands/${brand.id}`, 'PATCH', {version: brand.version, description: '并发修改'});
            await page.getByLabel('品牌名称', {exact: true}).fill('冲突提交');
            await page.getByRole('button', {name: '保存品牌', exact: true}).click();
            await expect(page.getByText('其他成员已修改此资料。请关闭后重新打开，核对最新内容再保存。', {exact: true})).toBeVisible();
          } else if (role === 'member') {
            const product = await f.json(owner.context, `${p1}/catalog/products`, 'POST', {brand_id: brand.id, name: '矩阵商品', description: ''});
            await page.goto(`/app/${ws1.id}/catalog`);
            await page.getByRole('button', {name: '查看 矩阵商品', exact: true}).click();
            await page.getByRole('button', {name: '编辑商品', exact: true}).click();
            await f.json(owner.context, `${p1}/catalog/products/${product.id}`, 'PATCH', {version: product.version, description: '并发修改'});
            await page.getByLabel('商品名称', {exact: true}).fill('冲突提交');
            await page.getByRole('button', {name: '保存商品', exact: true}).click();
            await expect(page.getByText('其他成员已修改此资料。请关闭后重新打开，核对最新内容再保存。', {exact: true})).toBeVisible();
          } else {
            await page.goto(`/app/${ws1.id}/catalog`);
            await expect(page.getByText('只读访问', {exact: true}).first()).toBeVisible({timeout: 20000});
            await expect(page.getByRole('button', {name: '新建品牌', exact: true})).toHaveCount(0);
            await page.getByRole('tab', {name: '品牌档案', exact: true}).click();
            await expect(page.getByRole('heading', {name: '矩阵品牌', exact: true})).toBeVisible({timeout: 20000});
            await expect(page.getByRole('button', {name: '编辑品牌 矩阵品牌', exact: true})).toHaveCount(0);
            const refused = await person.context.request.fetch(f.apiBase + `/api/v1${p1}/catalog/brands/${brand.id}`, {method: 'PATCH', headers, data: {version: brand.version, description: '只读写入'}});
            expect(refused.status()).toBe(403);
          }
        } else {
          const profile = await f.json(owner.context, `${p1}/creator-profile`, 'PUT', {version: 1, specialty: '初始专长', bio: '', contact_email: null});
          if (role === 'owner' || role === 'admin') {
            await page.goto(`/app/${ws1.id}/profile`);
            await expect(page.getByRole('button', {name: '保存档案', exact: true})).toBeVisible({timeout: 20000});
            await f.json(owner.context, `${p1}/creator-profile`, 'PUT', {version: profile.version, specialty: '并发修改', bio: '', contact_email: null});
            await page.getByLabel('专长', {exact: true}).fill('冲突提交');
            await page.getByRole('button', {name: '保存档案', exact: true}).click();
            await expect(page.getByText('其他成员已修改此资料。请关闭后重新打开，核对最新内容再保存。', {exact: true})).toBeVisible();
          } else if (role === 'member') {
            const listing = await f.json(owner.context, `${p1}/marketplace/listings`, 'POST', {kind: 'work', payload: workPayload});
            await page.goto(`/app/${ws1.id}/marketplace?tab=work`);
            await page.getByRole('button', {name: `编辑${workPayload.title}`, exact: true}).click();
            await f.json(owner.context, `${p1}/marketplace/listings/${listing.id}`, 'PATCH', {version: listing.version, payload: {...workPayload, description: '并发修改'}});
            await page.getByRole('button', {name: '保存草稿', exact: true}).click();
            await expect(page.getByText('版本已变化，当前输入仍保留。请关闭后重新读取，核对最新草稿再操作。', {exact: true})).toBeVisible();
            await expect(page.getByRole('button', {name: '保存草稿', exact: true})).toBeDisabled();
          } else {
            await page.goto(`/app/${ws1.id}/profile`);
            await expect(page.locator('.coop-profile-readonly')).toBeVisible({timeout: 20000});
            await expect(page.getByRole('button', {name: '保存档案', exact: true})).toHaveCount(0);
            const refused = await person.context.request.fetch(f.apiBase + `/api/v1${p1}/creator-profile`, {method: 'PUT', headers, data: {version: profile.version, specialty: '只读写入', bio: '', contact_email: null}});
            expect(refused.status()).toBe(403);
          }
        }

        // (g) Duplicate submission guards.
        if (role === 'owner' || role === 'admin') {
          const duplicateEmail = `matrix-dup-${randomUUID()}@example.com`;
          await f.json(owner.context, `${p1}/invitations`, 'POST', {email: duplicateEmail, role: 'member'});
          await page.goto(`/app/${ws1.id}/members`);
          await page.getByRole('button', {name: '邀请成员', exact: true}).click();
          await page.getByTestId('invitation-email').fill(duplicateEmail);
          await page.getByTestId('invitation-create').click();
          await expect(page.getByText('此邮箱已有待接受的邀请，请先撤销原邀请再重新创建。', {exact: true})).toBeVisible();
          await page.getByRole('dialog').getByRole('button', {name: '取消', exact: true}).click();
        }
        if (inviteToken) {
          // Replaying an already-accepted invitation is a terminal state, not a second join.
          await page.goto(`/invite#${encodeURIComponent(inviteToken)}`);
          await expect(page.getByText('此邀请已经被接受，不能重复使用。', {exact: true})).toBeVisible({timeout: 20000});
          // The terminal page re-captures the token, so a login from here would resume the
          // dead invitation. 返回工作区 is the supported way out; clear the capture with it.
          await page.getByRole('link', {name: '返回工作区', exact: true}).click();
          await expectUrl(page, '/workspaces');
          await page.evaluate(() => sessionStorage.removeItem('bcp.pending-invitation'));
        }

        // (h) Permission downgrade / removal and the resulting default landings.
        await page.goto(`/app/${ws1.id}/members`);
        await expect(page.getByRole('heading', {name: '成员与邀请', exact: true})).toBeVisible({timeout: 20000});
        const ownerPage = await owner.context.newPage();
        if (role === 'owner') {
          // The owner is protected: no leave affordance, backend refuses leave and self-demotion.
          await page.goto(`/app/${ws1.id}/settings`);
          await expect(page.getByRole('heading', {name: '工作区设置', exact: true})).toBeVisible({timeout: 20000});
          await expect(page.getByRole('button', {name: '退出工作区', exact: true})).toHaveCount(0);
          expect((await person.context.request.post(f.apiBase + `/api/v1${p1}/leave`, {headers})).status()).toBe(403);
          const members = await f.json(owner.context, `${p1}/members`);
          const self = members.items.find((row: {user_id: string}) => row.user_id === owner.user.id);
          expect((await person.context.request.fetch(f.apiBase + `/api/v1${p1}/members/${self.id}`, {method: 'PATCH', headers, data: {role: 'viewer'}})).status()).toBe(403);
          // The owner exercises downgrade/removal on real members and their old pages lose access.
          const helper = await f.account('矩阵被降级成员');
          const watcher = await f.account('矩阵被移除只读');
          for (const [target, targetRole] of [[helper, 'member'], [watcher, 'viewer']] as const) {
            const issued = await f.json(owner.context, `${p1}/invitations`, 'POST', {email: target.email, role: targetRole});
            await f.json(target.context, '/invitations/accept', 'POST', {token: issued.token});
          }
          const helperPage = await helper.context.newPage();
          await helperPage.goto(`/app/${ws1.id}/members`);
          const watcherPage = await watcher.context.newPage();
          await watcherPage.goto(`/app/${ws1.id}/members`);
          await ownerPage.goto(`/app/${ws1.id}/members`);
          await ownerPage.getByRole('button', {name: '修改 矩阵被降级成员 的角色', exact: true}).click();
          await ownerPage.getByRole('dialog').getByRole('combobox').selectOption('viewer');
          await ownerPage.getByRole('button', {name: '保存角色', exact: true}).click();
          await expect(ownerPage.getByText('成员角色已更新。', {exact: true})).toBeVisible();
          if (kind === 'brand') {
            await helperPage.goto(`/app/${ws1.id}/briefs`);
            await expect(helperPage.getByText('只读访问', {exact: true}).first()).toBeVisible({timeout: 20000});
            await expect(helperPage.getByRole('button', {name: '新建简报', exact: true})).toHaveCount(0);
          } else {
            await helperPage.goto(`/app/${ws1.id}/profile`);
            await expect(helperPage.locator('.coop-profile-readonly')).toBeVisible({timeout: 20000});
          }
          await ownerPage.getByRole('button', {name: '移除 矩阵被移除只读', exact: true}).click();
          await ownerPage.getByRole('alertdialog').getByRole('button', {name: '移除成员', exact: true}).click();
          await expect(ownerPage.getByText('成员已移除。', {exact: true})).toBeVisible();
          await watcherPage.reload();
          await expect(watcherPage.getByText('工作区不存在，或你已没有访问权限。', {exact: true})).toBeVisible({timeout: 20000});
          await expect(watcherPage.getByRole('link', {name: '返回工作区列表', exact: true})).toBeVisible();
          await helperPage.close();
          await watcherPage.close();
        } else {
          await ownerPage.goto(`/app/${ws1.id}/members`);
          if (role !== 'viewer') {
            await ownerPage.getByRole('button', {name: `修改 ${person.user.name} 的角色`, exact: true}).click();
            await ownerPage.getByRole('dialog').getByRole('combobox').selectOption('viewer');
            await ownerPage.getByRole('button', {name: '保存角色', exact: true}).click();
            await expect(ownerPage.getByText('成员角色已更新。', {exact: true})).toBeVisible();
            await page.reload();
            const management = page.getByRole('navigation', {name: '管理页面', exact: true});
            await expect(management.getByRole('link', {name: '操作记录', exact: true})).toHaveCount(0);
            await expect(page.getByRole('button', {name: '邀请成员', exact: true})).toHaveCount(0);
            if (kind === 'brand') {
              await page.goto(`/app/${ws1.id}/briefs`);
              await expect(page.getByText('只读访问', {exact: true}).first()).toBeVisible({timeout: 20000});
              await expect(page.getByRole('button', {name: '新建简报', exact: true})).toHaveCount(0);
            } else {
              await page.goto(`/app/${ws1.id}/profile`);
              await expect(page.locator('.coop-profile-readonly')).toBeVisible({timeout: 20000});
              await expect(page.getByRole('button', {name: '保存档案', exact: true})).toHaveCount(0);
            }
            // After downgrade the remembered workspace lands on the viewer home, not the old one.
            await logout(f, ui, page);
            await loginOn(page, f, person.email);
            await expectUrl(page, `/app/${ws1.id}/overview`);
            await page.goto(`/app/${ws1.id}/members`);
            await expect(page.getByRole('heading', {name: '成员与邀请', exact: true})).toBeVisible({timeout: 20000});
          }
          await ownerPage.getByRole('button', {name: `移除 ${person.user.name}`, exact: true}).click();
          await ownerPage.getByRole('alertdialog').getByRole('button', {name: '移除成员', exact: true}).click();
          await expect(ownerPage.getByText('成员已移除。', {exact: true})).toBeVisible();
          expect((await person.context.request.get(f.apiBase + `/api/v1${p1}/members`)).status()).toBe(404);
          await page.reload();
          await expect(page.getByText('工作区不存在，或你已没有访问权限。', {exact: true})).toBeVisible({timeout: 20000});
          await page.getByRole('link', {name: '返回工作区列表', exact: true}).click();
          await expectUrl(page, '/workspaces');
          await expect(page.locator('.workspace-row', {hasText: '矩阵一号工作区'})).toHaveCount(0);
          await expect(page.locator('.workspace-row', {hasText: '矩阵二号工作区'})).toBeVisible();
          // Stale remembered ws1 is ignored; the single remaining workspace becomes the landing.
          await logout(f, ui, page);
          await loginOn(page, f, person.email);
          await expectUrl(page, homePath(ws2.id, role));
        }
        await ownerPage.close();
        await page.close();
      } finally {
        await f.close();
      }
    });
  }
}

test('platform admin: portal landing precedence, failure retry, status conflict, idempotent replay and revocation', async ({browser}) => {
  test.setTimeout(300000);
  const f = await platformFixture(browser);
  try {
    const team = await f.account('矩阵平台对照账户');
    const ws = await f.json(team.context, '/workspaces', 'POST', {name: '矩阵平台对照工作区', kind: 'client'});
    const ui = await f.context(); // browser session separate from the fixture's admin API session
    const page = await ui.newPage();

    // Landing: the platform portal wins even with a remembered workspace id.
    await loginOn(page, f, f.adminEmail);
    await expectUrl(page, '/platform/users');
    await expect(page.getByRole('heading', {name: '用户管理', exact: true})).toBeVisible({timeout: 20000});
    await page.goto('/workspaces');
    await expect(page.getByText('暂无工作区', {exact: true})).toBeVisible({timeout: 20000});
    await setMemory(page, f.adminId, ws.id);
    await logout(f, ui, page);
    await loginOn(page, f, f.adminEmail);
    await expectUrl(page, '/platform/users');

    // next= continuation inside the platform portal, and refusal of workspace deep links.
    await logout(f, ui, page);
    await page.goto('/platform/operations');
    await expectUrl(page, `/login?next=${encodeURIComponent('/platform/operations')}`);
    await page.getByLabel('邮箱', {exact: true}).fill(f.adminEmail);
    await page.getByLabel(/^密码/).fill(f.password);
    await page.getByRole('button', {name: '登录', exact: true}).click();
    await expectUrl(page, '/platform/operations');
    await expect(page.getByRole('heading', {name: '运行与用量', exact: true})).toBeVisible({timeout: 20000});
    await logout(f, ui, page);
    await page.goto(`/app/${ws.id}/overview`);
    await expectUrl(page, `/login?next=${encodeURIComponent(`/app/${ws.id}/overview`)}`);
    await page.getByLabel('邮箱', {exact: true}).fill(f.adminEmail);
    await page.getByLabel(/^密码/).fill(f.password);
    await page.getByRole('button', {name: '登录', exact: true}).click();
    await expectUrl(page, '/platform/users');

    // List load failure keeps a visible retry that recovers.
    const listPattern = '**/api/v1/platform/users?*';
    const fail = (route: Route) => route.request().method() === 'GET'
      ? route.fulfill({status: 503, contentType: 'application/json', body: JSON.stringify({error: {code: 'service_unavailable', message: 'unavailable'}})})
      : route.fallback();
    await page.route(listPattern, fail);
    await page.reload();
    await expect(page.locator('.pa').getByRole('alert')).toBeVisible({timeout: 20000});
    await page.unroute(listPattern, fail);
    await page.locator('.pa').getByRole('button', {name: '重试', exact: true}).first().click();
    await expect(page.getByRole('region', {name: '账户列表', exact: true})).toBeVisible({timeout: 20000});

    // Version conflict: status changes elsewhere while the confirm dialog is open.
    await page.getByRole('button', {name: `查看详情 ${team.user.name}`, exact: true}).click();
    await page.getByLabel('办理原因', {exact: true}).fill('矩阵冲突前置原因');
    await page.getByRole('button', {name: '暂停账户', exact: true}).click();
    const externalId = randomUUID();
    const external = await f.json(f.admin, `/platform/users/${team.user.id}/status`, 'POST', {request_id: externalId, version: 0, suspended: true, reason: '矩阵外部先行办理'});
    expect(external.user.status_version).toBe(1);
    await page.getByRole('alertdialog').getByRole('button', {name: '确认暂停', exact: true}).click();
    // 409 reconciles against the fresh server snapshot: dialog closes, status shows 暂停,
    // the reason is cleared and the action flips to 恢复账户 (same contract as platform-accounts-ui.spec).
    await expect(page.getByRole('alertdialog')).toHaveCount(0, {timeout: 20000});
    await expect(page.getByLabel('当前账户状态', {exact: true})).toHaveText('暂停');
    await expect(page.getByLabel('办理原因', {exact: true})).toHaveValue('');
    await expect(page.getByRole('button', {name: '恢复账户', exact: true})).toBeVisible();

    // Unknown outcome: the server commits the restore but the browser sees a transport
    // failure (same pattern as platform-accounts.spec). Only the original request may retry.
    // (The account is 暂停 from the external operation above, so the command is a restore.)
    await page.getByLabel('办理原因', {exact: true}).fill('矩阵恢复原因');
    await page.getByRole('button', {name: '恢复账户', exact: true}).click();
    const statusPattern = `**/api/v1/platform/users/${team.user.id}/status`;
    const bodies: string[] = [];
    await page.route(statusPattern, async (route: Route) => {
      bodies.push(route.request().postData()!);
      if (bodies.length === 1) {
        const path = new URL(route.request().url()).pathname;
        const response = await route.fetch({url: f.apiBase + path});
        expect(response.status()).toBe(200);
        return route.fulfill({status: 503, json: {error: {code: 'database_unavailable'}}});
      }
      return route.fallback();
    });
    await page.getByRole('alertdialog').getByRole('button', {name: '确认恢复', exact: true}).click();
    await expect(page.getByText('办理结果未知。仅可使用原请求重试，不要重复办理。', {exact: true})).toBeVisible({timeout: 20000});
    // The write committed despite the reported failure.
    expect((await f.json(f.admin, `/platform/users/${team.user.id}`)).suspended).toBe(false);
    await page.getByRole('alertdialog').getByRole('button', {name: '原请求重试', exact: true}).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0, {timeout: 20000});
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toBe(bodies[0]); // byte-identical replay, never a fresh request_id
    await expect(page.getByLabel('办理回执')).toContainText('历史办理结果：恢复');
    await expect(page.getByLabel('当前账户状态', {exact: true})).toHaveText('有效');
    await page.unroute(statusPattern);
    const restored = await f.json(f.admin, `/platform/users/${team.user.id}`);
    expect(restored.suspended).toBe(false);
    expect(restored.status_version).toBe(2);

    // Duplicate submit: replaying that request_id returns the original operation, no second transition.
    const history = await f.json(f.admin, `/platform/users/${team.user.id}/actions`);
    expect(history.total).toBe(2); // external pause + retried restore
    const originalId = history.items[0].request_id; // newest first: the restore
    const replay = await f.json(f.admin, `/platform/users/${team.user.id}/status`, 'POST', {request_id: originalId, version: 1, suspended: false, reason: '矩阵恢复原因'});
    expect(replay.operation.request_id).toBe(originalId);
    expect(replay.user.status_version).toBe(2);
    expect((await f.json(f.admin, `/platform/users/${team.user.id}/actions`)).total).toBe(2);

    // Permission loss: revoking the grant clears the portal on the next load.
    await f.revokeAdmin();
    await page.reload();
    await expect(page.locator('.pa').getByRole('alert')).toContainText('访问已失效，账户资料已清空。', {timeout: 20000});
    await expect(page.getByRole('region', {name: '账户列表', exact: true})).toHaveCount(0);
    await page.close();
  } finally {
    await f.close();
  }
});
