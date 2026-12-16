import {test,expect,type BrowserContext,type Page} from '@playwright/test';
import {readFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {creativeFixture,creativeJson} from './helpers/creative';
import {headers} from './helpers/roles';

async function memberId(context:BrowserContext,wp:string,userId:string){const members=await creativeJson(context,`${wp}/members`);const member=members.items.find((row:{user_id:string})=>row.user_id===userId);expect(member).toBeDefined();return member.id;}

async function pixels(page:Page,name:string){
  await mkdir('.runtime/roles',{recursive:true});
  for(const [width,height] of [[1920,1080],[1440,900],[1024,768],[390,844]]){
    await page.setViewportSize({width,height});await page.evaluate(async()=>{await document.fonts.ready;if(document.activeElement instanceof HTMLElement)document.activeElement.blur();window.scrollTo(0,0);});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    await page.screenshot({path:`.runtime/roles/messaging-${name}-${width}.png`,fullPage:true,animations:'disabled',style:'.skip-link:not(:focus){visibility:hidden}'});
  }
  await page.setViewportSize({width:1440,height:900});
}

test('two real teams exchange immutable messages with explicit member grants, persisted unread and revoked attachment access',async({browser})=>{
  const f=await creativeFixture(browser);
  try{
    const brand=`${f.brand.wp}/messaging`,creator=`${f.wp}/messaging`,body={source_kind:'cooperation',source_id:f.coop.id};
    let conversation=await creativeJson(f.brand.owner.context,`${brand}/conversations`,'POST',body);expect((await creativeJson(f.owner.context,`${creator}/conversations`,'POST',body)).id).toBe(conversation.id);
    const cp=`${creator}/conversations/${conversation.id}`,bp=`${brand}/conversations/${conversation.id}`;
    expect((await f.member.context.request.get(`/api/v1${cp}`)).status()).toBe(404);expect((await f.viewer.context.request.get(`/api/v1${cp}/messages`)).status()).toBe(404);
    const member=await memberId(f.owner.context,f.wp,f.member.user.id),viewer=await memberId(f.owner.context,f.wp,f.viewer.user.id);
    conversation=await creativeJson(f.owner.context,cp);await creativeJson(f.owner.context,`${cp}/participants`,'PUT',{version:conversation.version,membership_ids:[member,viewer]});
    const exact={request_id:crypto.randomUUID(),text:'请核对商品正面构图。\n这是独立构造的业务会话，不是真实客户。'};
    const first=await creativeJson(f.brand.owner.context,`${bp}/messages`,'POST',exact);expect(first.sequence).toBe(1);expect((await creativeJson(f.brand.owner.context,`${bp}/messages`,'POST',exact)).id).toBe(first.id);
    expect((await creativeJson(f.member.context,`${creator}/unread`)).unread_count).toBe(1);
    const reply=await creativeJson(f.member.context,`${cp}/messages`,'POST',{request_id:crypto.randomUUID(),text:'已收到；聊天回复不替代正式提交。'});expect(reply.sequence).toBe(2);
    const picture=await f.member.context.request.post(`/api/v1${cp}/files`,{headers,multipart:{request_id:crypto.randomUUID(),text:'供沟通核对的构造图片，非正式交付',file:{name:'message.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')}}});expect(picture.status()).toBe(201);const file=await picture.json();expect(file.sequence).toBe(3);
    const downloaded=await f.viewer.context.request.get(file.attachment.content_url);expect(downloaded.status()).toBe(200);expect(downloaded.headers()['content-disposition']).toContain('attachment');const preview=await f.viewer.context.request.get(file.attachment.preview_url);expect(preview.status()).toBe(200);expect(preview.headers()['content-type']).toContain('image/jpeg');
    const messages=await creativeJson(f.viewer.context,`${cp}/messages?limit=2`);expect(messages.items.map((m:{sequence:number})=>m.sequence)).toEqual([2,3]);expect(messages.has_more).toBe(true);expect((await creativeJson(f.viewer.context,`${cp}/messages?before=2&limit=2`)).items[0].id).toBe(first.id);expect((await creativeJson(f.viewer.context,`${cp}/messages?after=1&limit=2`)).items.map((m:{sequence:number})=>m.sequence)).toEqual([2,3]);
    expect((await f.viewer.context.request.post(`/api/v1${cp}/messages`,{headers,data:{request_id:crypto.randomUUID(),text:'只读不可发送'}})).status()).toBe(403);
    const read=await creativeJson(f.viewer.context,`${cp}/read`,'POST',{up_to_sequence:3});expect(read.read_sequence).toBe(3);expect(read.unread_count).toBe(0);expect((await creativeJson(f.viewer.context,`${cp}/read`,'POST',{up_to_sequence:1})).read_sequence).toBe(3);
    conversation=await creativeJson(f.owner.context,cp);await creativeJson(f.owner.context,`${cp}/participants`,'PUT',{version:conversation.version,membership_ids:[viewer]});expect((await f.member.context.request.get(`/api/v1${cp}`)).status()).toBe(404);expect((await f.member.context.request.get(file.attachment.content_url)).status()).toBe(404);
    conversation=await creativeJson(f.brand.owner.context,bp);conversation=await creativeJson(f.brand.owner.context,`${bp}/status`,'POST',{version:conversation.version,status:'closed'});expect((await f.owner.context.request.post(`/api/v1${cp}/messages`,{headers,data:{request_id:crypto.randomUUID(),text:'关闭后不能发送'}})).status()).toBe(409);expect((await creativeJson(f.viewer.context,`${cp}/messages`)).items).toHaveLength(3);
    expect((await creativeJson(f.owner.context,`${creator}/conversations?source_kind=cooperation&source_id=${f.coop.id}`)).items[0].id).toBe(conversation.id);
    expect((await creativeJson(f.owner.context,f.pp)).tasks).toHaveLength(0);
  }finally{await f.close();}
});

test('a private consultation becomes an explicit shared conversation without copying internal brief requirements or prices',async({browser})=>{
  const f=await creativeFixture(browser);
  try{
    let service=await creativeJson(f.owner.context,`${f.wp}/marketplace/listings`,'POST',{kind:'service',payload:{title:'会话服务 · 构造',description:'构造服务',content_type:'image',quantity:1,amount_minor:10000,delivery_days:7,revision_limit:1,due_date:null,options:[],media_ids:[]}});service=await creativeJson(f.owner.context,`${f.wp}/marketplace/listings/${service.id}/publish`,'POST',{version:service.version,rights_confirmed:true});
    const secret='品牌内部资料不能自动复制到外部聊天',consult=await creativeJson(f.brand.owner.context,`${f.brand.wp}/marketplace/consultations`,'POST',{service_id:service.id,service_version:service.published_version,brand_id:f.brand.brand.id,title:'内部咨询需求',requirements:secret,due_date:'2028-01-20',option_keys:[],request_id:crypto.randomUUID()});
    const brand=`${f.brand.wp}/messaging`,creator=`${f.wp}/messaging`,source={source_kind:'consultation',source_id:consult.id};
    expect((await creativeJson(f.owner.context,`${creator}/sources?kind=consultation`)).items).toHaveLength(0);
    const conversation=await creativeJson(f.brand.owner.context,`${brand}/conversations`,'POST',source),cp=`${creator}/conversations/${conversation.id}`;
    const record=await creativeJson(f.owner.context,cp);expect(record.title).toBe('会话服务 · 构造');expect(record.source_href).toBeNull();expect(JSON.stringify(record)).not.toContain(secret);expect(JSON.stringify(record)).not.toContain('reference_amount_minor');expect((await creativeJson(f.owner.context,`${cp}/messages`)).items).toHaveLength(0);
    const page=await f.brand.owner.context.newPage();await page.goto(`/app/${f.brand.ws.id}/marketplace?tab=consultations`);const row=page.locator('article').filter({has:page.getByRole('heading',{name:'内部咨询需求',exact:true})});await row.getByRole('link',{name:'站内沟通',exact:true}).click();await expect(page).toHaveURL(url=>url.pathname===`/app/${f.brand.ws.id}/messages`&&(url.searchParams.get('conversation')===conversation.id||url.searchParams.get('source_kind')==='consultation'&&url.searchParams.get('source_id')===consult.id));await expect(page.getByRole('article',{name:'会话详情',exact:true}).getByRole('heading',{name:record.title,exact:true})).toBeVisible();
  }finally{await f.close();}
});

test('real conversation UI confirms external sharing, preserves drafts, replays a committed file and reflects revoked membership',async({browser})=>{
  test.setTimeout(150000);const f=await creativeFixture(browser);
  try{
    const brand=`${f.brand.wp}/messaging`,creator=`${f.wp}/messaging`,page=await f.brand.owner.context.newPage();page.setDefaultTimeout(12000);
    await page.goto(`/app/${f.brand.ws.id}/cooperations/${f.coop.id}`);await page.getByRole('link',{name:'站内沟通',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/messages\\?source_kind=cooperation&source_id=${f.coop.id}`));
    await page.getByRole('button',{name:'新建会话',exact:true}).click();
    const sources=page.getByRole('alertdialog',{name:'新建会话',exact:true});
    await sources.getByRole('button',{name:`${f.coop.title} · ${f.cw.name}`,exact:true}).click();await sources.getByRole('button',{name:'核对开启',exact:true}).click();
    await page.getByRole('alertdialog',{name:'确认开启会话',exact:true}).getByRole('button',{name:'取消',exact:true}).click();expect((await creativeJson(f.brand.owner.context,`${brand}/conversations`)).total).toBe(0);
    await sources.getByRole('button',{name:'核对开启',exact:true}).click();await page.getByRole('alertdialog',{name:'确认开启会话',exact:true}).getByRole('button',{name:'确认开启',exact:true}).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);const conversation=(await creativeJson(f.brand.owner.context,`${brand}/conversations`)).items[0],bp=`${brand}/conversations/${conversation.id}`,cp=`${creator}/conversations/${conversation.id}`;
    const message='请核对商品正面角度，沟通不代表正式验收。';await page.getByLabel('消息正文',{exact:true}).fill(message);await page.getByRole('button',{name:'核对发送',exact:true}).click();
    await page.getByRole('alertdialog',{name:'确认发送消息',exact:true}).getByRole('button',{name:'取消',exact:true}).click();expect((await creativeJson(f.brand.owner.context,`${bp}/messages`)).items).toHaveLength(0);
    await page.getByRole('button',{name:'核对发送',exact:true}).click();await page.getByRole('alertdialog',{name:'确认发送消息',exact:true}).getByRole('button',{name:'确认发送',exact:true}).click();await expect(page.getByRole('log').getByText(message,{exact:true})).toBeVisible();expect((await creativeJson(f.owner.context,`${creator}/unread`)).unread_count).toBe(1);
    const manager=await f.owner.context.newPage();manager.setDefaultTimeout(12000);await manager.goto(`/app/${f.cw.id}/messages?conversation=${conversation.id}`);await expect(manager.getByRole('log').getByText(message,{exact:true})).toBeVisible();await expect.poll(async()=>(await creativeJson(f.owner.context,`${creator}/unread`)).unread_count).toBe(0);
    await manager.getByRole('button',{name:'成员可见范围',exact:true}).click();const members=manager.getByRole('alertdialog',{name:'成员可见范围',exact:true});await members.getByRole('checkbox',{name:`${f.member.user.name} · member`,exact:true}).check();await members.getByRole('checkbox',{name:`${f.viewer.user.name} · viewer`,exact:true}).check();await members.getByRole('button',{name:'核对可见范围',exact:true}).click();await manager.getByRole('alertdialog',{name:'确认成员可见范围',exact:true}).getByRole('button',{name:'确认可见范围',exact:true}).click();
    const member=await f.member.context.newPage();member.setDefaultTimeout(12000);await member.goto(`/app/${f.cw.id}/messages?conversation=${conversation.id}`);await member.getByLabel('消息正文',{exact:true}).fill('未发送草稿要保留');
    const href=member.url();await member.getByRole('navigation',{name:'主要导航',exact:true}).getByRole('link',{name:'我的项目',exact:true}).click();await member.getByRole('alertdialog',{name:'离开站内会话',exact:true}).getByRole('button',{name:'取消',exact:true}).click();await expect(member).toHaveURL(href);await expect(member.getByLabel('消息正文',{exact:true})).toHaveValue('未发送草稿要保留');
    await member.getByLabel('消息正文',{exact:true}).fill('沟通图片 · 独立构造');await member.getByLabel('消息文件',{exact:true}).setInputFiles({name:'会话图片.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')});
    const requests:string[]=[],keys:string[]=[];await member.route(`**/api/v1${cp}/files`,async route=>{if(route.request().method()!=='POST')return route.continue();const request=route.request(),form=await new Response(request.postDataBuffer()!,{headers:{'Content-Type':request.headers()['content-type']}}).formData(),file=form.get('file') as File;keys.push(String(form.get('request_id')));requests.push(JSON.stringify({key:form.get('request_id'),text:form.get('text'),filename:file.name,mime:file.type,sha256:createHash('sha256').update(Buffer.from(await file.arrayBuffer())).digest('hex')}));if(requests.length===1){const actual=await route.fetch();expect(actual.status()).toBe(201);return route.fulfill({status:503,json:{error:{code:'database_unavailable'}}});}return route.continue();});
    await member.getByRole('button',{name:'核对发送',exact:true}).click();await member.getByRole('alertdialog',{name:'确认发送消息',exact:true}).getByRole('button',{name:'确认发送',exact:true}).click();await expect(member.getByRole('alertdialog').getByRole('alert')).toContainText('结果未知');expect((await creativeJson(f.owner.context,`${cp}/messages`)).items).toHaveLength(2);
    await member.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();await member.getByRole('button',{name:'重试原请求',exact:true}).click();await member.getByRole('alertdialog',{name:'确认发送消息',exact:true}).getByRole('button',{name:'确认发送',exact:true}).click();await expect(member.getByRole('alertdialog')).toHaveCount(0);expect(keys).toHaveLength(2);expect(keys[0]).not.toBe('');expect(keys[1]).toBe(keys[0]);expect(requests[1]).toBe(requests[0]);expect((await creativeJson(f.owner.context,`${cp}/messages`)).items).toHaveLength(2);
    const viewer=await f.viewer.context.newPage();viewer.setDefaultTimeout(12000);await viewer.goto(`/app/${f.cw.id}/messages?conversation=${conversation.id}`);await expect(viewer.getByLabel('消息正文',{exact:true})).toHaveCount(0);const image=viewer.getByRole('img',{name:'会话图片.jpg',exact:true});await expect(image).toBeVisible();await expect.poll(()=>image.evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0&&img.naturalWidth<=320)).toBe(true);await pixels(viewer,'actual-viewer');await pixels(member,'actual-member');
    const download=viewer.waitForEvent('download');await viewer.getByRole('button',{name:'下载 会话图片.jpg',exact:true}).click();expect((await download).suggestedFilename()).toBe('会话图片.jpg');
    const original=(await creativeJson(f.owner.context,`${cp}/messages`)).items[1];const current=await creativeJson(f.owner.context,cp);await creativeJson(f.owner.context,`${cp}/participants`,'PUT',{version:current.version,membership_ids:[await memberId(f.owner.context,f.wp,f.viewer.user.id)]});expect((await f.member.context.request.get(original.attachment.content_url)).status()).toBe(404);await member.reload();await expect(member.getByRole('log')).toHaveCount(0);await expect(member.getByLabel('消息正文',{exact:true})).toHaveCount(0);
  }finally{await f.close();}
});

test('a real send receipt cannot skip an unseen concurrent message or mark it read before gap repair',async({browser})=>{
  const f=await creativeFixture(browser);let release=()=>{};
  try{
    const brand=`${f.brand.wp}/messaging`,creator=`${f.wp}/messaging`,conversation=await creativeJson(f.brand.owner.context,`${brand}/conversations`,'POST',{source_kind:'cooperation',source_id:f.coop.id}),bp=`${brand}/conversations/${conversation.id}`,cp=`${creator}/conversations/${conversation.id}`;
    await creativeJson(f.brand.owner.context,`${bp}/messages`,'POST',{request_id:crypto.randomUUID(),text:'连续基线消息一'});
    const page=await f.brand.owner.context.newPage();page.setDefaultTimeout(10000);await page.goto(`/app/${f.brand.ws.id}/messages?conversation=${conversation.id}`);await expect(page.getByRole('log').getByText('连续基线消息一',{exact:true})).toBeVisible();
    const gate=new Promise<void>(resolve=>{release=resolve;}),reads:number[]=[],afters:number[]=[];
    await page.route(`**/api/v1${bp}/messages?*`,async route=>{const after=new URL(route.request().url()).searchParams.get('after');if(after!==null){afters.push(Number(after));await gate;}await route.continue();});
    await page.route(`**/api/v1${bp}/read`,async route=>{reads.push(route.request().postDataJSON().up_to_sequence);await route.continue();});
    await creativeJson(f.owner.context,`${cp}/messages`,'POST',{request_id:crypto.randomUUID(),text:'不能跳过的对方消息二'});
    await page.getByLabel('消息正文',{exact:true}).fill('本人发送回执三');await page.getByRole('button',{name:'核对发送',exact:true}).click();const sent=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/messages'));await page.getByRole('alertdialog',{name:'确认发送消息',exact:true}).getByRole('button',{name:'确认发送',exact:true}).click();expect((await sent).status()).toBe(201);
    await expect.poll(()=>afters,{timeout:3000}).toContain(1);expect(reads).not.toContain(3);expect((await creativeJson(f.brand.owner.context,`${brand}/unread`)).unread_count).toBe(1);
    release();await expect(page.getByRole('log').getByText('不能跳过的对方消息二',{exact:true})).toBeVisible();await expect(page.getByRole('log').getByText('本人发送回执三',{exact:true})).toBeVisible();await expect.poll(async()=>(await creativeJson(f.brand.owner.context,`${brand}/unread`)).unread_count).toBe(0);
  }finally{release();await f.close();}
});

test('a manager cannot replace a committed unknown file request through participant management',async({browser})=>{
  const f=await creativeFixture(browser);
  try{
    const base=`${f.brand.wp}/messaging`,conversation=await creativeJson(f.brand.owner.context,`${base}/conversations`,'POST',{source_kind:'cooperation',source_id:f.coop.id}),cp=`${base}/conversations/${conversation.id}`,page=await f.brand.owner.context.newPage();page.setDefaultTimeout(10000);
    await page.goto(`/app/${f.brand.ws.id}/messages?conversation=${conversation.id}`);await page.getByLabel('消息正文',{exact:true}).fill('未决经理文件 · 构造');await page.getByLabel('消息文件',{exact:true}).setInputFiles({name:'经理消息.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')});
    const requests:string[]=[];await page.route(`**/api/v1${cp}/files`,async route=>{const request=route.request(),form=await new Response(request.postDataBuffer()!,{headers:{'Content-Type':request.headers()['content-type']}}).formData(),file=form.get('file') as File;requests.push(JSON.stringify({key:form.get('request_id'),text:form.get('text'),filename:file.name,mime:file.type,hash:createHash('sha256').update(Buffer.from(await file.arrayBuffer())).digest('hex')}));if(requests.length===1){const actual=await route.fetch();expect(actual.status()).toBe(201);return route.fulfill({status:503,json:{error:{code:'database_unavailable'}}});}return route.continue();});
    await page.getByRole('button',{name:'核对发送',exact:true}).click();await page.getByRole('alertdialog',{name:'确认发送消息',exact:true}).getByRole('button',{name:'确认发送',exact:true}).click();await expect(page.getByRole('alertdialog').getByRole('alert')).toContainText('结果未知');await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    const members=page.getByRole('button',{name:'成员可见范围',exact:true});if(await members.count()&&await members.isEnabled()){await members.click();const dialog=page.getByRole('alertdialog',{name:'成员可见范围',exact:true}),apply=dialog.getByRole('button',{name:'核对可见范围',exact:true});if(await apply.count())await expect(apply).toBeDisabled();await dialog.getByRole('button',{name:'取消',exact:true}).click();}
    await expect(page.getByLabel('消息正文',{exact:true})).toHaveValue('未决经理文件 · 构造');await page.getByRole('button',{name:'重试原请求',exact:true}).click();await page.getByRole('alertdialog',{name:'确认发送消息',exact:true}).getByRole('button',{name:'确认发送',exact:true}).click();await expect(page.getByRole('alertdialog')).toHaveCount(0);expect(requests).toHaveLength(2);expect(requests[1]).toBe(requests[0]);expect((await creativeJson(f.brand.owner.context,`${cp}/messages`)).items).toHaveLength(1);
  }finally{await f.close();}
});

test('two real conversations keep the guarded selected identity in the URL across reload and list return',async({browser})=>{
  const f=await creativeFixture(browser);
  try{
    const base=`${f.brand.wp}/messaging`,a=await creativeJson(f.brand.owner.context,`${base}/conversations`,'POST',{source_kind:'cooperation',source_id:f.coop.id});
    let service=await creativeJson(f.owner.context,`${f.wp}/marketplace/listings`,'POST',{kind:'service',payload:{title:'独立会话B · 构造',description:'仅用于双会话导航验收',content_type:'image',quantity:1,amount_minor:10000,delivery_days:7,revision_limit:1,due_date:null,options:[],media_ids:[]}});service=await creativeJson(f.owner.context,`${f.wp}/marketplace/listings/${service.id}/publish`,'POST',{version:service.version,rights_confirmed:true});
    const consultation=await creativeJson(f.brand.owner.context,`${f.brand.wp}/marketplace/consultations`,'POST',{service_id:service.id,service_version:service.published_version,brand_id:f.brand.brand.id,title:'另一个业务上下文',requirements:'构造请求',due_date:'2028-01-20',option_keys:[],request_id:crypto.randomUUID()}),b=await creativeJson(f.brand.owner.context,`${base}/conversations`,'POST',{source_kind:'consultation',source_id:consultation.id});
    const page=await f.brand.owner.context.newPage();page.setDefaultTimeout(10000);await page.goto(`/app/${f.brand.ws.id}/messages?conversation=${a.id}`);await page.getByLabel('消息正文',{exact:true}).fill('A的未发送草稿');await page.getByRole('button',{name:`打开 ${b.title}`,exact:true}).click();await page.getByRole('alertdialog',{name:'离开站内会话',exact:true}).getByRole('button',{name:'取消',exact:true}).click();await expect(page).toHaveURL(new RegExp(`conversation=${a.id}`));await expect(page.getByLabel('消息正文',{exact:true})).toHaveValue('A的未发送草稿');
    await page.getByRole('button',{name:`打开 ${b.title}`,exact:true}).click();await page.getByRole('alertdialog',{name:'离开站内会话',exact:true}).getByRole('button',{name:'确认放弃',exact:true}).click();await expect(page).toHaveURL(new RegExp(`conversation=${b.id}`));await expect(page.getByRole('article',{name:'会话详情',exact:true}).getByRole('heading',{name:b.title,exact:true})).toBeVisible();await page.reload();await expect(page.getByRole('article',{name:'会话详情',exact:true}).getByRole('heading',{name:b.title,exact:true})).toBeVisible();
    await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'返回会话列表',exact:true}).click();expect(new URL(page.url()).searchParams.has('conversation')).toBe(false);expect(new URL(page.url()).searchParams.has('source_id')).toBe(false);await page.reload();await expect(page.getByRole('article',{name:'会话详情',exact:true})).toHaveCount(0);
  }finally{await f.close();}
});

test('an older real read receipt delivered late cannot move the personal read label backwards',async({browser})=>{
  const f=await creativeFixture(browser);let release=()=>{};
  try{
    const base=`${f.brand.wp}/messaging`,conversation=await creativeJson(f.brand.owner.context,`${base}/conversations`,'POST',{source_kind:'cooperation',source_id:f.coop.id}),bp=`${base}/conversations/${conversation.id}`,cp=`${f.wp}/messaging/conversations/${conversation.id}`;
    await creativeJson(f.owner.context,`${cp}/messages`,'POST',{request_id:crypto.randomUUID(),text:'第一条需读消息'});
    const page=await f.brand.owner.context.newPage();page.setDefaultTimeout(10000);await page.clock.install();const gate=new Promise<void>(resolve=>{release=resolve;});let held=false;
    await page.route(`**/api/v1${bp}/read`,async route=>{if(route.request().postDataJSON().up_to_sequence===1&&!held){const actual=await route.fetch(),body=await actual.json();expect(body.read_sequence).toBe(1);held=true;await gate;return route.fulfill({response:actual,json:body});}return route.continue();});
    const oldReceipt=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/read')&&r.request().postDataJSON().up_to_sequence===1);
    await page.goto(`/app/${f.brand.ws.id}/messages?conversation=${conversation.id}`);await expect.poll(()=>held).toBe(true);
    for(const text of ['第二条消息','第三条消息'])await creativeJson(f.owner.context,`${cp}/messages`,'POST',{request_id:crypto.randomUUID(),text});
    await page.clock.runFor(15050);await expect(page.locator('.MessagingRead')).toContainText('本人已读至第3条');
    release();await (await oldReceipt).finished();await page.clock.runFor(50);await expect(page.locator('.MessagingRead')).toContainText('本人已读至第3条');expect((await creativeJson(f.brand.owner.context,`${base}/unread`)).unread_count).toBe(0);
  }finally{release();await f.close();}
});
