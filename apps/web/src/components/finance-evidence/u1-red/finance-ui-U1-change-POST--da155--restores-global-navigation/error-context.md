# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: finance-ui.spec.ts >> U1 change POST 403 clears whole finance scope and restores global navigation
- Location: tests\e2e\finance-ui.spec.ts:33:7

# Error details

```
Error: expect(locator).toHaveCount(expected) failed

Locator:  getByLabel('项目金额汇总', { exact: true })
Expected: 0
Received: 1
Timeout:  10000ms

Call log:
  - Expect "toHaveCount" getByLabel('项目金额汇总', { exact: true }) with timeout 10000ms
  - waiting for getByLabel('项目金额汇总', { exact: true })
    23 × locator resolved to 1 element
       - unexpected value "1"

```

# Test source

```ts
  1   | // React + mock HTTP only. Not PostgreSQL or integrated-route acceptance.
  2   | import {test,expect,type Page} from '@playwright/test';
  3   | import {pathToFileURL} from 'node:url';
  4   | import path from 'node:path';
  5   | let harness:{origin:string;close:()=>Promise<void>};
  6   | const errors=new WeakMap<Page,string[]>();
  7   | test.beforeEach(async({page})=>{const list:string[]=[];errors.set(page,list);page.on('pageerror',e=>list.push(e.message));});
  8   | test.afterEach(async({page})=>{expect(errors.get(page)).toEqual([]);});
  9   | test.beforeAll(async()=>{const m=await new Function('u','return import(u)')(pathToFileURL(path.resolve('apps/web/tests/finance.test.mjs')).href);harness=await m.startFinanceHarness();});
  10  | test.afterAll(async()=>{await harness?.close();});
  11  | const pid='11111111-1111-4111-8111-111111111111';
  12  | 
  13  | async function evidenceDraft(page:Page,panel:'receipt'|'change'){
  14  |   if(panel==='receipt'){
  15  |     await page.getByRole('button',{name:'展开 摄影制作费',exact:true}).click();
  16  |     await page.getByRole('button',{name:'凭据图片',exact:true}).click();
  17  |     await page.getByLabel('凭据文件',{exact:true}).setInputFiles({name:'private.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB1sAAAAASUVORK5CYII=','base64')});
  18  |     await page.getByLabel('凭据备注',{exact:true}).fill('私有上传草稿');
  19  |     await page.getByRole('button',{name:'核对上传',exact:true}).click();
  20  |   }else{
  21  |     await page.getByRole('tab',{name:'商业变更',exact:true}).click();
  22  |     await page.getByRole('button',{name:'选择 私有商业差额',exact:true}).click();
  23  |     await page.getByLabel('往来方',{exact:true}).fill('私有往来方');
  24  |     await page.getByLabel('截止日期',{exact:true}).fill('2026-11-03');
  25  |     await page.getByRole('button',{name:'核对记账',exact:true}).click();
  26  |   }
  27  | }
  28  | async function evidenceReads(page:Page){
  29  |   const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB1sAAAAASUVORK5CYII=','base64');
  30  |   await page.route('**/receipts',r=>r.request().method()==='GET'?r.fulfill({json:{items:[{id:'r',filename:'private-receipt.png',mime_type:'image/png',size:png.length,width:1,height:1,sha256:'a'.repeat(64),notes:'私有历史备注',created_at:'2026-11-03T00:00:00Z',content_url:'/api/v1/workspaces/fixture/finance/entries/entry/settlements/s1/receipts/r/content'}]}}):r.fallback());
  31  |   await page.route('**/receipts/r/content',r=>r.fulfill({contentType:'image/png',body:png}));
  32  |   await page.route('**/change-candidates?**',r=>r.fulfill({json:{items:[{source_kind:'bilateral',source_id:'c',source_version:2,title:'私有商业差额',delta_amount_minor:120,amount_minor:120,kind:'payable',entry_id:null,entry_voided:false}],total:1}}));
  33  | }
  34  | for(const panel of ['receipt','change'] as const)for(const status of [403,404]){
  35  |   test(`U1 ${panel} POST ${status} clears whole finance scope and restores global navigation`,async({page})=>{
  36  |     await fixture(page);await evidenceReads(page);const posts:string[]=[];
  37  |     await page.route(panel==='receipt'?'**/receipts':'**/change-entries',r=>{if(r.request().method()!=='POST')return r.fallback();posts.push(r.request().url());return r.fulfill({status,json:{error:{code:status===403?'forbidden':'finance_not_found'}}});});
  38  |     await open(page);await expect(page.getByLabel('项目金额汇总',{exact:true})).toBeVisible();
> 39  |     await evidenceDraft(page,panel);
      |                                                          ^ Error: expect(locator).toHaveCount(expected) failed
  40  |     const blob=panel==='receipt'?await page.getByRole('img',{name:'private-receipt.png',includeHidden:true}).getAttribute('src'):null;
  41  |     await confirm(page).getByRole('button',{name:panel==='receipt'?'确认上传凭据':'确认变更记账',exact:true}).click();
  42  |     await expect(confirm(page)).toHaveCount(0);
  43  |     await expect(page.getByLabel('项目金额汇总',{exact:true})).toHaveCount(0);
  44  |     await expect(page.getByText('摄影制作费',{exact:true})).toHaveCount(0);
  45  |     await expect(page.getByRole('img')).toHaveCount(0);
  46  |     await expect(page.getByLabel('凭据备注',{exact:true})).toHaveCount(0);
  47  |     await expect(page.getByLabel('变更记账草稿',{exact:true})).toHaveCount(0);
  48  |     await expect(page.getByRole('alert')).toContainText('清空');
  49  |     if(blob)expect(await page.evaluate(async u=>{try{await fetch(u);return false;}catch{return true;}},blob)).toBe(true);
  50  |     expect(await page.evaluate(()=>{let proceeded=0;const event=new CustomEvent('bcp:before-navigation',{cancelable:true,detail:{href:'/login',proceed:()=>proceeded++}});if(window.dispatchEvent(event))event.detail.proceed();return proceeded;})).toBe(1);
  51  |     await expect(confirm(page)).toHaveCount(0);expect(posts).toHaveLength(1);
  52  |   });
  53  |   test(`U1 late ${panel} POST ${status} cannot clear replacement scope or release its pending guard`,async({page})=>{
  54  |     await fixture(page);await evidenceReads(page);let releaseOld=()=>{},releaseNew=()=>{},posts=0;
  55  |     const oldGate=new Promise<void>(r=>releaseOld=r),newGate=new Promise<void>(r=>releaseNew=r);
  56  |     await page.route(panel==='receipt'?'**/receipts':'**/change-entries',async r=>{if(r.request().method()!=='POST')return r.fallback();const n=++posts;await(n===1?oldGate:newGate);await r.fulfill({status:n===1?status:503,json:{error:{code:n===1?'forbidden':'database_unavailable'}}}).catch(()=>{});});
  57  |     try{
  58  |       await open(page);await evidenceDraft(page,panel);await confirm(page).getByRole('button',{name:panel==='receipt'?'确认上传凭据':'确认变更记账',exact:true}).click();await expect.poll(()=>posts).toBe(1);
  59  |       await page.evaluate(()=>window.dispatchEvent(new CustomEvent('fixture-context',{detail:{user:'replacement-user'}})));
  60  |       await expect(page.getByLabel('项目金额汇总',{exact:true})).toBeVisible();await evidenceDraft(page,panel);
  61  |       await confirm(page).getByRole('button',{name:panel==='receipt'?'确认上传凭据':'确认变更记账',exact:true}).click();await expect.poll(()=>posts).toBe(2);
  62  |       releaseOld();await page.waitForTimeout(80);
  63  |       await expect(page.getByLabel('项目金额汇总',{exact:true})).toBeVisible();
  64  |       await expect(page.getByRole('tab',{name:'预算',exact:true,includeHidden:true})).toBeDisabled();
  65  |       await expect(confirm(page)).toHaveCount(1);await expect(confirm(page).getByRole('button',{name:'取消',exact:true})).toBeDisabled();
  66  |       releaseNew();await expect(confirm(page).getByRole('alert')).toContainText('原请求');expect(posts).toBe(2);
  67  |     }finally{releaseOld();releaseNew();}
  68  |   });
  69  | }
  70  | test('evidence pending blocks local navigation; unknown preserves draft behind one leave confirmation',async({page})=>{
  71  |  const f=await fixture(page);await page.route('**/receipts',r=>r.fulfill({json:{items:[]}}));await open(page);await page.getByRole('button',{name:'展开 摄影制作费',exact:true}).click();await page.getByRole('button',{name:'凭据图片',exact:true}).click();await page.getByLabel('凭据文件',{exact:true}).setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB1sAAAAASUVORK5CYII=','base64')});await page.getByRole('button',{name:'核对上传',exact:true}).click();let release=()=>{},held=false;const gate=new Promise<void>(r=>release=r);await page.route('**/receipts',async r=>{if(r.request().method()!=='POST')return r.fallback();held=true;await gate;await r.fulfill({status:503,json:{error:{code:'finance_storage_unavailable'}}});});try{await page.getByRole('alertdialog').getByRole('button',{name:'确认上传凭据',exact:true}).click();await expect.poll(()=>held).toBe(true);await expect(page.getByLabel('项目',{exact:true})).toBeDisabled();await expect(page.getByRole('tab',{name:'商业变更',exact:true,includeHidden:true})).toBeDisabled();await expect(page.getByRole('button',{name:'收起 摄影制作费',exact:true,includeHidden:true})).toBeDisabled();expect(await page.evaluate(()=>{let proceeded=0;for(const href of ['/login','/app/other']){const event=new CustomEvent('bcp:before-navigation',{cancelable:true,detail:{href,proceed:()=>proceeded++}});if(window.dispatchEvent(event))event.detail.proceed();}return proceeded;})).toBe(0);await expect(page.getByRole('alertdialog')).toHaveCount(1);await expect(page.getByRole('button',{name:'确认放弃',exact:true})).toHaveCount(0);release();await expect(page.getByRole('alertdialog').getByRole('alert')).toContainText('原请求');await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();await page.getByRole('tab',{name:'商业变更',exact:true}).click();await expect(page.getByRole('alertdialog')).toHaveCount(1);await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByRole('button',{name:'重试原上传',exact:true})).toBeVisible();expect(f.writes).toHaveLength(0);}finally{release();}
  72  | });
  73  | test('evidence local tab collapse and project guards retain draft and budget with one confirmation',async({page})=>{
  74  |  const f=await fixture(page);await page.route('**/finance/projects?**',r=>r.fulfill({json:{items:[{id:pid,title:'原项目',status:'active'},{id:'other',title:'另一项目',status:'active'}],total:2}}));
  75  |  await page.route('**/receipts',r=>r.fulfill({json:{items:[]}}));await page.route('**/change-candidates?**',r=>r.fulfill({json:{items:[],total:0}}));
  76  |  await open(page);await page.getByRole('tab',{name:'预算',exact:true}).click();await page.getByLabel('制作（元）').fill('123.45');await page.getByRole('tab',{name:'收支',exact:true}).click();await page.getByRole('button',{name:'展开 摄影制作费',exact:true}).click();await page.getByRole('button',{name:'凭据图片',exact:true}).click();await page.getByLabel('凭据备注',{exact:true}).fill('保留草稿');
  77  |  for(const action of [()=>page.getByRole('tab',{name:'商业变更',exact:true}).click(),()=>page.getByRole('button',{name:'收起 摄影制作费',exact:true}).click(),()=>page.getByLabel('项目',{exact:true}).selectOption('other')]){await action();await expect(page.getByRole('alertdialog')).toHaveCount(1);await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('凭据备注',{exact:true})).toHaveValue('保留草稿');}
  78  |  await page.getByRole('tab',{name:'预算',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认放弃',exact:true}).click();await expect(page.getByLabel('制作（元）')).toHaveValue('123.45');expect(f.writes).toHaveLength(0);
  79  | });
  80  | const entry=(extra:any={})=>({id:'entry',version:2,kind:'payable',category:'production',title:'摄影制作费',amount_minor:100000,due_date:'2026-11-20',counterparty:'摄影工作室',notes:'分两次登记',voided:false,void_reason:null,created_at:'2026-11-03T00:00:00Z',settled_minor:20000,remaining_minor:80000,settlements:[{id:'s1',amount_minor:20000,paid_on:'2026-11-03',reference:'凭据001',notes:'首笔',voided:false,void_reason:null,created_at:'2026-11-03T00:00:00Z'}],...extra});
  81  | const ledger=(extra:any={})=>({project:{id:pid,title:'秋季内容制作',status:'archived'},budget:{version:1,categories:{outsourcing:500000,production:200000,licensing:10000,other:0},notes:'本方内部预算'},entries:[entry()],summary:{budget_minor:710000,receivable_minor:0,payable_minor:100000,received_minor:0,paid_minor:20000,remaining_receivable_minor:0,remaining_payable_minor:80000},...extra});
  82  | async function fixture(page:Page){let status=200,unknown=false,fail=false,current=ledger();const calls:any[]=[];
  83  |   await page.route('**/api/v1/**',async r=>{const req=r.request(),u=new URL(req.url()),method=req.method(),body=method==='GET'?null:req.postDataJSON();calls.push({path:u.pathname,method,body,query:u.searchParams});
  84  |     if(method!=='GET'){if(unknown){unknown=false;return r.abort('failed');}if(status!==200)return r.fulfill({status,json:{error:{code:'finance_version_conflict'}}});return r.fulfill({json:current});}
  85  |     if(fail)return r.fulfill({status:503,json:{error:{code:'database_unavailable'}}});
  86  |     if(u.pathname.endsWith('/export'))return r.fulfill({body:'\uFEFF事项,金额分\r\n摄影,100000',headers:{'Content-Type':'text/csv'}});
  87  |     if(u.pathname.endsWith('/projects'))return r.fulfill({json:{items:[current.project],total:1}});
  88  |     return r.fulfill({json:current});
  89  |   });return {calls,get writes(){return calls.filter(x=>x.method!=='GET');},status:(v:number)=>status=v,unknown:()=>unknown=true,fail:(v:boolean)=>fail=v,current:(v:any)=>current=v};
  90  | }
  91  | async function open(page:Page,q=''){await page.goto(`${harness.origin}/?${q}`);await expect(page.getByRole('heading',{name:'财务台账',exact:true})).toBeVisible();}
  92  | const dialog=(p:Page)=>p.getByRole('dialog');const confirm=(p:Page)=>p.getByRole('alertdialog');
  93  | async function draft(p:Page){await p.getByRole('button',{name:'新建事项',exact:true}).click();await dialog(p).getByLabel('事项名称').fill('新增外包费');await dialog(p).getByLabel('金额（元）',{exact:true}).fill('123.45');await dialog(p).getByLabel('截止日期').fill('2026-11-20');await dialog(p).getByLabel('往来方').fill('甲工作室');}
  94  | test('cancel sends zero writes; frozen final payload and repeated click sends once',async({page})=>{const f=await fixture(page);await open(page);await draft(page);await dialog(page).getByRole('button',{name:'核对',exact:true}).click();expect(f.writes).toHaveLength(0);await confirm(page).getByRole('button',{name:'取消',exact:true}).click();expect(f.writes).toHaveLength(0);await dialog(page).getByRole('button',{name:'核对',exact:true}).click();await confirm(page).getByRole('button',{name:'确认登记',exact:true}).evaluate((b:HTMLButtonElement)=>{b.click();b.click();});await expect(dialog(page)).toHaveCount(0);expect(f.writes).toHaveLength(1);expect(f.writes[0].body).toEqual({request_id:expect.stringMatching(/^[a-f0-9-]{36}$/),kind:'payable',category:'outsourcing',title:'新增外包费',amount_minor:12345,due_date:'2026-11-20',counterparty:'甲工作室',notes:''});});
  95  | test('unknown create keeps the entire original request and freezes draft until exact replay',async({page})=>{const f=await fixture(page);await open(page);await draft(page);await dialog(page).getByRole('button',{name:'核对',exact:true}).click();f.unknown();await confirm(page).getByRole('button',{name:'确认登记',exact:true}).click();await expect(confirm(page).getByRole('alert')).toContainText('原请求');await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await expect(dialog(page).getByLabel('事项名称')).toBeDisabled();await dialog(page).getByRole('button',{name:'重试原请求',exact:true}).click();await confirm(page).getByRole('button',{name:'确认登记',exact:true}).click();await expect(dialog(page)).toHaveCount(0);expect(f.writes).toHaveLength(2);expect(f.writes[1]).toMatchObject({path:f.writes[0].path,body:f.writes[0].body});});
  96  | test('409 blocks old confirmation; failed reread cannot acknowledge; explicit current-version reconciliation retains draft',async({page})=>{const f=await fixture(page);await open(page);await page.getByRole('tab',{name:'预算',exact:true}).click();await page.getByLabel('制作（元）').fill('999.99');await page.getByRole('button',{name:'核对预算',exact:true}).click();f.status(409);f.fail(true);await confirm(page).getByRole('button',{name:'确认登记',exact:true}).click();await expect(confirm(page).getByRole('button',{name:'确认登记',exact:true})).toBeDisabled();await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByRole('button',{name:'核对后继续编辑',exact:true})).toBeDisabled();f.fail(false);f.current(ledger({budget:{version:2,categories:{outsourcing:0,production:12300,licensing:0,other:0},notes:'服务器新预算'}}));await page.getByRole('button',{name:'重新读取当前项目',exact:true}).click();await expect(page.getByText('服务器新预算',{exact:true})).toBeVisible();await page.getByRole('button',{name:'核对后继续编辑',exact:true}).click();await expect(page.getByLabel('制作（元）')).toHaveValue('999.99');f.status(200);await page.getByRole('button',{name:'核对预算',exact:true}).click();await confirm(page).getByRole('button',{name:'确认登记',exact:true}).click();await expect(confirm(page)).toHaveCount(0);expect(f.writes[1].body).toMatchObject({version:2,categories:{production:99999}});});
  97  | for(const role of ['member','viewer','platform_admin'])test(`${role} never reads private ledger`,async({page})=>{const f=await fixture(page);await open(page,`role=${role}`);await expect(page.getByRole('alert')).toContainText('管理者');expect(f.calls).toHaveLength(0);});
  98  | test('403 clears cost data and drafts',async({page})=>{await fixture(page);await open(page);await draft(page);await page.route('**/finance/projects/*',r=>r.fulfill({status:403,json:{error:{code:'forbidden'}}}));await page.evaluate(()=>window.dispatchEvent(new Event('bcp:finance-refresh')));await expect(page.getByRole('alert')).toContainText('权限');await expect(dialog(page)).toHaveCount(0);await expect(page.getByText('摄影制作费',{exact:true})).toHaveCount(0);});
  99  | test('partial settlement, void history and authenticated CSV are accessible on archived projects',async({page})=>{const f=await fixture(page);await open(page);await page.getByRole('button',{name:'展开 摄影制作费',exact:true}).click();await expect(page.getByText('凭据001',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'作废事项',exact:true})).toBeDisabled();await page.getByRole('button',{name:'登记付款',exact:true}).click();await dialog(page).getByLabel('金额（元）',{exact:true}).fill('100.00');await dialog(page).getByLabel('收付日期').fill('2026-11-03');await dialog(page).getByRole('button',{name:'核对',exact:true}).click();await expect(confirm(page)).toContainText('100.00');await confirm(page).getByRole('button',{name:'确认登记',exact:true}).click();await expect(dialog(page)).toHaveCount(0);expect(f.writes[0].body).toMatchObject({entry_version:2,amount_minor:10000,paid_on:'2026-11-03'});expect(f.writes[0].body).not.toHaveProperty('kind');const download=page.waitForEvent('download');await page.getByRole('button',{name:'导出 CSV',exact:true}).click();expect((await download).suggestedFilename()).toBe('finance-ledger.csv');});
  100 | test('dirty navigation cancel preserves draft and executes no navigation',async({page})=>{const f=await fixture(page);await open(page);await draft(page);await page.evaluate(()=>{(window as any).proceeded=0;window.dispatchEvent(new CustomEvent('bcp:before-navigation',{cancelable:true,detail:{href:'/next',proceed:()=>{(window as any).proceeded++;}}}));});await expect(confirm(page)).toContainText('离开财务台账');await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await expect(dialog(page).getByLabel('事项名称')).toHaveValue('新增外包费');expect(await page.evaluate(()=>(window as any).proceeded)).toBe(0);expect(f.writes).toHaveLength(0);});
  101 | for(const width of [1920,1440,1024,390])test(`finance actual tree at ${width} has zero overflow`,async({page})=>{await page.setViewportSize({width,height:900});await fixture(page);await open(page);await page.getByRole('button',{name:'展开 摄影制作费',exact:true}).click();async function capture(name:string){expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:path.resolve(`apps/web/src/components/finance-evidence/evidence/legacy-${name}-${width}.png`),fullPage:true,animations:'disabled'});}await capture('ledger');await draft(page);await capture('editor');await dialog(page).getByRole('button',{name:'核对',exact:true}).click();await capture('confirmation');});
  102 | 
  103 | test('saving an entry does not silently discard a budget draft in the other tab',async({page})=>{await fixture(page);await open(page);await page.getByRole('tab',{name:'预算',exact:true}).click();await page.getByLabel('制作（元）').fill('456.78');await page.getByLabel('预算说明').fill('尚未提交的预算草稿');await page.getByRole('tab',{name:'收支',exact:true}).click();await draft(page);await dialog(page).getByRole('button',{name:'核对',exact:true}).click();await confirm(page).getByRole('button',{name:'确认登记',exact:true}).click();await expect(dialog(page)).toHaveCount(0);await page.getByRole('tab',{name:'预算',exact:true}).click();await expect(page.getByLabel('制作（元）')).toHaveValue('456.78');await expect(page.getByLabel('预算说明')).toHaveValue('尚未提交的预算草稿');});
  104 | 
  105 | test('initial project-list failure can be retried and is not an empty state',async({page})=>{const f=await fixture(page);f.fail(true);await open(page);await expect(page.getByRole('alert')).toBeVisible();await expect(page.getByText('暂无可记账项目',{exact:true})).toHaveCount(0);f.fail(false);await page.getByRole('button',{name:'刷新台账',exact:true}).click();await expect(page.getByRole('button',{name:'新建事项',exact:true})).toBeEnabled();});
  106 | 
  107 | for(const change of ['user','workspace','role'])for(const method of ['GET','POST'])test(`late ${method} 401 after ${change} switch never expires the new identity`,async({page})=>{
  108 |   await fixture(page);let release=()=>{};const gate=new Promise<void>(r=>release=r);let held=false;
  109 |   try{await open(page,`project_id=${pid}`);await page.evaluate(()=>{(window as any).expires=0;window.addEventListener('bcp:unauthenticated',()=>{(window as any).expires++;});});
  110 |     if(method==='POST'){await draft(page);await dialog(page).getByRole('button',{name:'核对',exact:true}).click();}
  111 |     await page.route('**/api/v1/**',async r=>{if(r.request().method()===method&&!held){held=true;await gate;await r.fulfill({status:401,json:{error:{code:'unauthenticated'}}}).catch(()=>{});return;}return r.fallback();});
  112 |     if(method==='GET')await page.evaluate(()=>window.dispatchEvent(new Event('bcp:finance-refresh')));else await confirm(page).getByRole('button',{name:'确认登记',exact:true}).click();
  113 |     await expect.poll(()=>held).toBe(true);
  114 |     await page.evaluate(change=>window.dispatchEvent(new CustomEvent('fixture-context',{detail:change==='user'?{user:'other'}:{workspace:change==='workspace'?{id:'other'}:{role:'viewer'}}})),change);
  115 |     if(change==='role')await expect(page.getByRole('alert')).toContainText('管理者');else await expect(page.getByRole('button',{name:'新建事项',exact:true})).toBeEnabled();
  116 |     release();await page.waitForTimeout(100);expect(await page.evaluate(()=>(window as any).expires)).toBe(0);await expect(dialog(page)).toHaveCount(0);
  117 |   }finally{release();}
  118 | });
  119 | 
  120 | test('unknown budget write requires current read and acknowledgement, never blind retry',async({page})=>{const f=await fixture(page);await open(page);await page.getByRole('tab',{name:'预算',exact:true}).click();await page.getByLabel('制作（元）').fill('0.01');await page.getByRole('button',{name:'核对预算',exact:true}).click();f.unknown();await confirm(page).getByRole('button',{name:'确认登记',exact:true}).click();await expect(confirm(page).getByRole('alert')).toContainText('不能盲重试');await expect(confirm(page).getByRole('button',{name:'确认登记',exact:true})).toBeDisabled();await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByRole('button',{name:'重试原请求',exact:true})).toHaveCount(0);await expect(page.getByLabel('制作（元）')).toHaveValue('0.01');await page.getByRole('button',{name:'核对后继续编辑',exact:true}).click();expect(f.writes).toHaveLength(1);});
  121 | 
  122 | test('void settlement and then entry use current entry versions and cancel writes nothing',async({page})=>{const f=await fixture(page);await open(page);await page.getByRole('button',{name:'展开 摄影制作费',exact:true}).click();await page.getByRole('button',{name:'作废收付',exact:true}).click();await dialog(page).getByLabel('作废原因').fill('凭据录错');await dialog(page).getByRole('button',{name:'核对',exact:true}).click();await confirm(page).getByRole('button',{name:'取消',exact:true}).click();expect(f.writes).toHaveLength(0);await dialog(page).getByRole('button',{name:'核对',exact:true}).click();const voided=entry({version:3,settled_minor:0,remaining_minor:100000,settlements:[{...entry().settlements[0],voided:true,void_reason:'凭据录错'}]});f.current(ledger({entries:[voided]}));await confirm(page).getByRole('button',{name:'确认登记',exact:true}).click();await expect(dialog(page)).toHaveCount(0);expect(f.writes[0]).toMatchObject({path:'/api/v1/workspaces/fixture/finance/entries/entry/settlements/s1/void',body:{entry_version:2,reason:'凭据录错'}});await page.getByRole('button',{name:'作废事项',exact:true}).click();await dialog(page).getByLabel('作废原因').fill('事项录错');await dialog(page).getByRole('button',{name:'核对',exact:true}).click();await confirm(page).getByRole('button',{name:'确认登记',exact:true}).click();await expect(dialog(page)).toHaveCount(0);expect(f.writes[1]).toMatchObject({path:'/api/v1/workspaces/fixture/finance/entries/entry/void',body:{entry_version:3,reason:'事项录错'}});});
  123 | 
  124 | test('unknown settlement preserves original entry version, date, reference and notes on replay',async({page})=>{const f=await fixture(page);await open(page);await page.getByRole('button',{name:'展开 摄影制作费',exact:true}).click();await page.getByRole('button',{name:'登记付款',exact:true}).click();await dialog(page).getByLabel('金额（元）',{exact:true}).fill('1.23');await dialog(page).getByLabel('收付日期').fill('2026-11-03');await dialog(page).getByLabel('凭据编号').fill('A-001');await dialog(page).getByLabel('说明',{exact:true}).fill('原收付说明');await dialog(page).getByRole('button',{name:'核对',exact:true}).click();f.unknown();await confirm(page).getByRole('button',{name:'确认登记',exact:true}).click();await expect(confirm(page).getByRole('alert')).toContainText('原请求');await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await expect(dialog(page).getByLabel('凭据编号')).toBeDisabled();await dialog(page).getByRole('button',{name:'重试原请求',exact:true}).click();await confirm(page).getByRole('button',{name:'确认登记',exact:true}).click();await expect(dialog(page)).toHaveCount(0);expect(f.writes[1].body).toEqual(f.writes[0].body);expect(f.writes[1].body).toMatchObject({entry_version:2,amount_minor:123,reference:'A-001',notes:'原收付说明'});});
  125 | 
  126 | test('background error preserves draft but blocks any old confirmation until explicit reconciliation',async({page})=>{const f=await fixture(page);await open(page);await draft(page);await dialog(page).getByRole('button',{name:'核对',exact:true}).click();f.fail(true);await page.evaluate(()=>window.dispatchEvent(new Event('bcp:finance-refresh')));await expect(confirm(page).getByRole('button',{name:'确认登记',exact:true})).toBeDisabled();await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await expect(dialog(page).getByLabel('事项名称')).toHaveValue('新增外包费');await expect(dialog(page).getByRole('button',{name:'核对',exact:true})).toBeDisabled();expect(f.writes).toHaveLength(0);});
  127 | 
  128 | test('reconciliation with a now-voided entry cannot propose a new settlement',async({page})=>{const f=await fixture(page);await open(page);await page.getByRole('button',{name:'展开 摄影制作费',exact:true}).click();await page.getByRole('button',{name:'登记付款',exact:true}).click();await dialog(page).getByLabel('金额（元）',{exact:true}).fill('1.00');await dialog(page).getByLabel('收付日期').fill('2026-11-03');await dialog(page).getByRole('button',{name:'核对',exact:true}).click();f.status(409);f.current(ledger({entries:[entry({version:3,voided:true,void_reason:'另一经理作废'})]}));await confirm(page).getByRole('button',{name:'确认登记',exact:true}).click();await expect(confirm(page).getByRole('button',{name:'确认登记',exact:true})).toBeDisabled();await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await dialog(page).getByRole('button',{name:'核对后继续编辑',exact:true}).click();await dialog(page).getByRole('button',{name:'核对',exact:true}).click();await expect(confirm(page)).toHaveCount(0);await expect(dialog(page).getByRole('alert')).toContainText('已作废');expect(f.writes).toHaveLength(1);});
  129 | 
  130 | test('malformed successful create response is unknown, keeps full request and never crashes the component',async({page})=>{const f=await fixture(page);await open(page);await draft(page);await page.route('**/finance/projects/*/entries',r=>r.fulfill({json:{}}));await dialog(page).getByRole('button',{name:'核对',exact:true}).click();await confirm(page).getByRole('button',{name:'确认登记',exact:true}).click();await expect(confirm(page).getByRole('alert')).toContainText('原请求');await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await expect(dialog(page).getByLabel('事项名称')).toBeDisabled();expect(f.writes).toHaveLength(0);});
  131 | 
  132 | test('20 second create timeout preserves the original request rather than leaving pending forever',async({page})=>{await fixture(page);await open(page);await draft(page);let release=()=>{};const hold=new Promise<void>(r=>release=r);await page.route('**/finance/projects/*/entries',async r=>{await hold;await r.fulfill({json:ledger()}).catch(()=>{});});try{await page.clock.install();await dialog(page).getByRole('button',{name:'核对',exact:true}).click();await confirm(page).getByRole('button',{name:'确认登记',exact:true}).click();await page.clock.fastForward(21000);await expect(confirm(page).getByRole('alert')).toContainText('原请求');await expect(confirm(page).getByRole('button',{name:'取消',exact:true})).toBeEnabled();}finally{release();}});
  133 | 
  134 | test('project pagination loads fixed pages and empty projects never invent amount rows',async({page})=>{await fixture(page);const calls:string[]=[];await page.route('**/finance/projects?**',r=>{const u=new URL(r.request().url()),offset=Number(u.searchParams.get('offset'));calls.push(`${u.searchParams.get('limit')}:${offset}`);return r.fulfill({json:{items:Array.from({length:25},(_,i)=>({id:i===24?pid:`p${i}`,title:`项目${i}`,status:'active'})).slice(offset,offset+24),total:25}});});await open(page);await expect(page.getByLabel('项目',{exact:true}).locator('option')).toHaveCount(26);expect(calls).toEqual(['24:0','24:24']);await page.getByLabel('项目',{exact:true}).selectOption(pid);await expect(page.getByRole('button',{name:'新建事项',exact:true})).toBeEnabled();await page.route('**/finance/projects?**',r=>r.fulfill({json:{items:[],total:0}}));await page.goto(harness.origin);await expect(page.getByText('暂无可记账项目',{exact:true})).toBeVisible();await expect(page.getByRole('definition')).toHaveCount(0);});
  135 | 
  136 | for(const width of [1920,1440,1024,390])test(`budget reconciliation at ${width} retains draft and has zero overflow`,async({page})=>{await page.setViewportSize({width,height:900});const f=await fixture(page);await open(page);await page.getByRole('tab',{name:'预算',exact:true}).click();await page.getByLabel('制作（元）').fill('123456.78');expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:path.resolve(`apps/web/src/components/finance-evidence/evidence/legacy-budget-${width}.png`),fullPage:true});await page.getByRole('button',{name:'核对预算',exact:true}).click();f.status(409);f.current(ledger({budget:{version:3,categories:{outsourcing:123456789000,production:200,licensing:0,other:0},notes:'当前服务器预算；本地草稿仍保留'}}));await confirm(page).getByRole('button',{name:'确认登记',exact:true}).click();await expect(confirm(page).getByRole('button',{name:'确认登记',exact:true})).toBeDisabled();await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByText('当前预算版本：3',{exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:path.resolve(`apps/web/src/components/finance-evidence/evidence/legacy-reconciliation-${width}.png`),fullPage:true});await expect(page.getByLabel('制作（元）')).toHaveValue('123456.78');});
  137 | 
  138 | for(const code of ['finance_not_found','workspace_not_found'])test(`GET 404 ${code} clears old internal amounts and editor`,async({page})=>{await fixture(page);await open(page);await draft(page);await page.route('**/finance/projects/*',r=>r.fulfill({status:404,json:{error:{code}}}));await page.evaluate(()=>window.dispatchEvent(new Event('bcp:finance-refresh')));await expect(dialog(page)).toHaveCount(0);await expect(page.getByLabel('项目金额汇总',{exact:true})).toHaveCount(0);await expect(page.getByRole('alert')).toContainText('不可访问');});
  139 | 
```