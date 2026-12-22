import { test, expect, type Browser, type BrowserContext } from '@playwright/test';

const origin = process.env.WEB_BASE_URL ?? 'http://127.0.0.1:3000';
const unique = () => `user-${Date.now()}-${Math.random().toString(36).slice(2,8)}@example.com`;
const password = 'Local-test-pass-284!';

async function account(browser: Browser, name: string) {
  const context = await browser.newContext({baseURL: origin});
  const email = unique();
  const response = await context.request.post('/api/v1/auth/register', {
    headers:{Origin:origin}, data:{name,email,password},
  });
  expect(response.status()).toBe(200);
  return {context,email};
}

async function workspace(context: BrowserContext, name: string) {
  const response = await context.request.post('/api/v1/workspaces', {
    headers:{Origin:origin}, data:{name,kind:'client',description:'本地自动化验收工作区'},
  });
  expect(response.status()).toBe(200);
  return await response.json();
}

test('register, create workspace, navigate members and sign out', async ({page}) => {
  await page.goto('/register');
  await page.getByLabel('姓名').fill('验收用户');
  await page.getByLabel('邮箱', {exact:true}).fill(unique());
  await page.getByLabel(/^密码/).fill(password);
  await page.getByRole('button', {name:'注册并登录', exact:true}).click();
  await expect(page).toHaveURL(/\/workspaces$/);
  await page.getByRole('button',{name:'新建工作区',exact:true}).click();
  await page.getByTestId('workspace-name').fill('摄影协作验收');
  await page.getByTestId('workspace-kind').selectOption('creator');
  await page.getByTestId('workspace-create').click();
  await expect(page).toHaveURL(/\/app\/[^/]+\/overview$/);
  await expect(page.getByRole('heading',{name:'工作台',exact:true})).toBeVisible();
  await page.getByRole('link',{name:'工作区管理',exact:true}).click();
  await page.getByRole('navigation',{name:'工作区管理页面',exact:true}).getByRole('link',{name:'成员与邀请',exact:true}).click();
  await expect(page.getByRole('heading',{name:'成员与邀请',exact:true})).toBeVisible();
  await expect(page.getByText('验收用户',{exact:true}).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading',{name:'成员与邀请',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'退出登录'}).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('late session expiry after explicit sign-out does not add a return destination', async ({page}) => {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await original(input, init);
      if (String(input).includes('/api/v1/auth/logout')) {
        setTimeout(() => window.dispatchEvent(new Event('bcp:unauthenticated')), 0);
      }
      return response;
    };
  });
  await page.goto('/register');
  await page.getByLabel('姓名').fill('退出竞态验收');
  await page.getByLabel('邮箱', {exact:true}).fill(unique());
  await page.getByLabel(/^密码/).fill(password);
  await page.getByRole('button', {name:'注册并登录', exact:true}).click();
  await expect(page).toHaveURL(/\/workspaces$/);
  await page.getByRole('button',{name:'新建工作区',exact:true}).click();
  await page.getByTestId('workspace-name').fill('退出竞态工作区');
  await page.getByTestId('workspace-kind').selectOption('creator');
  await page.getByTestId('workspace-create').click();
  await expect(page).toHaveURL(/\/app\/[^/]+\/overview$/);
  await page.goto(`${new URL(page.url()).pathname.replace(/\/overview$/, '/members')}`);
  await expect(page.getByRole('heading',{name:'成员与邀请',exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading',{name:'成员与邀请',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'退出登录'}).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('invitation link works with matching account and member controls are restricted', async ({browser}) => {
  const owner = await account(browser,'空间所有者');
  const member = await account(browser,'受邀成员');
  try {
    const ws = await workspace(owner.context,'品牌协作验收');
    const page = await owner.context.newPage();
    await page.goto(`/app/${ws.id}/members`);
    await page.getByRole('button',{name:'邀请成员',exact:true}).click();
    await page.getByTestId('invitation-email').fill(member.email);
    await page.getByTestId('invitation-role').selectOption('member');
    await page.getByTestId('invitation-create').click();
    const input = page.getByTestId('invitation-link');
    await expect(input).toBeVisible();
    const link = await input.inputValue();
    expect(new URL(link).pathname).toBe('/invite');
    expect(new URL(link).search).toBe('');
    const other = await member.context.newPage();
    await other.goto(link);
    await other.getByTestId('invite-accept').click();
    await other.getByRole('alertdialog').getByRole('button',{name:'确认加入',exact:true}).click();
    await expect(other).toHaveURL(new RegExp(`/app/${ws.id}/members$`));
    await expect(other.getByRole('button',{name:'邀请成员',exact:true})).toHaveCount(0);
    const forbidden = await member.context.request.patch(`/api/v1/workspaces/${ws.id}`, {
      headers:{Origin:origin}, data:{name:'越权修改',description:''},
    });
    expect(forbidden.status()).toBe(403);
    await page.reload();
    await expect(page.getByText(member.email,{exact:true}).first()).toBeVisible();
  } finally { await owner.context.close(); await member.context.close(); }
});

test('workspace routes stay independent across tabs and outsiders cannot read', async ({browser}) => {
  const owner = await account(browser,'多空间用户');
  const outsider = await account(browser,'其他用户');
  try {
    const a = await workspace(owner.context,'独立空间甲');
    const b = await workspace(owner.context,'独立空间乙');
    const pageA = await owner.context.newPage();
    const pageB = await owner.context.newPage();
    await pageA.goto(`/app/${a.id}/members`);
    await pageB.goto(`/app/${b.id}/members`);
    await pageA.reload();
    await expect(pageA).toHaveURL(new RegExp(`/app/${a.id}/members$`));
    await expect(pageB).toHaveURL(new RegExp(`/app/${b.id}/members$`));
    expect((await outsider.context.request.get(`/api/v1/workspaces/${a.id}`)).status()).toBe(404);
    expect((await outsider.context.request.get(`/api/v1/workspaces/${a.id}/members`)).status()).toBe(404);
  } finally { await owner.context.close(); await outsider.context.close(); }
});

test('invitation survives registration without putting its secret in server URLs', async ({browser}) => {
  const owner = await account(browser,'邀请发起人');
  const recipient = await browser.newContext({baseURL:origin});
  try {
    const ws = await workspace(owner.context,'新成员协作空间');
    const email = unique();
    const issued = await owner.context.request.post(`/api/v1/workspaces/${ws.id}/invitations`,{
      headers:{Origin:origin},data:{email,role:'viewer'},
    });
    expect(issued.status()).toBe(200);
    const {token} = await issued.json();
    const page = await recipient.newPage();
    const urls:string[]=[];
    page.on('request',request => urls.push(request.url()));
    await page.goto(`/invite#${token}`);
    await page.getByRole('link',{name:'注册账户',exact:true}).click();
    expect(await page.evaluate(() => sessionStorage.getItem('bcp.pending-invitation'))).toBe(token);
    await page.getByLabel('姓名').fill('新受邀成员');
    await page.getByLabel('邮箱',{exact:true}).fill(email);
    await page.getByLabel(/^密码/).fill(password);
    await page.getByRole('button',{name:'注册并登录',exact:true}).click();
    await expect(page).toHaveURL(/\/invite$/);
    await page.getByTestId('invite-accept').click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认加入',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/app/${ws.id}/members$`));
    expect(urls.some(url => url.includes(token))).toBe(false);
    const preferences=await page.evaluate(() => Object.entries(localStorage));
    expect(preferences.every(([key,value])=>/^bcp:last-workspace:[0-9a-f-]{36}$/i.test(key)&&value===ws.id)).toBe(true);
    expect(JSON.stringify(preferences).includes(token)||JSON.stringify(preferences).includes(password)).toBe(false);
    expect(await page.evaluate(() => sessionStorage.getItem('bcp.pending-invitation'))).toBeNull();
  } finally { await owner.context.close(); await recipient.close(); }
});

test('profile and workspace settings persist through real API and reload', async ({browser}) => {
  const owner = await account(browser,'原始姓名');
  try {
    const ws = await workspace(owner.context,'原始工作区');
    const page = await owner.context.newPage();
    await page.goto('/account');
    await page.getByLabel('姓名',{exact:true}).fill('已修改姓名');
    await page.getByRole('button',{name:'保存更改',exact:true}).click();
    await expect(page.getByText('账户信息已保存。',{exact:true})).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('姓名',{exact:true})).toHaveValue('已修改姓名');
    await page.goto(`/app/${ws.id}/settings`);
    await page.getByLabel('工作区名称',{exact:true}).fill('更新后的工作区');
    await page.getByLabel('描述',{exact:true}).fill('保存到真实数据库');
    await page.getByRole('button',{name:'保存更改',exact:true}).click();
    await expect(page.getByText('工作区信息已保存。',{exact:true})).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('工作区名称',{exact:true})).toHaveValue('更新后的工作区');
    await expect(page.getByLabel('描述',{exact:true})).toHaveValue('保存到真实数据库');
  } finally { await owner.context.close(); }
});

test('owner can edit roles and remove a member whose old page immediately loses access', async ({browser}) => {
  const owner = await account(browser,'权限所有者');
  const member = await account(browser,'权限测试成员');
  try {
    const ws = await workspace(owner.context,'权限管理空间');
    const response = await owner.context.request.post(`/api/v1/workspaces/${ws.id}/invitations`,{
      headers:{Origin:origin},data:{email:member.email,role:'member'},
    });
    const {token} = await response.json();
    expect((await member.context.request.post('/api/v1/invitations/accept',{
      headers:{Origin:origin},data:{token},
    })).status()).toBe(200);
    const page = await owner.context.newPage();
    const oldPage = await member.context.newPage();
    await page.goto(`/app/${ws.id}/members`);
    await oldPage.goto(`/app/${ws.id}/members`);
    await page.getByRole('button',{name:'修改 权限测试成员 的角色'}).click();
    await page.getByRole('dialog').getByRole('combobox').selectOption('viewer');
    await page.getByRole('button',{name:'保存角色',exact:true}).click();
    await expect(page.getByText('成员角色已更新。',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'移除 权限测试成员',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'移除成员',exact:true}).click();
    await expect(page.getByText('成员已移除。',{exact:true})).toBeVisible();
    expect((await member.context.request.get(`/api/v1/workspaces/${ws.id}/members`)).status()).toBe(404);
    await oldPage.reload();
    await expect(oldPage.getByRole('heading',{name:'成员与邀请',exact:true})).toHaveCount(0);
  } finally { await owner.context.close(); await member.context.close(); }
});

test('workspace and member dialogs remain usable without horizontal overflow', async ({browser}) => {
  const owner = await account(browser,'响应式验收');
  try {
    const ws = await workspace(owner.context,'内容制作与品牌合作工作区');
    const page = await owner.context.newPage();
    for (const size of [{width:1920,height:1080},{width:1440,height:900},{width:1024,height:768},{width:390,height:844}]) {
      await page.setViewportSize(size);
      await page.goto(`/app/${ws.id}/members`);
      await expect(page.getByRole('heading',{name:'成员与邀请',exact:true})).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      await page.screenshot({path:`artifacts/members-${size.width}.png`,fullPage:true});
      const open = page.getByRole('button',{name:'邀请成员',exact:true});
      await open.click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveCSS('opacity', '1');
      await expect(dialog).toHaveCSS('background-color', 'rgb(255, 255, 255)');
      expect(await page.evaluate(() => document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      await page.screenshot({path:`artifacts/invite-dialog-${size.width}.png`,fullPage:true,animations:'disabled'});
      await page.keyboard.press('Escape');
      await expect(dialog).not.toBeVisible();
      await expect(open).toBeFocused();
    }
  } finally { await owner.context.close(); }
});
