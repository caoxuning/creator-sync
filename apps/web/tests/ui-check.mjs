// Isolated browser rendering checks with explicit contract fixtures, not API integration.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';

const require = createRequire(import.meta.url);
const web = fileURLToPath(new URL('../', import.meta.url));
const output = fileURLToPath(new URL('../artifacts/frontend/', import.meta.url));
await mkdir(output, {recursive:true});
const port = await new Promise(resolve => {
  const socket = createServer();
  socket.listen(0, '127.0.0.1', () => {const port = socket.address().port; socket.close(() => resolve(port));});
});
const origin = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', String(port)], {cwd:web, windowsHide:true, stdio:'ignore'});
let browser;
const widths = [[1920,1080],[1440,900],[1024,768],[390,844]];
const summary = [];
try {
  for (let i = 0; i < 80; i++) {
    try {if ((await fetch(`${origin}/login`)).ok) break;} catch {}
    if (i === 79) throw new Error('Frontend preview did not start');
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  browser = await chromium.launch({channel:'msedge', headless:true});
  const offline = await browser.newPage({viewport:{width:390,height:844}});
  const actual = await offline.request.get(`${origin}/api/v1/auth/me`);
  if (actual.status() >= 500) {
    await offline.goto(`${origin}/login`);
    await expect(offline.locator('.feedback.error')).toBeVisible();
    await expect(offline.getByRole('button', {name:'重试',exact:true})).toBeVisible();
    assert.equal(await offline.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
    await offline.screenshot({path:`${output}/service-unavailable-390.png`, fullPage:true});
    summary.push(`Real unavailable API: ${actual.status()}, visible retryable error, overflow 0`);
  } else summary.push(`Real unavailable API check skipped: backend responded ${actual.status()}`);
  await offline.close();

  const context = await browser.newContext();
  const user = {id:'u1',name:'测试用户',email:'owner@example.test',created_at:new Date().toISOString()};
  const workspace = {id:'w1',name:'品牌协作工作区',kind:'client',description:'品牌内容协作',role:'owner',member_count:4,created_at:user.created_at};
  const otherWorkspace = {...workspace,id:'w2',name:'创作者工作区',kind:'creator',role:'viewer'};
  const members = [
    {id:'m1',user_id:'u1',name:user.name,email:user.email,role:'owner',joined_at:user.created_at},
    {id:'m2',user_id:'u2',name:'管理员',email:'admin@example.test',role:'admin',joined_at:user.created_at},
    {id:'m3',user_id:'u3',name:'普通成员',email:'member@example.test',role:'member',joined_at:user.created_at},
    {id:'m4',user_id:'u4',name:'只读成员',email:'viewer@example.test',role:'viewer',joined_at:user.created_at},
  ];
  let authenticated = true;
  let actorRole = 'owner';
  let expired = false;
  let accepted = false;
  let memberError = false;
  const pending = {id:'i1',email:'invite@example.test',role:'member',status:'pending',expires_at:new Date(Date.now()+86400000).toISOString(),created_at:user.created_at};
  const issued = [];
  const requests = [];
  await context.route('**/api/v1/**', async route => {
    const request = route.request();
    requests.push(new URL(request.url()).pathname);
    const path = new URL(request.url()).pathname.replace('/api/v1','');
    const method = request.method();
    const respond = (data, status = 200) => route.fulfill({status,json:data});
    if (path === '/auth/me') return authenticated ? respond(user) : respond({error:{code:'unauthenticated',message:'请先登录'}},401);
    if (path === '/auth/login' || path === '/auth/register') {authenticated=true;return respond(user);}
    if (path === '/auth/logout') {authenticated=false;return respond({ok:true});}
    if (path === '/workspaces') return method === 'GET' ? respond({items:[{...workspace,role:actorRole},otherWorkspace]}) : respond(otherWorkspace);
    if (path === '/workspaces/w1') return respond({...workspace,role:actorRole});
    if (path === '/workspaces/w2') return respond(otherWorkspace);
    if (path.endsWith('/members')) return memberError ? respond({error:{code:'database_unavailable',message:'Database is unavailable'}},503) : respond({items:members});
    if (path.endsWith('/invitations') && method === 'POST') {issued.push(pending);return respond({invitation:pending,token:'test-only-invitation-token-that-is-not-a-real-secret'});}
    if (path.endsWith('/invitations') && method === 'GET') return respond({items:issued});
    if (path === '/invitations/preview') return respond({workspace_name:workspace.name,email_hint:'i***@example.test',role:'member',status:expired?'expired':'pending',expires_at:expired ? new Date(Date.now()-86400000).toISOString() : pending.expires_at});
    if (path === '/invitations/accept') {accepted=true;return respond(workspace);}
    return respond({error:{code:'not_found',message:'页面不存在'}},404);
  });
  const page = await context.newPage();
  const clientErrors = [];
  page.on('pageerror', error => clientErrors.push(error.message));

  authenticated = false;
  await page.goto(`${origin}/login`);
  await page.getByLabel('邮箱', {exact:true}).fill(user.email);
  await page.getByLabel('密码', {exact:true}).fill('test-password-123');
  await page.getByRole('button',{name:'显示密码',exact:true}).click();
  await expect(page.getByLabel('密码',{exact:true})).toHaveAttribute('type','text');
  await expect(page).toHaveURL(`${origin}/login`);
  await page.screenshot({path:`${output}/login-1440.png`,fullPage:true});
  await page.getByRole('button',{name:'登录',exact:true}).click();
  await expect(page).toHaveURL(`${origin}/workspaces`);
  await page.getByRole('button',{name:'新建工作区',exact:true}).click();
  await expect(page.getByTestId('workspace-name')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button',{name:'新建工作区',exact:true})).toBeFocused();

  await page.goto(`${origin}/app/w1/members`);
  for (const [width,height] of widths) {
    await page.setViewportSize({width,height});
    await expect(page.getByText('普通成员',{exact:true})).toBeVisible();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),0,`members overflow ${width}`);
    await page.screenshot({path:`${output}/members-${width}.png`,fullPage:true});
    summary.push(`Contract-fixture members ${width}x${height}: overflow 0`);
  }
  await page.getByRole('button',{name:'邀请成员',exact:true}).click();
  await page.getByTestId('invitation-email').fill(pending.email);
  await page.getByTestId('invitation-role').selectOption('viewer');
  await page.getByTestId('invitation-create').click();
  await expect(page.getByTestId('invitation-link')).toBeVisible();
  const link = new URL(await page.getByTestId('invitation-link').inputValue());
  assert.equal(link.pathname,'/invite'); assert.equal(link.search,''); assert.ok(link.hash);
  await page.getByRole('button',{name:'完成',exact:true}).click();
  await page.getByRole('button',{name:'邀请记录',exact:true}).click();
  await expect(page.getByText(pending.email,{exact:true})).toBeVisible();
  await expect(page.getByTestId('invitation-link')).toHaveCount(0);
  await page.screenshot({path:`${output}/invitations-390.png`,fullPage:true});

  for (const role of ['admin','member','viewer']) {
    actorRole = role;
    await page.goto(`${origin}/app/w1/members`);
    await expect(page.getByText('普通成员',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'修改 管理员 的角色',exact:true})).toHaveCount(0);
    await expect(page.getByRole('button',{name:'邀请成员',exact:true})).toHaveCount(role === 'admin' ? 1 : 0);
    await expect(page.getByRole('button',{name:'修改 普通成员 的角色',exact:true})).toHaveCount(role === 'admin' ? 1 : 0);
  }
  memberError=true;
  await page.goto(`${origin}/app/w1/members`);
  await expect(page.getByRole('alert').filter({hasText:'数据库暂时不可用'})).toBeVisible();
  await expect(page.getByRole('button',{name:'重试',exact:true})).toBeVisible();
  memberError=false;
  actorRole='owner';
  await page.getByTestId('workspace-switch').selectOption('w2');
  await expect(page).toHaveURL(`${origin}/app/w2/members`);
  await expect(page.getByRole('button',{name:'邀请成员',exact:true})).toHaveCount(0);

  authenticated=false;
  await page.goto(`${origin}/invite#test-only-invitation-token-that-is-not-a-real-secret`);
  await expect(page.getByRole('link',{name:'登录并继续'})).toBeVisible();
  await expect(page).toHaveURL(`${origin}/invite`);
  await page.getByRole('link',{name:'登录并继续'}).click();
  await page.getByLabel('邮箱',{exact:true}).fill(user.email);
  await page.getByLabel('密码',{exact:true}).fill('test-password-123');
  await page.getByRole('button',{name:'登录',exact:true}).click();
  await expect(page).toHaveURL(`${origin}/invite`);
  await page.getByTestId('invite-accept').click();
  await page.getByRole('alertdialog').getByRole('button',{name:'确认加入',exact:true}).click();
  await expect(page).toHaveURL(`${origin}/app/w1/members`);
  assert.equal(accepted,true);
  assert.equal(await page.evaluate(() => sessionStorage.getItem('bcp.pending-invitation')),null);
  assert.equal(await page.evaluate(() => localStorage.length),0);
  assert.equal(requests.some(path => path.includes('test-only')),false);
  expired=true;
  await page.goto(`${origin}/invite#another-test-only-expired-token`);
  await expect(page.getByText('已过期',{exact:true})).toBeVisible();
  await expect(page.getByTestId('invite-accept')).toHaveCount(0);
  assert.deepEqual(clientErrors,[]);
  summary.push('Contract-fixture checks: dialog keyboard/focus, password toggle, permissions, workspace route isolation, new-only links, invitation auth handoff/cleanup, expired rejection, no localStorage credentials');
  console.log(summary.join('\n'));
} finally {
  await browser?.close();
  server.kill();
}
