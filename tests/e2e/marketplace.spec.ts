import {test,expect,type BrowserContext} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {account,fixture,headers,capture} from './helpers/roles';

async function call(context:BrowserContext,path:string,method='GET',data?:unknown) {
  const response=await context.request.fetch(`/api/v1${path}`,{method,headers,data});
  expect(response.ok(),`${method} ${path}: ${response.status()}`).toBeTruthy();
  return response.json();
}
const payload=(title:string)=>({title,description:'构造演示内容，不是真实商业作品或承诺。',content_type:'image',quantity:2,amount_minor:10000,delivery_days:7,revision_limit:1,due_date:null,options:[],media_ids:[]});

test('republished service keeps an old consultation blocked after conflict refresh without rebinding its snapshot',async({browser})=>{
  const f=await fixture(browser),creator=await account(browser,'服务换版验收人');
  try {
    const cw=await call(creator.context,'/workspaces','POST',{name:'服务换版构造团队',kind:'creator'});
    const mp=`/workspaces/${cw.id}/marketplace`;
    let service=await call(creator.context,`${mp}/listings`,'POST',{kind:'service',payload:payload('换版服务 · 构造')});
    service=await call(creator.context,`${mp}/listings/${service.id}/publish`,'POST',{version:service.version,rights_confirmed:true});
    const consultation=await call(f.owner.context,`${f.wp}/marketplace/consultations`,'POST',{service_id:service.id,service_version:service.published_version,brand_id:f.brand.id,title:'旧服务咨询 · 构造',requirements:'原服务要求',due_date:'2028-01-20',option_keys:[],request_id:crypto.randomUUID()});
    let brief=await call(f.owner.context,`${f.base}/briefs/${consultation.brief_id}`);
    brief=await call(f.owner.context,`${f.base}/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
    const second=await call(f.owner.context,`${f.wp}/marketplace/consultations`,'POST',{service_id:service.id,service_version:service.published_version,brand_id:f.brand.id,title:'第二条旧服务咨询 · 构造',requirements:'同版要求',due_date:'2028-01-20',option_keys:[],request_id:crypto.randomUUID()});
    const secondBrief=await call(f.owner.context,`${f.base}/briefs/${second.brief_id}`);
    await call(f.owner.context,`${f.base}/briefs/${secondBrief.id}`,'PATCH',{version:secondBrief.version,status:'ready'});
    const page=await f.owner.context.newPage();await page.goto(`/app/${f.ws.id}/marketplace?tab=consultations`);
    await page.getByRole('button',{name:'邀请报价 旧服务咨询 · 构造',exact:true}).click();
    await call(creator.context,`${mp}/listings/${service.id}/publish`,'POST',{version:service.version,rights_confirmed:true});
    await page.getByRole('alertdialog').getByRole('button',{name:'确认邀请报价',exact:true}).click();
    await expect(page.getByRole('alertdialog').getByRole('button',{name:'确认邀请报价',exact:true})).toBeDisabled();
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    await expect(page.getByRole('link',{name:'核对当前服务',exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'邀请报价 旧服务咨询 · 构造',exact:true})).toBeDisabled();
    await page.getByRole('button',{name:'邀请报价 第二条旧服务咨询 · 构造',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认邀请报价',exact:true}).click();
    await expect(page.getByRole('alertdialog').getByRole('button',{name:'确认邀请报价',exact:true})).toBeDisabled();
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    await expect(page.getByRole('button',{name:'邀请报价 旧服务咨询 · 构造',exact:true})).toBeDisabled();
    await expect(page.getByRole('button',{name:'邀请报价 第二条旧服务咨询 · 构造',exact:true})).toBeDisabled();
    const retained=(await call(f.owner.context,`${f.wp}/marketplace/consultations`)).items.find((row:{id:string})=>row.id===consultation.id);
    expect(retained.service_version).toBe(consultation.service_version);expect(retained.cooperation_id).toBeNull();
  } finally {await f.owner.context.close();await creator.context.close();}
});

test('uncertain consultation recovers the same immutable request after reload and service unpublication',async({browser})=>{
  const f=await fixture(browser),creator=await account(browser,'重试协议验收人');
  try {
    const cw=await call(creator.context,'/workspaces','POST',{name:'重试协议构造团队',kind:'creator'});
    const mp=`/workspaces/${cw.id}/marketplace`;
    let listing=await call(creator.context,`${mp}/listings`,'POST',{kind:'service',payload:payload('结果不明服务 · 构造')});
    listing=await call(creator.context,`${mp}/listings/${listing.id}/publish`,'POST',{version:listing.version,rights_confirmed:true});
    const page=await f.owner.context.newPage();
    await page.goto(`/app/${f.ws.id}/marketplace?service=${listing.id}&revision=${listing.published_version}`);
    await page.getByLabel('所属品牌',{exact:true}).selectOption(f.brand.id);
    await page.getByLabel('需求标题',{exact:true}).fill('同一个不可变请求');
    await page.getByLabel('定制要求',{exact:true}).fill('第一次已确认的要求');
    await page.getByLabel('截止日期',{exact:true}).fill('2028-01-20');
    const path=`**/api/v1${f.wp}/marketplace/consultations`;
    let committedBody:unknown;
    await page.route(path,async route=>{
      if(route.request().method()!=='POST'){await route.continue();return;}
      committedBody=route.request().postDataJSON();
      const response=await route.fetch();expect(response.ok()).toBeTruthy();
      await route.fulfill({status:503,json:{error:{code:'service_unavailable',message:'结果未送达'}}});
    });
    await page.getByRole('button',{name:'核对并创建需求',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认创建定制需求',exact:true}).click();
    await expect(page.getByRole('button',{name:'重试原请求',exact:true})).toBeVisible();
    await expect(page.getByLabel('定制要求',{exact:true})).toHaveCount(0);
    expect((await call(f.owner.context,`${f.wp}/marketplace/consultations`)).total).toBe(1);
    await page.unrouteAll({behavior:'wait'});
    await call(creator.context,`${mp}/listings/${listing.id}/unpublish`,'POST',{version:listing.version});
    await page.reload();
    await expect(page.getByRole('button',{name:'重试原请求',exact:true})).toBeVisible();
    let retriedBody:unknown;
    await page.route(path,async route=>{retriedBody=route.request().postDataJSON();await route.continue();});
    await page.getByRole('button',{name:'重试原请求',exact:true}).click();
    await expect(page.getByText('同一个不可变请求',{exact:true}).first()).toBeVisible();
    expect(retriedBody).toEqual(committedBody);
    expect((await call(f.owner.context,`${f.wp}/marketplace/consultations`)).total).toBe(1);
  } finally {await f.owner.context.close();await creator.context.close();}
});

test('creator work editor uploads real images and explicitly republishes a new public snapshot',async({browser})=>{
  test.setTimeout(120000);
  const creator=await account(browser,'作品草稿验收人');
  const anonymous=await browser.newContext({baseURL:process.env.WEB_BASE_URL??'http://127.0.0.1:9001'});
  try {
    const cw=await call(creator.context,'/workspaces','POST',{name:'作品编辑验收团队',kind:'creator'});
    const mp=`/workspaces/${cw.id}/marketplace`;
    const page=await creator.context.newPage();await page.goto(`/app/${cw.id}/marketplace?tab=work`);
    await page.getByRole('button',{name:'新建作品',exact:true}).click();
    let editor=page.getByRole('dialog',{name:'新建作品',exact:true});
    await editor.getByLabel('标题',{exact:true}).fill('露营展示图 · 测试公开作品');
    await editor.getByLabel('公开说明',{exact:true}).fill('构造展示素材，用于验证发布权限，不是真实客户作品。');
    await editor.getByLabel('上传公开图片',{exact:true}).setInputFiles('apps/web/public/design-lab/mountain.jpg');
    await expect(editor.locator('img')).toHaveCount(1);
    await expect.poll(()=>editor.locator('img').evaluate((img:HTMLImageElement)=>img.naturalWidth)).toBeGreaterThan(0);
    await editor.getByRole('button',{name:'保存草稿',exact:true}).click();
    await expect(editor).toHaveCount(0);
    const draft=(await call(creator.context,`${mp}/listings?kind=work`)).items[0];
    const oldImage=draft.draft.media_ids[0];
    await page.getByRole('button',{name:'发布露营展示图 · 测试公开作品',exact:true}).click();
    const publish=page.getByRole('dialog',{name:'发布作品',exact:true});
    await publish.getByRole('button',{name:'取消',exact:true}).click();
    expect((await anonymous.request.get(`/api/v1/marketplace/listings/${draft.id}`)).status()).toBe(404);
    await page.getByRole('button',{name:'发布露营展示图 · 测试公开作品',exact:true}).click();
    await publish.getByRole('checkbox').check();await publish.getByRole('button',{name:'确认发布',exact:true}).click();
    await expect(publish).toHaveCount(0);
    expect((await call(anonymous,`/marketplace/listings/${draft.id}`)).payload.title).toBe('露营展示图 · 测试公开作品');
    await capture(page,'marketplace-creator-real');
    await page.getByRole('button',{name:'编辑露营展示图 · 测试公开作品',exact:true}).click();
    editor=page.getByRole('dialog',{name:'编辑作品',exact:true});
    await editor.getByLabel('标题',{exact:true}).fill('林间展示图 · 测试公开作品');
    await editor.getByRole('button',{name:'移除图片 1',exact:true}).click();
    await editor.getByLabel('上传公开图片',{exact:true}).setInputFiles('apps/web/public/design-lab/forest.jpg');
    await expect(editor.locator('img')).toHaveCount(1);
    await editor.getByRole('button',{name:'保存草稿',exact:true}).click();await expect(editor).toHaveCount(0);
    expect((await call(anonymous,`/marketplace/listings/${draft.id}`)).payload.title).toBe('露营展示图 · 测试公开作品');
    expect((await anonymous.request.get(`/api/v1/marketplace/listings/${draft.id}/media/${oldImage}`)).status()).toBe(200);
    await page.getByRole('button',{name:'发布林间展示图 · 测试公开作品',exact:true}).click();
    await publish.getByRole('checkbox').check();await publish.getByRole('button',{name:'确认发布',exact:true}).click();await expect(publish).toHaveCount(0);
    expect((await call(anonymous,`/marketplace/listings/${draft.id}`)).payload.title).toBe('林间展示图 · 测试公开作品');
    expect((await anonymous.request.get(`/api/v1/marketplace/listings/${draft.id}/media/${oldImage}`)).status()).toBe(404);
  } finally {await creator.context.close();await anonymous.close();}
});

test('brand public summary is prepared separately and only managers can publish it',async({browser})=>{
  const f=await fixture(browser);const member=await f.invite('member'),viewer=await f.invite('viewer');
  try {
    let brief=await call(f.owner.context,`${f.base}/briefs`,'POST',{brand_id:f.brand.id,title:'公开摘要源需求',objective:'内部目的',audience:'保密的受众信息',requirements:'保密的制作细则',channel:'website',content_type:'image',quantity:3,due_date:'2028-01-20',budget_minor:30000});
    brief=await call(f.owner.context,`${f.base}/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
    const page=await f.owner.context.newPage();await page.goto(`/app/${f.ws.id}/marketplace?tab=demands`);
    await page.getByRole('button',{name:'新建公开需求',exact:true}).click();
    const editor=page.getByRole('dialog',{name:'新建公开需求',exact:true});
    await editor.getByLabel('关联需求简报',{exact:true}).selectOption(brief.id);
    await editor.getByLabel('公开标题',{exact:true}).fill('三张商品图公开招募 · 页面验收');
    await editor.getByLabel('公开摘要',{exact:true}).fill('仅公开的招募说明。');
    await editor.getByRole('button',{name:'核对并保存草稿',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认保存草稿',exact:true}).click();
    await expect(editor).toHaveCount(0);
    await expect(page.getByRole('button',{name:'发布需求 三张商品图公开招募 · 页面验收',exact:true})).toBeVisible();
    const listing=(await call(f.owner.context,`${f.wp}/marketplace/listings?kind=demand`)).items[0];
    await page.getByRole('button',{name:'发布需求 三张商品图公开招募 · 页面验收',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await member.context.request.get(`/api/v1/marketplace/listings/${listing.id}`)).status()).toBe(404);
    await page.getByRole('button',{name:'发布需求 三张商品图公开招募 · 页面验收',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认发布需求',exact:true}).click();
    await expect(page.getByRole('link',{name:'查看公开页',exact:true})).toBeVisible();
    const published=await call(member.context,`/marketplace/listings/${listing.id}`);
    expect(JSON.stringify(published)).not.toContain('保密的');
    const mp=await member.context.newPage();await mp.goto(page.url());
    await expect(mp.getByRole('button',{name:'新建公开需求',exact:true})).toBeVisible();
    await expect(mp.getByRole('button',{name:/^发布需求 /})).toHaveCount(0);
    const vp=await viewer.context.newPage();await vp.goto(page.url());
    await expect(vp.getByRole('button',{name:'新建公开需求',exact:true})).toHaveCount(0);
    await expect(vp.getByRole('button',{name:/^编辑公开需求 /})).toHaveCount(0);
    await capture(page,'marketplace-brand-publish');
  } finally {for(const u of [f.owner,member,viewer])await u.context.close();}
});

test('anonymous discovery is a usable browsing page, not a login wall',async({browser})=>{
  const context=await browser.newContext({baseURL:process.env.WEB_BASE_URL??'http://127.0.0.1:9001'});
  try {
    const page=await context.newPage();await page.goto('/discover');
    await expect(page.getByRole('heading',{name:'发现作品与服务',exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'作品',exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'服务套餐',exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'公开需求',exact:true})).toBeVisible();
    await expect(page.locator('.market-pagination')).toBeVisible();
    for(const img of await page.locator('.market-gallery img').all()) {
      await img.scrollIntoViewIfNeeded();
      await expect.poll(()=>img.evaluate((image:HTMLImageElement)=>image.naturalWidth)).toBeGreaterThan(0);
    }
    await page.evaluate(()=>window.scrollTo(0,0));
    await capture(page,'marketplace-public-list');
  } finally {await context.close();}
});

test('public service options create a private brief and a separately confirmed invitation, never an automatic order',async({browser})=>{
  test.setTimeout(120000);
  const f=await fixture(browser),creator=await account(browser,'作品服务发布人');
  const anonymous=await browser.newContext({baseURL:process.env.WEB_BASE_URL??'http://127.0.0.1:9001'});
  let releaseCreation:(()=>void)|undefined;
  try {
    const cw=await call(creator.context,'/workspaces','POST',{name:'构造商品摄影工作室',kind:'creator'});
    const mp=`/workspaces/${cw.id}/marketplace`;
    const upload=await creator.context.request.post(`/api/v1${mp}/uploads`,{headers,multipart:{file:{name:'public-demo.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/mountain.jpg')}}});
    expect(upload.status()).toBe(201);const image=(await upload.json()).id;
    let work=await call(creator.context,`${mp}/listings`,'POST',{kind:'work',payload:{...payload('公开露营摄影 · 构造'),media_ids:[image]}});
    expect((await anonymous.request.get(`/api/v1/marketplace/listings/${work.id}`)).status()).toBe(404);
    work=await call(creator.context,`${mp}/listings/${work.id}/publish`,'POST',{version:work.version,rights_confirmed:true});
    const visible=await call(anonymous,`/marketplace/listings/${work.id}`);
    expect(JSON.stringify(visible)).not.toContain(creator.email);
    expect((await anonymous.request.get(`/api/v1/marketplace/listings/${work.id}/media/${image}`)).status()).toBe(200);
    let service=await call(creator.context,`${mp}/listings`,'POST',{kind:'service',payload:{...payload('两张商品图套餐 · 构造'),media_ids:[image],options:[{key:'rush',label:'加急制作',amount_minor:2500}]}});
    service=await call(creator.context,`${mp}/listings/${service.id}/publish`,'POST',{version:service.version,rights_confirmed:true});
    const publicVersion=service.published_version;
    const page=await f.owner.context.newPage();await page.goto(`/discover/${service.id}`);
    await expect(page.getByRole('heading',{name:'两张商品图套餐 · 构造',exact:true})).toBeVisible();
    await page.getByLabel('办理工作区',{exact:true}).selectOption(f.ws.id);
    await page.getByRole('link',{name:'发起定制需求',exact:true}).click();
    await page.getByLabel('所属品牌',{exact:true}).selectOption(f.brand.id);
    await page.getByLabel('需求标题',{exact:true}).fill('从服务套餐定制商品图');
    await page.getByLabel('定制要求',{exact:true}).fill('保留商品外观，以套餐为参考核对最终报价。');
    await page.getByLabel('截止日期',{exact:true}).fill('2028-01-20');
    await page.getByLabel('加急制作',{exact:true}).check();
    await expect(page.getByText('¥125.00',{exact:true}).first()).toBeVisible();
    await page.getByRole('button',{name:'核对并创建需求',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await call(f.owner.context,`${f.wp}/marketplace/consultations`)).total).toBe(0);
    const creationGate=new Promise<void>(resolve=>{releaseCreation=resolve;});
    await page.route(`**/api/v1${f.wp}/marketplace/consultations`,async route=>{if(route.request().method()==='POST')await creationGate;await route.continue();});
    await page.getByRole('button',{name:'核对并创建需求',exact:true}).click();
    const created=page.waitForResponse(response=>response.request().method()==='POST'&&response.url().endsWith(`/api/v1${f.wp}/marketplace/consultations`));
    await page.getByRole('alertdialog').getByRole('button',{name:'确认创建定制需求',exact:true}).click();
    await expect(page.getByRole('heading',{name:'核对需求创建结果',exact:true})).toBeVisible();
    await expect(page.getByText('从服务套餐定制商品图',{exact:true}).first()).toBeVisible();
    expect((await call(f.owner.context,`${f.wp}/marketplace/consultations`)).total).toBe(0);
    releaseCreation?.();expect((await created).ok()).toBe(true);
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/marketplace\\?tab=consultations$`));
    await expect(page.getByText('从服务套餐定制商品图',{exact:true}).first()).toBeVisible();
    const consultation=(await call(f.owner.context,`${f.wp}/marketplace/consultations`)).items[0];
    expect(consultation.reference_amount_minor).toBe(12500);expect(consultation.cooperation_id).toBeNull();
    expect(consultation.service_version).toBe(publicVersion);
    let brief=await call(f.owner.context,`${f.base}/briefs/${consultation.brief_id}`);
    expect(brief.status).toBe('draft');expect(brief.quantity).toBe(2);expect(brief.allocated_quantity).toBe(0);
    expect((await creator.context.request.get(`/api/v1${f.wp}/marketplace/consultations/${consultation.id}`)).status()).toBe(404);
    brief=await call(f.owner.context,`${f.base}/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
    await page.goto(`/app/${f.ws.id}/marketplace?tab=consultations`);
    await expect(page.getByText('待立项',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'邀请报价 从服务套餐定制商品图',exact:true}).click();
    brief=await call(f.owner.context,`${f.base}/briefs/${brief.id}`,'PATCH',{version:brief.version,title:'核对后商品图需求'});
    await page.getByRole('alertdialog').getByRole('button',{name:'确认邀请报价',exact:true}).click();
    await expect(page.getByRole('alertdialog').getByRole('button',{name:'确认邀请报价',exact:true})).toBeDisabled();
    expect((await call(f.owner.context,`${f.wp}/marketplace/consultations`)).items[0].cooperation_id).toBeNull();
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    await page.getByRole('button',{name:'邀请报价 核对后商品图需求',exact:true}).click();
    await expect(page.getByRole('alertdialog')).toContainText('核对后商品图需求');
    await page.getByRole('alertdialog').getByRole('button',{name:'确认邀请报价',exact:true}).click();
    await expect(page.getByRole('link',{name:'查看合作邀请',exact:true}).first()).toBeVisible();
    const invited=(await call(f.owner.context,`${f.wp}/marketplace/consultations`)).items[0];
    const coop=await call(creator.context,`/workspaces/${cw.id}/cooperations/${invited.cooperation_id}`);
    expect(coop.status).toBe('pending');expect(coop.project_id).toBeNull();
    expect((await call(f.owner.context,`${f.base}/briefs/${brief.id}`)).allocated_quantity).toBe(0);
    await call(creator.context,`${mp}/listings/${work.id}/unpublish`,'POST',{version:work.version});
    expect((await anonymous.request.get(`/api/v1/marketplace/listings/${work.id}/media/${image}`)).status()).toBe(404);
    await capture(page,'marketplace-service-consultation');
  } finally {releaseCreation?.();await f.owner.context.close();await creator.context.close();await anonymous.close();}
});

test('published demand receives a private application and routes to the existing invitation flow without sharing other applicants',async({browser})=>{
  test.setTimeout(120000);
  const f=await fixture(browser),a=await account(browser,'公开需求申请人'),b=await account(browser,'其他创作者');
  try {
    const aw=await call(a.context,'/workspaces','POST',{name:'申请影像团队',kind:'creator'});
    const bw=await call(b.context,'/workspaces','POST',{name:'隔离影像团队',kind:'creator'});
    let brief=await call(f.owner.context,`${f.base}/briefs`,'POST',{brand_id:f.brand.id,title:'五张图片公开招募 · 构造',objective:'公开招募',requirements:'图片制作',audience:'内部受众不公开',channel:'website',content_type:'image',quantity:5,due_date:'2028-01-20',budget_minor:20000});
    brief=await call(f.owner.context,`${f.base}/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
    const mp=`${f.wp}/marketplace`;
    let listing=await call(f.owner.context,`${mp}/listings`,'POST',{kind:'demand',brief_id:brief.id,payload:{...payload('五张商品图招募 · 公开摘要'),quantity:5,description:'只公开这段需求，不公开内部受众。',due_date:'2028-01-20'}});
    listing=await call(f.owner.context,`${mp}/listings/${listing.id}/publish`,'POST',{version:listing.version,rights_confirmed:true});
    const publicItem=await call(a.context,`/marketplace/listings/${listing.id}`);
    expect(JSON.stringify(publicItem)).not.toContain('内部受众不公开');
    const page=await a.context.newPage();await page.goto(`/discover/${listing.id}`);
    await page.getByLabel('办理工作区',{exact:true}).selectOption(aw.id);
    await page.getByRole('link',{name:'申请承接',exact:true}).click();
    await page.getByLabel('申请数量',{exact:true}).fill('2');
    await page.getByLabel('申请说明',{exact:true}).fill('可以完成两张商品图，具体条款后续报价。');
    await page.getByRole('button',{name:'核对申请',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认提交申请',exact:true}).click();
    await expect(page.getByRole('article').getByText('待处理',{exact:true})).toBeVisible();
    const app=(await call(a.context,`/workspaces/${aw.id}/marketplace/applications`)).items[0];
    expect((await call(b.context,`/workspaces/${bw.id}/marketplace/applications`)).total).toBe(0);
    expect((await b.context.request.post(`/api/v1/workspaces/${bw.id}/marketplace/applications/${app.id}/withdraw`,{headers,data:{version:app.version}})).status()).toBe(404);
    const bp=await f.owner.context.newPage();await bp.goto(`/app/${f.ws.id}/marketplace?listing=${listing.id}`);
    await expect(bp.getByText('申请影像团队',{exact:true}).first()).toBeVisible();
    await bp.getByRole('button',{name:'邀请报价 申请影像团队',exact:true}).click();
    await bp.getByRole('alertdialog').getByRole('button',{name:'确认邀请报价',exact:true}).click();
    await expect(bp.getByRole('article').getByText('已邀请报价',{exact:true})).toBeVisible();
    const invited=(await call(f.owner.context,`${mp}/listings/${listing.id}/applications`)).items[0];
    expect(invited.status).toBe('invited');expect(invited.cooperation_id).toBeTruthy();
    expect((await call(a.context,`/workspaces/${aw.id}/cooperations/${invited.cooperation_id}`)).status).toBe('pending');
    expect((await call(f.owner.context,`${f.base}/briefs/${brief.id}`)).allocated_quantity).toBe(0);
    await capture(bp,'marketplace-demand-applications');
  } finally {for(const user of [f.owner,a,b])await user.context.close();}
});
