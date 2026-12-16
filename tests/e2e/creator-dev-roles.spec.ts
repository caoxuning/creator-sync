import {test,expect} from '@playwright/test';

const origin=process.env.WEB_BASE_URL??'http://127.0.0.1:9001';
const endpoint=`${origin}/dev/creator-roles/session`;

test('creator entry opens four real roles, retains creator routes and never exposes brand navigation',async({page,context})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  const response=await context.request.get(endpoint);
  expect(response.status()).toBe(200);
  const info=await response.json();
  await page.goto(`${origin}/dev/creator-roles`);
  await expect(page.getByRole('heading',{name:'创作者端验收',exact:true})).toBeVisible();
  const tabs=page.getByRole('group',{name:'本地调试角色'});
  await expect(tabs).toBeVisible();
  await tabs.getByRole('button',{name:'所有者',exact:true}).press('Enter');
  await expect(page).toHaveURL(`${origin}/app/${info.workspaceId}/overview`);
  await expect(page.getByText('露营灯详情页设计 · 创作者验收演示',{exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'商品档案',exact:true})).toHaveCount(0);
  await expect(page.getByRole('link',{name:'创作者端验收',exact:true})).toBeVisible();
  // Check the authoritative identity via the same real-session endpoint after each switch.
  for(const role of ['admin','member','viewer','owner']) {
    const label=info.roles.find((item:{key:string})=>item.key===role).label;
    await page.goto(`${origin}/app/${info.workspaceId}/profile`);
    await tabs.getByRole('button',{name:label,exact:true}).click();
    await expect(tabs.getByRole('button',{name:label,exact:true})).toHaveAttribute('aria-pressed','true');
    await expect(page).toHaveURL(`${origin}/app/${info.workspaceId}/profile`);
    expect((await (await context.request.get(endpoint)).json()).currentRole).toBe(role);
    await expect(page.getByRole('button',{name:'保存档案',exact:true})).toHaveCount(['owner','admin'].includes(role)?1:0);
  }
  await page.goto(`${origin}/dev/creator-roles`);
  await tabs.getByRole('button',{name:'所有者',exact:true}).click();
  await expect(page).toHaveURL(`${origin}/app/${info.workspaceId}/overview`);
  for(const width of [1440,1024,390]) {
    await page.setViewportSize({width,height:900});
    await expect(page.getByText('露营灯详情页设计 · 创作者验收演示',{exact:true})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    await page.screenshot({path:`.runtime/roles/creator-entry-home-${width}.png`,fullPage:true,animations:'disabled'});
  }
  await page.setViewportSize({width:1440,height:900});
  await page.getByRole('link').filter({hasText:'户外场景拍摄 · 创作者验收演示'}).click();
  await expect(page.getByRole('button',{name:'保存方案草稿',exact:true})).toBeVisible();
  await expect(page.getByLabel('方案说明',{exact:true})).not.toHaveValue('');
  await page.screenshot({path:'.runtime/roles/creator-entry-draft-1440.png',fullPage:true,animations:'disabled'});
});

test('creator debug entry rejects arbitrary selectors and cross-origin writes without cookies',async({request})=>{
  for(const data of [{role:'owner',workspaceId:'arbitrary'},{role:'owner',kind:'client'},{role:'superuser'}]) {
    const response=await request.post(endpoint,{headers:{Origin:origin},data});
    expect(response.status()).toBe(400);
    expect(response.headers()['set-cookie']).toBeUndefined();
  }
  const cross=await request.post(endpoint,{headers:{Origin:'https://evil.example'},data:{role:'owner'}});
  expect(cross.status()).toBe(404);
  expect(cross.headers()['set-cookie']).toBeUndefined();
});

test('creator acceptance entry exposes the prepared production project at desktop and narrow sizes',async({page,context})=>{
  expect((await context.request.post(endpoint,{headers:{Origin:origin},data:{role:'owner'}})).status()).toBe(200);
  const info=await (await context.request.get(endpoint)).json();
  const projects=await (await context.request.get(`/api/v1/workspaces/${info.workspaceId}/production/projects`)).json();
  const project=projects.items.find((item:{title:string})=>item.title==='新品主视觉制作 · 创作者验收演示');
  test.skip(!project,'The independent production demo may be deliberately archived; do not reset user actions.');
  await page.goto(`/app/${info.workspaceId}/projects/${project.id}`);
  await expect(page.getByRole('heading',{name:project.title,exact:true})).toBeVisible();
  await expect(page.getByRole('button').filter({hasText:'主视觉构图与成片 · 演示'})).toBeVisible();
  for(const width of [1440,1024,390]) {
    await page.setViewportSize({width,height:900});
    await page.evaluate(()=>window.scrollTo(0,0));
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    await page.screenshot({path:`.runtime/roles/creator-production-preview-${width}.png`,fullPage:true,animations:'disabled'});
  }
  await page.setViewportSize({width:1440,height:900});
  await page.getByRole('button').filter({hasText:'主视觉构图与成片 · 演示'}).click();
  await expect(page.getByRole('heading',{name:'主视觉构图与成片 · 演示',exact:true})).toBeVisible();
  await page.screenshot({path:'.runtime/roles/creator-production-preview-task-1440.png',fullPage:true,animations:'disabled'});
});
