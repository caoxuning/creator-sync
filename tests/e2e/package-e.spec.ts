import {test,expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {platformFixture} from './helpers/platform-api';

test('E real bilateral termination keeps sibling order and releases only unfulfilled allocation',async({browser})=>{
  test.setTimeout(180000);
  const f=await platformFixture(browser);
  try{
    const brand=await f.account('E品牌'),a=await f.account('E独立创作者甲'),b=await f.account('E独立创作者乙');
    const bw=await f.json(brand.context,'/workspaces','POST',{name:'E隔离品牌',kind:'client'});
    const creators=[];
    for(const [actor,name] of [[a,'E甲团队'],[b,'E乙团队']] as const)creators.push({actor,ws:await f.json(actor.context,'/workspaces','POST',{name,kind:'creator'})});
    const wp=`/workspaces/${bw.id}`,catalog=wp+'/catalog';
    const catalogBrand=await f.json(brand.context,catalog+'/brands','POST',{name:'E测试品牌'});
    const product=await f.json(brand.context,catalog+'/products','POST',{brand_id:catalogBrand.id,name:'E同一商品'});
    let plan=await f.json(brand.context,wp+'/content-plans','POST',{brand_id:catalogBrand.id,name:'E三类内容计划',start_date:'2028-01-01',end_date:'2028-01-31'});
    const items=[];
    for(const content_type of ['image','detail_page','short_video'])items.push(await f.json(brand.context,`${wp}/content-plans/${plan.id}/items`,'POST',{title:'E计划-'+content_type,product_id:product.id,channel:'website',content_type,quantity:5,specification:'独立规格',purpose:'商品展示',due_date:'2028-01-20',reference_media_ids:[]}));
    expect((await f.json(brand.context,wp+'/content-plans/calendar?from_date=2028-01-01&to_date=2028-01-31')).items).toHaveLength(3);
    plan=await f.json(brand.context,`${wp}/content-plans/${plan.id}`);
    plan=await f.json(brand.context,`${wp}/content-plans/${plan.id}`,'PATCH',{version:plan.version,status:'active'});
    let brief=await f.json(brand.context,wp+'/brand/briefs/from-plan-item','POST',{item_id:items[0].id});
    expect((await f.json(brand.context,wp+'/brand/briefs/from-plan-item','POST',{item_id:items[0].id})).id).toBe(brief.id);
    brief=await f.json(brand.context,`${wp}/brand/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
    const orders=[];
    for(const [index,{actor,ws}] of creators.entries()){
      const partner=await f.json(brand.context,wp+'/brand/partners','POST',{name:ws.name,kind:'team'});
      brief=await f.json(brand.context,`${wp}/brand/briefs/${brief.id}`);
      let coop=await f.json(brand.context,wp+'/cooperations','POST',{brief_id:brief.id,brief_version:brief.version,partner_id:partner.id,creator_workspace_id:ws.id,share_product_facts:false,shared_media_ids:[]});
      const cp=`/workspaces/${ws.id}/cooperations/${coop.id}`,bp=wp+'/cooperations/'+coop.id;
      coop=await f.json(actor.context,cp+'/respond','POST',{version:coop.version,decision:'accepted'});
      coop=await f.json(actor.context,cp+'/quotes','POST',{version:coop.version,quantity:index===0?2:3,amount_minor:10000,due_date:'2028-01-20',scope:'图片制作',revision_limit:1,notes:''});
      coop=await f.json(actor.context,cp+'/quotes/'+coop.quotes[0].id+'/submit','POST',{version:coop.version});
      brief=await f.json(brand.context,`${wp}/brand/briefs/${brief.id}`);
      coop=await f.json(brand.context,bp+'/quotes/'+coop.quotes[0].id+'/confirm','POST',{version:coop.version,brief_version:brief.version,quote_version:coop.quotes[0].version});
      orders.push({actor,ws,coop,cp,bp});
    }
    const firstProductionPath=`/workspaces/${orders[0].ws.id}/production/projects/${orders[0].coop.project_id}`;
    const firstProduction=await f.json(orders[0].actor.context,firstProductionPath);
    const retainedTask=await f.json(orders[0].actor.context,firstProductionPath+'/tasks','POST',{project_version:firstProduction.version,title:'甲方保留的未完成任务',specification:'终止后仅保留历史',due_date:'2028-01-20',assignee_id:orders[0].actor.user.id,deliverable_id:firstProduction.deliverables[0].id});
    const first=orders[0],page=await brand.context.newPage();
    await page.goto(`/app/${bw.id}/cooperations/${first.coop.id}`);
    await expect(page.getByRole('heading',{name:'合作终止',exact:true})).toBeVisible();
    await page.getByLabel('终止原因').fill('双方同意停止本订单未履行工作');
    await page.getByRole('button',{name:'提出终止合作',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(brand.context,first.bp+'/termination')).record).toBeNull();
    await page.getByRole('button',{name:'提出终止合作',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认提出',exact:true}).click();
    await expect(page.getByText('待双方确认终止',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'确认本方终止',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认终止',exact:true}).click();
    await expect(page.getByText('已确认',{exact:true}).first()).toBeVisible();
    const creatorPage=await first.actor.context.newPage();
    await creatorPage.goto(`/app/${first.ws.id}/cooperations/${first.coop.id}`);
    await creatorPage.getByRole('button',{name:'确认本方终止',exact:true}).click();
    await creatorPage.getByRole('alertdialog').getByRole('button',{name:'确认终止',exact:true}).click();
    await expect(creatorPage.getByText('已双边确认终止',{exact:true})).toBeVisible();
    const progress=(await f.json(brand.context,`${wp}/content-plans/${plan.id}/items`)).items[0];
    expect([progress.allocated_quantity,progress.unallocated_quantity,progress.accepted_quantity,progress.order_count]).toEqual([3,2,0,2]);
    expect(progress.execution_status).toBe('in_production');
    const sibling=orders[1];
    await creatorPage.goto(`/app/${first.ws.id}/projects/${first.coop.project_id}?task=${retainedTask.id}`);
    await expect(creatorPage.getByRole('heading',{name:'甲方保留的未完成任务',exact:true})).toBeVisible();
    await expect(creatorPage.getByRole('button',{name:'新建制作任务',exact:true})).toHaveCount(0);
    await expect(creatorPage.getByRole('button',{name:'确认本方收尾',exact:true})).toHaveCount(0);
    await expect(creatorPage.getByRole('button',{name:'正式提交交付版本',exact:true})).toHaveCount(0);
    await expect(creatorPage.getByRole('button',{name:'开始制作',exact:true})).toHaveCount(0);
    await creatorPage.goto(`/app/${first.ws.id}/cooperations/${first.coop.id}`);
    const productionPath=`/workspaces/${sibling.ws.id}/production/projects/${sibling.coop.project_id}`;
    const production=await f.json(sibling.actor.context,productionPath);
    await f.json(sibling.actor.context,productionPath+'/tasks','POST',{project_version:production.version,title:'乙方继续制作',specification:'未受甲方终止影响',due_date:'2028-01-20',assignee_id:sibling.actor.user.id,deliverable_id:production.deliverables[0].id});
    expect((await f.json(sibling.actor.context,productionPath)).tasks).toHaveLength(1);
    await mkdir('.runtime/package-e',{recursive:true});
    for(const width of [390,1024]){
      await creatorPage.setViewportSize({width,height:900});
      await expect(creatorPage.getByText('已双边确认终止',{exact:true})).toBeVisible();
      expect(await creatorPage.evaluate(()=>Math.max(0,document.documentElement.scrollWidth-innerWidth))).toBe(0);
      await creatorPage.screenshot({path:`.runtime/package-e/termination-${width}.png`,fullPage:true});
    }
  }finally{await f.close();}
});
