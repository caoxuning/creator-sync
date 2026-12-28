import {test,expect,type Browser,type BrowserContext} from '@playwright/test';
import {account,headers,fitViewport} from './helpers/roles';
import type {Application,Listing,MarketPayload,PublicListing} from '../../apps/web/src/components/marketplace/types';
import type {Brief} from '../../apps/web/src/lib/brand-workflow';

async function call<T>(context:BrowserContext,path:string,method='GET',data?:unknown):Promise<T> {
  const response=await context.request.fetch(`/api/v1${path}`,{method,headers,data});
  expect(response.ok(),`${method} ${path}: ${response.status()}`).toBeTruthy();
  return response.json();
}

const payload:MarketPayload={title:'Published recruitment',description:'Synthetic test fixture. Published summary',content_type:'image',quantity:3,
  amount_minor:10000,delivery_days:7,revision_limit:0,due_date:'2028-01-20',options:[],media_ids:[]};

async function demandFixture(browser:Browser) {
  const owner=await account(browser,'Marketplace conflict owner');
  const workspace=await call<{id:string}>(owner.context,'/workspaces','POST',{name:'Marketplace conflict team',kind:'client'});
  const base=`/workspaces/${workspace.id}`;
  const brand=await call<{id:string}>(owner.context,`${base}/catalog/brands`,'POST',{name:'Conflict fixture brand'});
  let brief=await call<Brief>(owner.context,`${base}/brand/briefs`,'POST',{brand_id:brand.id,title:'Private recruitment',
    objective:'Synthetic recruitment',requirements:'Synthetic image work',channel:'website',content_type:'image',
    quantity:3,due_date:'2028-01-20',budget_minor:10000});
  brief=await call<Brief>(owner.context,`${base}/brand/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
  const listing=await call<Listing>(owner.context,`${base}/marketplace/listings`,'POST',{kind:'demand',brief_id:brief.id,payload});
  return {owner,workspace,base,brief,listing};
}

test('published demand card keeps unpublished edits separate from the actual public quantity and summary',async({browser})=>{
  const f=await demandFixture(browser);
  try {
    await call<Brief>(f.owner.context,`${f.base}/brand/briefs/${f.brief.id}`,'PATCH',{
      version:f.brief.version,quantity:5,content_type:'article'});
    let listing=await call<Listing>(f.owner.context,`${f.base}/marketplace/listings/${f.listing.id}/publish`,'POST',{
      version:f.listing.version,rights_confirmed:true});
    listing=await call<Listing>(f.owner.context,`${f.base}/marketplace/listings/${listing.id}`,'PATCH',{
      version:listing.version,payload:{...payload,title:'Unpublished title',description:'Unpublished summary'}});
    const publicListing=await call<PublicListing>(f.owner.context,`/marketplace/listings/${listing.id}`);
    expect(publicListing.payload).toMatchObject({title:'Published recruitment',description:'Synthetic test fixture. Published summary',quantity:5,content_type:'article'});
    const page=await f.owner.context.newPage();
    await page.goto(`/app/${f.workspace.id}/marketplace?tab=demands`);
    const card=page.locator('.market-list article').filter({has:page.getByRole('heading',{name:'Published recruitment',exact:true})});
    await expect(card).toHaveCount(1);
    await expect(card).toContainText('文章 · 5 篇');
    await expect(card).toContainText('Synthetic test fixture. Published summary');
    await expect(card.getByText('Unpublished summary',{exact:true})).toHaveCount(0);
    await expect(card).toContainText('草稿有未发布修改');
    for(const width of [1440,1024,390]) {
      await fitViewport(page,width);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      await page.screenshot({path:test.info().outputPath(`demand-card-${width}.png`),fullPage:true,animations:'disabled'});
    }
    await card.getByRole('button',{name:/编辑公开需求/}).click();
    const editor=page.getByRole('dialog',{name:'编辑公开摘要',exact:true});
    await expect(editor.getByLabel('公开标题',{exact:true})).toHaveValue('Unpublished title');
    await expect(editor.getByLabel('公开摘要',{exact:true})).toHaveValue('Unpublished summary');
  } finally {await f.owner.context.close();}
});

test('application invitation locks a real 409 then refreshes all sources before a newly confirmed retry',async({browser})=>{
  const f=await demandFixture(browser),creator=await account(browser,'Marketplace conflict creator');
  try {
    const workspace=await call<{id:string}>(creator.context,'/workspaces','POST',{name:'Conflict applicant',kind:'creator'});
    const listing=await call<Listing>(f.owner.context,`${f.base}/marketplace/listings/${f.listing.id}/publish`,'POST',{
      version:f.listing.version,rights_confirmed:true});
    const application=await call<Application>(creator.context,`/workspaces/${workspace.id}/marketplace/applications`,'POST',{
      listing_id:listing.id,listing_version:listing.published_version,message:'Synthetic application',quantity:1});
    const page=await f.owner.context.newPage();
    await page.goto(`/app/${f.workspace.id}/marketplace?listing=${listing.id}`);
    const open=page.getByRole('button',{name:'邀请报价 Conflict applicant',exact:true});
    await expect(open).toBeEnabled();
    const nextBrief=await call<Brief>(f.owner.context,`${f.base}/brand/briefs/${f.brief.id}`,'PATCH',{
      version:f.brief.version,title:f.brief.title});
    expect(nextBrief.version).toBeGreaterThan(f.brief.version);
    expect(nextBrief.demand_version).toBe(f.brief.demand_version);
    const invitePath=`/api/v1${f.base}/marketplace/applications/${application.id}/invite`;
    const inviteBodies:unknown[]=[];
    page.on('request',request=>{if(new URL(request.url()).pathname===invitePath&&request.method()==='POST')inviteBodies.push(request.postDataJSON());});
    await open.click();
    const dialog=page.getByRole('alertdialog');
    const confirm=dialog.getByRole('button',{name:'确认邀请报价',exact:true});
    const rejected=page.waitForResponse(response=>new URL(response.url()).pathname===invitePath&&response.request().method()==='POST');
    await confirm.click();
    expect((await rejected).status()).toBe(409);
    await expect(dialog.getByRole('alert')).toBeVisible();
    await expect(confirm).toBeDisabled();
    await fitViewport(page,390,844);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    await page.screenshot({path:test.info().outputPath('invitation-conflict-390.png'),fullPage:true,animations:'disabled'});
    expect(inviteBodies).toHaveLength(1);
    const refreshed=[
      `/api/v1${f.base}/marketplace/listings/${listing.id}`,
      `/api/v1${f.base}/brand/briefs/${f.brief.id}`,
      `/api/v1${f.base}/marketplace/listings/${listing.id}/applications`,
    ].map(path=>page.waitForResponse(response=>new URL(response.url()).pathname===path&&response.request().method()==='GET'&&response.ok()));
    await dialog.getByRole('button',{name:'取消',exact:true}).click();
    await Promise.all(refreshed);
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.market-page .feedback.error[role="alert"]:visible')).toBeVisible();
    await expect(open).toBeEnabled();
    expect(inviteBodies).toHaveLength(1);
    expect((await call<{items:Application[]}>(f.owner.context,`${f.base}/marketplace/listings/${listing.id}/applications`)).items[0].cooperation_id).toBeNull();
    await open.click();
    await expect(confirm).toBeEnabled();
    const accepted=page.waitForResponse(response=>new URL(response.url()).pathname===invitePath&&response.request().method()==='POST');
    await confirm.click();
    expect((await accepted).status()).toBe(200);
    await expect(page.getByRole('link',{name:'查看合作邀请',exact:true})).toBeVisible();
    expect(inviteBodies).toEqual([
      {version:application.version,brief_version:f.brief.version},
      {version:application.version,brief_version:nextBrief.version},
    ]);
    const invited=(await call<{items:Application[]}>(f.owner.context,`${f.base}/marketplace/listings/${listing.id}/applications`)).items[0];
    expect(invited.cooperation_id).toBeTruthy();
    expect((await call<Brief>(f.owner.context,`${f.base}/brand/briefs/${f.brief.id}`)).allocated_quantity).toBe(0);
  } finally {await f.owner.context.close();await creator.context.close();}
});

test('conflict refresh does not make an application to a revised demand invitable again',async({browser})=>{
  const f=await demandFixture(browser),creator=await account(browser,'Revised demand applicant');
  try {
    const workspace=await call<{id:string}>(creator.context,'/workspaces','POST',{name:'Stale source applicant',kind:'creator'});
    const listing=await call<Listing>(f.owner.context,`${f.base}/marketplace/listings/${f.listing.id}/publish`,'POST',{
      version:f.listing.version,rights_confirmed:true});
    const application=await call<Application>(creator.context,`/workspaces/${workspace.id}/marketplace/applications`,'POST',{
      listing_id:listing.id,listing_version:listing.published_version,message:'Application before revision',quantity:1});
    const page=await f.owner.context.newPage();
    await page.goto(`/app/${f.workspace.id}/marketplace?listing=${listing.id}`);
    const open=page.getByRole('button',{name:'邀请报价 Stale source applicant',exact:true});
    await expect(open).toBeEnabled();
    await call<Brief>(f.owner.context,`${f.base}/brand/briefs/${f.brief.id}`,'PATCH',{
      version:f.brief.version,requirements:'Changed demand requirements'});
    await open.click();
    const dialog=page.getByRole('alertdialog');
    const confirm=dialog.getByRole('button',{name:'确认邀请报价',exact:true});
    const rejected=page.waitForResponse(response=>new URL(response.url()).pathname.endsWith(`/applications/${application.id}/invite`));
    await confirm.click();expect((await rejected).status()).toBe(409);
    await expect(confirm).toBeDisabled();
    await dialog.getByRole('button',{name:'取消',exact:true}).click();
    await expect(page.getByText('申请依据的公开版本已失效，请重新核对需求。',{exact:true})).toBeVisible();
    await expect(open).toBeDisabled();
    await expect(page.locator('.market-page .feedback.error[role="alert"]:visible')).toBeVisible();
    const current=(await call<{items:Application[]}>(f.owner.context,`${f.base}/marketplace/listings/${listing.id}/applications`)).items[0];
    expect(current.source_current).toBe(false);expect(current.cooperation_id).toBeNull();
  } finally {await f.owner.context.close();await creator.context.close();}
});
