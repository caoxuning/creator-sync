# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: messaging-ui.spec.ts >> O1 workbench reads only, real private blob decode and safe download
- Location: tests\e2e\messaging-ui.spec.ts:33:5

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('heading', { name: '站内会话', exact: true })
Expected: visible
Timeout: 10000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('heading', { name: '站内会话', exact: true }) with timeout 10000ms
  - waiting for getByRole('heading', { name: '站内会话', exact: true })

```

```yaml
- link "全局项目":
  - /url: /outside
- main:
  - paragraph: MessagingPage missing
```

# Test source

```ts
  1  | import {test,expect,type Page} from '@playwright/test';
  2  | import {pathToFileURL} from 'node:url';
  3  | import path from 'node:path';
  4  | import {readFileSync} from 'node:fs';
  5  | let harness:{origin:string;close:()=>Promise<void>};
  6  | test.beforeAll(async()=>{const m=await new Function('u','return import(u)')(pathToFileURL(path.resolve('apps/web/tests/messaging.test.mjs')).href);harness=await m.startMessagingHarness();});
  7  | test.afterAll(async()=>{await harness?.close();});
  8  | const cid='11111111-1111-4111-8111-111111111111',sid='22222222-2222-4222-8222-222222222222';
  9  | const conversation=(extra={})=>({id:cid,version:1,title:'春季影像合作',source_kind:'cooperation',source_id:sid,source_href:null,other_workspace_name:'创作团队',status:'active',last_sequence:1,unread_count:1,can_send:true,can_manage:true,created_at:'2026-11-03T00:00:00Z',updated_at:'2026-11-03T00:00:00Z',...extra});
  10 | const message=(sequence=1)=>({id:'m'+sequence,conversation_id:cid,sequence,sender_workspace_id:'other',sender_user_id:'other',sender_name:'创作者'+ '长名字'.repeat(15),text:'已提供拍摄参考。\n'+ 'https://example.com/long'.repeat(25),attachment:{filename:'参考.jpg',mime_type:'image/jpeg',size:100,width:320,height:240,content_url:`/api/v1/workspaces/fixture/messaging/conversations/${cid}/messages/m1/attachment`,preview_url:`/api/v1/workspaces/fixture/messaging/conversations/${cid}/messages/m1/preview`},created_at:'2026-11-03T00:00:00Z'});
  11 | async function fixture(page:Page,extra={}){
  12 |  const writes:any[]=[],reads:string[]=[];let row=conversation(extra),messages=[message()];
  13 |  await page.route('**/api/v1/workspaces/*/messaging/**',async r=>{
  14 |   const u=new URL(r.request().url()),s=u.pathname.split('/messaging/')[1];reads.push(s+u.search);
  15 |   if(r.request().method()!=='GET'){
  16 |    const multipart=r.request().headers()['content-type']?.includes('multipart');const body=multipart?r.request().postDataBuffer()?.toString():r.request().postDataJSON();writes.push({s,body});
  17 |    if(s.endsWith('/read'))return r.fulfill({json:{conversation_id:cid,read_sequence:body.up_to_sequence,unread_count:0}});
  18 |    if(s==='conversations')return r.fulfill({status:201,json:row});
  19 |    if(s.endsWith('/messages')||s.endsWith('/files'))return r.fulfill({status:201,json:{...message(2),text:multipart?'文件':body.text,attachment:null}});
  20 |    if(s.endsWith('/status'))return r.fulfill({json:{...row,status:body.status,version:2}});
  21 |    return r.fulfill({json:{items:[],eligible:[],version:2}});
  22 |   }
  23 |   if(s.endsWith('/preview')||s.endsWith('/attachment'))return r.fulfill({contentType:'image/jpeg',body:readFileSync(path.resolve('apps/web/public/design-lab/camp.jpg'))});
  24 |   if(u.searchParams.has('status')&&!['active','closed'].includes(u.searchParams.get('status')!))return r.fulfill({status:422,json:{error:{code:'invalid_input'}}});
  25 |   if(u.searchParams.has('source_kind')!==u.searchParams.has('source_id'))return r.fulfill({status:422,json:{error:{code:'invalid_input'}}});
  26 |   const json=s==='conversations'?{items:[row],total:25}:s==='unread'?{unread_count:1,conversation_count:1}:s==='sources'?{items:[{id:sid,kind:'cooperation',title:row.title,other_workspace_name:row.other_workspace_name,existing_conversation_id:null}],total:1}:s.endsWith('/participants')?{items:[{membership_id:sid,workspace_id:'fixture',user_id:'member',name:'本方成员',role:'member',automatic:false}],eligible:[{membership_id:sid,workspace_id:'fixture',user_id:'member',name:'本方成员',role:'member',automatic:false}],version:row.version}:s.endsWith('/messages')?{items:u.searchParams.has('after')?messages.filter(m=>m.sequence>Number(u.searchParams.get('after'))):messages,has_more:false,last_sequence:messages.at(-1)?.sequence??0}:row;
  27 |   return r.fulfill({json});
  28 |  });return {writes,reads,messages:(v:any)=>messages=v};
  29 | }
  30 | const open=(page:Page,q='')=>page.goto(harness.origin+'/?'+q);
  31 | const dialog=(page:Page)=>page.getByRole('alertdialog');
  32 | async function sendDraft(page:Page){await page.getByRole('button',{name:'打开 春季影像合作',exact:true}).click();await page.getByLabel('消息正文',{exact:true}).fill('  原始消息\n');await page.getByRole('button',{name:'核对发送',exact:true}).click();}
> 33 | test('O1 workbench reads only, real private blob decode and safe download',async({page})=>{const f=await fixture(page);await open(page);await expect(page.getByRole('heading',{name:'站内会话',exact:true})).toBeVisible();await page.getByRole('button',{name:'打开 春季影像合作',exact:true}).click();await expect(page.getByRole('img',{name:'参考.jpg'})).toBeVisible();expect(await page.getByRole('img').evaluate((i:HTMLImageElement)=>i.naturalWidth)).toBeGreaterThan(0);expect(await page.getByRole('img').getAttribute('src')).toMatch(/^blob:/);const download=page.waitForEvent('download');await page.getByRole('button',{name:'下载 参考.jpg'}).click();expect((await download).suggestedFilename()).toBe('参考.jpg');expect(f.writes.filter(w=>!w.s.endsWith('/read'))).toHaveLength(0);});
     |                                                                                                                                                                                                          ^ Error: expect(locator).toBeVisible() failed
  34 | test('O1 source deep link uses paired visible list, no sources read or automatic POST',async({page})=>{const f=await fixture(page,{can_manage:false});await open(page,`role=member&source_kind=cooperation&source_id=${sid}`);await expect(page.getByLabel('消息正文')).toBeVisible();expect(f.reads.some(s=>s.includes('source_kind=cooperation&source_id='+sid))).toBe(true);expect(f.reads.some(s=>s.startsWith('sources'))).toBe(false);expect(f.writes.filter(w=>!w.s.endsWith('/read'))).toHaveLength(0);});
  35 | test('O1 cancel zero writes, Enter newline, exact send body',async({page})=>{const f=await fixture(page);await open(page);await sendDraft(page);await dialog(page).getByRole('button',{name:'取消',exact:true}).click();expect(f.writes.filter(w=>w.s.endsWith('/messages'))).toHaveLength(0);await page.getByLabel('消息正文').press('End');await page.getByLabel('消息正文').press('Enter');await expect(page.getByLabel('消息正文')).toHaveValue('  原始消息\n\n');await page.getByRole('button',{name:'核对发送',exact:true}).click();await dialog(page).getByRole('button',{name:'确认发送',exact:true}).click();await expect(dialog(page)).toHaveCount(0);const body=f.writes.find(w=>w.s.endsWith('/messages')).body;expect(Object.keys(body).sort()).toEqual(['request_id','text']);expect(body.text).toBe('  原始消息\n\n');});
  36 | test('O1 unknown only replays original JSON; 409 preserves input and stops old confirmation',async({page})=>{await fixture(page);const bodies:string[]=[];let status=503;await page.route('**/messages',r=>{if(r.request().method()==='GET')return r.fallback();bodies.push(r.request().postData()!);return r.fulfill({status,json:{error:{code:status===503?'messaging_storage_unavailable':'messaging_request_conflict'}}});});await open(page);await sendDraft(page);await dialog(page).getByRole('button',{name:'确认发送',exact:true}).click();await expect(dialog(page)).toContainText('原请求');await dialog(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('消息正文')).toBeDisabled();await page.getByRole('button',{name:'重试原请求',exact:true}).click();status=409;await dialog(page).getByRole('button',{name:'确认发送',exact:true}).click();await expect(dialog(page).getByRole('button',{name:'确认发送',exact:true})).toBeDisabled();expect(bodies[1]).toBe(bodies[0]);await dialog(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('消息正文')).toHaveValue('  原始消息\n');await page.getByRole('button',{name:'核对后继续编辑',exact:true}).click();await expect(page.getByLabel('消息正文')).toBeEnabled();});
  37 | for(const width of [1920,1440,1024,390])test(`O1 ${width} no overflow, long text, confirmation and keyboard`,async({page})=>{await page.setViewportSize({width,height:900});await fixture(page);await open(page);expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await sendDraft(page);await expect(dialog(page)).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:path.resolve(`apps/web/src/components/messaging/evidence/confirm-${width}.png`),fullPage:true});await page.keyboard.press('Escape');await expect(dialog(page)).toHaveCount(0);await expect(page.getByRole('img')).toBeVisible();await page.screenshot({path:path.resolve(`apps/web/src/components/messaging/evidence/thread-${width}.png`),fullPage:true});});
  38 | 
```