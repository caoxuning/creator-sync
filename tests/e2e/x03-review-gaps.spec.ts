import {test,expect,type BrowserContext} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';

type Fixture = Awaited<ReturnType<typeof platformFixture>>;
type Account = Awaited<ReturnType<Fixture['account']>>;

async function invite(f:Fixture,owner:Account,workspacePath:string,role:'admin'|'member'|'viewer',name:string){
  const person=await f.account(name);
  const issued=await f.json(owner.context,`${workspacePath}/invitations`,'POST',{email:person.email,role});
  await f.json(person.context,'/invitations/accept','POST',{token:issued.token});
  return person;
}
async function loginViaUi(f:Fixture,person:Account){
  const response=await person.context.request.post(`${f.apiBase}/api/v1/auth/logout`,{headers});
  expect(response.ok()).toBeTruthy();
  const page=await person.context.newPage();
  await page.goto('/login');
  const emailField=page.getByLabel('邮箱',{exact:true});
  await expect(emailField).toBeVisible({timeout:20000});
  await emailField.fill(person.email);
  await page.getByLabel(/^密码/).fill(f.password);
  await page.getByRole('button',{name:'登录',exact:true}).click();
  return page;
}
async function expectApiError(f:Fixture,context:BrowserContext,method:string,path:string,data:unknown,status:number,code?:string){
  const response=await context.request.fetch(f.apiBase+`/api/v1${path}`,{method,headers,data});
  expect(response.status(),`${method} ${path}`).toBe(status);
  if(code)expect((await response.json()).error.code).toBe(code);
}

// Independent-review gap A/B: matrix rows 15/16 mark 创建合作方 and 录入报价 allowed for
// brand admin AND member, but every existing proposals/partners POST ran as owner.
// Each non-owner writer creates both through the real pages; the viewer is refused on
// the page (no create controls) AND the API for both operations.
for(const role of ['admin','member'] as const){
  test(`X-03 gap A/B brand ${role}: real-page partner creation and offline proposal entry`,async({browser})=>{
    test.setTimeout(240000);
    const f=await platformFixture(browser);
    try{
      const owner=await f.account(`X03G ${role} owner`);
      const bw=await f.json(owner.context,'/workspaces','POST',{name:`X03G ${role} 品牌工作区`,kind:'client'});
      const bp=`/workspaces/${bw.id}`;
      const person=await invite(f,owner,bp,role,`X03G ${role} 操作者`);
      const brandRow=await f.json(owner.context,`${bp}/catalog/brands`,'POST',{name:`X03G ${role} 品牌`});
      const product=await f.json(owner.context,`${bp}/catalog/products`,'POST',{brand_id:brandRow.id,name:`X03G ${role} 商品`,description:'X03G synthetic product'});
      const page=await loginViaUi(f,person);
      await expect(page).toHaveURL(new RegExp(`/app/${bw.id}/${role==='member'?'work':'overview'}$`),{timeout:20000});

      // Row 15 creation half: the partner is created by THIS role through the real dialog.
      await page.goto(`/app/${bw.id}/partners`);
      await page.getByRole('button',{name:'新建合作方',exact:true}).click();
      const partnerName=`X03G ${role} 影像团队`;
      await page.getByLabel('合作方名称',{exact:true}).fill(partnerName);
      await page.getByLabel('合作方类型',{exact:true}).selectOption('team');
      await page.getByLabel('擅长领域',{exact:true}).fill('户外商品摄影');
      const partnerPost=page.waitForResponse(r=>r.url().endsWith(`/api/v1${bp}/brand/partners`)&&r.request().method()==='POST');
      await page.getByRole('button',{name:'保存合作方',exact:true}).click();
      const partnerResponse=await partnerPost;
      expect(partnerResponse.status()).toBe(201);
      const partner=await partnerResponse.json();
      await expect(page.getByText(partnerName,{exact:true})).toBeVisible();
      // The record really belongs to this workspace and is listed for the owner too.
      expect((await f.json(owner.context,`${bp}/brand/partners`)).items.some((row:{id:string})=>row.id===partner.id)).toBe(true);

      // Row 16: an internal ready brief (fixture setup as owner) receives the offline
      // proposal from THIS role through the real 录入报价 dialog.
      let brief=await f.json(owner.context,`${bp}/brand/briefs`,'POST',{brand_id:brandRow.id,product_id:product.id,title:`X03G ${role} 内部主图`,objective:'X03G offline quote',requirements:'One website image',audience:'',channel:'website',content_type:'image',quantity:2,due_date:'2028-03-20',budget_minor:10000});
      brief=await f.json(owner.context,`${bp}/brand/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
      await page.goto(`/app/${bw.id}/briefs/${brief.id}`);
      await page.getByRole('button',{name:'录入报价',exact:true}).click();
      const dialog=page.getByRole('dialog').last();
      await dialog.getByRole('combobox',{name:'合作方',exact:true}).selectOption(partner.id);
      await page.getByLabel('报价金额（元）',{exact:true}).fill('2000');
      await page.getByLabel('承接数量（张）',{exact:true}).fill('1');
      await page.getByLabel('报价交付日期',{exact:true}).fill('2028-03-18');
      const proposalPost=page.waitForResponse(r=>r.url().endsWith(`/api/v1${bp}/brand/briefs/${brief.id}/proposals`)&&r.request().method()==='POST');
      await dialog.getByRole('button',{name:'保存报价',exact:true}).click();
      const proposalResponse=await proposalPost;
      expect(proposalResponse.status()).toBe(201);
      const proposal=await proposalResponse.json();
      expect(proposal.partner_id).toBe(partner.id);
      expect(proposal.amount_minor).toBe(200000);
      const listed=await f.json(owner.context,`${bp}/brand/briefs/${brief.id}/proposals`);
      expect(listed.items.some((row:{id:string})=>row.id===proposal.id)).toBe(true);
      await page.close();
    }finally{await f.close();}
  });
}

test('X-03 gap A/B brand viewer: partner and proposal creation refused on page and API',async({browser})=>{
  test.setTimeout(240000);
  const f=await platformFixture(browser);
  try{
    const owner=await f.account('X03G viewer owner');
    const bw=await f.json(owner.context,'/workspaces','POST',{name:'X03G viewer 品牌工作区',kind:'client'});
    const bp=`/workspaces/${bw.id}`;
    const viewer=await invite(f,owner,bp,'viewer','X03G viewer 只读');
    const brandRow=await f.json(owner.context,`${bp}/catalog/brands`,'POST',{name:'X03G viewer 品牌'});
    const product=await f.json(owner.context,`${bp}/catalog/products`,'POST',{brand_id:brandRow.id,name:'X03G viewer 商品',description:'X03G synthetic product'});
    const partner=await f.json(owner.context,`${bp}/brand/partners`,'POST',{name:'X03G viewer 团队',kind:'team',specialty:'',contact:'',notes:''});
    let brief=await f.json(owner.context,`${bp}/brand/briefs`,'POST',{brand_id:brandRow.id,product_id:product.id,title:'X03G viewer 内部主图',objective:'viewer refusal',requirements:'One website image',audience:'',channel:'website',content_type:'image',quantity:1,due_date:'2028-03-20',budget_minor:10000});
    brief=await f.json(owner.context,`${bp}/brand/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
    const page=await loginViaUi(f,viewer);
    await expect(page).toHaveURL(new RegExp(`/app/${bw.id}/overview$`),{timeout:20000});
    // Partners page: read-only notice, no create control.
    await page.goto(`/app/${bw.id}/partners`);
    await expect(page.getByText('只读访问',{exact:true})).toBeVisible({timeout:20000});
    await expect(page.getByRole('button',{name:'新建合作方',exact:true})).toHaveCount(0);
    // Brief page: readable, but no proposal entry control.
    await page.goto(`/app/${bw.id}/briefs/${brief.id}`);
    await expect(page.getByRole('heading',{name:'X03G viewer 内部主图',exact:true})).toBeVisible({timeout:20000});
    await expect(page.getByRole('button',{name:'录入报价',exact:true})).toHaveCount(0);
    await page.close();
    // API refuses both writes with the authoritative 403.
    await expectApiError(f,viewer.context,'POST',`${bp}/brand/partners`,{name:'越权合作方',kind:'team',specialty:'',contact:'',notes:''},403,'forbidden');
    await expectApiError(f,viewer.context,'POST',`${bp}/brand/briefs/${brief.id}/proposals`,{partner_id:partner.id,amount_minor:10000,due_date:'2028-03-18',notes:''},403,'forbidden');
    expect((await f.json(owner.context,`${bp}/brand/partners`)).items.length).toBe(1);
    expect((await f.json(owner.context,`${bp}/brand/briefs/${brief.id}/proposals`)).items.length).toBe(0);
  }finally{await f.close();}
});

// Independent-review gap C: the per-role leave chain only ran in a brand workspace.
// Creator admin/member/viewer each leave a CREATOR workspace through the real dialog;
// the creator owner is refused on the page and the API (same structural rule, proven
// per kind rather than inferred across kinds).
test('X-03 gap C creator roles: real leave-workspace dialog per role and owner refusal',async({browser})=>{
  test.setTimeout(300000);
  const f=await platformFixture(browser);
  try{
    const owner=await f.account('X03G 创作者退出所有者');
    const cw=await f.json(owner.context,'/workspaces','POST',{name:'X03G 创作者退出工作区',kind:'creator'});
    const p=`/workspaces/${cw.id}`;
    for(const role of ['admin','member','viewer'] as const){
      const person=await invite(f,owner,p,role,`X03G 创作者退出${role}`);
      const page=await loginViaUi(f,person);
      await expect(page).toHaveURL(new RegExp(`/app/${cw.id}/${role==='member'?'work':'overview'}$`),{timeout:20000});
      await page.goto(`/app/${cw.id}/settings`);
      await page.getByRole('button',{name:'退出工作区',exact:true}).click();
      const dialog=page.getByRole('alertdialog');
      await expect(dialog).toContainText('重新加入需要新的邀请');
      await dialog.getByRole('button',{name:'取消',exact:true}).click();
      await expect(dialog).toHaveCount(0);
      expect((await f.json(owner.context,`${p}/members`)).items.some((m:{user_id:string})=>m.user_id===person.user.id)).toBe(true);
      await page.getByRole('button',{name:'退出工作区',exact:true}).click();
      const left=page.waitForResponse(r=>r.url().endsWith(`/api/v1${p}/leave`)&&r.request().method()==='POST');
      await page.getByRole('alertdialog').getByRole('button',{name:'确认退出',exact:true}).click();
      expect((await left).status()).toBe(200);
      await expect(page).toHaveURL(/\/workspaces$/,{timeout:20000});
      await expect(page.getByText('暂无工作区',{exact:true})).toBeVisible();
      expect((await f.json(owner.context,`${p}/members`)).items.some((m:{user_id:string})=>m.user_id===person.user.id)).toBe(false);
      await expectApiError(f,person.context,'POST',`${p}/leave`,{},404,'workspace_not_found');
      await page.goto(`/app/${cw.id}/overview`);
      await expect(page.getByRole('alert').filter({hasText:'工作区不存在，或你已没有访问权限。'}).first()).toBeVisible({timeout:20000});
      await page.close();
    }
    const ownerPage=await loginViaUi(f,owner);
    await expect(ownerPage).toHaveURL(new RegExp(`/app/${cw.id}/overview$`),{timeout:20000});
    await ownerPage.goto(`/app/${cw.id}/settings`);
    await expect(ownerPage.getByLabel('工作区名称',{exact:true})).toBeVisible({timeout:20000});
    await expect(ownerPage.getByRole('button',{name:'退出工作区',exact:true})).toHaveCount(0);
    await expectApiError(f,owner.context,'POST',`${p}/leave`,{},403,'owner_cannot_leave');
    await ownerPage.close();
  }finally{await f.close();}
});

// Independent-review gap E: creator MEMBER had no positive export evidence (owner and
// viewer did). The member freezes a private version of their own detail-page task and
// downloads HTML + ZIP through the real page; the API export agrees.
test('X-03 gap E creator member: real-page versioned export of own detail-page task',async({browser})=>{
  test.setTimeout(240000);
  const f=await platformFixture(browser);
  try{
    const brandOwner=await f.account('X03G export brand owner');
    const creatorOwner=await f.account('X03G export creator owner');
    const bw=await f.json(brandOwner.context,'/workspaces','POST',{name:'X03G export brand',kind:'client'});
    const cw=await f.json(creatorOwner.context,'/workspaces','POST',{name:'X03G export creator',kind:'creator'});
    const bp=`/workspaces/${bw.id}`,cp=`/workspaces/${cw.id}`;
    const creatorMember=await invite(f,creatorOwner,cp,'member','X03G export creator member');
    const brandRow=await f.json(brandOwner.context,`${bp}/catalog/brands`,'POST',{name:'X03G export brand'});
    const product=await f.json(brandOwner.context,`${bp}/catalog/products`,'POST',{brand_id:brandRow.id,name:'X03G export product',description:'X03G synthetic product'});
    const uploaded=await brandOwner.context.request.post(f.apiBase+`/api/v1${bp}/catalog/media`,{headers,multipart:{brand_id:brandRow.id,product_id:product.id,file:{name:'x03g-reference.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/mountain.jpg')}}});
    expect(uploaded.status()).toBe(201);
    const image=await uploaded.json();
    const partner=await f.json(brandOwner.context,`${bp}/brand/partners`,'POST',{name:'X03G export studio',kind:'team',specialty:'',contact:'',notes:''});
    let brief=await f.json(brandOwner.context,`${bp}/brand/briefs`,'POST',{brand_id:brandRow.id,product_id:product.id,reference_media_ids:[image.id],title:'X03G export brief',objective:'member export',requirements:'Use the shared source only',audience:'',channel:'website',content_type:'detail_page',quantity:1,due_date:'2028-03-20',budget_minor:20000});
    brief=await f.json(brandOwner.context,`${bp}/brand/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
    let coop=await f.json(brandOwner.context,`${bp}/cooperations`,'POST',{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[image.id]});
    const cc=`${cp}/cooperations/${coop.id}`;
    coop=await f.json(creatorOwner.context,cc+'/respond','POST',{version:coop.version,decision:'accepted'});
    coop=await f.json(creatorOwner.context,cc+'/quotes','POST',{version:coop.version,quantity:1,amount_minor:12000,due_date:'2028-03-19',scope:'X03G detail page',revision_limit:2,notes:''});
    coop=await f.json(creatorOwner.context,`${cc}/quotes/${coop.quotes[0].id}/submit`,'POST',{version:coop.version});
    coop=await f.json(brandOwner.context,`${bp}/cooperations/${coop.id}/quotes/${coop.quotes[0].id}/confirm`,'POST',{version:coop.version,brief_version:brief.version,quote_version:coop.quotes[0].version});
    const pid=coop.project_id;
    const pp=`${cp}/production/projects/${pid}`;
    const project=await f.json(creatorOwner.context,pp);
    const task=await f.json(creatorOwner.context,`${pp}/tasks`,'POST',{project_version:project.version,title:'X03G member export task',specification:'Use shared X03G sources',assignee_id:creatorMember.user.id,due_date:'2028-03-18',deliverable_id:project.deliverables[0].id});
    const pagePath=`${pp}/tasks/${task.id}/page`;
    const content={title:'X03G member export v1',blocks:[
      {id:crypto.randomUUID(),type:'heading',text:'X03G heading',level:2},
      {id:crypto.randomUUID(),type:'text',text:'X03G member exported text'},
      {id:crypto.randomUUID(),type:'image',kind:'shared',media_id:image.id,alt:'X03G shared source',caption:'X03G caption'},
      {id:crypto.randomUUID(),type:'parameters',rows:[{key:'材质',value:'X03G source only',unit:''}]},
    ]};
    let state=await f.json(creatorMember.context,pagePath);
    const command=(s:{version:number;task_version:number;project_version:number;source_version:number})=>({version:s.version,task_version:s.task_version,project_version:s.project_version,source_version:s.source_version});
    const saved=await f.json(creatorMember.context,`${pagePath}/draft`,'POST',{...command(state),content});
    const versioned=await f.json(creatorMember.context,`${pagePath}/versions`,'POST',{...command(saved),request_id:crypto.randomUUID()});
    const versionId=versioned.versions[0].id;

    // Real page: the member opens their own task, selects the frozen version and
    // downloads both formats through the real buttons.
    const page=await loginViaUi(f,creatorMember);
    await expect(page).toHaveURL(new RegExp(`/app/${cw.id}/work$`),{timeout:20000});
    await page.goto(`/app/${cw.id}/projects/${pid}/pages/${task.id}`);
    await expect(page.getByRole('heading',{name:'详情页编辑',exact:true})).toBeVisible({timeout:20000});
    await page.getByLabel('查看版本',{exact:true}).selectOption(versionId);
    const htmlEvent=page.waitForEvent('download');
    await page.getByRole('button',{name:'导出 HTML',exact:true}).click();
    const htmlDownload=await htmlEvent;
    expect(htmlDownload.suggestedFilename()).toBe(`detail-page-${versionId}.html`);
    expect(await readFile((await htmlDownload.path())!,'utf8')).toContain('X03G member export v1');
    const zipEvent=page.waitForEvent('download');
    await page.getByRole('button',{name:'导出 ZIP',exact:true}).click();
    const zipDownload=await zipEvent;
    expect(zipDownload.suggestedFilename()).toBe(`detail-page-${versionId}.zip`);
    const zipBytes=await readFile((await zipDownload.path())!);
    expect(zipBytes.subarray(0,2).toString('utf8')).toBe('PK');
    expect(zipBytes.length).toBeGreaterThan(100);
    await page.close();
    // API export agrees for the same member; an outsider stays refused.
    const apiHtml=await creatorMember.context.request.get(f.apiBase+`/api/v1${pagePath}/versions/${versionId}/export/html`,{headers});
    expect(apiHtml.status()).toBe(200);
    expect(apiHtml.headers()['content-disposition']).toContain('attachment');
    const outsider=await f.account('X03G export outsider');
    const denied=await outsider.context.request.get(f.apiBase+`/api/v1${pagePath}/versions/${versionId}/export/html`,{headers});
    expect(denied.status()).toBe(404);
  }finally{await f.close();}
});