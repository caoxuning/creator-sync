import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const origin=process.env.WEB_BASE_URL??'http://127.0.0.1:9001';
const endpoint=`${origin}/dev/roles/session`;

test('workspace debug tabs switch real accounts directly, retain shared pages and fall back from audit',async({page,context})=>{
  test.skip(!existsSync(resolve('apps/web/.private/dev-roles.json')),'Requires initialized independent acceptance workspace.');
  await page.emulateMedia({reducedMotion:'reduce'});
  const info=await (await context.request.get(endpoint)).json();
  expect((await context.request.post(endpoint,{headers:{Origin:origin},data:{role:'owner'}})).ok()).toBeTruthy();
  const assets=`${origin}/app/${info.workspaceId}/assets`;
  await page.goto(assets);
  const tabs=page.getByRole('group',{name:'本地调试角色'});
  await expect(tabs).toBeVisible();
  for(const role of ['admin','member','viewer','owner']) {
    const target=info.roles.find((item:{key:string})=>item.key===role);
    const marker=await page.evaluate(()=>{(window as unknown as {roleMarker?:string}).roleMarker='before';return 'before';});
    await tabs.getByRole('button',{name:target.label,exact:true}).click();
    await expect(tabs.getByRole('button',{name:target.label,exact:true})).toHaveAttribute('aria-pressed','true');
    await expect(page).toHaveURL(assets);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    expect(await page.evaluate(()=>(window as unknown as {roleMarker?:string}).roleMarker)).not.toBe(marker);
    expect((await (await context.request.get(endpoint)).json()).currentRole).toBe(role);
  }
  for(const width of [1440,1024,390]) {
    await page.setViewportSize({width,height:900});
    await expect(tabs).toBeVisible();
    const selected=tabs.getByRole('button',{name:'所有者',exact:true});
    await expect(selected).toHaveCSS('opacity','1');
    expect((await selected.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    await page.screenshot({path:`.runtime/roles/dev-role-tabs-${width}.png`,fullPage:true,animations:'disabled'});
  }
  const before=await context.cookies();
  await page.route('**/dev/roles/session',route=>route.request().method()==='POST'?route.fulfill({status:502,contentType:'application/json',body:'{}'}):route.continue());
  await tabs.getByRole('button',{name:'管理员',exact:true}).click();
  await expect(page.getByRole('alert').filter({hasText:'切换未完成'})).toBeVisible();
  expect(await context.cookies()).toEqual(before);
  await expect(tabs.getByRole('button',{name:'所有者',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.unroute('**/dev/roles/session');
  await page.goto(`${origin}/app/${info.workspaceId}/audit`);
  await tabs.getByRole('button',{name:'成员',exact:true}).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`${origin}/app/${info.workspaceId}/work`);
  await expect(tabs.getByRole('button',{name:'成员',exact:true})).toHaveAttribute('aria-pressed','true');
  expect((await context.request.get(`${origin}/api/v1/workspaces/${info.workspaceId}/brand/audit`)).status()).toBe(403);
  await page.goto(`${origin}/workspaces`);
  await expect(tabs).toHaveCount(0);
});

test('dev-role session rejects cross-origin writes and arbitrary role selectors without changing cookies',async({request})=>{
  const before=await request.storageState();
  for(const data of [{role:'root'},{role:'owner',user_id:'arbitrary'}]) {
    const res=await request.post(endpoint,{headers:{Origin:origin},data});
    expect([400,404]).toContain(res.status());expect(res.headers()['set-cookie']).toBeUndefined();
  }
  const cross=await request.post(endpoint,{headers:{Origin:'https://untrusted.example'},data:{role:'owner'}});
  expect(cross.status()).toBe(404);expect(cross.headers()['set-cookie']).toBeUndefined();
  const noOrigin=await request.post(endpoint,{data:{role:'owner'}});
  expect(noOrigin.status()).toBe(404);expect(noOrigin.headers()['set-cookie']).toBeUndefined();
  const badHost=await request.post(endpoint,{headers:{Host:'evil.example:9001',Origin:'http://evil.example:9001'},data:{role:'owner'}});
  expect(badHost.status()).toBe(404);expect(badHost.headers()['set-cookie']).toBeUndefined();
  expect((await request.storageState()).cookies).toEqual(before.cookies);
});

test('without a ready private fixture the page and info endpoint are unavailable',async({request})=>{
  test.skip(existsSync(resolve('apps/web/.private/dev-roles.json')),'Private fixture exists; do not rename or mutate it in this test.');
  for(const url of [endpoint,`${origin}/dev/roles`]) {
    const res=await request.get(url);expect(res.status()).toBe(404);expect(res.headers()['set-cookie']).toBeUndefined();
  }
  for(const method of ['HEAD','OPTIONS','PUT','PATCH','DELETE']) {
    const res=await request.fetch(endpoint,{method});expect(res.status()).toBe(404);expect(res.headers()['set-cookie']).toBeUndefined();
  }
});

test('four real identities switch only after confirmation, reload to their actual homes and retain authoritative roles',async({page,context})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  test.skip(!existsSync(resolve('apps/web/.private/dev-roles.json')),'Requires parent-initialized isolated four-account workspace; this test never seeds.');
  const available=await context.request.get(endpoint);
  expect(available.ok()).toBeTruthy();
  const initial=await available.json();
  expect(initial.roles.map((item:{key:string})=>item.key)).toEqual(['owner','admin','member','viewer']);
  for(const role of ['owner','admin','member','viewer']) {
    await page.goto(`${origin}/dev/roles`);
    await expect(page.getByRole('heading',{name:'四角色验收'})).toBeVisible();
    for(const width of [1440,1024,390]) {
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      if(role==='owner') await page.screenshot({path:`.runtime/roles/dev-roles-${width}.png`,fullPage:true,animations:'disabled'});
    }
    const target=initial.roles.find((item:{key:string})=>item.key===role);
    await page.getByRole('radio',{name:new RegExp(`^${target.label}\\s`)}).check();
    await page.getByRole('button',{name:'切换到所选账号'}).click();
    const dialog=page.getByRole('alertdialog');await expect(dialog).toBeVisible();
    if(role==='owner') await page.screenshot({path:'.runtime/roles/dev-roles-confirm-390.png',animations:'disabled'});
    await expect(dialog).toContainText('覆盖当前浏览器登录身份');
    await expect(dialog).toContainText('正常密码登录');
    const before=await context.cookies();
    await dialog.getByRole('button',{name:'取消',exact:true}).click();
    expect(await context.cookies()).toEqual(before);
    if(role==='owner') {
      await page.route('**/dev/roles/session',route=>route.request().method()==='POST'?route.fulfill({status:502,contentType:'application/json',body:'{"error":"demo_login_failed"}'}):route.continue());
      await page.getByRole('button',{name:'切换到所选账号'}).click();
      await dialog.getByRole('button',{name:'确认切换并刷新'}).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
      expect(await context.cookies()).toEqual(before);
      await dialog.getByRole('button',{name:'取消',exact:true}).click();
      await page.unroute('**/dev/roles/session');
    }
    const marker=await page.evaluate(()=>{const marker=crypto.randomUUID();(window as unknown as {devRoleMarker:string}).devRoleMarker=marker;return marker;});
    await page.getByRole('button',{name:'切换到所选账号'}).click();
    await dialog.getByRole('button',{name:'确认切换并刷新'}).click();
    const home=role==='member'?'work':'overview';
    await expect(page).toHaveURL(`${origin}/app/${initial.workspaceId}/${home}`);
    await page.setViewportSize({width:1440,height:900});
    await expect(page.getByRole('link',{name:'本地角色验收',exact:true})).toBeVisible();
    expect(await page.evaluate(()=>(window as unknown as {devRoleMarker?:string}).devRoleMarker)).not.toBe(marker);
    const info=await (await context.request.get(endpoint)).json();
    expect(info.currentRole).toBe(role);expect(info.currentName).toBe(target.name);
    const spaces=await (await context.request.get(`${origin}/api/v1/workspaces`)).json();
    expect(spaces.items).toHaveLength(1);expect(spaces.items[0].id).toBe(initial.workspaceId);expect(spaces.items[0].role).toBe(role);
    const me=await (await context.request.get(`${origin}/api/v1/auth/me`)).json();
    expect(me.name).toBe(target.name);
  }
});
