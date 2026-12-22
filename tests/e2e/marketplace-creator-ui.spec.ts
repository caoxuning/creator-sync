// Isolated real React UI + mocked HTTP contract. No database/integration claim.
import {test,expect,type Page} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

type Payload = {title:string;description:string;content_type:string;quantity:number;amount_minor:number;delivery_days:number;revision_limit:number;due_date:string|null;options:{key:string;label:string;amount_minor:number}[];media_ids:string[]};
type Listing = {id:string;workspace_id:string;kind:string;version:number;status:string;published_version:number|null;draft:Payload;published:unknown;brief_id:null;demand_version:null;created_at:string;updated_at:string};
let harness:{origin:string;close:()=>Promise<void>};
const uploadImages=new WeakMap<Page,Buffer>();
const clientErrors=new WeakMap<Page,string[]>();
test.beforeEach(async({page})=>{const errors:string[]=[];clientErrors.set(page,errors);page.on('pageerror',error=>errors.push(error.message));});
test.afterEach(async({page})=>{expect(clientErrors.get(page)).toEqual([]);});
test.beforeAll(async()=>{
  // Keep the Node ESM harness outside Playwright's CommonJS transform hook.
  const load=new Function('url','return import(url)');
  const module:{startCreatorHarness:()=>Promise<typeof harness>}=await load(pathToFileURL(path.resolve('apps/web/tests/marketplace-creator-contract.test.mjs')).href);
  harness=await module.startCreatorHarness();
});
test.afterAll(async()=>{await harness?.close();});
const blank:Payload={title:'样片草稿',description:'仅用于 UI 合同验收',content_type:'image',quantity:1,amount_minor:10001,delivery_days:7,revision_limit:2,due_date:null,options:[],media_ids:[]};
function listing(kind='work'):Listing{return {id:'listing-1',workspace_id:'creator-fixture',kind,version:3,status:'draft',published_version:null,draft:{...blank,options:[],media_ids:[]},published:null,brief_id:null,demand_version:null,created_at:'2026-11-01T10:00:00Z',updated_at:'2026-11-01T10:00:00Z'};}
async function fixture(page:Page,initial:Listing[]=[]) {
  // Explicit test-only uploaded raster, not a stock/default marketplace asset.
  const imagePage=await page.context().newPage();
  await imagePage.setContent('<main style="width:240px;height:180px;background:#d9e95c;display:grid;place-content:center;font:700 28px sans-serif;color:#252622;box-shadow:inset 0 -36px #62645c">UI TEST<br>UPLOAD</main>');
  const uploadedImage=await imagePage.locator('main').screenshot({animations:'disabled'});await imagePage.close();uploadImages.set(page,uploadedImage);
  let items=structuredClone(initial), conflict=false, failLoad=false, failUpload=false, delay=0;
  const writes:{path:string;method:string;body:unknown}[]=[];
  const uploads:{contentType:string;multipart:boolean}[]=[];
  await page.route('**/api/v1/**',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();
    const json=(data:unknown,status=200)=>route.fulfill({status,json:data});
    if(method==='GET'&&path.endsWith('/listings')){const filtered=items.filter(x=>x.kind===url.searchParams.get('kind')),offset=Number(url.searchParams.get('offset'));return failLoad?json({error:{code:'database_unavailable'}},503):json({items:filtered.slice(offset,offset+24),total:filtered.length});}
    if(method==='GET'&&path.endsWith('/marketplace/service-categories'))return json({items:[]});
    if(method==='GET'&&path.includes('/media/'))return route.fulfill({contentType:'image/png',body:uploadedImage});
    if(method==='GET')return json(items.find(x=>path.endsWith(x.id))??{},items.length?200:404);
    const body=path.endsWith('/uploads')?null:req.postDataJSON();writes.push({path,method,body});
    if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
    if(path.endsWith('/uploads')){uploads.push({contentType:req.headers()['content-type'],multipart:req.postDataBuffer()?.includes(Buffer.from('name="file"'))??false});return failUpload?json({error:{code:'invalid_image'}},422):json({id:`media-${writes.length}`,filename:'test-upload.png',width:240,height:180,mime_type:'image/png'});}
    if(conflict)return json({error:{code:'marketplace_version_conflict'}},409);
    if(method==='POST'&&path.endsWith('/listings')){const next={...listing(body.kind),version:1,draft:body.payload};items=[next,...items];return json(next,201);}
    const current=items[0];
    if(method==='PATCH'){items[0]={...current,version:current.version+1,draft:body.payload};return json(items[0]);}
    const published=path.endsWith('/publish');
    items[0]={...current,version:current.version+1,status:published?'published':'draft',published_version:published?current.version+1:null};return json(items[0]);
  });
  return {writes,uploads,setConflict:(value:boolean)=>{conflict=value;},setLoadError:(value:boolean)=>{failLoad=value;},setUploadError:(value:boolean)=>{failUpload=value;},setDelay:(value:number)=>{delay=value;}};
}
async function open(page:Page,query=''){await page.goto(`${harness.origin}/?${query}`);}
async function editor(page:Page){return page.getByRole('dialog',{name:/编辑|新建/});}
async function upload(page:Page,count=1){const buffer=uploadImages.get(page);if(!buffer)throw Error('Upload fixture missing');await page.getByLabel('上传公开图片',{exact:true}).setInputFiles(Array.from({length:count},(_,i)=>({name:`test-${i}.png`,mimeType:'image/png',buffer})));}

type Trace={path:string;aborted:boolean;jsonRead:boolean};
type LifecycleWindow=Window&{creatorTrace:Trace[];creatorSaved:number};
async function ignoreFetchAbort(page:Page){
  await page.addInitScript(()=>{
    const scope=window as LifecycleWindow;scope.creatorTrace=[];scope.creatorSaved=0;
    window.addEventListener('creator-fixture-saved',()=>scope.creatorSaved++);
    const fetch=window.fetch.bind(window);
    window.fetch=async(input,init)=>{
      const entry:Trace={path:String(input),aborted:init?.signal?.aborted??false,jsonRead:false};scope.creatorTrace.push(entry);
      init?.signal?.addEventListener('abort',()=>{entry.aborted=true;},{once:true});
      // Deliberately ignore cancellation: component lifetime guards must still work.
      const response=await fetch(input,{...init,signal:undefined});const json=response.json.bind(response);
      response.json=async()=>{try{return await json();}finally{entry.jsonRead=true;}};
      return response;
    };
  });
}
async function settleLateResponse(page:Page,path:string){
  await page.waitForFunction(path=>(window as LifecycleWindow).creatorTrace.some(entry=>entry.path===path&&entry.jsonRead),path);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
}

test('unmount during delayed first upload sends no second file even when fetch ignores abort',async({page})=>{
  await ignoreFetchAbort(page);await fixture(page);
  let release=()=>{},count=0;const held=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/marketplace/uploads',async route=>{count++;if(count===1){await held;await route.fulfill({json:{id:'first-upload',filename:'first.png',width:240,height:180,mime_type:'image/png'}});}else await route.fallback();});
  await open(page);await page.getByRole('button',{name:'新建作品',exact:true}).click();
  try{
    const first=page.waitForRequest(request=>request.url().endsWith('/marketplace/uploads'));await upload(page,2);await first;
    await page.evaluate(()=>window.dispatchEvent(new Event('creator-fixture-unmount')));await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.locator('.mc-root')).toHaveCount(0);
    release();await settleLateResponse(page,'/api/v1/workspaces/creator-fixture/marketplace/uploads');
    expect(count).toBe(1);expect(await page.evaluate(()=>(window as LifecycleWindow).creatorTrace.find(entry=>entry.path.endsWith('/uploads'))?.aborted)).toBe(true);
  }finally{release();}
});

test('unmount suppresses late save callback even if the dispatched POST still commits',async({page})=>{
  await ignoreFetchAbort(page);await fixture(page);let release=()=>{};const held=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/marketplace/listings',async route=>{if(route.request().method()!=='POST')return route.fallback();await held;return route.fulfill({json:{...listing(),version:1}});});
  await open(page,'editor=1');await page.getByLabel('标题',{exact:true}).fill('离开前提交的草稿');
  try{
    const request=page.waitForRequest(request=>request.method()==='POST'&&request.url().endsWith('/listings'));await page.getByRole('button',{name:'保存草稿',exact:true}).click();await request;
    await page.evaluate(()=>window.dispatchEvent(new Event('creator-fixture-unmount')));await expect(page.getByRole('dialog')).toHaveCount(0);
    release();await settleLateResponse(page,'/api/v1/workspaces/creator-fixture/marketplace/listings');
    expect(await page.evaluate(()=>(window as LifecycleWindow).creatorSaved)).toBe(0);expect(await page.evaluate(()=>(window as LifecycleWindow).creatorTrace.find(entry=>entry.path.endsWith('/listings'))?.aborted)).toBe(true);
  }finally{release();}
});

for(const action of ['edit','publish'] as const)test(`unmount aborts ${action} request and ignores its late response`,async({page})=>{
  await ignoreFetchAbort(page);const item=listing();item.draft.media_ids=['uploaded-1'];await fixture(page,[item]);
  let release=()=>{};const held=new Promise<void>(resolve=>{release=resolve;});const suffix=`/listings/listing-1${action==='publish'?'/publish':''}`;
  await page.route(`**${suffix}`,async route=>{await held;await route.fulfill({json:{...item,version:4,status:action==='publish'?'published':'draft'}});});
  await open(page);
  try{
    const request=page.waitForRequest(request=>request.url().endsWith(suffix));
    await page.getByRole('button',{name:action==='edit'?'编辑样片草稿':'发布样片草稿',exact:true}).click();
    if(action==='publish'){await page.getByRole('checkbox').check();await page.getByRole('button',{name:'确认发布',exact:true}).click();}await request;
    await page.evaluate(()=>window.dispatchEvent(new Event('creator-fixture-unmount')));await expect(page.locator('.mc-root')).toHaveCount(0);
    release();await settleLateResponse(page,`/api/v1/workspaces/creator-fixture/marketplace${suffix}`);
    await expect(page.getByRole('dialog')).toHaveCount(0);expect(await page.evaluate(suffix=>(window as LifecycleWindow).creatorTrace.find(entry=>entry.path.endsWith(suffix))?.aborted,suffix)).toBe(true);
  }finally{release();}
});

test('quantity rows use human content units rather than generic packages',async({page})=>{
  const values=[['image','图片','张'],['detail_page','详情页','套'],['short_video','短视频','条'],['article','文章','篇']];
  await fixture(page,values.map(([type])=>({...listing(),id:`listing-${type}`,draft:{...blank,title:`数量 ${type}`,content_type:type,quantity:3}})));await open(page);
  for(const [,label,unit] of values)await expect(page.getByText(`${label} · 3 ${unit} · 7 天 · 修改 2 次`,{exact:true})).toBeVisible();
});

test('empty is truthful; new work uploads and saves exact create contract, edits use version',async({page})=>{
  const f=await fixture(page);await open(page);
  await expect(page.getByText('暂无作品')).toBeVisible();await expect(page.locator('img')).toHaveCount(0);
  await page.getByRole('button',{name:'新建作品',exact:true}).click();
  const form=await editor(page);await form.getByLabel('标题',{exact:true}).fill('真实上传作品');
  await form.getByLabel('参考价格（元）',{exact:true}).fill('100.01');await upload(page);
  await expect(form.locator('img')).toHaveCount(1);
  await form.getByRole('button',{name:'保存草稿',exact:true}).click();
  await expect(form).toHaveCount(0);await expect(page.getByRole('heading',{name:'真实上传作品',exact:true})).toBeVisible();
  expect(f.writes[0].path.endsWith('/marketplace/uploads')).toBe(true);
  expect(f.uploads[0].contentType).toContain('multipart/form-data; boundary=');expect(f.uploads[0].multipart).toBe(true);
  expect(f.writes[1].body).toMatchObject({kind:'work',payload:{title:'真实上传作品',amount_minor:10001,media_ids:['media-1']}});
  await page.getByRole('button',{name:'编辑真实上传作品',exact:true}).click();await (await editor(page)).getByLabel('标题',{exact:true}).fill('修订草稿');
  await page.getByRole('button',{name:'保存草稿',exact:true}).click();expect(f.writes.at(-1)).toMatchObject({method:'PATCH',body:{version:1,payload:{title:'修订草稿'}}});
});

test('over-cap batch makes no request; upload failure preserves draft and permits retry',async({page})=>{
  const f=await fixture(page);await open(page);await page.getByRole('button',{name:'新建作品',exact:true}).click();const form=await editor(page);
  await form.getByLabel('标题',{exact:true}).fill('未保存上传草稿');await upload(page,11);await expect(form.getByRole('alert')).toContainText('10');expect(f.writes).toHaveLength(0);
  f.setUploadError(true);await upload(page);await expect(form.getByRole('alert')).toContainText('有效');await expect(form.getByLabel('标题',{exact:true})).toHaveValue('未保存上传草稿');await expect(form.locator('img')).toHaveCount(0);
  f.setUploadError(false);await upload(page);await expect(form.locator('img')).toHaveCount(1);await expect(form.getByRole('button',{name:'保存草稿',exact:true})).toBeEnabled();await page.keyboard.press('Escape');
  expect(f.writes.every(write=>write.path.endsWith('/uploads'))).toBe(true);await expect(page.getByRole('button',{name:'新建作品',exact:true})).toBeFocused();
});

test('manager confirmation requires rights ack; cancellation no write; errors retained and duplicate blocked',async({page})=>{
  const item=listing();item.draft.media_ids=['uploaded-1'];const f=await fixture(page,[item]);await open(page);
  await page.getByRole('button',{name:'发布样片草稿',exact:true}).click();let dialog=page.getByRole('dialog',{name:'发布作品',exact:true});
  await expect(dialog.getByRole('button',{name:'确认发布',exact:true})).toBeDisabled();
  await dialog.getByRole('button',{name:'取消',exact:true}).click();expect(f.writes).toHaveLength(0);
  await page.getByRole('button',{name:'发布样片草稿',exact:true}).click();
  await dialog.getByRole('checkbox').check();f.setConflict(true);await dialog.getByRole('button',{name:'确认发布',exact:true}).click();
  await expect(dialog.getByRole('alert')).toContainText('版本');expect(f.writes.at(-1)?.body).toEqual({version:3,rights_confirmed:true});
  await expect(dialog.getByRole('button',{name:'刷新并重新核对',exact:true})).toBeVisible();
  await dialog.getByRole('button',{name:'取消',exact:true}).click();
  f.setConflict(false);f.setDelay(300);await page.getByRole('button',{name:'发布样片草稿',exact:true}).click();await dialog.getByRole('checkbox').check();await dialog.getByRole('button',{name:'确认发布',exact:true}).click();await expect(dialog.getByRole('button',{name:'处理中...',exact:true})).toBeDisabled();
  await expect(dialog).toHaveCount(0);expect(f.writes).toHaveLength(2);
  await page.getByRole('button',{name:'下架样片草稿',exact:true}).click();dialog=page.getByRole('dialog',{name:'下架作品',exact:true});
  await dialog.getByRole('button',{name:'取消',exact:true}).click();expect(f.writes).toHaveLength(2);
  await page.getByRole('button',{name:'下架样片草稿',exact:true}).click();await dialog.getByRole('button',{name:'确认下架',exact:true}).click();
  await expect(dialog).toHaveCount(0);expect(f.writes.at(-1)?.body).toEqual({version:4});
});

test('role matrix: member work draft only, member service and viewer read only',async({page})=>{
  await fixture(page,[listing(),listing('service')]);await open(page,'role=member');
  await expect(page.getByRole('button',{name:'新建作品',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'发布样片草稿',exact:true})).toHaveCount(0);
  await open(page,'role=member&kind=service');await expect(page.getByRole('button',{name:/新建|编辑|发布|下架/})).toHaveCount(0);
  await open(page,'role=viewer');await expect(page.getByRole('button',{name:/新建|编辑|发布|下架/})).toHaveCount(0);await expect(page.getByRole('heading',{name:'样片草稿',exact:true})).toBeVisible();
});

test('service creates without invented images; pagination preserves the selected kind and offset',async({page})=>{
  const f=await fixture(page);await open(page,'kind=service');await page.getByRole('button',{name:'新建服务套餐',exact:true}).click();const form=await editor(page);
  await form.getByLabel('标题',{exact:true}).fill('无图服务套餐');await form.getByLabel('套餐数量',{exact:true}).fill('4');await form.getByLabel('交付周期（天）',{exact:true}).fill('10');await form.getByLabel('修改次数',{exact:true}).fill('0');await form.getByLabel('截止日期',{exact:true}).fill('2027-01-20');await form.getByLabel('内容类型',{exact:true}).selectOption('article');
  await form.getByRole('button',{name:'保存草稿',exact:true}).click();await expect(form).toHaveCount(0);expect(f.writes[0].body).toMatchObject({kind:'service',payload:{quantity:4,delivery_days:10,revision_limit:0,due_date:'2027-01-20',content_type:'article',media_ids:[]}});
  await expect(page.locator('img')).toHaveCount(0);await expect(page.getByRole('button',{name:'发布无图服务套餐',exact:true})).toBeEnabled();
  await page.unroute('**/api/v1/**');
  const items=Array.from({length:25},(_,index)=>({...listing('service'),id:`service-${index}`,draft:{...blank,title:`服务 ${index}`}}));await fixture(page,items);await open(page,'kind=service');await expect(page.locator('.mc-row')).toHaveCount(24);
  const next=page.waitForRequest(request=>request.url().includes('/listings?kind=service&limit=24&offset=24'));await page.getByRole('button',{name:'下一页',exact:true}).click();await next;await expect(page.locator('.mc-row')).toHaveCount(1);await expect(page.getByRole('heading',{name:'服务 24',exact:true})).toBeVisible();await page.getByRole('button',{name:'上一页',exact:true}).click();await expect(page.locator('.mc-row')).toHaveCount(24);
});

test('service options keep keys through delete/edit; uploads stop at ten; failed patch retains form',async({page})=>{
  const f=await fixture(page,[listing('service')]);await open(page,'kind=service');await page.getByRole('button',{name:'编辑样片草稿',exact:true}).click();
  const form=await editor(page);await form.getByRole('button',{name:'添加可选项',exact:true}).click();await form.getByLabel('可选项名称 1',{exact:true}).fill('源文件');
  await form.getByLabel('可选项价格（元）1',{exact:true}).fill('0.29');await form.getByRole('button',{name:'添加可选项',exact:true}).click();await form.getByLabel('可选项名称 2',{exact:true}).fill('加急');
  await form.getByRole('button',{name:'保存草稿',exact:true}).click();
  const first=f.writes.at(-1)?.body as {payload:{options:{key:string}[]}};const key=first.payload.options[1].key;
  await page.getByRole('button',{name:'编辑样片草稿',exact:true}).click();await page.getByRole('button',{name:'移除可选项 1',exact:true}).click();
  f.setConflict(true);await page.getByRole('button',{name:'保存草稿',exact:true}).click();await expect(form.getByRole('alert')).toBeVisible();await expect(form.getByLabel('可选项名称 1',{exact:true})).toHaveValue('加急');
  const last=f.writes.at(-1)?.body as {payload:{options:{key:string}[]}};expect(last.payload.options[0].key).toBe(key);
  f.setConflict(false);for(let i=1;i<12;i++)await form.getByRole('button',{name:'添加可选项',exact:true}).click();await expect(form.getByRole('button',{name:'添加可选项',exact:true})).toBeDisabled();
  await upload(page,10);await expect(form.locator('img')).toHaveCount(10);await expect(form.getByLabel('上传公开图片',{exact:true})).toBeDisabled();
  await mkdir('.runtime/marketplace-creator-ui',{recursive:true});
  for(const width of [1920,1440,1024,390]){await page.setViewportSize({width,height:900});await form.getByRole('button',{name:'添加可选项',exact:true}).scrollIntoViewIfNeeded();expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);expect(await form.evaluate(element=>element.scrollWidth-element.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/marketplace-creator-ui/service-options-${width}.png`,animations:'disabled'});}
});

test('load failure retries; four viewport list/editor/confirmation have zero horizontal overflow',async({page})=>{
  const item=listing();item.draft.media_ids=['uploaded-1'];const f=await fixture(page,[item]);f.setLoadError(true);await open(page);await expect(page.getByRole('alert')).toBeVisible();f.setLoadError(false);await page.getByRole('button',{name:'重试',exact:true}).click();
  await expect(page.getByRole('heading',{name:'样片草稿',exact:true})).toBeVisible();await mkdir('.runtime/marketplace-creator-ui',{recursive:true});
  for(const width of [1920,1440,1024,390]){
    await page.setViewportSize({width,height:900});await page.evaluate(()=>document.fonts.ready);expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    await expect(page.locator('.mc-cover')).toHaveJSProperty('complete',true);expect(await page.locator('.mc-cover').evaluate((image:HTMLImageElement)=>image.naturalWidth)).toBe(240);
    await page.screenshot({path:`.runtime/marketplace-creator-ui/list-${width}.png`,fullPage:true,animations:'disabled'});
    await page.getByRole('button',{name:'编辑样片草稿',exact:true}).click();expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/marketplace-creator-ui/editor-${width}.png`,fullPage:true,animations:'disabled'});await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'发布样片草稿',exact:true}).click();expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/marketplace-creator-ui/confirm-${width}.png`,fullPage:true,animations:'disabled'});await page.getByRole('button',{name:'取消',exact:true}).click();
  }
});
