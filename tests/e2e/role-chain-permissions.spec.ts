import {test,expect,type BrowserContext,type Page} from '@playwright/test';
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
async function membershipId(f:Fixture,owner:Account,workspaceId:string,userId:string){
  const members=await f.json(owner.context,`/workspaces/${workspaceId}/members`);
  const row=members.items.find((item:{user_id:string})=>item.user_id===userId);
  expect(row,`membership for ${userId}`).toBeTruthy();
  return row.id as string;
}
async function removeMember(f:Fixture,owner:Account,workspaceId:string,userId:string){
  const id=await membershipId(f,owner,workspaceId,userId);
  expect((await f.json(owner.context,`/workspaces/${workspaceId}/members/${id}`,'DELETE')).ok).toBe(true);
}
async function demote(f:Fixture,owner:Account,workspaceId:string,userId:string,role:'member'|'viewer'){
  const id=await membershipId(f,owner,workspaceId,userId);
  expect((await f.json(owner.context,`/workspaces/${workspaceId}/members/${id}`,'PATCH',{role})).role).toBe(role);
}
async function expectApiError(f:Fixture,context:BrowserContext,method:string,path:string,data:unknown,status:number,code?:string){
  const response=await context.request.fetch(f.apiBase+`/api/v1${path}`,{method,headers,data});
  expect(response.status(),`${method} ${path}`).toBe(status);
  if(code)expect((await response.json()).error.code).toBe(code);
}
async function expectDenied(page:Page,text:string){
  await expect(page.getByRole('alert').filter({hasText:text}).first()).toBeVisible();
}
async function expectShellFallback(page:Page){
  await expectDenied(page,'工作区不存在，或你已没有访问权限。');
  await expect(page.getByRole('link',{name:'返回工作区列表',exact:true})).toBeVisible();
}
async function logoutAndSignIn(page:Page,f:Fixture,account:Account){
  await page.getByRole('button',{name:'退出登录',exact:true}).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('邮箱',{exact:true}).fill(account.email);
  await page.getByLabel(/^密码/).fill(f.password);
  await page.getByRole('button',{name:'登录',exact:true}).click();
}
async function expectEmptyChooser(page:Page){
  await expect(page).toHaveURL(/\/workspaces$/);
  await expect(page.getByText('暂无工作区',{exact:true})).toBeVisible();
}

test('X-01 U01: removed brand member and viewer lose plan/brief pages, writes and re-login landing',async({browser})=>{
  test.setTimeout(180000);
  const f=await platformFixture(browser);
  try{
    const owner=await f.account('X01-U01 owner');
    const bw=await f.json(owner.context,'/workspaces','POST',{name:'X01 U01 workspace',kind:'client'});
    const bp=`/workspaces/${bw.id}`;
    const member=await invite(f,owner,bp,'member','X01-U01 member');
    const viewer=await invite(f,owner,bp,'viewer','X01-U01 viewer');
    const brandRow=await f.json(owner.context,`${bp}/catalog/brands`,'POST',{name:'X01 U01 brand'});
    const plan=await f.json(member.context,`${bp}/content-plans`,'POST',{brand_id:brandRow.id,name:'X01 成员内容计划',start_date:'2028-01-01',end_date:'2028-01-31'});

    for(const person of [member,viewer]){
      const page=await person.context.newPage();
      await page.goto(`/app/${bw.id}/plans`);
      await expect(page.getByRole('heading',{name:'内容计划',exact:true})).toBeVisible();
      await expect(page.getByRole('button',{name:'打开计划 X01 成员内容计划',exact:true})).toBeVisible();
      if(person===viewer)await expect(page.getByRole('button',{name:'新建计划',exact:true})).toHaveCount(0);
      await removeMember(f,owner,bw.id,person.user.id);
      await page.reload();
      await expectShellFallback(page);
      await expectApiError(f,person.context,'GET',`${bp}/content-plans/${plan.id}`,undefined,404,'workspace_not_found');
      await expectApiError(f,person.context,'POST',`${bp}/content-plans`,{brand_id:brandRow.id,name:'X01 removed write',start_date:'2028-02-01',end_date:'2028-02-28'},404,'workspace_not_found');
      await expectApiError(f,person.context,'GET',`${bp}/brand/briefs`,undefined,404,'workspace_not_found');
      expect((await f.json(person.context,'/workspaces')).items.some((row:{id:string})=>row.id===bw.id)).toBe(false);
      await logoutAndSignIn(page,f,person);
      await expectEmptyChooser(page);
      await page.close();
    }
    expect((await f.json(owner.context,`${bp}/content-plans/${plan.id}`)).name).toBe('X01 成员内容计划');
  }finally{await f.close();}
});

test('X-01 U03: removed creator member loses production/creative/resource pages; demoted member keeps read-only and self-unavailability only',async({browser})=>{
  test.setTimeout(240000);
  const f=await platformFixture(browser);
  try{
    const brandOwner=await f.account('X01-U03 brand owner');
    const creatorOwner=await f.account('X01-U03 creator owner');
    const bw=await f.json(brandOwner.context,'/workspaces','POST',{name:'X01 U03 brand workspace',kind:'client'});
    const cw=await f.json(creatorOwner.context,'/workspaces','POST',{name:'X01 U03 creator workspace',kind:'creator'});
    const bp=`/workspaces/${bw.id}`,cp=`/workspaces/${cw.id}`;
    const member=await invite(f,creatorOwner,cp,'member','X01-U03 member');
    const otherMember=await invite(f,creatorOwner,cp,'member','X01-U03 other member');
    const brandRow=await f.json(brandOwner.context,`${bp}/catalog/brands`,'POST',{name:'X01 U03 brand'});
    const partner=await f.json(brandOwner.context,`${bp}/brand/partners`,'POST',{name:'X01 U03 studio',kind:'team',specialty:'',contact:'',notes:''});
    let brief=await f.json(brandOwner.context,`${bp}/brand/briefs`,'POST',{brand_id:brandRow.id,title:'X01 U03 brief',objective:'X01 U03 production',requirements:'One image',audience:'',channel:'website',content_type:'image',quantity:1,due_date:'2028-01-20',budget_minor:10000});
    brief=await f.json(brandOwner.context,`${bp}/brand/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
    let coop=await f.json(brandOwner.context,`${bp}/cooperations`,'POST',{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[]});
    const cc=`${cp}/cooperations/${coop.id}`;
    coop=await f.json(creatorOwner.context,cc+'/respond','POST',{version:coop.version,decision:'accepted'});
    coop=await f.json(creatorOwner.context,cc+'/quotes','POST',{version:coop.version,quantity:1,amount_minor:10000,due_date:'2028-01-19',scope:'X01 U03 image',revision_limit:1,notes:''});
    coop=await f.json(creatorOwner.context,`${cc}/quotes/${coop.quotes[0].id}/submit`,'POST',{version:coop.version});
    coop=await f.json(brandOwner.context,`${bp}/cooperations/${coop.id}/quotes/${coop.quotes[0].id}/confirm`,'POST',{version:coop.version,brief_version:brief.version,quote_version:coop.quotes[0].version});
    const projectId=coop.project_id;
    const pp=`${cp}/production/projects/${projectId}`;
    const project=await f.json(creatorOwner.context,pp);
    await f.json(creatorOwner.context,`${pp}/tasks`,'POST',{project_version:project.version,title:'X01 U03 task',specification:'Member task',assignee_id:member.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
    const personResource=await f.json(creatorOwner.context,`${cp}/resources`,'POST',{request_id:crypto.randomUUID(),kind:'person',name:'X01 摄影师成员',user_id:member.user.id,skills:['摄影'],notes:''});
    const otherResource=await f.json(creatorOwner.context,`${cp}/resources`,'POST',{request_id:crypto.randomUUID(),kind:'person',name:'X01 其他摄影师',user_id:otherMember.user.id,skills:[],notes:''});

    // Open all three real pages while still a member.
    const productionPage=await member.context.newPage();
    await productionPage.goto(`/app/${cw.id}/projects/${projectId}`);
    await expect(productionPage.getByRole('button',{name:'刷新制作项目详情',exact:true})).toBeVisible();
    await expect(productionPage.getByText('X01 U03 task',{exact:true}).first()).toBeVisible();
    const creativePage=await member.context.newPage();
    await creativePage.goto(`/app/${cw.id}/projects/${projectId}/creative`);
    await expect(creativePage.getByRole('heading',{name:'策划与分镜',exact:true})).toBeVisible();
    await expect(creativePage.getByRole('button',{name:'保存草稿',exact:true})).toBeVisible();
    const resourcePage=await member.context.newPage();
    await resourcePage.goto(`/app/${cw.id}/resources`);
    await resourcePage.getByRole('tab',{name:'资源',exact:true}).click();
    await resourcePage.getByRole('button',{name:'查看资源 X01 摄影师成员',exact:true}).click();
    const detail=resourcePage.getByRole('dialog',{name:'资源详情 · X01 摄影师成员',exact:true});
    await expect(detail.getByRole('button',{name:'登记不可用',exact:true})).toBeVisible();

    await removeMember(f,creatorOwner,cw.id,member.user.id);

    // Real refreshes fail with the real 404 and clear the private content.
    const productionReply=productionPage.waitForResponse(r=>r.request().method()==='GET'&&new URL(r.url()).pathname.endsWith(`/production/projects/${projectId}`));
    await productionPage.getByRole('button',{name:'刷新制作项目详情',exact:true}).click();
    expect((await productionReply).status()).toBe(404);
    await expectDenied(productionPage,'工作区不存在，或你已没有访问权限。');
    const creativeReply=creativePage.waitForResponse(r=>r.request().method()==='GET'&&new URL(r.url()).pathname.endsWith('/creative'));
    await creativePage.getByRole('button',{name:'刷新策划',exact:true}).click();
    expect((await creativeReply).status()).toBe(404);
    await expectDenied(creativePage,'工作区不存在，或你已没有访问权限。');
    await expect(creativePage.getByRole('button',{name:'保存草稿',exact:true})).toHaveCount(0);
    await detail.getByRole('button',{name:'登记不可用',exact:true}).click();
    await detail.getByLabel('不可用原因',{exact:true}).fill('移除后不应写入');
    const unavailabilityReply=resourcePage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/unavailability'));
    await detail.getByRole('button',{name:'核对不可用时段',exact:true}).click();
    await resourcePage.getByRole('alertdialog').getByRole('button',{name:'确认登记不可用',exact:true}).click();
    const unavailabilityResponse=await unavailabilityReply;
    expect(unavailabilityResponse.status()).toBe(404);
    expect((await unavailabilityResponse.json()).error.code).toBe('resource_not_found');
    await expect(resourcePage.getByRole('alertdialog').getByRole('alert')).toContainText('内容不存在或已无法访问。');
    await resourcePage.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();

    await productionPage.reload();
    await expectShellFallback(productionPage);
    await creativePage.close();await resourcePage.close();
    await expectApiError(f,member.context,'GET',pp,undefined,404,'workspace_not_found');
    await expectApiError(f,member.context,'GET',`${pp}/creative`,undefined,404,'workspace_not_found');
    await expectApiError(f,member.context,'GET',`${cp}/resources/${personResource.id}`,undefined,404,'resource_not_found');
    await expectApiError(f,member.context,'POST',`${cp}/resources/${personResource.id}/unavailability`,{request_id:crypto.randomUUID(),resource_version:personResource.version,starts_at:'2028-01-10T09:00:00+08:00',ends_at:'2028-01-10T10:00:00+08:00',reason:'removed write'},404,'resource_not_found');
    expect((await f.json(member.context,'/workspaces')).items.some((row:{id:string})=>row.id===cw.id)).toBe(false);
    await logoutAndSignIn(productionPage,f,member);
    await expectEmptyChooser(productionPage);
    await productionPage.close();

    // Demotion to viewer: read-only pages, no write controls, real 403 on writes, self-person eligibility gone.
    const otherPage=await otherMember.context.newPage();
    await otherPage.goto(`/app/${cw.id}/projects/${projectId}/creative`);
    await expect(otherPage.getByRole('button',{name:'保存草稿',exact:true})).toBeVisible();
    await demote(f,creatorOwner,cw.id,otherMember.user.id,'viewer');
    await otherPage.reload();
    await expect(otherPage.getByRole('heading',{name:'策划与分镜',exact:true})).toBeVisible();
    await expect(otherPage.getByRole('button',{name:'保存草稿',exact:true})).toHaveCount(0);
    const creativeState=await f.json(creatorOwner.context,`${pp}/creative`);
    await expectApiError(f,otherMember.context,'POST',`${pp}/creative/draft`,{version:creativeState.version,project_version:creativeState.project_version,source_version:creativeState.source_version,content:{title:'x',concept:'',sections:[],shots:[]}},403,'forbidden');
    await otherPage.goto(`/app/${cw.id}/resources`);
    await otherPage.getByRole('tab',{name:'资源',exact:true}).click();
    await otherPage.getByRole('button',{name:'查看资源 X01 其他摄影师',exact:true}).click();
    const otherDetail=otherPage.getByRole('dialog',{name:'资源详情 · X01 其他摄影师',exact:true});
    await expect(otherDetail.getByRole('button',{name:'登记不可用',exact:true})).toHaveCount(0);
    await expect(otherDetail.getByRole('button',{name:'编辑资源',exact:true})).toHaveCount(0);
    const currentOther=await f.json(creatorOwner.context,`${cp}/resources/${otherResource.id}`);
    await expectApiError(f,otherMember.context,'POST',`${cp}/resources/${otherResource.id}/unavailability`,{request_id:crypto.randomUUID(),resource_version:currentOther.version,starts_at:'2028-01-10T09:00:00+08:00',ends_at:'2028-01-10T10:00:00+08:00',reason:'viewer write'},403,'forbidden');
    await otherPage.goto(`/app/${cw.id}/projects/${projectId}`);
    await expect(otherPage.getByRole('button',{name:'新建制作任务',exact:true})).toHaveCount(0);
    await logoutAndSignIn(otherPage,f,otherMember);
    await expect(otherPage).toHaveURL(new RegExp(`/app/${cw.id}/overview$`));
    await expect(otherPage.locator('.workspace-identity')).toContainText('只读成员');
    await otherPage.close();
  }finally{await f.close();}
});

test('X-01 U04: removed detail-page assignee loses editor, drafts and exports; demoted manager loses submit on stale and refreshed pages',async({browser})=>{
  test.setTimeout(240000);
  const f=await platformFixture(browser);
  try{
    const brandOwner=await f.account('X01-U04 brand owner');
    const creatorOwner=await f.account('X01-U04 creator owner');
    const bw=await f.json(brandOwner.context,'/workspaces','POST',{name:'X01 U04 brand workspace',kind:'client'});
    const cw=await f.json(creatorOwner.context,'/workspaces','POST',{name:'X01 U04 creator workspace',kind:'creator'});
    const bp=`/workspaces/${bw.id}`,cp=`/workspaces/${cw.id}`;
    const member=await invite(f,creatorOwner,cp,'member','X01-U04 member');
    const admin=await invite(f,creatorOwner,cp,'admin','X01-U04 admin');
    const brandRow=await f.json(brandOwner.context,`${bp}/catalog/brands`,'POST',{name:'X01 U04 brand'});
    const product=await f.json(brandOwner.context,`${bp}/catalog/products`,'POST',{brand_id:brandRow.id,name:'X01 U04 product',description:''});
    const uploaded=await brandOwner.context.request.post(f.apiBase+`/api/v1${bp}/catalog/media`,{headers,multipart:{brand_id:brandRow.id,product_id:product.id,file:{name:'x01-u04.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/mountain.jpg')}}});
    expect(uploaded.status()).toBe(201);
    const image=await uploaded.json();
    const partner=await f.json(brandOwner.context,`${bp}/brand/partners`,'POST',{name:'X01 U04 studio',kind:'team',specialty:'',contact:'',notes:''});
    let brief=await f.json(brandOwner.context,`${bp}/brand/briefs`,'POST',{brand_id:brandRow.id,product_id:product.id,reference_media_ids:[image.id],title:'X01 U04 brief',objective:'X01 U04 detail page',requirements:'Shared source only',audience:'',channel:'website',content_type:'detail_page',quantity:1,due_date:'2028-01-20',budget_minor:10000});
    brief=await f.json(brandOwner.context,`${bp}/brand/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
    let coop=await f.json(brandOwner.context,`${bp}/cooperations`,'POST',{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[image.id]});
    const cc=`${cp}/cooperations/${coop.id}`;
    coop=await f.json(creatorOwner.context,cc+'/respond','POST',{version:coop.version,decision:'accepted'});
    coop=await f.json(creatorOwner.context,cc+'/quotes','POST',{version:coop.version,quantity:1,amount_minor:10000,due_date:'2028-01-19',scope:'X01 U04 page',revision_limit:1,notes:''});
    coop=await f.json(creatorOwner.context,`${cc}/quotes/${coop.quotes[0].id}/submit`,'POST',{version:coop.version});
    coop=await f.json(brandOwner.context,`${bp}/cooperations/${coop.id}/quotes/${coop.quotes[0].id}/confirm`,'POST',{version:coop.version,brief_version:brief.version,quote_version:coop.quotes[0].version});
    const projectId=coop.project_id;
    const pp=`${cp}/production/projects/${projectId}`;
    const project=await f.json(creatorOwner.context,pp);
    const task=await f.json(creatorOwner.context,`${pp}/tasks`,'POST',{project_version:project.version,title:'X01 U04 page task',specification:'Member edits',assignee_id:member.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
    const pagePath=`${pp}/tasks/${task.id}/page`;
    const counters=(state:{version:number;task_version:number;project_version:number;source_version:number})=>({version:state.version,task_version:state.task_version,project_version:state.project_version,source_version:state.source_version});
    const content=(title:string)=>({title,blocks:[{id:crypto.randomUUID(),type:'heading',text:'X01 heading',level:2},{id:crypto.randomUUID(),type:'text',text:'X01 body text'},{id:crypto.randomUUID(),type:'image',kind:'shared',media_id:image.id,alt:'X01 source',caption:''}]});
    let state=await f.json(member.context,pagePath);
    const saved=await f.json(member.context,pagePath+'/draft','POST',{...counters(state),content:content('X01 页面草稿')});
    state=await f.json(member.context,pagePath);
    const versioned=await f.json(member.context,pagePath+'/versions','POST',{...counters(state),request_id:crypto.randomUUID()});
    const versionId=versioned.versions[0].id;

    const editorPage=await member.context.newPage();
    await editorPage.goto(`/app/${cw.id}/projects/${projectId}/pages/${task.id}`);
    await expect(editorPage.getByRole('heading',{name:'详情页编辑',exact:true})).toBeVisible();
    await expect(editorPage.getByLabel('页面标题',{exact:true})).toHaveValue('X01 页面草稿');
    await editorPage.getByLabel('页面标题',{exact:true}).fill('X01 未提交的标题');

    await removeMember(f,creatorOwner,cw.id,member.user.id);

    // The stale editor still offers save; the real server rejects and the page clears private data.
    await editorPage.getByRole('button',{name:'保存草稿',exact:true}).click();
    const draftDialog=editorPage.getByRole('alertdialog',{name:'保存详情页草稿',exact:true});
    const draftReply=editorPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/draft'));
    await draftDialog.getByRole('button',{name:'确认保存',exact:true}).click();
    expect((await draftReply).status()).toBe(404);
    await expect(draftDialog.getByRole('alert')).toContainText('内容不存在或已无法访问。');
    await expectDenied(editorPage,'内容不存在或已无法访问。');
    await expect(editorPage.getByLabel('页面标题',{exact:true})).toHaveCount(0);
    await editorPage.reload();
    await expectShellFallback(editorPage);
    await expectApiError(f,member.context,'GET',pagePath,undefined,404,'workspace_not_found');
    state=await f.json(creatorOwner.context,pagePath);
    await expectApiError(f,member.context,'POST',pagePath+'/draft',{...counters(state),content:content('X01 removed write')},404,'workspace_not_found');
    await expectApiError(f,member.context,'GET',`${pagePath}/versions/${versionId}/export/html`,undefined,404,'workspace_not_found');
    expect((await f.json(creatorOwner.context,pagePath)).draft.title).toBe('X01 页面草稿');
    expect((await f.json(member.context,'/workspaces')).items.some((row:{id:string})=>row.id===cw.id)).toBe(false);
    await logoutAndSignIn(editorPage,f,member);
    await expectEmptyChooser(editorPage);
    await editorPage.close();

    // Demoted admin: stale submit dialog gets a real 403; refreshed page is read-only without submit controls.
    // Removing the assignee legitimately disables submission (assignee no longer eligible); hand the task to the admin first.
    const handoverState=await f.json(creatorOwner.context,pp);
    await f.json(creatorOwner.context,`${pp}/tasks/${task.id}`,'PATCH',{version:handoverState.tasks.find((row:{id:string})=>row.id===task.id).version,assignee_id:admin.user.id});
    const adminPage=await admin.context.newPage();
    await adminPage.goto(`/app/${cw.id}/projects/${projectId}/pages/${task.id}`);
    await adminPage.getByLabel('查看版本',{exact:true}).selectOption(versionId);
    await expect(adminPage.getByRole('button',{name:'正式提交详情页',exact:true})).toBeEnabled({timeout:20000});
    await demote(f,creatorOwner,cw.id,admin.user.id,'member');
    await adminPage.getByLabel('正式提交备注',{exact:true}).fill('降级前的陈旧提交');
    await adminPage.getByRole('button',{name:'正式提交详情页',exact:true}).click();
    const submitDialog=adminPage.getByRole('alertdialog',{name:'正式提交详情页',exact:true});
    const submitReply=adminPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/versions/${versionId}/submit`));
    await submitDialog.getByRole('button',{name:'确认正式提交',exact:true}).click();
    expect((await submitReply).status()).toBe(403);
    await expect(submitDialog.getByRole('alert')).toContainText('你没有执行此操作的权限。');
    await adminPage.reload();
    await expect(adminPage.getByRole('heading',{name:'详情页编辑',exact:true})).toBeVisible();
    await adminPage.getByLabel('查看版本',{exact:true}).selectOption(versionId);
    await expect(adminPage.getByRole('button',{name:'正式提交详情页',exact:true})).toHaveCount(0);
    await expect(adminPage.getByLabel('正式提交备注',{exact:true})).toHaveCount(0);
    // The demoted admin is the current assignee, so personal editing stays; only manager submission is gone.
    await expect(adminPage.getByRole('button',{name:'载入此版',exact:true})).toBeVisible();
    state=await f.json(creatorOwner.context,pagePath);
    await expectApiError(f,admin.context,'POST',`${pagePath}/versions/${versionId}/submit`,{...counters(state),request_id:crypto.randomUUID(),note:'demoted submit'},403,'forbidden');
    expect((await f.json(creatorOwner.context,pagePath)).versions).toHaveLength(1);
    await adminPage.close();
  }finally{await f.close();}
});

test('X-01 U05: demoted brand admin loses finance/change/dispute/termination writes; removed member stale change confirm hits real 404',async({browser})=>{
  test.setTimeout(240000);
  const f=await platformFixture(browser);
  try{
    const brandOwner=await f.account('X01-U05 brand owner');
    const creatorOwner=await f.account('X01-U05 creator owner');
    const bw=await f.json(brandOwner.context,'/workspaces','POST',{name:'X01 U05 brand workspace',kind:'client'});
    const cw=await f.json(creatorOwner.context,'/workspaces','POST',{name:'X01 U05 creator workspace',kind:'creator'});
    const bp=`/workspaces/${bw.id}`,cp=`/workspaces/${cw.id}`;
    const admin=await invite(f,brandOwner,bp,'admin','X01-U05 admin');
    const member=await invite(f,brandOwner,bp,'member','X01-U05 member');
    const brandRow=await f.json(brandOwner.context,`${bp}/catalog/brands`,'POST',{name:'X01 U05 brand'});
    const partner=await f.json(brandOwner.context,`${bp}/brand/partners`,'POST',{name:'X01 U05 studio',kind:'team',specialty:'',contact:'',notes:''});
    let brief=await f.json(brandOwner.context,`${bp}/brand/briefs`,'POST',{brand_id:brandRow.id,title:'X01 U05 brief',objective:'X01 U05 change',requirements:'Two images',audience:'',channel:'website',content_type:'image',quantity:2,due_date:'2028-01-20',budget_minor:20000});
    brief=await f.json(brandOwner.context,`${bp}/brand/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
    let coop=await f.json(brandOwner.context,`${bp}/cooperations`,'POST',{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[]});
    const brandCoopPath=`${bp}/cooperations/${coop.id}`,cc=`${cp}/cooperations/${coop.id}`;
    coop=await f.json(creatorOwner.context,cc+'/respond','POST',{version:coop.version,decision:'accepted'});
    coop=await f.json(creatorOwner.context,cc+'/quotes','POST',{version:coop.version,quantity:2,amount_minor:15000,due_date:'2028-01-19',scope:'X01 U05 scope',revision_limit:1,notes:''});
    coop=await f.json(creatorOwner.context,`${cc}/quotes/${coop.quotes[0].id}/submit`,'POST',{version:coop.version});
    coop=await f.json(brandOwner.context,`${brandCoopPath}/quotes/${coop.quotes[0].id}/confirm`,'POST',{version:coop.version,brief_version:brief.version,quote_version:coop.quotes[0].version});
    const projectId=coop.project_id;
    const financeProject=`${bp}/finance/projects/${projectId}`;
    const terms=await f.json(brandOwner.context,`${brandCoopPath}/changes`);
    const change=await f.json(member.context,`${brandCoopPath}/changes`,'POST',{base_terms_version:terms.terms_version,title:'X01 成员改期',reason:'资源安排',scope:'X01 U05 rescheduled scope',delta_amount_minor:0,new_due_date:'2028-01-23',deliverables:[]});

    // Admin keeps real manager pages open before demotion.
    const financePage=await admin.context.newPage();
    await financePage.goto(`/app/${bw.id}/finance?project_id=${projectId}`);
    await expect(financePage.getByRole('heading',{name:'财务台账',exact:true})).toBeVisible();
    const coopPage=await admin.context.newPage();
    await coopPage.goto(`/app/${bw.id}/cooperations/${coop.id}`);
    const disputePanel=coopPage.getByRole('region',{name:'履约争议',exact:true});
    await expect(disputePanel.getByRole('button',{name:'发起争议',exact:true})).toBeVisible();
    const terminationPanel=coopPage.getByRole('region',{name:'合作终止',exact:true});
    await expect(terminationPanel.getByRole('button',{name:'提出终止合作',exact:true})).toBeVisible();
    const changesPage=await admin.context.newPage();
    await changesPage.goto(`/app/${bw.id}/cooperations/${coop.id}/changes`);
    const adminRow=changesPage.getByRole('article').filter({has:changesPage.getByRole('heading',{name:'X01 成员改期',exact:true})});
    await expect(adminRow.getByRole('button',{name:'确认本方同意',exact:true})).toBeVisible();

    await demote(f,brandOwner,bw.id,admin.user.id,'member');

    // Stale finance refresh clears the private ledger with the real 403.
    const financeReply=financePage.waitForResponse(r=>r.request().method()==='GET'&&new URL(r.url()).pathname.includes('/finance/projects/'));
    await financePage.getByRole('button',{name:'刷新台账',exact:true}).click();
    expect((await financeReply).status()).toBe(403);
    await expectDenied(financePage,'权限已失效，内部财务数据已清空。请重新核对管理权限。');
    await expectApiError(f,admin.context,'GET',financeProject,undefined,403,'forbidden');
    // Stale dispute/termination controls disappear after reload; reads stay available.
    await coopPage.reload();
    await expect(disputePanel.getByText('当前仅可查阅记录',{exact:true})).toBeVisible();
    await expect(disputePanel.getByRole('button',{name:'发起争议',exact:true})).toHaveCount(0);
    await expect(terminationPanel.getByText('暂无终止记录',{exact:true})).toBeVisible();
    await expect(terminationPanel.getByRole('button',{name:'提出终止合作',exact:true})).toHaveCount(0);
    const coopNow=await f.json(brandOwner.context,brandCoopPath);
    await expectApiError(f,admin.context,'POST',`${brandCoopPath}/disputes`,{reason:'demoted dispute',cooperation_version:coopNow.version,request_id:crypto.randomUUID()},403,'forbidden');
    await expectApiError(f,admin.context,'POST',`${brandCoopPath}/termination`,{base_terms_version:terms.terms_version,reason:'demoted termination'},403,'forbidden');
    // Stale change confirm: the demoted admin's open manager page hits a real 403 and keeps the dialog visible.
    await adminRow.getByRole('button',{name:'确认本方同意',exact:true}).click();
    const confirmDialog=changesPage.getByRole('alertdialog',{name:'确认本方同意变更',exact:true});
    const confirmReply=changesPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/changes/${change.id}/confirm`));
    await confirmDialog.getByRole('button',{name:'确认本方同意',exact:true}).click();
    expect((await confirmReply).status()).toBe(403);
    await expect(confirmDialog.getByRole('alert')).toContainText('你没有执行此操作的权限。');
    await confirmDialog.getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(brandOwner.context,`${brandCoopPath}/changes`)).items.find((row:{id:string})=>row.id===change.id).status).toBe('pending');
    await changesPage.reload();
    await expect(adminRow.getByRole('button',{name:'确认本方同意',exact:true})).toHaveCount(0);
    await expect(adminRow.getByRole('button',{name:'拒绝变更',exact:true})).toHaveCount(0);
    await expect(changesPage.getByRole('button',{name:'提出变更',exact:true})).toBeVisible();
    await financePage.close();await coopPage.close();await changesPage.close();

    // Removed member: the stale change page refresh and confirm both hit real 404; re-login lands on the chooser.
    const memberPage=await member.context.newPage();
    await memberPage.goto(`/app/${bw.id}/cooperations/${coop.id}/changes`);
    await expect(memberPage.getByRole('heading',{name:'X01 成员改期',exact:true})).toBeVisible();
    await removeMember(f,brandOwner,bw.id,member.user.id);
    const memberReply=memberPage.waitForResponse(r=>r.request().method()==='GET'&&new URL(r.url()).pathname.endsWith('/changes'));
    await memberPage.getByRole('button',{name:'刷新变更记录',exact:true}).click();
    expect((await memberReply).status()).toBe(404);
    await expectDenied(memberPage,'工作区不存在，或你已没有访问权限。');
    await memberPage.reload();
    await expectShellFallback(memberPage);
    await expectApiError(f,member.context,'POST',`${brandCoopPath}/changes/${change.id}/withdraw`,{version:change.version},404,'workspace_not_found');
    await expectApiError(f,member.context,'GET',`${brandCoopPath}/changes`,undefined,404,'workspace_not_found');
    await logoutAndSignIn(memberPage,f,member);
    await expectEmptyChooser(memberPage);
    await memberPage.close();
    expect((await f.json(brandOwner.context,`${brandCoopPath}/changes`)).items.find((row:{id:string})=>row.id===change.id).status).toBe('pending');
  }finally{await f.close();}
});

test('X-01 U06: removed library member loses asset/reuse pages and downloads; demoted admin loses approval and registration',async({browser})=>{
  test.setTimeout(240000);
  const f=await platformFixture(browser);
  try{
    const brandOwner=await f.account('X01-U06 brand owner');
    const creatorOwner=await f.account('X01-U06 creator owner');
    const bw=await f.json(brandOwner.context,'/workspaces','POST',{name:'X01 U06 brand workspace',kind:'client'});
    const cw=await f.json(creatorOwner.context,'/workspaces','POST',{name:'X01 U06 creator workspace',kind:'creator'});
    const bp=`/workspaces/${bw.id}`,cp=`/workspaces/${cw.id}`;
    const admin=await invite(f,brandOwner,bp,'admin','X01-U06 admin');
    const member=await invite(f,brandOwner,bp,'member','X01-U06 member');
    const brandRow=await f.json(brandOwner.context,`${bp}/catalog/brands`,'POST',{name:'X01 U06 brand'});
    const partner=await f.json(brandOwner.context,`${bp}/brand/partners`,'POST',{name:'X01 U06 studio',kind:'team',specialty:'',contact:'',notes:''});
    let brief=await f.json(brandOwner.context,`${bp}/brand/briefs`,'POST',{brand_id:brandRow.id,title:'X01 U06 brief',objective:'X01 U06 source',requirements:'One image',audience:'',channel:'website',content_type:'image',quantity:1,due_date:'2028-01-20',budget_minor:10000});
    brief=await f.json(brandOwner.context,`${bp}/brand/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
    let coop=await f.json(brandOwner.context,`${bp}/cooperations`,'POST',{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[]});
    const cc=`${cp}/cooperations/${coop.id}`;
    coop=await f.json(creatorOwner.context,cc+'/respond','POST',{version:coop.version,decision:'accepted'});
    coop=await f.json(creatorOwner.context,cc+'/quotes','POST',{version:coop.version,quantity:1,amount_minor:10000,due_date:'2028-01-19',scope:'X01 U06 image',revision_limit:1,notes:''});
    coop=await f.json(creatorOwner.context,`${cc}/quotes/${coop.quotes[0].id}/submit`,'POST',{version:coop.version});
    coop=await f.json(brandOwner.context,`${bp}/cooperations/${coop.id}/quotes/${coop.quotes[0].id}/confirm`,'POST',{version:coop.version,brief_version:brief.version,quote_version:coop.quotes[0].version});
    const projectId=coop.project_id;
    const pp=`${cp}/production/projects/${projectId}`,brandProjectPath=`${bp}/brand/projects/${projectId}`;
    const project=await f.json(creatorOwner.context,pp);
    const task=await f.json(creatorOwner.context,`${pp}/tasks`,'POST',{project_version:project.version,title:'X01 U06 task',specification:'One image',assignee_id:creatorOwner.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
    const upload=await creatorOwner.context.request.post(f.apiBase+`/api/v1${pp}/uploads`,{headers,multipart:{file:{name:'x01-u06.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')}}});
    expect(upload.status()).toBe(201);
    const image=await upload.json();
    let taskState=await f.json(creatorOwner.context,`${pp}/tasks/${task.id}/draft`,'POST',{version:task.version,note:'X01 proof',declared_quantity:1,media_ids:[image.id]});
    taskState=await f.json(creatorOwner.context,`${pp}/tasks/${task.id}/submit`,'POST',{version:taskState.version});
    const brandTasks=await f.json(brandOwner.context,`${brandProjectPath}/tasks`);
    const brandTask=brandTasks.items.find((row:{id:string})=>row.id===taskState.brand_task_id);
    const submissionId=taskState.submissions[taskState.submissions.length-1].id;
    await f.json(brandOwner.context,`${brandProjectPath}/tasks/${brandTask.id}/submissions/${submissionId}/review`,'POST',{version:brandTask.version,decision:'accepted',comment:'X01 accepted'});
    const library=`${bp}/library`;
    const asset=await f.json(brandOwner.context,`${library}/assets`,'POST',{request_id:crypto.randomUUID(),submission_id:submissionId,title:'X01 成果图片',category:'photography',tags:[],usage_scope:'X01 website only',allowed_channels:['website'],rights_confirmed:true});
    const targets=await f.json(brandOwner.context,`${library}/targets?kind=project`);
    const target=targets.items.find((row:{id:string})=>row.id===projectId);
    const reuse=await f.json(member.context,`${library}/reuses`,'POST',{request_id:crypto.randomUUID(),asset_id:asset.id,asset_version:asset.version,target_kind:'project',target_id:projectId,target_version:target.version,channel:'website',purpose:'X01 成员复用申请'});

    // Member keeps the reuse detail open; admin keeps the approval form open before their role changes.
    const memberPage=await member.context.newPage();
    await memberPage.goto(`/app/${bw.id}/library?reuse_id=${reuse.id}`);
    const memberDetail=memberPage.getByRole('region',{name:'复用完整详情',exact:true});
    await expect(memberDetail).toContainText('X01 成员复用申请');
    await expect(memberDetail.getByRole('button',{name:'取消申请',exact:true})).toBeVisible();
    const adminPage=await admin.context.newPage();
    await adminPage.goto(`/app/${bw.id}/library?reuse_id=${reuse.id}`);
    const adminDetail=adminPage.getByRole('region',{name:'复用完整详情',exact:true});
    await expect(adminDetail.getByRole('button',{name:'批准复用',exact:true})).toBeVisible();

    await demote(f,brandOwner,bw.id,admin.user.id,'member');
    await removeMember(f,brandOwner,bw.id,member.user.id);

    // Removed member: any read (refresh) trips the real 404 denial and clears all private library data.
    const memberReply=memberPage.waitForResponse(r=>r.request().method()==='GET'&&new URL(r.url()).pathname.endsWith('/library/reuses'));
    await memberPage.getByRole('button',{name:'刷新成果目录',exact:true}).click();
    expect((await memberReply).status()).toBe(404);
    await expectDenied(memberPage,'当前内容或权限已失效，私有数据已清空。');
    await expect(memberPage.getByRole('region',{name:'复用完整详情',exact:true})).toHaveCount(0);
    await memberPage.reload();
    await expectShellFallback(memberPage);
    await expectApiError(f,member.context,'GET',`${library}/assets/${asset.id}`,undefined,404,'workspace_not_found');
    await expectApiError(f,member.context,'GET',`${library}/reuses/${reuse.id}`,undefined,404,'workspace_not_found');
    await expectApiError(f,member.context,'POST',`${library}/reuses/${reuse.id}/cancel`,{version:reuse.version,reason:'removed cancel'},404,'workspace_not_found');
    await logoutAndSignIn(memberPage,f,member);
    await expectEmptyChooser(memberPage);
    await memberPage.close();

    // Demoted admin: stale approval hits a real 403; reload removes manage controls but keeps member apply/cancel.
    await adminDetail.getByRole('button',{name:'批准复用',exact:true}).click();
    const approveForm=adminPage.getByRole('region',{name:'批准复用',exact:true});
    await approveForm.getByLabel('办理原因',{exact:true}).fill('降级前的陈旧批准');
    await approveForm.getByLabel('已核对目标及当前政策范围',{exact:true}).check();
    await approveForm.getByRole('button',{name:'核对办理',exact:true}).click();
    const approveDialog=adminPage.getByRole('alertdialog',{name:'批准复用',exact:true});
    const approveReply=adminPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/reuses/${reuse.id}/decision`));
    await approveDialog.getByRole('button',{name:'确认提交',exact:true}).click();
    expect((await approveReply).status()).toBe(403);
    await expectDenied(adminPage,'当前内容或权限已失效，私有数据已清空。');
    expect((await f.json(brandOwner.context,`${library}/reuses/${reuse.id}`)).status).toBe('pending');
    await adminPage.reload();
    await expect(adminPage.getByRole('button',{name:'登记成果',exact:true})).toHaveCount(0);
    await adminPage.getByRole('tab',{name:'复用记录',exact:true}).click();
    await adminPage.getByRole('button',{name:/^查看用途/}).click();
    const demotedDetail=adminPage.getByRole('region',{name:'复用完整详情',exact:true});
    await expect(demotedDetail.getByRole('button',{name:'批准复用',exact:true})).toHaveCount(0);
    await expect(demotedDetail.getByRole('button',{name:'拒绝复用',exact:true})).toHaveCount(0);
    await expect(demotedDetail.getByRole('button',{name:'取消申请',exact:true})).toHaveCount(0);
    await expectApiError(f,admin.context,'POST',`${library}/reuses/${reuse.id}/decision`,{version:reuse.version,asset_version:asset.version,decision:'approved',reason:'demoted approve',scope_confirmed:true},403,'forbidden');
    await expectApiError(f,admin.context,'POST',`${library}/assets`,{request_id:crypto.randomUUID(),submission_id:submissionId,title:'X01 demoted register',category:'photography',tags:[],usage_scope:'x',allowed_channels:['website'],rights_confirmed:true},403,'forbidden');
    expect((await f.json(admin.context,`${library}/assets/${asset.id}`)).id).toBe(asset.id);
    await adminPage.close();
    expect((await f.json(brandOwner.context,`${library}/reuses/${reuse.id}`)).status).toBe('pending');
  }finally{await f.close();}
});