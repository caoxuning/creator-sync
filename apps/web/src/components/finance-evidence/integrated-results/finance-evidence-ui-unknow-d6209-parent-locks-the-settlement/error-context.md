# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: finance-evidence-ui.spec.ts >> unknown upload can replay original after parent locks the settlement
- Location: tests\e2e\finance-evidence-ui.spec.ts:18:5

# Error details

```
Error: expect(locator).toBeEnabled() failed

Locator: getByRole('button', { name: '重试原上传', exact: true })
Expected: enabled
Timeout: 10000ms
Error: element(s) not found

Call log:
  - Expect "toBeEnabled" getByRole('button', { name: '重试原上传', exact: true }) with timeout 10000ms
  - waiting for getByRole('button', { name: '重试原上传', exact: true })

```

```yaml
- main:
  - region "收付凭据图片":
    - button "凭据图片" [expanded]:
      - img
      - text: 凭据图片
    - text: 1 / 10 份
    - button "刷新凭据图片":
      - img
    - alert: 服务或图片存储暂时不可用，请稍后重试。 结果未知，只能重试完全相同的原请求。
    - list:
      - listitem:
        - strong: 真实凭据.png
        - img "真实凭据.png"
        - button "下载 真实凭据.png":
          - img
          - text: 下载 真实凭据.png
        - paragraph: 原备注
```

# Test source

```ts
  1  | import {test,expect,type Page} from '@playwright/test';
  2  | import path from 'node:path';
  3  | import {pathToFileURL} from 'node:url';
  4  | let harness:{origin:string;close:()=>Promise<void>};
  5  | const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB1sAAAAASUVORK5CYII=','base64');
  6  | const receipt={id:'r',filename:'真实凭据.png',mime_type:'image/png',size:png.length,width:1,height:1,sha256:'a'.repeat(64),notes:'原备注',created_at:'2026-11-03T00:00:00Z',content_url:'/api/v1/workspaces/w/finance/entries/e/settlements/s/receipts/r/content'};
  7  | const candidate=(over={})=>({source_kind:'bilateral',source_id:'c',source_version:2,title:'已生效商业减额',delta_amount_minor:-120,amount_minor:120,kind:'payable',entry_id:null,entry_voided:false,...over});
  8  | test.beforeAll(async()=>{const {startEvidenceHarness}=await (new Function('u','return import(u)'))(pathToFileURL(path.resolve('apps/web/tests/finance-evidence.test.mjs')).href);harness=await startEvidenceHarness()});test.afterAll(async()=>{await harness?.close()});
  9  | async function fixture(page:Page){
  10 |  const writes:{body:string;headers:Record<string,string>}[]=[],reads:string[]=[];let status=201;
  11 |  await page.route('**/api/v1/**',async r=>{const u=new URL(r.request().url());if(r.request().method()==='POST'){writes.push({body:r.request().postDataBuffer()?.toString('base64')??'',headers:r.request().headers()});return r.fulfill({status,json:status===201?{receipt,entry_version:3}:{error:{code:'finance_version_conflict'}}});}reads.push(u.pathname+u.search);if(u.pathname.endsWith('/content'))return r.fulfill({contentType:'image/png',body:png});if(u.pathname.endsWith('/change-candidates'))return r.fulfill({json:{items:[candidate(),candidate({source_id:'old',title:'历史减额',entry_id:'old-entry',entry_voided:true})],total:2}});return r.fulfill({json:{items:[receipt]}});});
  12 |  return {writes,reads,status:(s:number)=>status=s};
  13 | }
  14 | async function openReceipt(page:Page){await page.goto(harness.origin);await page.getByRole('button',{name:'凭据图片',exact:true}).click();await expect(page.getByText('真实凭据.png',{exact:true})).toBeVisible();}
  15 | async function draft(page:Page){await page.getByLabel('凭据文件',{exact:true}).setInputFiles({name:'draft.png',mimeType:'image/png',buffer:png});await page.getByLabel('凭据备注',{exact:true}).fill('原始备注');await page.getByRole('button',{name:'核对上传',exact:true}).click();}
  16 | const confirm=(page:Page)=>page.getByRole('alertdialog');
  17 | async function changeDraft(page:Page){await page.getByRole('button',{name:'选择 已生效商业减额',exact:true}).click();await page.getByLabel('往来方',{exact:true}).fill('供应商');await page.getByLabel('截止日期',{exact:true}).fill('2026-11-03');await page.getByRole('button',{name:'核对记账',exact:true}).click();}
> 18 | test('unknown upload can replay original after parent locks the settlement',async({page})=>{const f=await fixture(page);await openReceipt(page);await draft(page);f.status(503);await confirm(page).getByRole('button',{name:'确认上传凭据',exact:true}).click();await expect(confirm(page).getByRole('alert')).toContainText('原请求');await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await page.evaluate(()=>window.dispatchEvent(new CustomEvent('fixture-context',{detail:{version:4,locked:true}})));await expect(page.getByRole('button',{name:'重试原上传',exact:true})).toBeEnabled();});
     |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           ^ Error: expect(locator).toBeEnabled() failed
  19 | test('commercial 409 cannot acknowledge cached candidates before a fresh read',async({page})=>{await fixture(page);await page.goto(harness.origin+'/?change');await changeDraft(page);await page.route('**/change-entries',r=>r.fulfill({status:409,json:{error:{code:'finance_source_conflict'}}}));await confirm(page).getByRole('button',{name:'确认变更记账',exact:true}).click();await expect(confirm(page).getByRole('button',{name:'确认变更记账',exact:true})).toBeDisabled();await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByRole('button',{name:'核对后继续记账',exact:true})).toBeDisabled();});
  20 | test('receipt parent version change blocks an already open old confirmation',async({page})=>{await fixture(page);await openReceipt(page);await draft(page);await page.evaluate(()=>window.dispatchEvent(new CustomEvent('fixture-context',{detail:{version:4}})));await expect(confirm(page).getByRole('button',{name:'确认上传凭据',exact:true})).toBeDisabled();});
  21 | for(const mode of ['list','image','upload'])test(`late ${mode} 401 never expires a replacement scope`,async({page})=>{await fixture(page);let release=()=>{},held=false;const gate=new Promise<void>(r=>release=r);try{if(mode==='upload'){await openReceipt(page);await draft(page);}await page.route(mode==='image'?'**/content':'**/receipts',async r=>{if(mode==='upload'&&r.request().method()!=='POST')return r.fallback();held=true;await gate;await r.fulfill({status:401,json:{error:{code:'unauthenticated'}}}).catch(()=>{});});if(mode!=='upload'){await page.goto(harness.origin);await page.getByRole('button',{name:'凭据图片',exact:true}).click();}else await confirm(page).getByRole('button',{name:'确认上传凭据',exact:true}).click();await expect.poll(()=>held).toBe(true);await page.evaluate(()=>window.dispatchEvent(new CustomEvent('fixture-context',{detail:{}})));release();await page.waitForTimeout(80);expect(await page.evaluate(()=>(window as any).expired)).toBe(0);await expect(confirm(page)).toHaveCount(0);}finally{release();}});
  22 | for(const status of [403,404])test(`private receipt ${status} clears images and draft, revokes blob URL`,async({page})=>{await fixture(page);await openReceipt(page);await expect(page.getByRole('img',{name:'真实凭据.png'})).toBeVisible();await page.getByLabel('凭据备注',{exact:true}).fill('私有草稿');const old=await page.getByRole('img',{name:'真实凭据.png'}).getAttribute('src');await page.route('**/receipts',r=>r.fulfill({status,json:{error:{code:'finance_not_found'}}}));await page.getByRole('button',{name:'刷新凭据图片',exact:true}).click();await expect(page.getByRole('alert')).toContainText('已清空');await expect(page.getByRole('img',{name:'真实凭据.png'})).toHaveCount(0);await expect(page.getByLabel('凭据备注',{exact:true})).toHaveCount(0);expect(await page.evaluate(async u=>{try{await fetch(u!);return false}catch{return true}},old)).toBe(true);});
  23 | test('commercial unknown retry freezes UUID and excludes client amount/direction',async({page})=>{await fixture(page);const bodies:any[]=[];await page.route('**/change-entries',r=>{bodies.push(r.request().postDataJSON());return r.fulfill({status:503,json:{error:{code:'finance_storage_unavailable'}}});});await page.goto(harness.origin+'/?change');await changeDraft(page);await confirm(page).getByRole('button',{name:'确认变更记账',exact:true}).click();await expect(confirm(page).getByRole('alert')).toContainText('原请求');await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('往来方',{exact:true})).toBeDisabled();await page.getByRole('button',{name:'重试原记账请求',exact:true}).click();await confirm(page).getByRole('button',{name:'确认变更记账',exact:true}).click();await expect.poll(()=>bodies.length).toBe(2);expect(bodies[1]).toEqual(bodies[0]);expect(Object.keys(bodies[0]).sort()).toEqual(['category','counterparty','due_date','notes','request_id','source_id','source_kind','source_version']);});
  24 | test('commercial paging uses exact 24 offset and blocks paging a dirty source',async({page})=>{await fixture(page);const calls:string[]=[];await page.route('**/change-candidates?**',r=>{const u=new URL(r.request().url()),offset=Number(u.searchParams.get('offset'));calls.push(u.search);return r.fulfill({json:{items:Array.from({length:25},(_,i)=>candidate({source_id:`c${i}`,title:`变更${i}`})).slice(offset,offset+24),total:25}});});await page.goto(harness.origin+'/?change');await page.getByRole('button',{name:'下一页变更',exact:true}).click();await expect(page.getByRole('button',{name:'选择 变更24',exact:true})).toBeVisible();expect(calls).toEqual(['?limit=24&offset=0','?limit=24&offset=24']);await page.getByRole('button',{name:'选择 变更24',exact:true}).click();await expect(page.getByRole('button',{name:'上一页变更',exact:true})).toBeDisabled();});
  25 | test('receipt is lazy, locked history decodes real blob and downloads without upload',async({page})=>{const f=await fixture(page);await page.goto(harness.origin+'/?locked');await expect(page.getByRole('button',{name:'凭据图片',exact:true})).toBeVisible();expect(f.reads).toHaveLength(0);await page.getByRole('button',{name:'凭据图片',exact:true}).click();await expect(page.getByRole('img',{name:'真实凭据.png'})).toBeVisible();expect(await page.getByRole('img',{name:'真实凭据.png'}).evaluate((img:HTMLImageElement)=>img.naturalWidth)).toBe(1);await expect(page.getByLabel('凭据文件',{exact:true})).toHaveCount(0);const downloaded=page.waitForEvent('download');await page.getByRole('button',{name:'下载 真实凭据.png',exact:true}).click();expect((await downloaded).suggestedFilename()).toBe('真实凭据.png');expect(f.writes).toHaveLength(0);});
  26 | test('cancel upload is zero writes; successful final confirmation notifies parent',async({page})=>{const f=await fixture(page);await openReceipt(page);await draft(page);await confirm(page).getByRole('button',{name:'取消',exact:true}).click();expect(f.writes).toHaveLength(0);await page.getByRole('button',{name:'核对上传',exact:true}).click();await confirm(page).getByRole('button',{name:'确认上传凭据',exact:true}).click();await expect(confirm(page)).toHaveCount(0);expect(f.writes).toHaveLength(1);expect(await page.evaluate(()=>(window as any).changed)).toBe(1);expect(f.writes[0].headers['content-type']).toContain('multipart/form-data');});
  27 | test('unknown upload freezes File UUID notes version and retries identical multipart fields',async({page})=>{const f=await fixture(page);await openReceipt(page);await draft(page);f.status(503);await confirm(page).getByRole('button',{name:'确认上传凭据',exact:true}).click();await expect(confirm(page).getByRole('alert')).toContainText('原请求');await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('凭据备注',{exact:true})).toBeDisabled();await expect(page.getByLabel('凭据文件',{exact:true})).toBeDisabled();f.status(201);await page.getByRole('button',{name:'重试原上传',exact:true}).click();await confirm(page).getByRole('button',{name:'确认上传凭据',exact:true}).click();await expect(confirm(page)).toHaveCount(0);const bodies=f.writes.map(w=>Buffer.from(w.body,'base64').toString().replace(/----WebKitFormBoundary[^\r\n-]+/g,'BOUNDARY'));expect(bodies[1]).toBe(bodies[0]);});
  28 | test('409 preserves draft, disables old confirmation until new parent version and explicit review',async({page})=>{const f=await fixture(page);await openReceipt(page);await draft(page);f.status(409);await confirm(page).getByRole('button',{name:'确认上传凭据',exact:true}).click();await expect(confirm(page).getByRole('button',{name:'确认上传凭据',exact:true})).toBeDisabled();await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('凭据备注',{exact:true})).toHaveValue('原始备注');await expect(page.getByRole('button',{name:'核对后继续上传',exact:true})).toBeDisabled();await page.evaluate(()=>window.dispatchEvent(new CustomEvent('fixture-context',{detail:{version:4}})));await page.getByRole('button',{name:'核对后继续上传',exact:true}).click();await page.getByRole('button',{name:'核对上传',exact:true}).click();f.status(201);await page.route('**/receipts',r=>r.request().method()==='POST'?r.fulfill({json:{receipt,entry_version:5}}):r.fallback());await confirm(page).getByRole('button',{name:'确认上传凭据',exact:true}).click();await expect(confirm(page)).toHaveCount(0);});
  29 | test('commercial list uses server direction, blocks reimport including voided, cancels zero writes',async({page})=>{const f=await fixture(page);await page.goto(harness.origin+'/?change');await expect(page.getByLabel('商业变更候选')).toBeVisible();await expect(page.getByText('应付 CNY 1.20',{exact:true})).toHaveCount(2);await expect(page.getByText('原事项：old-entry（已作废）',{exact:true})).toBeVisible();await page.getByRole('button',{name:'选择 已生效商业减额',exact:true}).click();await page.getByLabel('往来方',{exact:true}).fill('供应商');await page.getByLabel('截止日期',{exact:true}).fill('2026-11-03');await page.getByRole('button',{name:'核对记账',exact:true}).click();await expect(confirm(page)).toContainText('不代表已退款');await confirm(page).getByRole('button',{name:'取消',exact:true}).click();expect(f.writes).toHaveLength(0);});
  30 | for(const width of [390,1024,1440,1920])test(`four-width ${width} real receipt and confirmation overflow zero`,async({page})=>{await page.setViewportSize({width,height:900});await fixture(page);await openReceipt(page);await expect(page.getByRole('img',{name:'真实凭据.png'})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:path.resolve(`apps/web/src/components/finance-evidence/evidence/receipt-${width}.png`),fullPage:true});await draft(page);expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:path.resolve(`apps/web/src/components/finance-evidence/evidence/confirm-${width}.png`),fullPage:true});});
  31 | 
```