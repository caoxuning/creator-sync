// Isolated React/HTTP fixture, not PostgreSQL or parent route acceptance.
import {test,expect,type Page} from '@playwright/test';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
let harness:{origin:string;close:()=>Promise<void>};
test.beforeAll(async()=>{const m=await new Function('u','return import(u)')(pathToFileURL(path.resolve('apps/web/tests/reporting.test.mjs')).href);harness=await m.startReportingHarness();});
test.afterAll(async()=>{await harness?.close();});
test.beforeEach(async({page})=>{page.on('pageerror',error=>{throw error;});});
const time='2026-11-04T00:00:00Z';
async function fixture(page:Page){
 const requests:string[]=[];let fail=0,empty=false;
 await page.route('**/api/v1/workspaces/*/reports/**',async route=>{
  const u=new URL(route.request().url());requests.push(u.pathname+u.search);if(fail)return route.fulfill({status:fail,json:{error:{code:'test_failure'}}});
  const range={start_date:u.searchParams.get('start_date'),end_date:u.searchParams.get('end_date'),generated_at:time};
  if(u.pathname.endsWith('/overview'))return route.fulfill({json:{...range,workspace_id:u.pathname.split('/')[4],workspace_kind:'client',timezone:'Asia/Shanghai',cooperation:{created_total:31,by_status:[{status:'confirmed',count:30},{status:'accepted',count:1}]},delivery:{submitted_versions:7,accepted_versions:3,returned_versions:2},finance:{currency:'CNY',receivable_created_minor:1,payable_created_minor:12345,received_minor:100,paid_minor:0},workload:{created_tasks:8,by_status:[{status:'todo',count:7},{status:'accepted',count:1}],overdue_current:2}}});
  if(u.pathname.endsWith('/export'))return route.fulfill({contentType:'text/csv; charset=utf-8',headers:{'Content-Disposition':`attachment; filename="report-${u.searchParams.get('category')}-${range.start_date}-${range.end_date}.csv"`},body:'\ufeffid,title\r\n1,真实来源\r\n'});
  const offset=Number(u.searchParams.get('offset')||0),category=u.searchParams.get('category');
  return route.fulfill({json:{...range,total:empty?0:31,items:empty?[]:Array.from({length:offset?7:24},(_,i)=>({id:`task:${offset+i}`,record_id:String(offset+i),kind:'task',title:`来源任务 ${offset+i}`,source_href:'/app/fixture/projects/p?task=t',occurred_on:range.start_date,status:'todo',status_label:'待开始',assignee_name:null,amount_minor:category==='finance'?1:null,direction:category==='finance'?'receivable':null}))}});
 });return {requests,fail:(status:number)=>fail=status,empty:()=>empty=true};
}
async function open(page:Page,role='owner'){await page.goto(`${harness.origin}/?role=${role}`);}
test('draft dates do not relabel or export, applied dates reset page and CSV is a real download',async({page})=>{
 const f=await fixture(page);await open(page);await expect(page.getByRole('link',{name:'查看来源 来源任务 0',exact:true})).toBeVisible();
 await page.getByLabel('开始日期').fill('2026-10-01');await page.getByLabel('结束日期').fill('2026-10-31');
 await page.getByRole('button',{name:'下一页',exact:true}).click();await expect(page.getByRole('link',{name:'查看来源 来源任务 24',exact:true})).toBeVisible();expect(f.requests.at(-1)).toContain('offset=24');
 const pending=page.waitForEvent('download');await page.getByRole('button',{name:'导出CSV',exact:true}).click();const download=await pending;expect(download.suggestedFilename()).not.toContain('2026-10');
 await page.getByRole('button',{name:'应用范围',exact:true}).click();await expect(page.getByLabel('已应用日期')).toContainText('2026-10-01');await expect(page.getByRole('link',{name:'查看来源 来源任务 0',exact:true})).toBeVisible();expect(f.requests.at(-1)).toContain('offset=0');
});
for(const role of ['member','viewer'])test(`${role} sends no reporting request`,async({page})=>{const f=await fixture(page);await open(page,role);await expect(page.getByRole('alert')).toContainText('仅所有者和管理员');expect(f.requests).toHaveLength(0);});
test('accepted distribution uses cooperation acceptance and workload review labels',async({page})=>{
 await fixture(page);await open(page);
 await expect(page.getByLabel('当前状态分布')).toContainText('已接受');
 await expect(page.getByLabel('当前状态分布')).not.toContainText('已验收');
 await page.getByRole('tab',{name:'工作量',exact:true}).click();
 await expect(page.getByLabel('当前状态分布')).toContainText('已验收');
 await expect(page.getByLabel('当前状态分布')).not.toContainText('已接受');
});
test('all four tabs show whole-period metrics; empty and failure are distinct',async({page})=>{
 const f=await fixture(page);await open(page);await expect(page.getByLabel('统计摘要')).toContainText('31');
 for(const name of ['交付','费用','工作量']){await page.getByRole('tab',{name,exact:true}).click();await expect(page.getByLabel('统计摘要')).toBeVisible();}
 await page.getByRole('tab',{name:'费用',exact:true}).click();await expect(page.getByLabel('统计摘要')).toContainText('0.01');
 f.empty();await page.getByRole('button',{name:'刷新统计',exact:true}).click();await expect(page.getByText('本期没有来源记录。',{exact:true})).toBeVisible();
 f.fail(503);await page.getByRole('button',{name:'刷新统计',exact:true}).click();await expect(page.getByRole('alert')).toContainText('失败');await expect(page.getByLabel('统计摘要')).toHaveCount(0);
});
for(const status of [401,403,404])test(`current ${status} clears summary and records`,async({page})=>{const f=await fixture(page);await open(page);await expect(page.getByLabel('统计摘要')).toBeVisible();f.fail(status);await page.getByRole('button',{name:'导出CSV',exact:true}).click();await expect(page.getByRole('alert')).toContainText('清空');await expect(page.getByLabel('统计摘要')).toHaveCount(0);await expect(page.getByRole('link',{name:'查看来源 来源任务 0',exact:true})).toHaveCount(0);});
for(const width of [390,1024,1440,1920])test(`render ${width}, zero page overflow and keyboard tabs`,async({page})=>{
 await page.setViewportSize({width,height:1000});await fixture(page);await open(page);await expect(page.getByLabel('统计摘要')).toBeVisible();
 await page.getByRole('tab',{name:'合作',exact:true}).focus();await page.keyboard.press('ArrowRight');await expect(page.getByRole('tab',{name:'交付',exact:true})).toBeFocused();await expect(page.getByRole('tab',{name:'交付',exact:true})).toHaveAttribute('aria-selected','true');
 await expect(page.getByLabel('统计摘要')).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
 await page.screenshot({path:`.runtime/reporting-ui-${width}.png`,fullPage:true});
});
test('partial failure cannot present a zero-filled success and retry preserves applied dates',async({page})=>{
 await fixture(page);await page.route('**/reports/overview?**',route=>route.fulfill({status:503,json:{error:{code:'database_unavailable'}}}));await open(page);
 await expect(page.getByRole('alert')).toContainText('失败');await expect(page.getByLabel('统计摘要')).toHaveCount(0);await expect(page.getByRole('link')).toHaveCount(0);
 await page.unroute('**/reports/overview?**');await page.getByRole('button',{name:'重试',exact:true}).click();await expect(page.getByLabel('统计摘要')).toBeVisible();
});
for(const status of [200,401,403,404])test(`late ${status} from replaced identity cannot clear new data`,async({page})=>{
 await fixture(page);let release=()=>{},seen=0;const gate=new Promise<void>(r=>release=r);
 await page.route('**/reports/overview?**',async route=>{if(++seen!==1)return route.fallback();await gate;await route.fulfill({status,json:{}}).catch(()=>{});});
 try{await open(page);await expect.poll(()=>seen).toBe(1);await page.evaluate(()=>window.dispatchEvent(new CustomEvent('fixture-context',{detail:{user:'replacement'}})));await expect(page.getByLabel('统计摘要')).toBeVisible();release();await page.waitForTimeout(100);await expect(page.getByLabel('统计摘要')).toBeVisible();await expect(page.getByRole('alert')).toHaveCount(0);}finally{release();}
});
test('export response is discarded on tab change and replacement export can complete',async({page})=>{
 await fixture(page);let release=()=>{},started=0,downloads=0;const gate=new Promise<void>(r=>release=r);page.on('download',()=>downloads++);
 await page.route('**/reports/export?**',async route=>{started++;await gate;await route.fulfill({status:404,json:{}}).catch(()=>{});});
 try{await open(page);await expect(page.getByLabel('统计摘要')).toBeVisible();await page.getByRole('button',{name:'导出CSV',exact:true}).click();await expect.poll(()=>started).toBe(1);await expect(page.getByRole('button',{name:'正在导出…',exact:true})).toBeDisabled();await page.getByRole('tab',{name:'费用',exact:true}).click();await expect(page.getByLabel('统计摘要')).toBeVisible();release();await page.waitForTimeout(100);expect(downloads).toBe(0);await expect(page.getByRole('alert')).toHaveCount(0);await expect(page.getByRole('button',{name:'导出CSV',exact:true})).toBeEnabled();}finally{release();}
});
test('invalid attachment cannot download JSON; real blob URLs are released',async({page})=>{
 await fixture(page);let downloads=0;page.on('download',()=>downloads++);
 await page.addInitScript(()=>{const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);Object.assign(window,{reportURLs:[],reportRevoked:[]});URL.createObjectURL=blob=>{const url=create(blob);(window as unknown as {reportURLs:string[]}).reportURLs.push(url);return url;};URL.revokeObjectURL=url=>{(window as unknown as {reportRevoked:string[]}).reportRevoked.push(url);revoke(url);};});
 await page.route('**/reports/export?**',route=>route.fulfill({json:{error:'not csv'}}));await open(page);await expect(page.getByLabel('统计摘要')).toBeVisible();await page.getByRole('button',{name:'导出CSV',exact:true}).click();await expect(page.getByRole('alert')).toContainText('CSV');expect(downloads).toBe(0);
 await page.unroute('**/reports/export?**');const download=page.waitForEvent('download');await page.getByRole('button',{name:'导出CSV',exact:true}).click();await download;
 await expect.poll(()=>page.evaluate(()=>{const w=window as unknown as {reportURLs:string[];reportRevoked:string[]};return w.reportURLs.length===1&&w.reportURLs[0]===w.reportRevoked[0];})).toBe(true);
});
test('workspace switch drops draft and applied dates',async({page})=>{
 await fixture(page);await open(page);await page.getByLabel('开始日期').fill('2026-10-01');await page.getByLabel('结束日期').fill('2026-10-31');await page.getByRole('button',{name:'应用范围',exact:true}).click();await expect(page.getByLabel('已应用日期')).toContainText('2026-10-01');
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('fixture-context',{detail:{workspace:{id:'other'}}})));await expect(page.getByLabel('已应用日期')).not.toContainText('2026-10-01');await expect(page.getByLabel('开始日期')).not.toHaveValue('2026-10-01');
});
