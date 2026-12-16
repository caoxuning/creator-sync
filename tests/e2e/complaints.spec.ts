import {test,expect} from '@playwright/test';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';
import {mkdir} from 'node:fs/promises';

test('real complaint intake, review and resolution preserve publication and reporter isolation',async({browser})=>{
  const f=await platformFixture(browser);
  try{
    const publisher=await f.account('投诉来源 · 构造'),reporter=await f.account('投诉提交人 · 构造'),other=await f.account('其他用户 · 构造');
    const ws=await f.json(publisher.context,'/workspaces','POST',{name:'投诉来源团队 · 构造',kind:'creator'}),base=`/workspaces/${ws.id}/marketplace`;
    let listing=await f.json(publisher.context,base+'/listings','POST',{kind:'service',payload:{title:'商品摄影服务 · 投诉验收',description:'用于投诉闭环的公开构造内容',content_type:'image',quantity:1,amount_minor:120000,delivery_days:7,revision_limit:1,due_date:null,options:[],media_ids:[]}});
    listing=await f.json(publisher.context,`${base}/listings/${listing.id}/publish`,'POST',{version:listing.version,rights_confirmed:true});
    const input={request_id:crypto.randomUUID(),listing_id:listing.id,published_version:listing.published_version,category:'misleading',description:'公开服务的说明需要进一步核实，仅用于独立流程验收。'};
    const complaint=await f.json(reporter.context,'/complaints','POST',input);
    expect(complaint.status).toBe('submitted');expect(complaint.public_snapshot.payload.title).toBe('商品摄影服务 · 投诉验收');
    expect((await f.json(reporter.context,'/complaints','POST',input)).id).toBe(complaint.id);
    expect((await other.context.request.get(f.apiBase+'/api/v1/complaints/'+complaint.id)).status()).toBe(404);
    expect((await publisher.context.request.get(f.apiBase+'/api/v1/platform/complaints')).status()).toBe(403);
    expect((await f.json(f.admin,'/platform/complaints')).total).toBe(1);
    const first={request_id:crypto.randomUUID(),version:complaint.version,status:'reviewing',reason:'受理并核对公开服务版本。'};
    const accepted=await f.json(f.admin,`/platform/complaints/${complaint.id}/actions`,'POST',first);
    const decision={request_id:crypto.randomUUID(),version:accepted.complaint.version,status:'resolved',reason:'已完成人工核对并记录处理结果。本例不限制公开内容。'};
    const resolved=await f.json(f.admin,`/platform/complaints/${complaint.id}/actions`,'POST',decision);
    expect(resolved.complaint.status).toBe('resolved');
    expect((await f.json(f.admin,`/platform/complaints/${complaint.id}/actions`,'POST',decision)).operation.id).toBe(resolved.operation.id);
    expect((await f.json(reporter.context,'/complaints/'+complaint.id)).status).toBe('resolved');
    expect((await f.json(reporter.context,`/complaints/${complaint.id}/actions`)).total).toBe(2);
    expect((await reporter.context.request.get(f.apiBase+`/api/v1/marketplace/listings/${listing.id}`)).status()).toBe(200);
    expect((await f.json(publisher.context,`${base}/listings/${listing.id}`)).published_version).toBe(listing.published_version);
    const page=await reporter.context.newPage();await page.goto('/complaints');
    await expect(page.getByRole('heading',{name:'我的投诉',exact:true})).toBeVisible();
    await page.getByRole('button',{name:/查看详情/}).click();
    await expect(page.getByText(decision.reason,{exact:true})).toBeVisible();
  }finally{await f.close();}
});

test('real public report form and platform handling deliver the result to the reporter',async({browser})=>{
  const f=await platformFixture(browser);
  try{
    const publisher=await f.account('公开作品方'),reporter=await f.account('举报人');
    const ws=await f.json(publisher.context,'/workspaces','POST',{name:'投诉页面验收',kind:'creator'}),base=`/workspaces/${ws.id}/marketplace`;
    let listing=await f.json(publisher.context,base+'/listings','POST',{kind:'service',payload:{title:'摄影服务 · 举报页面验收',description:'公开构造服务，仅验证受理流程',content_type:'image',quantity:1,amount_minor:120000,delivery_days:7,revision_limit:1,due_date:null,options:[],media_ids:[]}});
    listing=await f.json(publisher.context,`${base}/listings/${listing.id}/publish`,'POST',{version:listing.version,rights_confirmed:true});
    const page=await reporter.context.newPage();await page.goto('/discover/'+listing.id);
    await page.getByRole('button',{name:'举报内容',exact:true}).click();
    await page.getByLabel('举报说明',{exact:true}).fill('请核对公开作品的来源说明，此为独立构造验收，不涉及真实指控。');
    await page.getByRole('button',{name:'提交举报',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(reporter.context,'/complaints')).total).toBe(0);
    await page.getByRole('button',{name:'提交举报',exact:true}).click();
    await page.getByRole('button',{name:'确认举报',exact:true}).click();
    await expect(page.getByRole('region',{name:'举报回执',exact:true})).toContainText('举报已提交');
    const own=await f.json(reporter.context,'/complaints');expect(own.total).toBe(1);
    const adminPage=await f.admin.newPage();await adminPage.goto('/platform/complaints');
    await adminPage.getByRole('button',{name:/查看详情/}).click();
    await adminPage.getByLabel('办理原因',{exact:true}).fill('已受理，核对提交时的公开快照。');
    await adminPage.getByRole('button',{name:'提交办理',exact:true}).click();
    await adminPage.getByRole('button',{name:'确认办理',exact:true}).click();
    await expect(adminPage.getByLabel('办理状态',{exact:true})).toHaveValue('resolved');
    await adminPage.getByLabel('办理原因',{exact:true}).fill('已核对并记录结果，当前不需要限制公开。');
    await adminPage.getByRole('button',{name:'提交办理',exact:true}).click();
    await adminPage.getByRole('button',{name:'确认办理',exact:true}).click();
    await expect(adminPage.getByRole('region',{name:'投诉详情',exact:true})).toContainText('已处理');
    await page.goto('/complaints');await page.getByRole('button',{name:/查看详情/}).click();
    await expect(page.getByText('已核对并记录结果，当前不需要限制公开。',{exact:true})).toBeVisible();
    await mkdir('.runtime/roles',{recursive:true});
    for(const [width,height] of [[1440,900],[390,844]]){
      await adminPage.setViewportSize({width,height});await adminPage.evaluate(()=>document.fonts.ready);
      expect(await adminPage.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      await adminPage.screenshot({path:`.runtime/roles/complaints-actual-${width}.png`,fullPage:true});
    }
    expect((await f.json(f.admin,`/platform/complaints/${own.items[0].id}/actions`)).total).toBe(2);
    expect((await reporter.context.request.get(f.apiBase+`/api/v1/marketplace/listings/${listing.id}`)).status()).toBe(200);
  }finally{await f.close();}
});
