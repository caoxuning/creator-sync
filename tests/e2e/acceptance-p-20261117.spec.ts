import {test,expect} from '@playwright/test';
import {platformFixture} from './helpers/platform-api';

test('P scoped reporting reads real API, protects foreign scope and renders current empty period',async({browser})=>{
 const f=await platformFixture(browser);
 try{
  const owner=await f.account('P统计验收'),other=await f.account('P其他团队');
  const w=await f.json(owner.context,'/workspaces','POST',{name:'P独立统计团队',kind:'client'});
  const path=`/workspaces/${w.id}/reports`;
  const query='?start_date=2026-11-01&end_date=2026-11-17';
  const before=await f.json(owner.context,path+'/overview'+query);
  expect((await other.context.request.get(f.apiBase+'/api/v1'+path+'/overview'+query)).status()).toBe(404);
  expect((await f.admin.request.get(f.apiBase+'/api/v1'+path+'/overview'+query)).status()).toBe(404);
  const page=await owner.context.newPage();
  await page.goto(`/app/${w.id}/reports`);
  await expect(page.getByRole('main')).toContainText('统计');
  await expect(page.getByRole('tabpanel')).toContainText('本期新建邀请');
  await expect(page.getByRole('tabpanel')).toContainText('本期没有来源记录。');
  await expect(page.getByLabel('统计摘要')).toContainText(String(before.cooperation.created_total));
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
  for(const width of [1024,390]){
   await page.setViewportSize({width,height:900});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
   await page.screenshot({path:`.runtime/jp-P-reporting-ready-${width}.png`,fullPage:true,animations:'disabled'});
  }
  await page.reload();await expect(page.getByRole('main')).toContainText('统计');
  await expect(page.getByRole('tabpanel')).toContainText('本期没有来源记录。');
  const after=await f.json(owner.context,path+'/overview'+query);
  const {generated_at:beforeGenerated,...beforeFacts}=before;
  const {generated_at:afterGenerated,...afterFacts}=after;
  expect(beforeGenerated).toBeTruthy();expect(afterGenerated).toBeTruthy();
  expect(afterFacts).toEqual(beforeFacts);
 }finally{await f.close();}
});
