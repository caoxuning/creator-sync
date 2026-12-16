import {test, expect} from '@playwright/test';
import {account, headers, origin} from './helpers/roles';

test('a delayed successful leave response does not redirect a later workspace', async ({browser}) => {
  const owner = await account(browser,'退出原团队所有者');
  const member = await account(browser,'退出迟到响应成员');
  let release = () => {};
  try {
    const workspace = await (await owner.context.request.post('/api/v1/workspaces', {headers,data:{name:'退出原团队',kind:'client'}})).json();
    const invitation = await (await owner.context.request.post(`/api/v1/workspaces/${workspace.id}/invitations`,{headers,data:{email:member.email,role:'member'}})).json();
    expect((await member.context.request.post('/api/v1/invitations/accept',{headers,data:{token:invitation.token}})).ok()).toBeTruthy();
    const other = await (await member.context.request.post('/api/v1/workspaces',{headers,data:{name:'后进入的团队',kind:'client'}})).json();
    const page = await member.context.newPage();
    await page.goto(`/app/${workspace.id}/overview`);
    await page.getByRole('link',{name:'工作区管理',exact:true}).click();
    await page.getByRole('button',{name:'退出工作区',exact:true}).click();
    const endpoint = `/api/v1/workspaces/${workspace.id}/leave`;
    const gate = new Promise<void>(r=>{release=r;});
    let saved!: () => void;
    const committed = new Promise<void>(r=>{saved=r;});
    await page.route(`**${endpoint}`,async route=>{
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      saved();
      await gate;
      await route.fulfill({response});
    });
    await page.getByRole('button',{name:'确认退出',exact:true}).click();
    await committed;
    await page.goBack();
    await page.getByTestId('workspace-switch').selectOption(other.id);
    await expect(page).toHaveURL(new RegExp(`/app/${other.id}/overview$`));
    const delivered = page.waitForResponse(r=>r.url().endsWith(endpoint));
    release();
    expect(await (await delivered).finished()).toBeNull();
    const jumped = await page.waitForURL(url=>url.href!==`${origin}/app/${other.id}/overview`,{timeout:1500}).then(()=>true,e=>{
      if(e.name!=='TimeoutError') throw e;
      return false;
    });
    expect(jumped).toBe(false);
    expect((await member.context.request.get(`/api/v1/workspaces/${workspace.id}`)).status()).toBe(404);
    expect((await member.context.request.get(`/api/v1/workspaces/${other.id}`)).status()).toBe(200);
  } finally {
    release();
    await member.context.close();
    await owner.context.close();
  }
});
