import {test,expect,type BrowserContext} from '@playwright/test';
import {account,fixture,headers} from './helpers/roles';

async function call(context:BrowserContext,path:string,method='GET',data?:unknown) {
  const response=await context.request.fetch(`/api/v1${path}`,{method,headers,data});
  expect(response.ok(),`${method} ${path}: ${response.status()}`).toBeTruthy();
  return response.json();
}
const servicePayload=(title:string)=>({title,description:'构造演示内容，不是真实商业作品或承诺。',content_type:'image',quantity:2,amount_minor:10000,delivery_days:7,revision_limit:1,due_date:null,options:[],media_ids:[]});

test('market search keeps a URL query cut inside an emoji pair alive instead of crashing',async({browser})=>{
  test.setTimeout(90000);
  const f=await fixture(browser);
  const page=await f.owner.context.newPage();
  const pageErrors:string[]=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  const raw='😀'.repeat(59)+'a'+'😀';
  try {
    await page.goto(`/app/${f.ws.id}/marketplace?q=${encodeURIComponent(raw)}`);
    const input=page.getByLabel('搜索市场',{exact:true});
    await expect(input).toHaveValue('😀'.repeat(59)+'a');
    await expect(page.getByText('页面暂时无法加载',{exact:false})).toHaveCount(0);
    await expect(page.locator('.market-empty')).toContainText('暂无符合条件的公开内容');
    expect(pageErrors).toEqual([]);
    await page.reload();
    await expect(input).toHaveValue('😀'.repeat(59)+'a');
    await expect(page.locator('.market-empty')).toContainText('暂无符合条件的公开内容');
    expect(pageErrors).toEqual([]);
  } finally {await page.close();await f.owner.context.close();}
});

test('out-of-range valid offsets and zero-result pages normalize to the last valid page or page one',async({browser})=>{
  test.setTimeout(120000);
  const f=await fixture(browser),creator=await account(browser,'分页稳健性创作者');
  const page=await f.owner.context.newPage();
  try {
    const cw=await call(creator.context,'/workspaces','POST',{name:'分页稳健性创作团队',kind:'creator'});
    const mp=`/workspaces/${cw.id}/marketplace`;
    for(let index=1;index<=25;index++) {
      const row=await call(creator.context,`${mp}/listings`,'POST',{kind:'service',payload:servicePayload(`分页稳健性服务 ${index} · 构造`)});
      await call(creator.context,`${mp}/listings/${row.id}/publish`,'POST',{version:row.version,rights_confirmed:true});
    }
    const total=(await call(creator.context,'/marketplace/listings?kind=service&limit=1')).total as number;
    const lastOffset=Math.floor((total-1)/24)*24;
    const badOffset=lastOffset+24;
    const expected=Math.min(24,total-lastOffset);
    expect(total).toBeGreaterThanOrEqual(25);
    expect(badOffset).toBeGreaterThanOrEqual(total);

    await page.goto(`/discover?kind=service&offset=${badOffset}`);
    await expect(page).toHaveURL(new RegExp(`/discover\\?kind=service&offset=${lastOffset}$`));
    await expect(page.locator('.market-public-item')).toHaveCount(expected);
    await expect(page.locator('.cat-empty')).toHaveCount(0);

    await page.goto(`/app/${f.ws.id}/marketplace?search_kind=service&offset=${badOffset}`);
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/marketplace\\?search_kind=service&offset=${lastOffset}$`));
    await expect(page.locator('.market-result-card')).toHaveCount(expected);
    await expect(page.locator('.market-empty')).toHaveCount(0);
    await expect(page.locator('.market-pagination')).toContainText(`共 ${total} 项`);

    await page.goto('/discover?kind=service&offset=999984');
    await expect(page).toHaveURL(new RegExp(`/discover\\?kind=service&offset=${lastOffset}$`));
    await expect(page.locator('.market-public-item')).toHaveCount(expected);
    await expect(page.locator('.cat-empty')).toHaveCount(0);

    await page.goto(`/app/${f.ws.id}/marketplace?search_kind=service&offset=999984`);
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/marketplace\\?search_kind=service&offset=${lastOffset}$`));
    await expect(page.locator('.market-result-card')).toHaveCount(expected);
    await expect(page.locator('.market-empty')).toHaveCount(0);

    const noMatch=encodeURIComponent(`稳健性无结果-${Date.now()}`);
    await page.goto(`/discover?kind=service&q=${noMatch}&offset=48`);
    await expect(page).toHaveURL(`/discover?kind=service&q=${noMatch}`);
    await expect(page.locator('.cat-empty')).toBeVisible();
    await expect(page.getByRole('button',{name:'上一页',exact:true})).toBeDisabled();

    await page.goto(`/app/${f.ws.id}/marketplace?search_kind=service&q=${noMatch}&offset=48`);
    await expect(page).toHaveURL(`/app/${f.ws.id}/marketplace?search_kind=service&q=${noMatch}`);
    await expect(page.locator('.market-empty')).toBeVisible();
    await expect(page.getByRole('button',{name:'上一页',exact:true})).toBeDisabled();
  } finally {await page.close();await f.owner.context.close();await creator.context.close();}
});
