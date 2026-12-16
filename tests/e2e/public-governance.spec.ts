import {test,expect} from '@playwright/test';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';
import {mkdir,readFile} from 'node:fs/promises';

test('real public restriction survives republication and release never republishes an unpublished source',async({browser})=>{
 const f=await platformFixture(browser);
 try{
  const creator=await f.account('治理来源团队 · 构造'),ws=await f.json(creator.context,'/workspaces','POST',{name:'公开服务治理验收',kind:'creator'}),base=`/workspaces/${ws.id}/marketplace`,payload={title:'公开摄影服务 · 构造',description:'公开说明，不含内部信息',content_type:'image',quantity:1,amount_minor:10000,delivery_days:7,revision_limit:1,due_date:null,options:[],media_ids:[]};
  let listing=await f.json(creator.context,base+'/listings','POST',{kind:'service',payload});listing=await f.json(creator.context,`${base}/listings/${listing.id}/publish`,'POST',{version:listing.version,rights_confirmed:true});
  const publicPath=f.apiBase+`/api/v1/marketplace/listings/${listing.id}`,path=`/platform/content/${listing.id}`,before=await f.json(f.admin,path);expect(before.public_available).toBe(true);
  const body={request_id:crypto.randomUUID(),version:0,published_version:listing.published_version,blocked:true,reason:'仅隔离测试限制公开展示'},blocked=await f.json(f.admin,path+'/restriction','POST',body);expect(blocked.content.blocked).toBe(true);expect((await creator.context.request.get(publicPath)).status()).toBe(404);expect((await f.json(f.admin,path+'/restriction','POST',body)).operation.id).toBe(blocked.operation.id);
  expect((await f.json(creator.context,base+'/listings/'+listing.id)).draft).toEqual(payload);
  listing=await f.json(creator.context,`${base}/listings/${listing.id}/publish`,'POST',{version:listing.version,rights_confirmed:true});expect((await creator.context.request.get(publicPath)).status()).toBe(404);
  const current=await f.json(f.admin,path);await f.json(f.admin,path+'/restriction','POST',{request_id:crypto.randomUUID(),version:current.restriction_version,published_version:listing.published_version,blocked:false,reason:'恢复展示限制'});expect((await creator.context.request.get(publicPath)).status()).toBe(200);
  const state=await f.json(f.admin,path);await f.json(f.admin,path+'/restriction','POST',{request_id:crypto.randomUUID(),version:state.restriction_version,published_version:listing.published_version,blocked:true,reason:'下架恢复边界验收'});listing=await f.json(creator.context,`${base}/listings/${listing.id}/unpublish`,'POST',{version:listing.version});const last=await f.json(f.admin,path);await f.json(f.admin,path+'/restriction','POST',{request_id:crypto.randomUUID(),version:last.restriction_version,published_version:null,blocked:false,reason:'只解除限制，不重新发布'});expect((await creator.context.request.get(publicPath)).status()).toBe(404);
  expect((await creator.context.request.get(f.apiBase+'/api/v1'+path)).status()).toBe(403);
 }finally{await f.close();}
});

test('real restricted public images and fresh service consultations are denied without deleting prior consultations',async({browser})=>{
 test.setTimeout(120000);
 const f=await platformFixture(browser);
 try{
  const creator=await f.account('公开图片团队'),cw=await f.json(creator.context,'/workspaces','POST',{name:'公开图片治理构造',kind:'creator'}),base=`/workspaces/${cw.id}/marketplace`,brand=await f.account('咨询品牌'),bw=await f.json(brand.context,'/workspaces','POST',{name:'咨询构造品牌',kind:'client'}),wp=`/workspaces/${bw.id}`,b=await f.json(brand.context,wp+'/catalog/brands','POST',{name:'治理构造品牌',description:'',guidelines:''});
  const up=await creator.context.request.post(f.apiBase+'/api/v1'+base+'/uploads',{headers,multipart:{file:{name:'public.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')}}});expect(up.status()).toBe(201);const media=await up.json();
  const payload={title:'图片与服务 · 构造',description:'已明确发布的内容',content_type:'image',quantity:1,amount_minor:10000,delivery_days:7,revision_limit:1,due_date:null,options:[],media_ids:[media.id]};
  let work=await f.json(creator.context,base+'/listings','POST',{kind:'work',payload}),service=await f.json(creator.context,base+'/listings','POST',{kind:'service',payload});
  work=await f.json(creator.context,`${base}/listings/${work.id}/publish`,'POST',{version:work.version,rights_confirmed:true});service=await f.json(creator.context,`${base}/listings/${service.id}/publish`,'POST',{version:service.version,rights_confirmed:true});
  const request={service_id:service.id,service_version:service.published_version,brand_id:b.id,title:'历史咨询保留',requirements:'独立构造',due_date:'2028-01-20',option_keys:[],request_id:crypto.randomUUID()},consult=await f.json(brand.context,wp+'/marketplace/consultations','POST',request);
  const page=await f.admin.newPage();await page.goto('/platform/content');await page.getByRole('row').filter({hasText:'作品'}).getByRole('button',{name:`查看详情 ${payload.title}`,exact:true}).click();const image=page.getByRole('img',{name:`${payload.title} · 公开图片 1`,exact:true});await expect(image).toBeVisible();await expect.poll(()=>image.evaluate((v:HTMLImageElement)=>v.complete&&v.naturalWidth>0)).toBe(true);
  await mkdir('.runtime/roles',{recursive:true});for(const [width,height] of [[1920,1080],[1440,900],[1024,768],[390,844]]){await page.setViewportSize({width,height});await page.evaluate(()=>document.fonts.ready);expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/roles/governance-actual-${width}.png`,fullPage:true,animations:'disabled'});}await page.setViewportSize({width:1440,height:900});
  await page.getByLabel('办理原因',{exact:true}).fill('公开入口一致性验证');await page.getByRole('button',{name:'限制公开内容',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();expect((await f.json(f.admin,`/platform/content/${work.id}/actions`)).total).toBe(0);
  const writes:string[]=[];await page.route('**/api/v1/platform/content/*/restriction',async route=>{writes.push(route.request().postData()!);if(writes.length===1){const response=await route.fetch({url:f.apiBase+new URL(route.request().url()).pathname});expect(response.status()).toBe(200);return route.fulfill({status:503,json:{error:{code:'database_unavailable'}}});}return route.fallback();});await page.getByRole('button',{name:'限制公开内容',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认限制',exact:true}).click();await expect(page.getByRole('alertdialog').getByRole('alert')).toContainText('未知');await page.getByRole('alertdialog').getByRole('button',{name:'原请求重试',exact:true}).click();await expect(page.getByRole('alertdialog')).toHaveCount(0);expect(writes).toHaveLength(2);expect(writes[0]).toBe(writes[1]);expect((await f.json(f.admin,`/platform/content/${work.id}/actions`)).total).toBe(1);
  await f.json(f.admin,`/platform/content/${service.id}/restriction`,'POST',{request_id:crypto.randomUUID(),version:0,published_version:service.published_version,blocked:true,reason:'公开入口一致性验证'});
  const anon=await f.context();expect((await anon.request.get(f.apiBase+`/api/v1/marketplace/listings/${work.id}/media/${media.id}`)).status()).toBe(404);expect((await f.json(anon,'/marketplace/listings')).total).toBe(0);expect((await brand.context.request.post(f.apiBase+'/api/v1'+wp+'/marketplace/consultations',{headers,data:{...request,request_id:crypto.randomUUID()}})).status()).toBe(404);
  expect((await f.json(brand.context,wp+'/marketplace/consultations')).items[0].id).toBe(consult.id);expect((await f.admin.request.get(f.apiBase+`/api/v1/platform/content/${work.id}/media/${media.id}`)).status()).toBe(200);
 }finally{await f.close();}
});
