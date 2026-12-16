import {test,expect,type Page} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';

async function platformPixels(page:Page,name:string){
  await mkdir('.runtime/roles',{recursive:true});
  for(const [width,height] of [[1920,1080],[1440,900],[1024,768],[390,844]]){
    await page.setViewportSize({width,height});await page.evaluate(async()=>{await document.fonts.ready;if(document.activeElement instanceof HTMLElement)document.activeElement.blur();window.scrollTo(0,0);});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/roles/platform-accounts-${name}-${width}.png`,fullPage:true,animations:'disabled'});
  }
  await page.setViewportSize({width:1440,height:900});
}

test('isolated real platform status operations revoke sessions, retain history and never grant customer data',async({browser})=>{
  const f=await platformFixture(browser);
  try{
    const target=await f.account('独立品牌账号 · 构造'),ws=await f.json(target.context,'/workspaces','POST',{name:'隔离品牌工作区',kind:'client'}),path=`/platform/users/${target.user.id}`;
    expect((await f.json(f.admin,'/auth/capabilities')).platform_admin).toBe(true);expect((await f.json(target.context,'/auth/capabilities')).platform_admin).toBe(false);expect((await target.context.request.get(f.apiBase+'/api/v1/platform/users')).status()).toBe(403);
    expect((await f.admin.request.get(f.apiBase+`/api/v1/workspaces/${ws.id}/catalog/brands`)).status()).toBe(404);expect((await f.admin.request.post(f.apiBase+`/api/v1/platform/users/${f.adminId}/status`,{headers,data:{request_id:crypto.randomUUID(),version:0,suspended:true,reason:'不能暂停平台管理员'}})).status()).toBe(409);
    const body={request_id:crypto.randomUUID(),version:0,suspended:true,reason:'隔离账号状态验收'},first=await f.json(f.admin,path+'/status','POST',body);expect(first.user.suspended).toBe(true);expect(first.user.status_version).toBe(1);expect((await f.json(f.admin,path+'/status','POST',body)).operation.id).toBe(first.operation.id);
    expect((await target.context.request.get(f.apiBase+'/api/v1/auth/me')).status()).toBe(401);expect((await target.context.request.post(f.apiBase+'/api/v1/auth/login',{headers,data:{email:target.email,password:'Wrong-password-123!'}})).status()).toBe(401);const paused=await target.context.request.post(f.apiBase+'/api/v1/auth/login',{headers,data:{email:target.email,password:f.password}});expect(paused.status()).toBe(403);expect((await paused.json()).error.code).toBe('account_suspended');
    const restored=await f.json(f.admin,path+'/status','POST',{request_id:crypto.randomUUID(),version:1,suspended:false,reason:'隔离验收恢复'});expect(restored.user.status_version).toBe(2);expect((await target.context.request.get(f.apiBase+'/api/v1/auth/me')).status()).toBe(401);await f.json(target.context,'/auth/login','POST',{email:target.email,password:f.password});expect((await f.json(target.context,'/auth/me')).id).toBe(target.user.id);expect((await f.json(target.context,'/workspaces')).items[0].id).toBe(ws.id);
    const replay=await f.json(f.admin,path+'/status','POST',body);expect(replay.user.suspended).toBe(false);expect(replay.operation.id).toBe(first.operation.id);expect((await f.json(f.admin,path+'/actions')).total).toBe(2);expect((await f.admin.request.post(f.apiBase+'/api/v1'+path+'/status',{headers,data:{...body,reason:'同key不可改内容'}})).status()).toBe(409);
    const injected=await target.context.request.post(f.apiBase+'/api/v1/auth/register',{headers,data:{email:`self-grant-${crypto.randomUUID()}@example.com`,password:f.password,name:'不能自授',platform_admin:true}});expect(injected.status()).toBe(422);
  }finally{await f.close();}
});

test('real platform UI confirms zero-write cancellation and replays the exact committed unknown operation',async({browser})=>{
  test.setTimeout(120000);const f=await platformFixture(browser);
  try{
    const target=await f.account('平台管理长姓名与账号详情 · 独立构造'),page=await f.admin.newPage();page.setDefaultTimeout(10000);await page.goto('/platform/users');await page.getByRole('button',{name:`查看详情 ${target.user.name}`,exact:true}).click();const detail=page.getByRole('region',{name:'账户详情',exact:true});await expect(detail).toContainText(target.email);await expect(detail).toContainText(target.user.id);await platformPixels(page,'actual-detail');
    await page.getByLabel('办理原因',{exact:true}).fill('独立测试暂停，核对后可恢复');const requests:string[]=[];await page.route('**/api/v1/platform/users/*/status',async route=>{requests.push(route.request().postData()!);if(requests.length===1){const path=new URL(route.request().url()).pathname,response=await route.fetch({url:f.apiBase+path});expect(response.status()).toBe(200);return route.fulfill({status:503,json:{error:{code:'database_unavailable'}}});}return route.fallback();});
    await page.getByRole('button',{name:'暂停账户',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();expect(requests).toHaveLength(0);expect((await f.json(f.admin,`/platform/users/${target.user.id}`)).suspended).toBe(false);
    await page.getByRole('button',{name:'暂停账户',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认暂停',exact:true}).click();await expect(page.getByRole('alertdialog').getByRole('alert')).toContainText('未知');expect((await f.json(f.admin,`/platform/users/${target.user.id}`)).suspended).toBe(true);
    const refreshed=page.waitForResponse(r=>r.request().method()==='GET'&&new URL(r.url()).pathname==='/api/v1/platform/users'&&r.status()===200);
    await page.getByRole('alertdialog').getByRole('button',{name:'原请求重试',exact:true}).click();await expect(page.getByRole('alertdialog')).toHaveCount(0);expect(requests).toHaveLength(2);expect(requests[1]).toBe(requests[0]);await expect(page.getByLabel('当前账户状态',{exact:true})).toHaveText('暂停');expect((await f.json(f.admin,`/platform/users/${target.user.id}/actions`)).total).toBe(1);await (await refreshed).finished();await expect(page.getByRole('button',{name:'刷新账户',exact:true})).toBeEnabled();
    await f.revokeAdmin();await page.getByRole('button',{name:'刷新账户',exact:true}).click();await expect(page.getByRole('region',{name:'账户列表',exact:true})).toHaveCount(0);await expect(page.getByRole('region',{name:'账户详情',exact:true})).toHaveCount(0);await expect(page.locator('.pa').getByRole('alert')).toBeVisible();expect((await f.json(f.admin,'/auth/capabilities')).platform_admin).toBe(false);
  }finally{await f.close();}
});

test('real capability-based login selects the independent platform portal while team owners keep their own home',async({browser})=>{
  const f=await platformFixture(browser);
  try{
    const admin=await f.admin.newPage();await admin.goto('/login');await expect(admin).toHaveURL(/\/platform\/users$/);await expect(admin.getByRole('heading',{name:'用户管理',exact:true})).toBeVisible();
    const owner=await f.account('普通品牌所有者 · 构造'),ws=await f.json(owner.context,'/workspaces','POST',{name:'登录落点验收品牌',kind:'client'}),page=await owner.context.newPage();await page.goto('/login');await expect(page).toHaveURL(new RegExp(`/app/${ws.id}/overview$`));await page.goto('/platform/users');await expect(page.getByRole('region',{name:'账户列表',exact:true})).toHaveCount(0);await expect(page.locator('.pa').getByRole('alert')).toBeVisible();
  }finally{await f.close();}
});

for(const fault of ['unavailable','malformed'] as const)test(`login does not guess platform authority after a ${fault} capability response`,async({browser})=>{
  const f=await platformFixture(browser);
  try{
    const page=await f.admin.newPage();let first=true,users=0;page.on('request',r=>{if(new URL(r.url()).pathname==='/api/v1/platform/users')users++;});
    await page.route('**/api/v1/auth/capabilities',async route=>{if(!first)return route.fallback();first=false;return route.fulfill(fault==='unavailable'?{status:503,json:{error:{code:'database_unavailable'}}}:{status:200,json:{platform_admin:'true'}});});
    await page.goto('/login');await expect(page.locator('.auth-main').getByRole('alert')).toBeVisible();await expect(page).toHaveURL(/\/login$/);expect(users).toBe(0);await page.locator('.auth-main').getByRole('button',{name:'重试',exact:true}).click();await expect(page).toHaveURL(/\/platform\/users$/);await expect(page.getByRole('heading',{name:'用户管理',exact:true})).toBeVisible();
  }finally{await f.close();}
});
