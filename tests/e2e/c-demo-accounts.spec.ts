import {test,expect} from '@playwright/test';

const origin=process.env.BCP_C_DEMO_WEB_URL;
if(origin&&origin!=='http://localhost:9051')throw Error('C demo tests require the explicitly isolated localhost:9051 fixture.');

test('C fixed selector logs into four independent real accounts without changing the original-host cookie',async({page,context})=>{
  test.skip(!origin,'Requires the explicit isolated C fixture; skipped is not acceptance.');
  test.setTimeout(120000);
  await context.addCookies([{name:'bcp_session',value:'c-test-original-host-sentinel',url:'http://127.0.0.1:9001',httpOnly:true,sameSite:'Lax'}]);
  const api=async(path:string)=>{
    const response=await page.request.get(origin+'/api/v1'+path);
    expect(response.status()).toBe(200);return response.json();
  };
  const ids:string[]=[],spaces:string[]=[];
  for(const [name,kind] of [['品牌所有者','client'],['创作者 A 所有者','creator'],['创作者 B 所有者','creator'],['独立测试平台管理员','platform']]){
    await page.goto(origin+'/dev/c-accounts');
    await page.getByRole('button',{name,exact:true}).click();
    await expect(page).toHaveURL(kind==='platform'?/\/platform\/users$/:/\/app\/[^/]+\/overview$/);
    const user=await api('/auth/me'),workspaces=await api('/workspaces'),capabilities=await api('/auth/capabilities');
    expect(ids.includes(user.id)).toBe(false);ids.push(user.id);
    if(kind==='platform'){
      expect(workspaces.items).toHaveLength(0);expect(capabilities.platform_admin).toBe(true);
    }else{
      expect(workspaces.items).toHaveLength(1);expect(workspaces.items[0].kind).toBe(kind);expect(workspaces.items[0].role).toBe('owner');
      expect(spaces.includes(workspaces.items[0].id)).toBe(false);spaces.push(workspaces.items[0].id);
      expect(capabilities.platform_admin).toBe(false);
      expect((await page.request.get(origin+'/api/v1/platform/users')).status()).toBe(403);
    }
    if(spaces.length>1||kind==='platform'){
      expect((await page.request.get(origin+`/api/v1/workspaces/${spaces[0]}`)).status()).toBe(404);
    }
    const originalCookies=await context.cookies('http://127.0.0.1:9001');
    expect(originalCookies.find(c=>c.name==='bcp_session')?.value==='c-test-original-host-sentinel').toBe(true);
  }
  expect(ids).toHaveLength(4);expect(spaces).toHaveLength(3);
});

test('C selector is usable at narrow widths and unavailable on the original workbench',async({page})=>{
  test.skip(!origin,'Requires the explicitly started isolated C fixture.');
  await page.goto(origin+'/dev/c-accounts');
  await expect(page.getByRole('heading',{name:'C 四方验收账户',exact:true})).toBeVisible();
  for(const width of [1440,1024,390]){
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    await expect(page.getByRole('button')).toHaveCount(4);
    await page.screenshot({path:`.runtime/c-fixed-selector-${width}.png`,fullPage:true});
  }
  expect((await page.request.get('http://127.0.0.1:9001/dev/c-accounts')).status()).toBe(404);
  expect((await page.request.post(origin+'/dev/c-accounts/session',{headers:{Origin:'http://foreign.invalid'},data:{slot:'platform'}})).status()).toBe(404);
  expect((await page.request.post(origin+'/dev/c-accounts/session',{headers:{Origin:origin!},data:{slot:'brand',userId:'caller-selected'}})).status()).toBe(400);
});
