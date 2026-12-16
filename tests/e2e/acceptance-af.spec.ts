import {test,expect,type Browser,type BrowserContext} from '@playwright/test';
import {readFile,mkdir} from 'node:fs/promises';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';

async function setup(browser:Browser){
 const f=await platformFixture(browser),brand=await f.account('AF品牌所有者'),creatorA=await f.account('AF独立创作者A'),creatorB=await f.account('AF独立创作者B');
 const bw=await f.json(brand.context,'/workspaces','POST',{name:'AF隔离品牌',kind:'client'}),ca=await f.json(creatorA.context,'/workspaces','POST',{name:'AF创作者A',kind:'creator'}),cb=await f.json(creatorB.context,'/workspaces','POST',{name:'AF创作者B',kind:'creator'});
 const wp=`/workspaces/${bw.id}`,catalog=wp+'/catalog';
 const b=await f.json(brand.context,catalog+'/brands','POST',{name:'AF山野品牌',description:'隔离验收',guidelines:'保留真实商品参数'});
 const category=await f.json(brand.context,catalog+'/categories','POST',{name:'AF照明'});
 const product=await f.json(brand.context,catalog+'/products','POST',{brand_id:b.id,category_id:category.id,name:'AF露营灯',description:'仅作软件验收的构造商品'});
 const skus=[];
 for(const [code,name,color] of [['AF-GREEN','绿色款','green'],['AF-WHITE','白色款','white']])skus.push(await f.json(brand.context,`${catalog}/products/${product.id}/skus`,'POST',{code,name,parameters:[{key:'颜色',value:color,unit:''}]}));
 const upload=await brand.context.request.post(f.apiBase+'/api/v1'+catalog+'/media',{headers,multipart:{brand_id:b.id,product_id:product.id,sku_id:skus[0].id,file:{name:'af-reference.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')}}});
 expect(upload.status()).toBe(201);const image=await upload.json();
 return {...f,brand,creatorA,creatorB,bw,ca,cb,wp,catalog,b,category,product,skus,image};
}
const payload=(title:string)=>({title,description:'隔离验收公开说明',content_type:'image',quantity:2,amount_minor:10000,delivery_days:7,revision_limit:1,due_date:null,options:[{key:'extra',label:'追加细节图',amount_minor:5000}],media_ids:[]});

test('AF integrated real catalog, three content types, plan demand, two independent creator applications and confirmations',async({browser})=>{
 test.setTimeout(180000);const f=await setup(browser);
 try{
  expect((await f.json(f.brand.context,`${f.catalog}/products/${f.product.id}/skus`)).items.map((x:{parameters:{value:string}[]})=>x.parameters[0].value).sort()).toEqual(['green','white']);
  expect((await f.creatorA.context.request.get(f.apiBase+'/api/v1'+f.catalog+'/products/'+f.product.id)).status()).toBe(404);
  const privateImage=await f.brand.context.request.get(f.apiBase+'/api/v1'+f.catalog+'/media/'+f.image.id+'/content');expect(privateImage.status()).toBe(200);expect((await privateImage.body()).length).toBeGreaterThan(100);
  expect((await f.creatorB.context.request.get(f.apiBase+'/api/v1'+f.catalog+'/media/'+f.image.id+'/content')).status()).toBe(404);
  let plan=await f.json(f.brand.context,f.wp+'/content-plans','POST',{name:'AF三类内容计划',brand_id:f.b.id,start_date:'2028-01-01',end_date:'2028-01-31'});
  const items=[];
  for(const content_type of ['image','detail_page','short_video'])items.push(await f.json(f.brand.context,`${f.wp}/content-plans/${plan.id}/items`,'POST',{title:'AF计划-'+content_type,product_id:f.product.id,sku_id:f.skus[0].id,channel:'website',content_type,quantity:2,specification:'保留颜色与参数',purpose:'用于商品展示',due_date:'2028-01-20',reference_media_ids:[f.image.id]}));
  plan=await f.json(f.brand.context,`${f.wp}/content-plans/${plan.id}`);plan=await f.json(f.brand.context,`${f.wp}/content-plans/${plan.id}`,'PATCH',{version:plan.version,status:'active'});
  const calendar=await f.json(f.brand.context,f.wp+'/content-plans/calendar?from_date=2028-01-01&to_date=2028-01-31');expect(calendar.items).toHaveLength(3);
  let brief=await f.json(f.brand.context,f.wp+'/brand/briefs/from-plan-item','POST',{item_id:items[0].id});
  expect((await f.json(f.brand.context,f.wp+'/brand/briefs/from-plan-item','POST',{item_id:items[0].id})).id).toBe(brief.id);
  brief=await f.json(f.brand.context,`${f.wp}/brand/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
  let demand=await f.json(f.brand.context,f.wp+'/marketplace/listings','POST',{kind:'demand',brief_id:brief.id,payload:{...payload('AF露营灯公开需求'),options:[],due_date:'2028-01-20'}});
  demand=await f.json(f.brand.context,`${f.wp}/marketplace/listings/${demand.id}/publish`,'POST',{version:demand.version,rights_confirmed:true});
  const applications=[];
  for(const [actor,ws] of [[f.creatorA,f.ca],[f.creatorB,f.cb]])applications.push({actor,ws,application:await f.json(actor.context,`/workspaces/${ws.id}/marketplace/applications`,'POST',{listing_id:demand.id,listing_version:demand.published_version,message:'独立创作者申请',quantity:1})});
  const projects=[];
  for(const {actor,ws,application} of applications){
   const currentBrief=await f.json(f.brand.context,`${f.wp}/brand/briefs/${brief.id}`);
   const invited=await f.json(f.brand.context,`${f.wp}/marketplace/applications/${application.id}/invite`,'POST',{version:application.version,brief_version:currentBrief.version});
   const brandPath=`${f.wp}/cooperations/${invited.cooperation_id}`,creatorPath=`/workspaces/${ws.id}/cooperations/${invited.cooperation_id}`;
   let coop=await f.json(actor.context,creatorPath);expect(coop.project_id).toBeNull();
   coop=await f.json(actor.context,creatorPath+'/respond','POST',{version:coop.version,decision:'accepted'});
   coop=await f.json(actor.context,creatorPath+'/quotes','POST',{version:coop.version,quantity:1,amount_minor:12000,due_date:'2028-01-19',scope:'一组图片制作',revision_limit:1,notes:''});
   coop=await f.json(actor.context,`${creatorPath}/quotes/${coop.quotes[0].id}/submit`,'POST',{version:coop.version});
   expect(coop.project_id).toBeNull();const quote=coop.quotes[0],latest=await f.json(f.brand.context,`${f.wp}/brand/briefs/${brief.id}`);
   coop=await f.json(f.brand.context,`${brandPath}/quotes/${quote.id}/confirm`,'POST',{version:coop.version,brief_version:latest.version,quote_version:quote.version});projects.push(coop.project_id);
   expect((await f.json(actor.context,`/workspaces/${ws.id}/production/projects/${coop.project_id}`)).id).toBe(coop.project_id);
  }
  expect(new Set(projects).size).toBe(2);
  expect((await f.creatorA.context.request.get(f.apiBase+`/api/v1/workspaces/${f.cb.id}/production/projects/${projects[1]}`)).status()).toBe(404);
  const progress=await f.json(f.brand.context,`${f.wp}/content-plans/${plan.id}/items`);const linked=progress.items.find((i:{id:string})=>i.id===items[0].id);expect(linked.order_count).toBe(2);expect(linked.allocated_quantity).toBe(2);expect(linked.accepted_quantity).toBe(0);
  const page=await f.brand.context.newPage();await page.goto(`/app/${f.bw.id}/catalog`);await expect(page.getByText('AF露营灯',{exact:true}).first()).toBeVisible();
  await page.goto(`/app/${f.bw.id}/plans`);await expect(page.getByText('AF三类内容计划',{exact:true}).first()).toBeVisible();
  const creatorPage=await f.creatorA.context.newPage();await creatorPage.goto(`/app/${f.ca.id}/cooperations/${applications[0].application.cooperation_id??(await f.json(f.creatorA.context,`/workspaces/${f.ca.id}/marketplace/applications`)).items[0].cooperation_id}`);await expect(creatorPage.getByText('AF计划-image',{exact:false}).first()).toBeVisible();
  await mkdir('.runtime/acceptance-af',{recursive:true});await page.screenshot({path:'.runtime/acceptance-af/plans.png',fullPage:true});await creatorPage.screenshot({path:'.runtime/acceptance-af/creator.png',fullPage:true});
 }finally{await f.close();}
});

test('AF service option creates only a custom demand, invitation is not confirmation, withdrawal blocks stale consultation',async({browser})=>{
 test.setTimeout(120000);const f=await setup(browser);
 try{
  const mp=`/workspaces/${f.ca.id}/marketplace`;let service=await f.json(f.creatorA.context,mp+'/listings','POST',{kind:'service',payload:payload('AF摄影套餐')});
  service=await f.json(f.creatorA.context,`${mp}/listings/${service.id}/publish`,'POST',{version:service.version,rights_confirmed:true});
  const make=(title:string)=>f.json(f.brand.context,f.wp+'/marketplace/consultations','POST',{service_id:service.id,service_version:service.published_version,brand_id:f.b.id,title,requirements:'增加细节说明',due_date:'2028-01-20',option_keys:['extra'],request_id:crypto.randomUUID()});
  let consultation=await make('AF套餐定制需求');expect(consultation.reference_amount_minor).toBe(15000);expect(consultation.cooperation_id).toBeNull();
  let brief=await f.json(f.brand.context,`${f.wp}/brand/briefs/${consultation.brief_id}`);expect(brief.status).toBe('draft');
  brief=await f.json(f.brand.context,`${f.wp}/brand/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
  consultation=await f.json(f.brand.context,`${f.wp}/marketplace/consultations/${consultation.id}/invite`,'POST',{version:consultation.version,brief_version:brief.version});
  const coop=await f.json(f.creatorA.context,`/workspaces/${f.ca.id}/cooperations/${consultation.cooperation_id}`);expect(coop.project_id).toBeNull();expect(coop.status).not.toBe('confirmed');
  const stale=await make('AF撤回后不得邀请');let staleBrief=await f.json(f.brand.context,`${f.wp}/brand/briefs/${stale.brief_id}`);staleBrief=await f.json(f.brand.context,`${f.wp}/brand/briefs/${staleBrief.id}`,'PATCH',{version:staleBrief.version,status:'ready'});
  await f.json(f.creatorA.context,`${mp}/listings/${service.id}/unpublish`,'POST',{version:service.version});
  expect((await f.brand.context.request.get(f.apiBase+'/api/v1/marketplace/listings/'+service.id)).status()).toBe(404);
  const rejected=await f.brand.context.request.post(f.apiBase+`/api/v1${f.wp}/marketplace/consultations/${stale.id}/invite`,{headers,data:{version:stale.version,brief_version:staleBrief.version}});expect(rejected.status()).toBe(404);expect((await rejected.json()).error.code).toBe('marketplace_not_found');
  expect((await f.json(f.brand.context,`${f.wp}/marketplace/consultations/${stale.id}`)).cooperation_id).toBeNull();
  const page=await f.brand.context.newPage();const authRead=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/auth/me');await page.goto(`/discover/${service.id}`);await authRead;await expect(page.locator('.market-public-main').getByRole('alert')).toContainText('公开内容不存在或已下架');await expect(page.getByRole('button',{name:'核对并创建需求'})).toHaveCount(0);
  expect((await f.json(f.admin,'/auth/capabilities')).platform_admin).toBe(true);expect((await f.json(f.brand.context,'/auth/capabilities')).platform_admin).toBe(false);
 }finally{await f.close();}
});

test('AF real browser registration, workspace creation, refresh persistence, logout and login; four isolated identities open their actual portals',async({browser})=>{
 test.setTimeout(120000);const f=await setup(browser);
 try{
  const fresh=await f.context(),page=await fresh.newPage(),email=`af-ui-${crypto.randomUUID()}@example.com`;
  await page.goto('/register');await page.getByLabel('姓名',{exact:true}).fill('AF界面注册用户');await page.getByLabel('邮箱',{exact:true}).fill(email);await page.getByLabel(/^密码/).fill(f.password);await page.getByRole('button',{name:'注册并登录',exact:true}).click();
  await expect(page).toHaveURL(/\/workspaces$/);await page.getByRole('button',{name:'新建工作区',exact:true}).click();await page.getByTestId('workspace-name').fill('AF界面创建品牌');await page.getByTestId('workspace-kind').selectOption('client');await page.getByTestId('workspace-create').click();
  await expect(page).toHaveURL(/\/app\/[^/]+\/overview$/);const wid=new URL(page.url()).pathname.split('/')[2];
  await page.goto(`/app/${wid}/members`);await expect(page.getByRole('heading',{name:'成员与邀请',exact:true})).toBeVisible();await expect(page.getByText('AF界面注册用户',{exact:true}).first()).toBeVisible();
  await page.reload();await expect(page.getByText('AF界面注册用户',{exact:true}).first()).toBeVisible();await page.getByRole('button',{name:'退出登录',exact:true}).click();await expect(page).toHaveURL(/\/login$/);
  expect((await fresh.request.get(f.apiBase+'/api/v1/auth/me')).status()).toBe(401);
  await page.getByLabel('邮箱',{exact:true}).fill(email);await page.getByLabel(/^密码/).fill(f.password);await page.getByRole('button',{name:'登录',exact:true}).click();await expect(page).toHaveURL(new RegExp(`/app/${wid}/overview$`));
  for(const [actor,ws] of [[f.brand,f.bw],[f.creatorA,f.ca],[f.creatorB,f.cb]]){
   const portal=await actor.context.newPage();await portal.goto(`/app/${ws.id}/overview`);await expect(portal.getByRole('link',{name:'工作区管理',exact:true})).toBeVisible();expect((await f.json(actor.context,'/auth/me')).id).toBe(actor.user.id);expect((await f.json(actor.context,'/workspaces')).items[0].id).toBe(ws.id);
  }
  const adminPage=await f.admin.newPage();await adminPage.goto('/platform/users');await expect(adminPage.getByRole('heading',{name:'用户管理',exact:true})).toBeVisible();expect((await f.json(f.admin,'/auth/me')).id).toBe(f.adminId);
 }finally{await f.close();}
});

test('AF real catalog SKU and image forms, content-plan creation, three item forms and responsive calendar',async({browser})=>{
 test.setTimeout(150000);const f=await setup(browser);
 try{
  const page=await f.brand.context.newPage();await page.goto(`/app/${f.bw.id}/catalog`);await page.getByRole('button',{name:'查看 AF露营灯',exact:true}).click();await page.getByRole('tab',{name:'SKU 与参数',exact:true}).click();
  await expect(page.getByText('AF-GREEN',{exact:true})).toBeVisible();await expect(page.getByText('AF-WHITE',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'新增 SKU',exact:true}).click();await page.getByLabel('SKU 编码',{exact:true}).fill('AF-UI');await page.getByLabel('规格名称',{exact:true}).fill('蓝色界面款');await page.getByRole('button',{name:'添加参数',exact:true}).click();await page.getByLabel('参数名 1',{exact:true}).fill('颜色');await page.getByLabel('参数值 1',{exact:true}).fill('blue');await page.getByRole('button',{name:'保存 SKU',exact:true}).click();await expect(page.getByText('AF-UI',{exact:true})).toBeVisible();
  await page.getByRole('tab',{name:'图片资料',exact:true}).click();await page.getByLabel('图片关联规格').selectOption({label:'AF-UI · 蓝色界面款'});await page.getByLabel('上传图片',{exact:true}).setInputFiles({name:'af-ui.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')});await expect(page.getByRole('img',{name:'af-ui.jpg',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'关闭商品详情',exact:true}).click();await page.reload();await page.getByRole('button',{name:'查看 AF露营灯',exact:true}).click();await page.getByRole('tab',{name:'SKU 与参数',exact:true}).click();await expect(page.getByText('AF-UI',{exact:true})).toBeVisible();
  const persisted=await f.json(f.brand.context,`${f.catalog}/products/${f.product.id}/skus`);expect(persisted.items.find((s:{code:string})=>s.code==='AF-UI').parameters[0].value).toBe('blue');expect(persisted.items.find((s:{code:string})=>s.code==='AF-GREEN').parameters[0].value).toBe('green');
  await page.goto(`/app/${f.bw.id}/plans`);await page.getByRole('button',{name:'新建计划',exact:true}).click();await page.getByLabel('计划名称',{exact:true}).fill('AF界面计划');await page.getByLabel('开始日期',{exact:true}).fill('2028-01-01');await page.getByLabel('结束日期',{exact:true}).fill('2028-01-31');await page.getByRole('button',{name:'保存计划',exact:true}).click();await page.getByRole('button',{name:'打开计划 AF界面计划',exact:true}).click();
  for(const type of ['image','detail_page','short_video']){
   await page.getByRole('button',{name:'添加内容项',exact:true}).click();await page.getByLabel('内容标题',{exact:true}).fill('AF界面-'+type);await page.getByLabel('关联商品',{exact:true}).selectOption(f.product.id);await page.getByLabel('关联 SKU',{exact:true}).selectOption(f.skus[0].id);await page.getByLabel('发布渠道',{exact:true}).selectOption('website');await page.getByLabel('内容类型',{exact:true}).selectOption(type);await page.getByLabel('制作数量',{exact:true}).fill('2');await page.getByLabel('交付规格',{exact:true}).fill('原参数与外观');await page.getByLabel('内容用途',{exact:true}).fill('软件验收');await page.getByLabel('需要日期',{exact:true}).fill('2028-01-20');await page.getByRole('button',{name:'保存内容项',exact:true}).click();await expect(page.getByText('AF界面-'+type,{exact:true}).first()).toBeVisible();
  }
  await page.getByRole('button',{name:'启用计划',exact:true}).click();await page.getByRole('dialog',{name:'启用计划？',exact:true}).getByRole('button',{name:'确认启用',exact:true}).click();await expect(page.getByText('使用中',{exact:true}).last()).toBeVisible();await page.getByRole('button',{name:'关闭计划详情',exact:true}).click();await page.reload();await page.getByRole('tab',{name:'计划日历',exact:true}).click();await page.getByLabel('计划月份',{exact:true}).fill('2028-01');
  await expect(page.getByText('AF界面-image',{exact:true}).first()).toBeVisible();
  for(const width of [1440,1024,390]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await expect(page.getByRole('button',{name:'2028-01-20 AF界面-image · AF界面计划',exact:true})).toBeVisible();await page.screenshot({path:`.runtime/acceptance-af/calendar-${width}.png`,fullPage:true});}
  await page.getByRole('button',{name:'2028-01-20 AF界面-image · AF界面计划',exact:true}).click();await page.getByRole('button',{name:'创建需求简报 AF界面-image',exact:true}).click();
  await page.getByRole('dialog',{name:'创建需求简报？',exact:true}).getByRole('button',{name:'取消',exact:true}).click();expect((await f.json(f.brand.context,f.wp+'/brand/briefs')).total).toBe(0);
  await page.getByRole('button',{name:'创建需求简报 AF界面-image',exact:true}).click();await page.getByRole('dialog',{name:'创建需求简报？',exact:true}).getByRole('button',{name:'确认创建并打开',exact:true}).click();await expect(page).toHaveURL(/\/briefs\/[0-9a-f-]+$/);
  const rows=await f.json(f.brand.context,f.wp+'/brand/briefs');expect(rows.total).toBe(1);expect((await f.json(f.brand.context,f.wp+'/brand/briefs/from-plan-item','POST',{item_id:rows.items[0].source_item_id})).id).toBe(rows.items[0].id);
 }finally{await f.close();}
});
