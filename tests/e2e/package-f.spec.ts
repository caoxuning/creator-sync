import {test,expect} from '@playwright/test';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';

test('F maximum-length unbroken specialties wrap inside public profile at390 and1024',async({browser})=>{
  const f=await platformFixture(browser);
  try{
    const creator=await f.account('Long specialty');
    const ws=await f.json(creator.context,'/workspaces','POST',{name:'Long specialty studio',kind:'creator'});
    const path=`/workspaces/${ws.id}/marketplace/profile`,token='W'.repeat(120);
    let row=await f.json(creator.context,path,'PUT',{version:0,payload:{display_name:'Long specialty studio',description:'Approved public introduction',specialties:[token]}});
    row=await f.json(creator.context,path+'/publish','POST',{version:row.version,rights_confirmed:true});
    const anon=await f.context(),page=await anon.newPage();
    for(const width of [390,1024]){
      await page.setViewportSize({width,height:900});
      await page.goto(`/discover/profiles/${ws.id}`);
      const specialty=page.getByText(token,{exact:true});
      await expect(specialty).toBeVisible();
      const layout=await specialty.evaluate(element=>{
        const range=document.createRange();range.selectNodeContents(element);
        const rects=[...range.getClientRects()],box=element.getBoundingClientRect();
        return {maxTextRight:Math.max(...rects.map(r=>r.right)),listRight:box.right,viewport:document.documentElement.clientWidth,lines:rects.length,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};
      });
      await page.screenshot({path:`.runtime/package-f-long-specialty-${width}.png`,fullPage:true});
      expect(layout.maxTextRight).toBeLessThanOrEqual(Math.min(layout.listRight,layout.viewport)+0.5);
      expect(layout.lines).toBeGreaterThan(1);
      expect(layout.overflow).toBe(0);
    }
  }finally{await f.close();}
});

test('F explicit profiles stay stable, classify services, protect old prices and both acquisition entries',async({browser})=>{
  test.setTimeout(150000);
  const f=await platformFixture(browser);
  try{
    const creator=await f.account('F creator'),brand=await f.account('F brand');
    const cw=await f.json(creator.context,'/workspaces','POST',{name:'F studio',kind:'creator'});
    const bw=await f.json(brand.context,'/workspaces','POST',{name:'F brand',kind:'client'});
    const bp=`/workspaces/${bw.id}`,cp=`/workspaces/${cw.id}`;
    const b=await f.json(brand.context,bp+'/catalog/brands','POST',{name:'Private F brand'});
    const page=await creator.context.newPage();
    await page.goto(`/app/${cw.id}/marketplace?tab=profile`);
    await page.getByLabel('公开名称',{exact:true}).fill('F public studio');
    await page.getByLabel('公开介绍',{exact:true}).fill('Approved studio introduction');
    await page.getByLabel('专业领域（每行一项，最多12项）').fill('Photography\nDesign');
    await page.getByRole('button',{name:'保存草稿',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(creator.context,cp+'/marketplace/profile')).version).toBe(0);
    await page.getByRole('button',{name:'保存草稿',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认保存',exact:true}).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(page.getByRole('button',{name:'发布已保存草稿'})).toBeEnabled();
    await page.getByRole('button',{name:'发布已保存草稿'}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认公开',exact:true}).click();
    await expect(page.getByRole('link',{name:'查看已发布资料'})).toBeVisible();
    await page.getByLabel('公开介绍',{exact:true}).fill('Private subsequent edit');
    await page.getByRole('button',{name:'保存草稿',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认保存',exact:true}).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    const anon=await f.context(),publicPage=await anon.newPage();
    await publicPage.goto(`/discover/profiles/${cw.id}`);
    await expect(publicPage.getByText('Approved studio introduction',{exact:true})).toBeVisible();
    await expect(publicPage.getByText('Private subsequent edit',{exact:true})).toHaveCount(0);
    const cats=await f.json(creator.context,'/marketplace/service-categories');
    const payload={title:'F classified service',description:'Approved service',content_type:'image',quantity:2,amount_minor:10000,delivery_days:7,revision_limit:1,due_date:null,options:[],media_ids:[]};
    let service=await f.json(creator.context,cp+'/marketplace/listings','POST',{kind:'service',payload,category_id:cats.items[0].id});
    const sp=cp+'/marketplace/listings/'+service.id;
    service=await f.json(creator.context,sp+'/publish','POST',{version:service.version,rights_confirmed:true});
    await publicPage.goto('/discover?kind=service');
    await publicPage.getByLabel('服务分类筛选').selectOption(cats.items[0].id);
    await expect(publicPage.getByRole('link',{name:'F classified service'})).toBeVisible();
    await publicPage.getByLabel('服务分类筛选').selectOption(cats.items[1].id);
    await expect(publicPage.getByText('暂无符合条件的公开内容')).toBeVisible();
    const brandPage=await brand.context.newPage();
    await brandPage.goto(`/discover/${service.id}`);
    await brandPage.getByRole('link',{name:'发起定制需求',exact:true}).click();
    await brandPage.getByLabel('所属品牌').selectOption(b.id);
    await brandPage.getByLabel('需求标题').fill('F service consultation');
    await brandPage.getByLabel('定制要求').fill('Private procurement requirements');
    await brandPage.getByLabel('截止日期').fill('2028-01-20');
    await brandPage.getByRole('button',{name:'核对并创建需求'}).click();
    const created=brandPage.waitForResponse(r=>r.url().endsWith('/marketplace/consultations')&&r.request().method()==='POST');
    await brandPage.getByRole('alertdialog').getByRole('button',{name:'确认创建定制需求'}).click();
    expect((await created).status()).toBe(201);
    await expect(brandPage.getByRole('heading',{name:'F service consultation'})).toBeVisible();
    const consultation=(await f.json(brand.context,bp+'/marketplace/consultations')).items[0];
    expect(consultation.cooperation_id).toBeNull();
    service=await f.json(creator.context,sp,'PATCH',{version:service.version,payload:{...payload,amount_minor:20000}});
    const oldVersion=service.published_version;
    service=await f.json(creator.context,sp+'/publish','POST',{version:service.version,rights_confirmed:true});
    const old=await brand.context.request.post(f.apiBase+'/api/v1'+bp+'/marketplace/consultations',{headers,data:{service_id:service.id,service_version:oldVersion,brand_id:b.id,title:'Stale',requirements:'Old price',due_date:'2028-01-20',option_keys:[],request_id:crypto.randomUUID()}});
    expect(old.status()).toBe(409);
    service=await f.json(creator.context,sp+'/unpublish','POST',{version:service.version});
    expect((await anon.request.get(f.apiBase+'/api/v1/marketplace/listings/'+service.id)).status()).toBe(404);
    let brief=await f.json(brand.context,bp+'/brand/briefs/'+consultation.brief_id);
    brief=await f.json(brand.context,bp+'/brand/briefs/'+brief.id,'PATCH',{version:brief.version,status:'ready'});
    let demand=await f.json(brand.context,bp+'/marketplace/listings','POST',{kind:'demand',brief_id:brief.id,payload:{...payload,title:'F open demand'}});
    demand=await f.json(brand.context,bp+'/marketplace/listings/'+demand.id+'/publish','POST',{version:demand.version,rights_confirmed:true});
    await page.goto(`/discover/${demand.id}`);
    await page.getByRole('link',{name:'申请承接',exact:true}).click();
    await page.getByLabel('申请数量').fill('1');
    await page.getByLabel('申请说明').fill('F creator proposal');
    await page.getByRole('button',{name:'核对申请',exact:true}).click();
    const applied=page.waitForResponse(r=>r.url().endsWith('/marketplace/applications')&&r.request().method()==='POST');
    await page.getByRole('alertdialog').getByRole('button',{name:'确认提交申请'}).click();
    expect((await applied).status()).toBe(201);
    await expect(page.getByText('F creator proposal',{exact:true})).toBeVisible();
    expect((await f.json(creator.context,cp+'/marketplace/applications')).items[0].cooperation_id).toBeNull();
    const forged=await brand.context.request.put(f.apiBase+'/api/v1'+cp+'/marketplace/profile',{headers,data:{version:1,payload:{display_name:'Forged',description:'',specialties:[]}}});
    expect(forged.status()).toBe(404);
    service=await f.json(creator.context,sp+'/publish','POST',{version:service.version,rights_confirmed:true});
    for(const width of [390,1024]){
      await publicPage.setViewportSize({width,height:900});
      await publicPage.goto(`/discover/profiles/${cw.id}`);
      await expect(publicPage.getByRole('heading',{name:'F public studio',exact:true})).toBeVisible();
      expect(await publicPage.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      await publicPage.screenshot({path:`.runtime/package-f-profile-${width}.png`,fullPage:true});
      await publicPage.goto('/discover?kind=service');
      await expect(publicPage.getByLabel('服务分类筛选')).toBeVisible();
      await expect(publicPage.getByRole('link',{name:'F classified service'})).toBeVisible();
      expect(await publicPage.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      await publicPage.screenshot({path:`.runtime/package-f-discover-${width}.png`,fullPage:true});
      await page.setViewportSize({width,height:900});
      await page.goto(`/app/${cw.id}/marketplace?tab=profile`);
      await expect(page.getByLabel('公开名称',{exact:true})).toBeVisible();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      await page.screenshot({path:`.runtime/package-f-manager-${width}.png`,fullPage:true});
    }
    await page.goto(`/app/${cw.id}/marketplace?tab=profile`);
    await page.getByRole('button',{name:'撤下资料',exact:true}).click();
    const unpublished=page.waitForResponse(r=>r.url().endsWith('/marketplace/profile/unpublish')&&r.request().method()==='POST');
    await page.getByRole('alertdialog').getByRole('button',{name:'确认撤下'}).click();
    expect((await unpublished).status()).toBe(200);
    await expect(page.getByRole('link',{name:'查看已发布资料'})).toHaveCount(0);
    expect((await anon.request.get(f.apiBase+'/api/v1/marketplace/profiles/'+cw.id)).status()).toBe(404);
  }finally{await f.close();}
});
