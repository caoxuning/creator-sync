import {test,expect} from '@playwright/test';
import {pathToFileURL} from 'node:url';
import path from 'node:path';

// Component race probes only; real PostgreSQL/HTTP acceptance is package-d.spec.ts.
let harness:{origin:string;close:()=>Promise<void>};
test.beforeAll(async()=>{const m=await new Function('u','return import(u)')(pathToFileURL(path.resolve('apps/web/tests/accepted-library.test.mjs')).href);harness=await m.startLibraryHarness();});
test.afterAll(async()=>{await harness?.close();});
const id='11111111-1111-4111-8111-111111111111';
const asset={id,version:1,title:'Current asset',category:'photography',tags:[],content_type:'image',usage_scope:'Internal website',allowed_channels:['website'],policy_hash:'hash',brand_id:'brand',product_id:null,source_project_id:'project',source_task_id:'task',submission_id:'formal-source',sequence:1,accepted_at:'2026-11-03T00:00:00Z',archived:false,resource_count:1,preview_url:null,created_at:'2026-11-03T00:00:00Z',updated_at:'2026-11-03T00:00:00Z'};

for(const change of ['workspace','user','role','kind','close'] as const)for(const status of [200,401,403])test(`D asset deep-link ignores late ${status} after ${change}`,async({page})=>{
 let held=false,delivered=false,release=()=>{};const gate=new Promise<void>(r=>release=r);let calls=0;
 await page.route('**/api/v1/workspaces/*/library/**',async route=>{
  const suffix=new URL(route.request().url()).pathname.split('/library/')[1];
  if(suffix===`assets/${id}`&&++calls===1){held=true;await gate;await route.fulfill({status,json:status===200?{...asset,title:'Late asset'}:{error:{code:'forbidden'}}}).catch(()=>{});delivered=true;return;}
  return route.fulfill({json:suffix===`assets/${id}`?asset:suffix.includes('/history')?{items:[{...asset,actor_name:'Owner'}],total:1}:{items:[],total:0}});
 });
 try {
  await page.goto(harness.origin+'/app/fixture/library?asset='+id);await expect.poll(()=>held).toBe(true);
  if(change==='close')await page.getByRole('tab',{name:'成果资产',exact:true}).click();
  else await page.evaluate(c=>window.dispatchEvent(new CustomEvent('fixture-context',{detail:c==='user'?{user:'replacement'}:{workspace:c==='workspace'?{id:'other'}:c==='role'?{role:'admin'}:{kind:'creator'}}})),change);
  if(change==='workspace'||change==='close')await expect.poll(()=>new URL(page.url()).searchParams.has('asset')).toBe(false);
  else await expect(page.getByRole('region',{name:'成果完整详情'})).toContainText('Current asset');
  release();
  await expect.poll(()=>delivered).toBe(true);
  await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  await expect(page.getByText('Late asset',{exact:true})).toHaveCount(0);
  if(change==='workspace'||change==='close')await expect(page.getByRole('region',{name:'成果完整详情'})).toHaveCount(0);
  else await expect(page.getByRole('region',{name:'成果完整详情'})).toContainText('Current asset');
  await expect(page.getByRole('tab',{name:'成果资产',exact:true})).toBeEnabled();
 } finally {release();}
});

for(const status of [200,401,403])test(`D old asset history page ${status} cannot overwrite next asset`,async({page})=>{
 const second='22222222-2222-4222-8222-222222222222';
 const a={...asset,title:'Asset A'},b={...asset,id:second,title:'Asset B'};
 let held=false,delivered=false,release=()=>{};const gate=new Promise<void>(r=>release=r);
 await page.route('**/api/v1/workspaces/*/library/**',async route=>{
  const url=new URL(route.request().url()),suffix=url.pathname.split('/library/')[1];
  if(suffix===`assets/${id}/history`&&url.searchParams.get('offset')==='24'){
   held=true;await gate;await route.fulfill({status,json:status===200?{items:[{...a,title:'STALE A HISTORY',actor_name:'A'}],total:25}:{error:{code:'forbidden'}}}).catch(()=>{});delivered=true;return;
  }
  const row=suffix.includes(second)?b:a;
  return route.fulfill({json:suffix==='assets'?{items:[a,b],total:2}:suffix.endsWith('/history')?{items:[{...row,title:row.title+' HISTORY',actor_name:'Owner'}],total:row.id===id?25:1}:row});
 });
 try {
  await page.goto(harness.origin+'/app/fixture/library?asset='+id);
  const detail=page.getByRole('region',{name:'成果完整详情'});
  await expect(detail).toContainText('Asset A HISTORY');
  await page.getByRole('button',{name:'下一页修订',exact:true}).click();await expect.poll(()=>held).toBe(true);
  await page.getByRole('button',{name:'查看 Asset B',exact:true}).click();
  await expect(detail).toContainText('Asset B HISTORY');
  release();await expect.poll(()=>delivered).toBe(true);
  await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  await expect(detail).toContainText('Asset B HISTORY');await expect(detail).not.toContainText('STALE A HISTORY');
  await expect(page.getByRole('button',{name:'上一页修订',exact:true})).toBeDisabled();
  await expect(page.getByRole('button',{name:'下一页修订',exact:true})).toBeDisabled();
 } finally {release();}
});
