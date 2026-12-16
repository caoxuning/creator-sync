# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: messaging-ui.spec.ts >> P3 same-scope stale read body 1 cannot regress displayed cursor after read body 3
- Location: tests\e2e\messaging-ui.spec.ts:38:5

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('本人已读至第3条 / 会话共3条', { exact: true })
Expected: visible
Timeout: 10000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByText('本人已读至第3条 / 会话共3条', { exact: true }) with timeout 10000ms
  - waiting for getByText('本人已读至第3条 / 会话共3条', { exact: true })

```

```yaml
- link "全局项目":
  - /url: /outside
- main:
  - heading "站内会话" [level=1]
  - paragraph: 业务协作 / 会话记录
  - button "刷新会话":
    - img
  - button "新建会话":
    - img
    - text: 新建会话
  - complementary "会话列表":
    - text: 会话状态
    - combobox "会话状态":
      - option "全部状态" [selected]
      - option "交流中"
      - option "已关闭"
    - button "打开 春季影像合作":
      - strong: 春季影像合作
      - text: 创作团队 交流中 · 1 未读
    - button "上一页会话" [disabled]:
      - img
    - text: 25 个会话
    - button "下一页会话":
      - img
  - article "会话详情":
    - heading "春季影像合作" [level=2]
    - paragraph: 创作团队 交流中
    - button "成员可见范围":
      - img
    - button "关闭会话":
      - img
      - text: 关闭会话
    - log "消息记录":
      - strong: 创作者长名字长名字长名字长名字长名字长名字长名字长名字长名字长名字长名字长名字长名字长名字长名字
      - time: 2026/11/3 08:00:00
      - text: "#1"
      - paragraph: 已提供拍摄参考。 https://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/longhttps://example.com/long
      - img "参考.jpg"
      - text: 参考.jpg 0.1 KiB
      - button "下载 参考.jpg":
        - img
      - strong: 创作者长名字长名字长名字长名字长名字长名字长名字长名字长名字长名字长名字长名字长名字长名字长名字
      - time: 2026/11/3 08:00:00
      - text: "#2"
      - paragraph: 消息2
      - strong: 创作者长名字长名字长名字长名字长名字长名字长名字长名字长名字长名字长名字长名字长名字长名字长名字
      - time: 2026/11/3 08:00:00
      - text: "#3"
      - paragraph: 消息3
    - text: 本人已读至第1条 / 会话共3条 消息正文
    - textbox "消息正文"
    - img
    - text: 选择文件
    - button "消息文件"
    - text: 0/4000
    - button "核对发送" [disabled]:
      - img
      - text: 核对发送
```

# Test source

```ts
  1   | import {test,expect,type Page} from '@playwright/test';
  2   | import {pathToFileURL} from 'node:url';
  3   | import path from 'node:path';
  4   | import {readFileSync} from 'node:fs';
  5   | import sharp from 'sharp';
  6   | let harness:{origin:string;close:()=>Promise<void>};
  7   | test.beforeAll(async()=>{const m=await new Function('u','return import(u)')(pathToFileURL(path.resolve('apps/web/tests/messaging.test.mjs')).href);harness=await m.startMessagingHarness();});
  8   | test.afterAll(async()=>{await harness?.close();});
  9   | const cid='11111111-1111-4111-8111-111111111111',sid='22222222-2222-4222-8222-222222222222';
  10  | const conversation=(extra={})=>({id:cid,version:1,title:'春季影像合作',source_kind:'cooperation',source_id:sid,source_href:null,other_workspace_name:'创作团队',status:'active',last_sequence:1,unread_count:1,can_send:true,can_manage:true,created_at:'2026-11-03T00:00:00Z',updated_at:'2026-11-03T00:00:00Z',...extra});
  11  | const messageId=(sequence:number)=>`44444444-4444-4444-8444-${String(sequence).padStart(12,'0')}`;
  12  | const message=(sequence=1)=>({id:messageId(sequence),conversation_id:cid,sequence,sender_workspace_id:sid,sender_user_id:sid,sender_name:'创作者'+ '长名字'.repeat(15),text:'已提供拍摄参考。\n'+ 'https://example.com/long'.repeat(25),attachment:{filename:'参考.jpg',mime_type:'image/jpeg',size:100,width:320,height:240,content_url:`/api/v1/workspaces/fixture/messaging/conversations/${cid}/messages/${messageId(sequence)}/attachment`,preview_url:`/api/v1/workspaces/fixture/messaging/conversations/${cid}/messages/${messageId(sequence)}/preview`},created_at:'2026-11-03T00:00:00Z'});
  13  | async function fixture(page:Page,extra={}){
  14  |  const thumbnail=await sharp(readFileSync(path.resolve('apps/web/public/design-lab/camp.jpg'))).resize({width:320,height:240,fit:'inside'}).jpeg().toBuffer();
  15  |  const writes:any[]=[],reads:string[]=[];let row=conversation(extra),messages=[message()];
  16  |  await page.route('**/api/v1/workspaces/*/messaging/**',async r=>{
  17  |   const u=new URL(r.request().url()),s=u.pathname.split('/messaging/')[1];reads.push(s+u.search);
  18  |   if(r.request().method()!=='GET'){
  19  |    const multipart=r.request().headers()['content-type']?.includes('multipart');const body=multipart?r.request().postDataBuffer()?.toString():r.request().postDataJSON();writes.push({s,body});
  20  |    if(!multipart){const keys=s==='conversations'?['source_kind','source_id']:s.endsWith('/read')?['up_to_sequence']:s.endsWith('/status')?['version','status']:s.endsWith('/participants')?['version','membership_ids']:['request_id','text'];const exact=Object.keys(body).sort().join()===keys.sort().join();const valid=s==='conversations'?['cooperation','consultation'].includes(body.source_kind)&&/^[a-f\d-]{36}$/i.test(body.source_id):s.endsWith('/read')?Number.isInteger(body.up_to_sequence)&&body.up_to_sequence>=0&&body.up_to_sequence<=10000:s.endsWith('/status')?Number.isInteger(body.version)&&body.version>=1&&['active','closed'].includes(body.status):s.endsWith('/participants')?Number.isInteger(body.version)&&body.version>=1&&Array.isArray(body.membership_ids)&&body.membership_ids.length<=100&&body.membership_ids.every((id:unknown)=>typeof id==='string'&&/^[a-f\d-]{36}$/i.test(id)):typeof body.text==='string'&&body.text.length<=4000&&/^[a-f\d-]{36}$/i.test(body.request_id);if(!exact||!valid)return r.fulfill({status:422,json:{error:{code:'invalid_input'}}});}
  21  |    else {const form=await new Request(r.request().url(),{method:'POST',headers:r.request().headers(),body:r.request().postDataBuffer()!}).formData();if([...form.keys()].sort().join()!=='file,request_id,text'||!form.get('file')||typeof form.get('text')!=='string'||String(form.get('text')).length>4000||!/^[a-f\d-]{36}$/i.test(String(form.get('request_id'))))return r.fulfill({status:422,json:{error:{code:'invalid_input'}}});}
  22  |    if(s.endsWith('/read'))return r.fulfill({json:{conversation_id:cid,read_sequence:body.up_to_sequence,unread_count:0}});
  23  |    if(s==='conversations')return r.fulfill({status:201,json:row});
  24  |    if(s.endsWith('/messages')||s.endsWith('/files'))return r.fulfill({status:201,json:{...message(2),text:multipart?'文件':body.text,attachment:null}});
  25  |    if(s.endsWith('/status'))return r.fulfill({json:{...row,status:body.status,version:2}});
  26  |    return r.fulfill({json:{items:[],eligible:[],version:2}});
  27  |   }
  28  |   if(s.endsWith('/preview')||s.endsWith('/attachment'))return r.fulfill({contentType:'image/jpeg',body:thumbnail});
  29  |   if(u.searchParams.has('status')&&!['active','closed'].includes(u.searchParams.get('status')!))return r.fulfill({status:422,json:{error:{code:'invalid_input'}}});
  30  |   if(u.searchParams.has('source_kind')!==u.searchParams.has('source_id'))return r.fulfill({status:422,json:{error:{code:'invalid_input'}}});
  31  |   const json=s==='conversations'?{items:[row],total:25}:s==='unread'?{unread_count:1,conversation_count:1}:s==='sources'?{items:[{id:sid,kind:'cooperation',title:row.title,other_workspace_name:row.other_workspace_name,existing_conversation_id:null}],total:1}:s.endsWith('/participants')?{items:[{membership_id:sid,workspace_id:'fixture',user_id:'member',name:'本方成员',role:'member',automatic:false}],eligible:[{membership_id:sid,workspace_id:'fixture',user_id:'member',name:'本方成员',role:'member',automatic:false}],version:row.version}:s.endsWith('/messages')?{items:u.searchParams.has('after')?messages.filter(m=>m.sequence>Number(u.searchParams.get('after'))):messages,has_more:false,last_sequence:messages.at(-1)?.sequence??0}:row;
  32  |   return r.fulfill({json});
  33  |  });return {writes,reads,messages:(v:any)=>messages=v};
  34  | }
  35  | const open=(page:Page,q='')=>page.goto(harness.origin+'/?'+q);
  36  | const dialog=(page:Page)=>page.getByRole('alertdialog');
  37  | const image=(page:Page)=>page.getByRole('img',{name:'参考.jpg',exact:true});
  38  | test('P3 same-scope stale read body 1 cannot regress displayed cursor after read body 3',async({page})=>{
  39  |  const f=await fixture(page);await page.clock.install();let release=()=>{},captured=false;
  40  |  const gate=new Promise<void>(r=>release=r),readBodies:number[]=[];
  41  |  await page.route('**/read',async r=>{
  42  |   const sequence=r.request().postDataJSON().up_to_sequence;
  43  |   // Capture the actual old response before holding delivery, not before processing it.
  44  |   const body={conversation_id:cid,read_sequence:sequence,unread_count:0};
  45  |   readBodies.push(body.read_sequence);
  46  |   if(sequence===1){captured=true;await gate;}
  47  |   await r.fulfill({json:body});
  48  |  });
  49  |  const listResponse=()=>page.waitForResponse(r=>r.request().method()==='GET'&&new URL(r.url()).pathname.endsWith('/messaging/conversations'));
  50  |  try{
  51  |   await open(page);await page.getByRole('button',{name:'打开 春季影像合作',exact:true}).click();await page.clock.runFor(50);await expect.poll(()=>captured).toBe(true);
  52  |   f.messages([1,2,3].map(sequence=>({...message(sequence),attachment:null,text:`消息${sequence}`})));
  53  |   const refreshedAfter3=listResponse();await page.clock.runFor(15000);const fresh=await refreshedAfter3;await fresh.finished();
  54  |   await expect(page.getByText('本人已读至第3条 / 会话共3条',{exact:true})).toBeVisible();expect(readBodies).toEqual([1,3]);
  55  |   const oldResponse=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/read')&&r.request().postDataJSON().up_to_sequence===1),refreshedAfter1=listResponse();
  56  |   release();const old=await oldResponse;expect((await old.json()).read_sequence).toBe(1);await old.finished();const lastRefresh=await refreshedAfter1;await lastRefresh.finished();
> 57  |   await expect(page.getByText('本人已读至第3条 / 会话共3条',{exact:true})).toBeVisible();
      |                                                                 ^ Error: expect(locator).toBeVisible() failed
  58  |  }finally{release();}
  59  | });
  60  | const secondCid='55555555-5555-4555-8555-555555555555';
  61  | async function twoThreads(page:Page){
  62  |  const f=await fixture(page);await page.route('**/conversations?**',r=>r.fulfill({json:{items:new URL(r.request().url()).searchParams.has('source_kind')?[conversation()]:[conversation(),conversation({id:secondCid,title:'另一份合作',source_id:secondCid})],total:2}}));
  63  |  await page.route(`**/conversations/${secondCid}`,r=>r.fulfill({json:conversation({id:secondCid,title:'另一份合作',source_id:secondCid})}));
  64  |  await page.route(`**/conversations/${secondCid}/messages?**`,r=>r.fulfill({json:{items:[{...message(),conversation_id:secondCid,attachment:null,text:'B的历史'}],has_more:false,last_sequence:1}}));return f;
  65  | }
  66  | for(const query of [`conversation=${cid}`,`source_kind=cooperation&source_id=${sid}`])test(`R3 selection from ${query.split('=')[0]} synchronizes URL refresh identity and list return`,async({page})=>{
  67  |  await twoThreads(page);await open(page,query);await expect(page.getByRole('heading',{name:'春季影像合作',exact:true})).toBeVisible();await page.getByRole('button',{name:'打开 另一份合作',exact:true}).click();await expect(page.getByRole('heading',{name:'另一份合作',exact:true})).toBeVisible();let u=new URL(page.url());expect(u.searchParams.get('conversation')).toBe(secondCid);expect(u.searchParams.has('source_kind')).toBe(false);expect(u.searchParams.has('source_id')).toBe(false);await page.reload();await expect(page.getByRole('heading',{name:'另一份合作',exact:true})).toBeVisible();await page.evaluate(()=>window.dispatchEvent(new CustomEvent('fixture-context',{detail:{user:'role-reload'}})));await expect(page.getByRole('heading',{name:'另一份合作',exact:true})).toBeVisible();await page.setViewportSize({width:390,height:900});await page.getByRole('button',{name:'返回会话列表',exact:true}).click();u=new URL(page.url());for(const key of ['conversation','source_kind','source_id'])expect(u.searchParams.has(key)).toBe(false);await page.reload();await expect(page.getByRole('article',{name:'会话详情'})).toHaveCount(0);
  68  | });
  69  | test('R3 dirty cancellation keeps original A UI URL and successful guarded choice records B',async({page})=>{await twoThreads(page);await open(page,`conversation=${cid}`);await page.getByLabel('消息正文').fill('A的草稿');const before=page.url();await page.getByRole('button',{name:'打开 另一份合作',exact:true}).click();await dialog(page).getByRole('button',{name:'取消',exact:true}).click();expect(page.url()).toBe(before);await expect(page.getByRole('heading',{name:'春季影像合作',exact:true})).toBeVisible();await expect(page.getByLabel('消息正文')).toHaveValue('A的草稿');await page.getByRole('button',{name:'打开 另一份合作',exact:true}).click();await dialog(page).getByRole('button',{name:'确认放弃',exact:true}).click();await expect(page.getByRole('heading',{name:'另一份合作',exact:true})).toBeVisible();expect(new URL(page.url()).searchParams.get('conversation')).toBe(secondCid);});
  70  | for(const file of [false,true])test(`R2 manager unknown ${file?'file':'text'} survives read-only membership inspection and status attempt`,async({page})=>{
  71  |  const f=await fixture(page),bodies:string[]=[];let commands=0;
  72  |  await page.route(file?'**/files':'**/messages',r=>{if(r.request().method()==='GET')return r.fallback();bodies.push((r.request().postDataBuffer()?.toString()??'').replace(/----WebKitFormBoundary[^\r\n-]+/g,'BOUNDARY'));return r.fulfill(bodies.length===1?{status:503,json:{error:{code:'messaging_storage_unavailable'}}}:{status:201,json:{...message(2),attachment:null,text:'  原请求正文\n'}});});
  73  |  await open(page);await page.getByRole('button',{name:'打开 春季影像合作',exact:true}).click();await page.getByLabel('消息正文').fill('  原请求正文\n');if(file)await page.getByLabel('消息文件').setInputFiles({name:'原始.txt',mimeType:'text/plain',buffer:Buffer.from('原始字节\n')});await page.getByRole('button',{name:'核对发送',exact:true}).click();await dialog(page).getByRole('button',{name:'确认发送',exact:true}).click();await expect(dialog(page)).toContainText('原请求');await dialog(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByRole('button',{name:'关闭会话',exact:true})).toBeDisabled();await page.getByRole('button',{name:'成员可见范围',exact:true}).click();await expect(dialog(page)).toContainText('全部历史');await expect(dialog(page).getByRole('button',{name:'核对可见范围',exact:true})).toBeDisabled();await expect(dialog(page).getByRole('checkbox')).toBeDisabled();await dialog(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('消息正文')).toBeDisabled();await expect(page.getByLabel('消息正文')).toHaveValue('  原请求正文\n');await page.getByRole('button',{name:'重试原请求',exact:true}).click();await dialog(page).getByRole('button',{name:'确认发送',exact:true}).click();await expect(dialog(page)).toHaveCount(0);expect(bodies).toHaveLength(2);expect(bodies[1]).toBe(bodies[0]);expect(f.writes.filter(w=>w.s.endsWith('/participants')||w.s.endsWith('/status'))).toHaveLength(commands);await expect(page.getByRole('log').getByText('  原请求正文\n',{exact:true})).toHaveCount(1);
  74  | });
  75  | for(const mode of ['ack','unknown','poll','pages','away'])test(`R1 ${mode} send acknowledgement fills unseen sequence before advancing read`,async({page})=>{
  76  |  const f=await fixture(page);await page.clock.install();let release=()=>{},held=false,allow=false,posts=0;const gate=new Promise<void>(r=>release=r),after:number[]=[];
  77  |  const start=mode==='away'?12:1,target=mode==='pages'?103:start+2;
  78  |  f.messages(Array.from({length:start},(_,i)=>({...message(i+1),attachment:null,text:`已加载${i+1}`})));
  79  |  await page.route('**/messages?**',async r=>{const u=new URL(r.request().url());if(!u.searchParams.has('after'))return r.fallback();const n=Number(u.searchParams.get('after')),captured=mode==='poll'&&posts===0?target-1:target;after.push(n);held=true;await gate;const end=Math.min(captured,n+50);return r.fulfill({json:{items:Array.from({length:Math.max(0,end-n)},(_,i)=>({...message(n+i+1),attachment:null,text:n+i+1===target?'本人回执':'对方中间'+(n+i+1)})),has_more:end<captured,last_sequence:captured}});});
  80  |  await page.route('**/messages',r=>{if(r.request().method()==='GET')return r.fallback();posts++;if(mode==='unknown'&&posts===1)return r.fulfill({status:503,json:{error:{code:'messaging_storage_unavailable'}}});return r.fulfill({status:201,json:{...message(target),attachment:null,text:'本人回执'}});});
  81  |  try{await open(page);await page.getByRole('button',{name:'打开 春季影像合作',exact:true}).click();await page.clock.runFor(50);await expect.poll(()=>f.writes.filter(w=>w.s.endsWith('/read')).at(-1)?.body.up_to_sequence).toBe(start);
  82  |  if(mode==='away')await page.getByRole('log').evaluate(el=>{el.scrollTop=0;el.dispatchEvent(new Event('scroll'));});
  83  |  if(mode==='poll'){await page.clock.runFor(15000);await expect.poll(()=>held).toBe(true);}
  84  |  await page.getByLabel('消息正文').fill('原始待发送');await page.getByRole('button',{name:'核对发送',exact:true}).click();await dialog(page).getByRole('button',{name:'确认发送',exact:true}).click();
  85  |  if(mode==='unknown'){await expect(dialog(page)).toContainText('原请求');await dialog(page).getByRole('button',{name:'取消',exact:true}).click();await page.getByRole('button',{name:'重试原请求',exact:true}).click();await dialog(page).getByRole('button',{name:'确认发送',exact:true}).click();}
  86  |  await page.clock.runFor(50);await expect(dialog(page)).toHaveCount(1);expect(f.writes.filter(w=>w.s.endsWith('/read')).every(w=>w.body.up_to_sequence<=start)).toBe(true);expect(after).toContain(start);release();allow=true;
  87  |  await expect(page.getByRole('log').getByText('对方中间'+(start+1),{exact:true})).toHaveCount(1);await expect(dialog(page)).toHaveCount(0);await page.clock.runFor(50);
  88  |  expect(after[0]).toBe(start);if(mode==='pages')expect(after).toEqual([1,51,101]);
  89  |  if(mode==='away'){expect(f.writes.filter(w=>w.s.endsWith('/read')).every(w=>w.body.up_to_sequence<=start)).toBe(true);await page.getByRole('button',{name:'查看新消息',exact:true}).click();}
  90  |  await page.clock.runFor(50);await expect.poll(()=>f.writes.filter(w=>w.s.endsWith('/read')).at(-1)?.body.up_to_sequence).toBe(target);
  91  |  }finally{if(!allow)release();}
  92  | });
  93  | test('O1 read indicator explicitly describes self cursor and captured conversation count',async({page})=>{await fixture(page);await open(page);await page.getByRole('button',{name:'打开 春季影像合作',exact:true}).click();await expect(page.getByText('本人已读至第1条 / 会话共1条',{exact:true})).toBeVisible();await expect(page.getByText(/本次读取上界/)).toHaveCount(0);});
  94  | test('O1 synchronous duplicate confirmation sends only one pending request',async({page})=>{await fixture(page);let writes=0,release=()=>{};const gate=new Promise<void>(r=>release=r);await page.route('**/messages',async r=>{if(r.request().method()==='GET')return r.fallback();writes++;await gate;return r.fulfill({status:201,json:message(2)});});try{await open(page);await sendDraft(page);await dialog(page).getByRole('button',{name:'确认发送',exact:true}).evaluate(el=>{el.dispatchEvent(new MouseEvent('click',{bubbles:true}));el.dispatchEvent(new MouseEvent('click',{bubbles:true}));});await expect.poll(()=>writes).toBeGreaterThan(0);expect(writes).toBe(1);}finally{release();}});
  95  | test('O1 unknown create Escape retains original command instead of rebuilding source request',async({page})=>{await fixture(page);const bodies:string[]=[];await page.route('**/conversations',r=>{if(r.request().method()==='GET')return r.fallback();bodies.push(r.request().postData()!);return r.fulfill({status:503,json:{error:{code:'messaging_storage_unavailable'}}});});await open(page);await page.getByRole('button',{name:'新建会话',exact:true}).click();await dialog(page).getByRole('button',{name:'春季影像合作 · 创作团队',exact:true}).click();await dialog(page).getByRole('button',{name:'核对开启',exact:true}).click();await dialog(page).getByRole('button',{name:'确认开启',exact:true}).click();await expect(dialog(page)).toContainText('原请求');await page.keyboard.press('Escape');await expect(dialog(page)).toHaveCount(0);await page.getByRole('button',{name:'重试原开启请求',exact:true}).click();await dialog(page).getByRole('button',{name:'重试原请求',exact:true}).click();await expect.poll(()=>bodies.length).toBe(2);expect(bodies[1]).toBe(bodies[0]);});
  96  | test('O1 unknown send remains replayable when fresh permission becomes read only',async({page})=>{await fixture(page);await page.clock.install();await open(page);await sendDraft(page);await page.route('**/messages',r=>r.request().method()==='GET'?r.fallback():r.fulfill({status:503,json:{error:{code:'messaging_storage_unavailable'}}}));await dialog(page).getByRole('button',{name:'确认发送',exact:true}).click();await expect(dialog(page)).toContainText('原请求');await dialog(page).getByRole('button',{name:'取消',exact:true}).click();await page.route(`**/conversations/${cid}`,r=>r.fulfill({json:conversation({can_send:false,status:'closed'})}));await page.clock.runFor(15000);await expect(page.getByText('当前会话只读，可查看历史与下载附件。',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'重试原请求',exact:true})).toBeEnabled();});
  97  | test('O1 hidden page makes no polling requests',async({page})=>{
  98  |  const f=await fixture(page);await page.clock.install();await open(page);
  99  |  const thread=page.getByRole('button',{name:'打开 春季影像合作',exact:true});await expect(thread).toBeVisible();
  100 |  // The initial list is rendered; these responses belong to mark-read and its refresh.
  101 |  const initialRead=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/conversations/${cid}/read`));
  102 |  const refreshedList=page.waitForResponse(r=>r.request().method()==='GET'&&new URL(r.url()).pathname.endsWith('/messaging/conversations'));
  103 |  await thread.click();await page.clock.runFor(50);
  104 |  const readResponse=await initialRead;expect(readResponse.status()).toBe(200);await readResponse.finished();
  105 |  const listResponse=await refreshedList;expect(listResponse.status()).toBe(200);await listResponse.finished();
  106 |  await expect(page.getByText('本人已读至第1条 / 会话共1条',{exact:true})).toBeVisible();
  107 |  expect(f.reads.filter(s=>s==='conversations?limit=24&offset=0')).toHaveLength(2);
  108 |  await expect(image(page)).toBeVisible();await page.evaluate(()=>Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'}));
  109 |  const n=f.reads.length;await page.clock.runFor(45000);expect(f.reads).toHaveLength(n);
  110 | });
  111 | test('O1 busy blocks local filter page and global, current rejection releases M U1',async({page})=>{await fixture(page);let release=()=>{},held=false;const gate=new Promise<void>(r=>release=r);await page.route('**/messages',async r=>{if(r.request().method()==='GET')return r.fallback();held=true;await gate;return r.fulfill({status:403,json:{error:{code:'forbidden'}}});});try{await open(page);await sendDraft(page);await dialog(page).getByRole('button',{name:'确认发送',exact:true}).click();await expect.poll(()=>held).toBe(true);expect(await page.evaluate(()=>{let n=0;const event=new CustomEvent('bcp:before-navigation',{cancelable:true,detail:{proceed:()=>n++}});if(window.dispatchEvent(event))event.detail.proceed();return n;})).toBe(0);await expect(dialog(page)).toHaveCount(1);await expect(dialog(page).getByRole('button',{name:'确认发送',exact:true})).toBeDisabled();release();await expect(dialog(page)).toHaveCount(0);await expect(page.getByRole('alert')).toContainText('已清空');expect(await page.evaluate(()=>{let n=0;const e=new CustomEvent('bcp:before-navigation',{cancelable:true,detail:{proceed:()=>n++}});if(window.dispatchEvent(e))e.detail.proceed();return n;})).toBe(1);}finally{release();}});
  112 | test('O1 capture guard precedes React bubbling router handler and preserves URL draft on cancel',async({page})=>{await fixture(page);await open(page);await page.getByRole('button',{name:'打开 春季影像合作',exact:true}).click();await page.getByLabel('消息正文').fill('Next草稿');const before=page.url();await page.evaluate(()=>(window as any).mountMessagingRouteLink());await page.getByRole('link',{name:'React路由入口',exact:true}).click();await expect(dialog(page)).toContainText('未发送');await dialog(page).getByRole('button',{name:'取消',exact:true}).click();expect(page.url()).toBe(before);expect(await page.evaluate(()=>(window as any).routerPushes)).toBe(0);await expect(page.getByLabel('消息正文')).toHaveValue('Next草稿');});
  113 | for(const status of ['active','closed'])test(`O1 manager ${status} exact state command confirmation and cancel`,async({page})=>{const f=await fixture(page,{status,can_send:status==='active'});await open(page);await page.getByRole('button',{name:'打开 春季影像合作',exact:true}).click();await page.getByRole('button',{name:status==='active'?'关闭会话':'重开会话',exact:true}).click();const name=status==='active'?'确认关闭':'确认重开';await expect(dialog(page).getByRole('button',{name,exact:true})).toBeVisible();await dialog(page).getByRole('button',{name:'取消',exact:true}).click();expect(f.writes.filter(w=>w.s.endsWith('/status'))).toHaveLength(0);await page.getByRole('button',{name:status==='active'?'关闭会话':'重开会话',exact:true}).click();await dialog(page).getByRole('button',{name,exact:true}).click();await expect.poll(()=>f.writes.filter(w=>w.s.endsWith('/status')).length).toBe(1);expect(f.writes.find(w=>w.s.endsWith('/status')).body).toEqual({version:1,status:status==='active'?'closed':'active'});});
  114 | test('O1 manager confirms exact local membership set with explicit history visibility',async({page})=>{const f=await fixture(page);await open(page);await page.getByRole('button',{name:'打开 春季影像合作',exact:true}).click();await page.getByRole('button',{name:'成员可见范围',exact:true}).click();await expect(dialog(page)).toContainText('全部历史');await dialog(page).getByRole('checkbox').uncheck();await dialog(page).getByRole('button',{name:'核对可见范围',exact:true}).click();await expect(dialog(page).getByRole('button',{name:'确认可见范围',exact:true})).toBeVisible();await dialog(page).getByRole('button',{name:'确认可见范围',exact:true}).click();await expect.poll(()=>f.writes.filter(w=>w.s.endsWith('/participants')).length).toBe(1);expect(f.writes.find(w=>w.s.endsWith('/participants')).body).toEqual({version:1,membership_ids:[]});});
  115 | for(const code of [401,403,404])test(`O1 current send ${code} clears private data busy and global guard`,async({page})=>{await fixture(page);await open(page);await sendDraft(page);const blob=await image(page).getAttribute('src');await page.route('**/messages',r=>r.request().method()==='GET'?r.fallback():r.fulfill({status:code,json:{error:{code:'forbidden'}}}));await dialog(page).getByRole('button',{name:'确认发送',exact:true}).click();await expect(dialog(page)).toHaveCount(0);await expect(page.getByRole('alert')).toContainText('已清空');await expect(page.getByLabel('消息正文')).toHaveCount(0);await expect(image(page)).toHaveCount(0);expect(await page.evaluate(async u=>{try{await fetch(u!);return false;}catch{return true;}},blob)).toBe(true);expect(await page.evaluate(()=>{let n=0;const e=new CustomEvent('bcp:before-navigation',{cancelable:true,detail:{proceed:()=>n++}});if(window.dispatchEvent(e))e.detail.proceed();return n;})).toBe(1);});
  116 | for(const code of [200,401,403])for(const mode of ['preview','attachment','send'])test(`O1 late ${mode} ${code} isolated after identity switch`,async({page})=>{await fixture(page);let release=()=>{},held=false;const gate=new Promise<void>(r=>release=r);await open(page);if(mode==='send')await sendDraft(page);await page.route(mode==='send'?'**/messages':`**/${mode}`,async r=>{if(mode==='send'&&r.request().method()==='GET'||mode==='preview'&&held)return r.fallback();held=true;await gate;await r.fulfill({status:code,...(code===200?(mode==='send'?{json:message(2)}:{body:readFileSync(path.resolve('apps/web/public/design-lab/camp.jpg')),contentType:'image/jpeg'}):{json:{error:{code:'forbidden'}}})}).catch(()=>{});});try{if(mode==='preview'){await page.evaluate(()=>window.dispatchEvent(new CustomEvent('fixture-context',{detail:{user:'temp'}})));await page.getByRole('button',{name:'打开 春季影像合作',exact:true}).click();}else if(mode==='attachment'){await page.getByRole('button',{name:'打开 春季影像合作',exact:true}).click();await page.getByRole('button',{name:'下载 参考.jpg'}).click();}else await dialog(page).getByRole('button',{name:'确认发送',exact:true}).click();await expect.poll(()=>held).toBe(true);await page.evaluate(()=>{(window as any).expired=0;window.addEventListener('bcp:unauthenticated',()=>{(window as any).expired++;});window.dispatchEvent(new CustomEvent('fixture-context',{detail:{user:'replacement'}}));});release();await page.waitForTimeout(80);expect(await page.evaluate(()=>(window as any).expired)).toBe(0);await expect(page.getByRole('alert')).toHaveCount(0);await expect(dialog(page)).toHaveCount(0);}finally{release();}});
  117 | test('O1 dirty thread guards filter paging and global navigation without moving draft',async({page})=>{await fixture(page);await open(page);await page.getByRole('button',{name:'打开 春季影像合作',exact:true}).click();await page.getByLabel('消息正文').fill('保留草稿');for(const action of [()=>page.getByLabel('会话状态').selectOption('closed'),()=>page.getByRole('button',{name:'下一页会话',exact:true}).click(),()=>page.evaluate(()=>window.dispatchEvent(new CustomEvent('bcp:before-navigation',{cancelable:true,detail:{proceed:()=>{throw Error('must not leave')}}})))]){await action();await expect(dialog(page)).toContainText('未发送');await dialog(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('消息正文')).toHaveValue('保留草稿');}await expect(page.getByLabel('会话状态')).toHaveValue('');});
  118 | test('O1 viewer read download only, members page no mutation',async({page})=>{const f=await fixture(page,{can_send:false,can_manage:false});await open(page,'role=viewer');await page.getByRole('button',{name:'打开 春季影像合作',exact:true}).click();await expect(page.getByLabel('消息正文')).toHaveCount(0);await expect(page.getByRole('button',{name:'新建会话',exact:true})).toHaveCount(0);await page.getByRole('button',{name:'成员可见范围',exact:true}).click();await expect(dialog(page).getByRole('button',{name:'核对可见范围',exact:true})).toHaveCount(0);expect(f.writes.filter(w=>!w.s.endsWith('/read'))).toHaveLength(0);});
  119 | test('O1 file unknown replays identical UUID text and raw binary multipart',async({page})=>{await fixture(page);const bodies:string[]=[];await page.route('**/files',r=>{bodies.push(r.request().postDataBuffer()!.toString().replace(/----WebKitFormBoundary[^\r\n-]+/g,'BOUNDARY'));return r.fulfill({status:503,json:{error:{code:'messaging_storage_unavailable'}}});});await open(page);await page.getByRole('button',{name:'打开 春季影像合作',exact:true}).click();await page.getByLabel('消息正文').fill('  file\n');await page.getByLabel('消息文件').setInputFiles({name:'原始.txt',mimeType:'text/plain',buffer:Buffer.from('原始\nUTF-8')});await page.getByRole('button',{name:'核对发送',exact:true}).click();await dialog(page).getByRole('button',{name:'确认发送',exact:true}).click();await expect(dialog(page)).toContainText('原请求');await dialog(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('消息文件')).toBeDisabled();await page.getByRole('button',{name:'重试原请求',exact:true}).click();await dialog(page).getByRole('button',{name:'确认发送',exact:true}).click();await expect.poll(()=>bodies.length).toBe(2);expect(bodies[1]).toBe(bodies[0]);});
  120 | test('O1 15s poll merges sequence and never marks new messages while scrolled away',async({page})=>{const f=await fixture(page);f.messages(Array.from({length:12},(_,i)=>({...message(i+1),attachment:null})));await page.clock.install();await open(page);await page.getByRole('button',{name:'打开 春季影像合作',exact:true}).click();await page.clock.runFor(50);await expect.poll(()=>f.writes.filter(w=>w.s.endsWith('/read')).length).toBeGreaterThan(0);await page.getByLabel('消息正文').fill('poll保留草稿');await page.getByRole('log').evaluate(el=>{el.scrollTop=0;el.dispatchEvent(new Event('scroll'));});const before=f.writes.filter(w=>w.s.endsWith('/read')).length;f.messages(Array.from({length:13},(_,i)=>({...message(i+1),attachment:null})));await page.clock.runFor(15000);await expect(page.getByRole('button',{name:'查看新消息',exact:true})).toBeVisible();expect(f.writes.filter(w=>w.s.endsWith('/read'))).toHaveLength(before);await expect(page.getByLabel('消息正文')).toHaveValue('poll保留草稿');await page.getByRole('button',{name:'查看新消息',exact:true}).click();await expect.poll(()=>f.writes.filter(w=>w.s.endsWith('/read')).at(-1)?.body.up_to_sequence).toBe(13);});
  121 | test.beforeEach(async({page})=>{page.on('pageerror',e=>{throw e;});});
  122 | async function sendDraft(page:Page){await page.getByRole('button',{name:'打开 春季影像合作',exact:true}).click();await page.getByLabel('消息正文',{exact:true}).fill('  原始消息\n');await page.getByRole('button',{name:'核对发送',exact:true}).click();}
  123 | test('O1 workbench reads only, real private blob decode and safe download',async({page})=>{const f=await fixture(page);await open(page);await expect(page.getByRole('heading',{name:'站内会话',exact:true})).toBeVisible();await page.getByRole('button',{name:'打开 春季影像合作',exact:true}).click();await expect(page.getByRole('img',{name:'参考.jpg'})).toBeVisible();expect(await image(page).evaluate((i:HTMLImageElement)=>i.naturalWidth)).toBeGreaterThan(0);expect(await image(page).getAttribute('src')).toMatch(/^blob:/);const download=page.waitForEvent('download');await page.getByRole('button',{name:'下载 参考.jpg'}).click();expect((await download).suggestedFilename()).toBe('参考.jpg');expect(f.writes.filter(w=>!w.s.endsWith('/read'))).toHaveLength(0);});
  124 | test('O1 source deep link uses paired visible list, no sources read or automatic POST',async({page})=>{const f=await fixture(page,{can_manage:false});await open(page,`role=member&source_kind=cooperation&source_id=${sid}`);await expect(page.getByLabel('消息正文')).toBeVisible();expect(f.reads.some(s=>s.includes('source_kind=cooperation&source_id='+sid))).toBe(true);expect(f.reads.some(s=>s.startsWith('sources'))).toBe(false);expect(f.writes.filter(w=>!w.s.endsWith('/read'))).toHaveLength(0);});
  125 | test('O1 cancel zero writes, Enter newline, exact send body',async({page})=>{const f=await fixture(page);await open(page);await sendDraft(page);await dialog(page).getByRole('button',{name:'取消',exact:true}).click();expect(f.writes.filter(w=>w.s.endsWith('/messages'))).toHaveLength(0);await page.getByLabel('消息正文').press('End');await page.getByLabel('消息正文').press('Enter');await expect(page.getByLabel('消息正文')).toHaveValue('  原始消息\n\n');await page.getByRole('button',{name:'核对发送',exact:true}).click();await dialog(page).getByRole('button',{name:'确认发送',exact:true}).click();await expect(dialog(page)).toHaveCount(0);const body=f.writes.find(w=>w.s.endsWith('/messages')).body;expect(Object.keys(body).sort()).toEqual(['request_id','text']);expect(body.text).toBe('  原始消息\n\n');});
  126 | test('O1 unknown only replays original JSON; 409 preserves input and stops old confirmation',async({page})=>{await fixture(page);const bodies:string[]=[];let status=503;await page.route('**/messages',r=>{if(r.request().method()==='GET')return r.fallback();bodies.push(r.request().postData()!);return r.fulfill({status,json:{error:{code:status===503?'messaging_storage_unavailable':'messaging_request_conflict'}}});});await open(page);await sendDraft(page);await dialog(page).getByRole('button',{name:'确认发送',exact:true}).click();await expect(dialog(page)).toContainText('原请求');await dialog(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('消息正文')).toBeDisabled();await page.getByRole('button',{name:'重试原请求',exact:true}).click();status=409;await dialog(page).getByRole('button',{name:'确认发送',exact:true}).click();await expect(dialog(page).getByRole('button',{name:'确认发送',exact:true})).toBeDisabled();expect(bodies[1]).toBe(bodies[0]);await dialog(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('消息正文')).toHaveValue('  原始消息\n');await page.getByRole('button',{name:'核对后继续编辑',exact:true}).click();await expect(page.getByLabel('消息正文')).toBeEnabled();});
  127 | for(const width of [1920,1440,1024,390])test(`O1 ${width} no overflow, long text, confirmation and keyboard`,async({page})=>{await page.setViewportSize({width,height:900});await fixture(page);await open(page);expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await sendDraft(page);await expect(dialog(page)).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:path.resolve(`apps/web/src/components/messaging/evidence/confirm-${width}.png`),fullPage:true});await page.keyboard.press('Escape');await expect(dialog(page)).toHaveCount(0);await expect(image(page)).toBeVisible();await page.screenshot({path:path.resolve(`apps/web/src/components/messaging/evidence/thread-${width}.png`),fullPage:true});});
  128 | for(const role of ['owner','member','viewer'])test(`O1 inaccessible source ${role} never fabricates candidate or self grants`,async({page})=>{const f=await fixture(page);await page.route('**/conversations?**',r=>r.fulfill({json:{items:[],total:0}}));await page.route('**/sources?**',r=>r.fulfill({json:{items:[],total:0}}));await open(page,`role=${role}&source_kind=cooperation&source_id=${sid}`);await expect(page.getByRole('alert')).toContainText('未找到');if(role==='owner'){await page.getByRole('button',{name:'选择来源开启会话',exact:true}).click();await expect(dialog(page).getByRole('button',{name:'核对开启',exact:true})).toBeDisabled();await expect(dialog(page)).not.toContainText('来源对应团队');}else expect(f.reads.some(s=>s.startsWith('sources'))).toBe(false);expect(f.writes).toHaveLength(0);});
  129 | test('O1 offpage source requires actual candidate selection and real counterpart confirmation',async({page})=>{const f=await fixture(page);await page.route('**/conversations?**',r=>r.fulfill({json:{items:[],total:0}}));await page.route('**/sources?**',r=>{const u=new URL(r.request().url());const offset=Number(u.searchParams.get('offset'));return r.fulfill({json:{items:offset===24?[{id:sid,kind:'cooperation',title:'真实第二页来源',other_workspace_name:'真实第二页团队',existing_conversation_id:null}]:Array.from({length:24},(_,i)=>({id:`33333333-3333-4333-8333-${String(i).padStart(12,'0')}`,kind:'cooperation',title:'其它来源'+i,other_workspace_name:'其它团队',existing_conversation_id:null})),total:25}});});await open(page,`source_kind=cooperation&source_id=${sid}`);await page.getByRole('button',{name:'选择来源开启会话',exact:true}).click();await expect(dialog(page).getByRole('button',{name:'核对开启',exact:true})).toBeDisabled();await dialog(page).getByRole('button',{name:'下一页来源',exact:true}).click();await dialog(page).getByRole('button',{name:'真实第二页来源 · 真实第二页团队',exact:true}).click();await dialog(page).getByRole('button',{name:'核对开启',exact:true}).click();await expect(dialog(page)).toContainText('真实第二页团队');expect(f.writes).toHaveLength(0);await dialog(page).getByRole('button',{name:'确认开启',exact:true}).click();await expect.poll(()=>f.writes.filter(w=>w.s==='conversations').length).toBe(1);expect(f.writes.find(w=>w.s==='conversations').body).toEqual({source_kind:'cooperation',source_id:sid});});
  130 | 
```