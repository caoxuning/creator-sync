import {test, expect, type Browser, type BrowserContext, type Page} from '@playwright/test';
import {account, headers} from './helpers/roles';
import type {Cooperation} from '../../apps/web/src/components/cooperations/types';

const baseline = {amount_minor:10000,due_date:'2028-01-18',scope:'服务端初始方案',revision_limit:1,notes:'服务端初始备注'};
const local = {amount:'215.09',due_date:'2028-01-19',scope:'本地未保存方案：保留两张横版图',revision_limit:'3',notes:'本地未保存备注'};
const reviewMessage = '已保留未保存方案，请核对最新报价后保存。';

async function post<T>(context:BrowserContext,path:string,data:unknown):Promise<T> {
  const response=await context.request.post(`/api/v1${path}`,{headers,data});
  expect(response.ok(),`${path}: ${response.status()}`).toBeTruthy();
  return response.json();
}

async function setup(browser:Browser) {
  const brand=await account(browser,'方案刷新验收品牌');
  const creator=await account(browser,'方案刷新验收创作者');
  try {
    const bw=await post<{id:string}>(brand.context,'/workspaces',{name:'方案刷新验收品牌工作区',kind:'client',description:'构造回归测试资料'});
    const cw=await post<{id:string}>(creator.context,'/workspaces',{name:'方案刷新验收创作者工作区',kind:'creator',description:'构造回归测试资料'});
    const wp=`/workspaces/${bw.id}`;
    const catalog=await post<{id:string}>(brand.context,`${wp}/catalog/brands`,{name:'方案回归品牌',description:'',guidelines:''});
    const partner=await post<{id:string}>(brand.context,`${wp}/brand/partners`,{name:'方案回归合作方',kind:'team',specialty:'',contact:'',notes:''});
    const brief=await post<{id:string;version:number}>(brand.context,`${wp}/brand/briefs`,{brand_id:catalog.id,title:'未保存报价刷新回归',objective:'商品摄影',audience:'',requirements:'两张横版图',channel:'website',content_type:'image',quantity:2,due_date:'2028-01-20',budget_minor:30000});
    const readyResponse=await brand.context.request.patch(`/api/v1${wp}/brand/briefs/${brief.id}`,{headers,data:{version:brief.version,status:'ready'}});
    expect(readyResponse.ok()).toBeTruthy();
    const ready=await readyResponse.json();
    const invitation=await post<Cooperation>(brand.context,`${wp}/cooperations`,{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:cw.id,brief_version:ready.version,share_product_facts:false,shared_media_ids:[]});
    const base=`/workspaces/${cw.id}/cooperations/${invitation.id}`;
    const accepted=await post<Cooperation>(creator.context,`${base}/respond`,{version:invitation.version,decision:'accepted'});
    const saved=await post<Cooperation>(creator.context,`${base}/quotes`,{version:accepted.version,...baseline});
    return {brand,creator,cw,base,saved,brandBase:`${wp}/cooperations/${invitation.id}`,href:`/app/${cw.id}/cooperations/${invitation.id}`};
  } catch(error) {await creator.context.close();await brand.context.close();throw error;}
}

async function fillLocal(page:Page) {
  await page.getByLabel('报价金额（元）',{exact:true}).fill(local.amount);
  await page.getByLabel('交付日期',{exact:true}).fill(local.due_date);
  await page.getByLabel('方案说明',{exact:true}).fill(local.scope);
  await page.getByLabel('包含修改次数',{exact:true}).fill(local.revision_limit);
  await page.getByLabel('报价备注',{exact:true}).fill(local.notes);
}

async function expectLocal(page:Page) {
  for (const [label,value] of [['报价金额（元）',local.amount],['交付日期',local.due_date],['方案说明',local.scope],['包含修改次数',local.revision_limit],['报价备注',local.notes]]) {
    await expect(page.getByLabel(label,{exact:true})).toHaveValue(value);
  }
}

async function refresh(page:Page,base:string) {
  const response=page.waitForResponse(response=>new URL(response.url()).pathname===`/api/v1${base}` && response.request().method()==='GET');
  await page.getByRole('button',{name:'刷新合作详情',exact:true}).click();
  expect((await response).status()).toBe(200);
}

test('409 refresh preserves every local field and saves against the refreshed revision before enabling submit',async({browser},testInfo)=>{
  const f=await setup(browser);
  try {
    const page=await f.creator.context.newPage();
    await page.goto(f.href);
    const submit=page.getByRole('button',{name:'正式提交报价',exact:true});
    await expect(submit).toBeEnabled();
    await fillLocal(page);
    await expect(submit).toBeDisabled();
    const concurrent=await post<Cooperation>(f.creator.context,`${f.base}/quotes`,{version:f.saved.version,...baseline,amount_minor:18000,scope:'另一个成员保存的最新方案'});
    const conflict=page.waitForResponse(response=>new URL(response.url()).pathname===`/api/v1${f.base}/quotes` && response.request().method()==='POST');
    await page.getByRole('button',{name:'保存方案草稿',exact:true}).click();
    expect((await conflict).status()).toBe(409);
    await expect(page.locator('.feedback.error[role="alert"]')).toBeVisible();
    await expectLocal(page);
    await refresh(page,f.base);
    await expectLocal(page);
    await expect(page.getByText('另一个成员保存的最新方案',{exact:true}).first()).toBeVisible();
    await expect(page.getByText(reviewMessage,{exact:true})).toBeVisible();
    await expect(submit).toBeDisabled();
    for(const width of [1024,390]) {
      await page.setViewportSize({width,height:844});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      await page.screenshot({path:testInfo.outputPath(`retained-draft-${width}.png`),fullPage:true,animations:'disabled'});
    }
    const save=page.waitForResponse(response=>new URL(response.url()).pathname===`/api/v1${f.base}/quotes` && response.request().method()==='POST');
    await page.getByRole('button',{name:'保存方案草稿',exact:true}).click();
    const savedResponse=await save;
    expect(savedResponse.status()).toBe(200);
    expect(savedResponse.request().postDataJSON().version).toBe(concurrent.version);
    const saved=await savedResponse.json() as Cooperation;
    expect(saved.quotes[0]).toMatchObject({amount_minor:21509,due_date:local.due_date,scope:local.scope,revision_limit:3,notes:local.notes});
    await expect(submit).toBeEnabled();
    await expect(page.getByText(reviewMessage,{exact:true})).toHaveCount(0);
    // No local edits after the save: a later refresh must use server values, not a stale local draft.
    await post<Cooperation>(f.creator.context,`${f.base}/quotes`,{version:saved.version,...baseline,scope:'保存后再次更新的服务端方案'});
    await refresh(page,f.base);
    await expect(page.getByLabel('方案说明',{exact:true})).toHaveValue('保存后再次更新的服务端方案');
    await expect(submit).toBeEnabled();
    await expect(page.getByText(reviewMessage,{exact:true})).toHaveCount(0);
  } finally {await f.creator.context.close();await f.brand.context.close();}
});

for(const status of ['submitted','revoked'] as const) {
  test(`refresh after ${status} keeps the unsaved proposal selectable and read-only without write controls`,async({browser},testInfo)=>{
    const f=await setup(browser);
    try {
      const page=await f.creator.context.newPage();
      await page.goto(f.href);
      await fillLocal(page);
      if(status==='submitted') await post<Cooperation>(f.creator.context,`${f.base}/quotes/${f.saved.quotes[0].id}/submit`,{version:f.saved.version});
      else await post<Cooperation>(f.brand.context,`${f.brandBase}/revoke`,{version:f.saved.version});
      await refresh(page,f.base);
      await expect(page.getByRole('heading',{name:'保留的未保存方案',exact:true})).toBeVisible();
      await expectLocal(page);
      const scope=page.getByLabel('方案说明',{exact:true});
      await expect(scope).toHaveAttribute('readonly','');
      await expect(scope).toBeEnabled();
      await scope.focus();
      await page.keyboard.press('ControlOrMeta+A');
      expect(await scope.evaluate((element:HTMLTextAreaElement)=>element.value.slice(element.selectionStart,element.selectionEnd))).toBe(local.scope);
      await expect(page.getByRole('button',{name:'保存方案草稿',exact:true})).toHaveCount(0);
      await expect(page.getByRole('button',{name:'正式提交报价',exact:true})).toHaveCount(0);
      for(const width of [1024,390]) {
        await page.setViewportSize({width,height:844});
        expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
        await page.screenshot({path:testInfo.outputPath(`readonly-draft-${width}.png`),fullPage:true,animations:'disabled'});
      }
    } finally {await f.creator.context.close();await f.brand.context.close();}
  });
}

test('an in-flight or failed refresh preserves a readable draft and retry restores editing without enabling submit',async({browser})=>{
  const f=await setup(browser);
  let release=()=>{};
  try {
    const page=await f.creator.context.newPage();
    await page.goto(f.href);
    await fillLocal(page);
    const gate=new Promise<void>(resolve=>{release=resolve;});
    const pattern=`**/api/v1${f.base}`;
    await page.route(pattern,async route=>{
      await gate;
      await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{code:'database_unavailable',message:'Temporary read failure'}})});
    });
    const failed=page.waitForResponse(response=>new URL(response.url()).pathname===`/api/v1${f.base}` && response.request().method()==='GET');
    await page.getByRole('button',{name:'刷新合作详情',exact:true}).click();
    await expect(page.getByRole('heading',{name:'保留的未保存方案',exact:true})).toBeVisible();
    await expectLocal(page);
    release();
    expect((await failed).status()).toBe(503);
    await expect(page.locator('.feedback.error[role="alert"]')).toBeVisible();
    await expectLocal(page);
    await expect(page.getByLabel('方案说明',{exact:true})).toHaveAttribute('readonly','');
    await expect(page.getByRole('button',{name:'保存方案草稿',exact:true})).toHaveCount(0);
    await page.unroute(pattern);
    const retried=page.waitForResponse(response=>new URL(response.url()).pathname===`/api/v1${f.base}` && response.request().method()==='GET');
    await page.getByRole('button',{name:'重试',exact:true}).click();
    expect((await retried).status()).toBe(200);
    await expectLocal(page);
    await expect(page.getByLabel('方案说明',{exact:true})).toBeEditable();
    await expect(page.getByText(reviewMessage,{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'正式提交报价',exact:true})).toBeDisabled();
  } finally {release();await f.creator.context.close();await f.brand.context.close();}
});

test('viewer refresh loads the latest quote without creating local dirty state or edit controls',async({browser})=>{
  const f=await setup(browser);
  const viewer=await account(browser,'方案刷新验收只读成员');
  try {
    const invitation=await post<{token:string}>(f.creator.context,`/workspaces/${f.cw.id}/invitations`,{email:viewer.email,role:'viewer'});
    await post(viewer.context,'/invitations/accept',{token:invitation.token});
    const page=await viewer.context.newPage();
    await page.goto(f.href);
    await expect(page.getByText(baseline.scope,{exact:true}).first()).toBeVisible();
    await post<Cooperation>(f.creator.context,`${f.base}/quotes`,{version:f.saved.version,...baseline,scope:'只读成员刷新后的最新报价'});
    await refresh(page,f.base);
    await expect(page.getByText('只读成员刷新后的最新报价',{exact:true}).first()).toBeVisible();
    await expect(page.getByRole('heading',{name:'保留的未保存方案',exact:true})).toHaveCount(0);
    await expect(page.getByText(reviewMessage,{exact:true})).toHaveCount(0);
    await expect(page.getByRole('button',{name:'保存方案草稿',exact:true})).toHaveCount(0);
    await expect(page.getByRole('button',{name:'正式提交报价',exact:true})).toHaveCount(0);
    await expect(page.getByRole('textbox')).toHaveCount(0);
  } finally {await viewer.context.close();await f.creator.context.close();await f.brand.context.close();}
});
