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
async function expectApiError(f:Fixture,context:BrowserContext,method:string,path:string,data:unknown,status:number,code?:string){
  const response=await context.request.fetch(f.apiBase+`/api/v1${path}`,{method,headers,data});
  expect(response.status(),`${method} ${path}`).toBe(status);
  if(code)expect((await response.json()).error.code).toBe(code);
}
async function expectDownload(f:Fixture,context:BrowserContext,path:string,status:number,code?:string){
  const response=await context.request.get(f.apiBase+`/api/v1${path}`,{headers});
  expect(response.status(),path).toBe(status);
  if(code)expect((await response.json()).error.code).toBe(code);
  else expect(response.headers()['content-disposition']).toContain('accepted-assets.zip');
}
async function expectUpdated(page:Page){
  await expect(page.getByText('成果目录记录已更新。',{exact:true})).toBeVisible();
}
async function confirm(page:Page,title:string){
  await page.getByRole('alertdialog',{name:title,exact:true}).getByRole('button',{name:'确认提交',exact:true}).click();
}
async function cancelDialog(page:Page,title:string){
  await page.getByRole('alertdialog',{name:title,exact:true}).getByRole('button',{name:'取消',exact:true}).click();
}
async function openAsset(page:Page,title:string){
  await page.getByRole('button',{name:`查看 ${title}`,exact:true}).click();
  return page.getByRole('region',{name:'成果完整详情',exact:true});
}
async function openReuse(page:Page,targetTitle:string){
  await page.getByRole('button',{name:`查看用途 ${targetTitle}`,exact:true}).click();
  return page.getByRole('region',{name:'复用完整详情',exact:true});
}
async function applyReuse(page:Page,assetTitle:string,targetLabel:string,purpose:string){
  const detail=await openAsset(page,assetTitle);
  await detail.getByRole('button',{name:'申请复用',exact:true}).click();
  const form=page.getByRole('region',{name:'申请复用',exact:true});
  await form.getByLabel('目标类型',{exact:true}).selectOption('plan_item');
  await form.getByLabel('复用目标',{exact:true}).selectOption({label:targetLabel});
  await form.getByLabel('复用用途',{exact:true}).fill(purpose);
  await form.getByRole('button',{name:'核对申请',exact:true}).click();
  await confirm(page,'申请复用');
  const reuseDetail=page.getByRole('region',{name:'复用完整详情',exact:true});
  await expect(reuseDetail).toContainText(purpose);
  await expect(reuseDetail).toContainText('待审批');
  return reuseDetail;
}

test('U06-01 real pages: reject and cancel reuse purposes with real API state, download locks and stale-form conflicts',async({browser})=>{
  test.setTimeout(240000);
  const f=await platformFixture(browser);
  try{
    const brandOwner=await f.account('U06A brand owner');
    const creatorOwner=await f.account('U06A creator owner');
    const bw=await f.json(brandOwner.context,'/workspaces','POST',{name:'U06A brand workspace',kind:'client'});
    const cw=await f.json(creatorOwner.context,'/workspaces','POST',{name:'U06A creator workspace',kind:'creator'});
    const bp=`/workspaces/${bw.id}`,cp=`/workspaces/${cw.id}`;
    const admin=await invite(f,brandOwner,bp,'admin','U06A admin');
    const member=await invite(f,brandOwner,bp,'member','U06A member');
    const member2=await invite(f,brandOwner,bp,'member','U06A member2');
    const viewer=await invite(f,brandOwner,bp,'viewer','U06A viewer');
    const brandRow=await f.json(brandOwner.context,`${bp}/catalog/brands`,'POST',{name:'U06A brand'});
    const product=await f.json(brandOwner.context,`${bp}/catalog/products`,'POST',{brand_id:brandRow.id,name:'U06A product',description:'U06A synthetic product'});
    const partner=await f.json(brandOwner.context,`${bp}/brand/partners`,'POST',{name:'U06A studio',kind:'team',specialty:'',contact:'',notes:''});
    let brief=await f.json(brandOwner.context,`${bp}/brand/briefs`,'POST',{brand_id:brandRow.id,product_id:product.id,title:'U06A brief',objective:'U06A source',requirements:'One image',audience:'',channel:'website',content_type:'image',quantity:1,due_date:'2028-01-20',budget_minor:10000});
    brief=await f.json(brandOwner.context,`${bp}/brand/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
    let coop=await f.json(brandOwner.context,`${bp}/cooperations`,'POST',{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[]});
    const cc=`${cp}/cooperations/${coop.id}`;
    coop=await f.json(creatorOwner.context,cc+'/respond','POST',{version:coop.version,decision:'accepted'});
    coop=await f.json(creatorOwner.context,cc+'/quotes','POST',{version:coop.version,quantity:1,amount_minor:10000,due_date:'2028-01-19',scope:'U06A image',revision_limit:1,notes:''});
    coop=await f.json(creatorOwner.context,`${cc}/quotes/${coop.quotes[0].id}/submit`,'POST',{version:coop.version});
    coop=await f.json(brandOwner.context,`${bp}/cooperations/${coop.id}/quotes/${coop.quotes[0].id}/confirm`,'POST',{version:coop.version,brief_version:brief.version,quote_version:coop.quotes[0].version});
    const pp=`${cp}/production/projects/${coop.project_id}`,brandProjectPath=`${bp}/brand/projects/${coop.project_id}`;
    const project=await f.json(creatorOwner.context,pp);
    const task=await f.json(creatorOwner.context,`${pp}/tasks`,'POST',{project_version:project.version,title:'U06A task',specification:'One image',assignee_id:creatorOwner.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
    const upload=await creatorOwner.context.request.post(f.apiBase+`/api/v1${pp}/uploads`,{headers,multipart:{file:{name:'u06a.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')}}});
    expect(upload.status()).toBe(201);
    const image=await upload.json();
    let taskState=await f.json(creatorOwner.context,`${pp}/tasks/${task.id}/draft`,'POST',{version:task.version,note:'U06A proof',declared_quantity:1,media_ids:[image.id]});
    taskState=await f.json(creatorOwner.context,`${pp}/tasks/${task.id}/submit`,'POST',{version:taskState.version});
    const brandTasks=await f.json(brandOwner.context,`${brandProjectPath}/tasks`);
    const brandTask=brandTasks.items.find((row:{id:string})=>row.id===taskState.brand_task_id);
    const submissionId=taskState.submissions[taskState.submissions.length-1].id;
    await f.json(brandOwner.context,`${brandProjectPath}/tasks/${brandTask.id}/submissions/${submissionId}/review`,'POST',{version:brandTask.version,decision:'accepted',comment:'U06A accepted'});
    const library=`${bp}/library`;
    let asset=await f.json(brandOwner.context,`${library}/assets`,'POST',{request_id:crypto.randomUUID(),submission_id:submissionId,title:'U06A 成果图片',category:'photography',tags:[],usage_scope:'U06A website only',allowed_channels:['website'],rights_confirmed:true});
    const plan=await f.json(brandOwner.context,`${bp}/content-plans`,'POST',{brand_id:brandRow.id,name:'U06A 复用目标计划',start_date:'2028-01-01',end_date:'2028-01-31'});
    async function newItem(title:string){
      const item=await f.json(brandOwner.context,`${bp}/content-plans/${plan.id}/items`,'POST',{title,product_id:product.id,channel:'website',content_type:'image',quantity:1,due_date:'2028-01-21'});
      const targets=await f.json(brandOwner.context,`${library}/targets?kind=plan_item&limit=100`);
      return {item,target:targets.items.find((row:{id:string})=>row.id===item.id)};
    }
    function reuseBody(item:{id:string},targetVersion:number,purpose:string){
      return {request_id:crypto.randomUUID(),asset_id:asset.id,asset_version:asset.version,target_kind:'plan_item',target_id:item.id,target_version:targetVersion,channel:'website',purpose};
    }
    const itemReject=await newItem('U06A 拒绝目标');
    const itemCancel=await newItem('U06A 取消目标');
    const itemOther=await newItem('U06A 他人目标');
    const itemStale=await newItem('U06A 陈旧目标');
    const itemLate=await newItem('U06A 迟到目标');
    const rReject=await f.json(member.context,`${library}/reuses`,'POST',reuseBody(itemReject.item,itemReject.target.version,'U06A 待拒绝用途'));
    const rCancel=await f.json(member.context,`${library}/reuses`,'POST',reuseBody(itemCancel.item,itemCancel.target.version,'U06A 本人取消用途'));
    const rOther=await f.json(member2.context,`${library}/reuses`,'POST',reuseBody(itemOther.item,itemOther.target.version,'U06A 他人申请用途'));
    const rStale=await f.json(member.context,`${library}/reuses`,'POST',reuseBody(itemStale.item,itemStale.target.version,'U06A 陈旧拒绝用途'));
    const rLate=await f.json(member.context,`${library}/reuses`,'POST',reuseBody(itemLate.item,itemLate.target.version,'U06A 迟到取消用途'));

    // Viewer and non-requester member see no cancel/approve controls; backend refuses their writes too.
    const viewerPage=await viewer.context.newPage();
    await viewerPage.goto(`/app/${bw.id}/library?reuse_id=${rCancel.id}`);
    const viewerDetail=viewerPage.getByRole('region',{name:'复用完整详情',exact:true});
    await expect(viewerDetail).toContainText('U06A 本人取消用途');
    for(const name of ['取消申请','批准复用','拒绝复用'])await expect(viewerDetail.getByRole('button',{name,exact:true})).toHaveCount(0);
    await expect(viewerPage.getByRole('button',{name:'登记成果',exact:true})).toHaveCount(0);
    await expectApiError(f,viewer.context,'POST',`${library}/reuses/${rCancel.id}/cancel`,{version:rCancel.version,reason:'viewer cancel'},403,'forbidden');
    await viewerPage.close();
    const memberPage=await member.context.newPage();
    await memberPage.goto(`/app/${bw.id}/library?reuse_id=${rOther.id}`);
    const otherDetail=memberPage.getByRole('region',{name:'复用完整详情',exact:true});
    await expect(otherDetail).toContainText('U06A 他人申请用途');
    for(const name of ['取消申请','批准复用','拒绝复用'])await expect(otherDetail.getByRole('button',{name,exact:true})).toHaveCount(0);
    await expectApiError(f,member.context,'POST',`${library}/reuses/${rOther.id}/cancel`,{version:rOther.version,reason:'other member cancel'},403,'forbidden');

    // Requester cancels their own pending application on the real page.
    await memberPage.goto(`/app/${bw.id}/library?reuse_id=${rCancel.id}`);
    const cancelDetail=memberPage.getByRole('region',{name:'复用完整详情',exact:true});
    await expect(cancelDetail.getByRole('button',{name:'取消申请',exact:true})).toBeVisible();
    await cancelDetail.getByRole('button',{name:'取消申请',exact:true}).click();
    const cancelForm=memberPage.getByRole('region',{name:'取消申请',exact:true});
    await cancelForm.getByLabel('办理原因',{exact:true}).fill('用途调整，本人撤回申请');
    await cancelForm.getByRole('button',{name:'核对办理',exact:true}).click();
    const cancelReply=memberPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/reuses/${rCancel.id}/cancel`));
    await confirm(memberPage,'取消申请');
    expect((await cancelReply).status()).toBe(200);
    await expectUpdated(memberPage);
    await expect(cancelDetail).toContainText('已取消');
    await expect(cancelDetail).toContainText('用途调整，本人撤回申请');
    await expect(cancelDetail.getByRole('button',{name:'下载用途包',exact:true})).toHaveCount(0);
    expect((await f.json(brandOwner.context,`${library}/reuses/${rCancel.id}`)).status).toBe('cancelled');
    await expectDownload(f,brandOwner.context,`${library}/reuses/${rCancel.id}/download`,409,'library_locked');

    // Admin rejects a pending application on the real page.
    const adminPage=await admin.context.newPage();
    await adminPage.goto(`/app/${bw.id}/library?reuse_id=${rReject.id}`);
    const rejectDetail=adminPage.getByRole('region',{name:'复用完整详情',exact:true});
    await expect(rejectDetail.getByRole('button',{name:'拒绝复用',exact:true})).toBeVisible();
    await rejectDetail.getByRole('button',{name:'拒绝复用',exact:true}).click();
    const rejectForm=adminPage.getByRole('region',{name:'拒绝复用',exact:true});
    await rejectForm.getByLabel('办理原因',{exact:true}).fill('渠道政策不符，本次拒绝');
    await rejectForm.getByRole('button',{name:'核对办理',exact:true}).click();
    const rejectReply=adminPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/reuses/${rReject.id}/decision`));
    await confirm(adminPage,'拒绝复用');
    expect((await rejectReply).status()).toBe(200);
    await expectUpdated(adminPage);
    await expect(rejectDetail).toContainText('已拒绝');
    await expect(rejectDetail).toContainText('渠道政策不符，本次拒绝');
    await expect(rejectDetail.getByRole('button',{name:'下载用途包',exact:true})).toHaveCount(0);
    const rejectedState=await f.json(brandOwner.context,`${library}/reuses/${rReject.id}`);
    expect(rejectedState.status).toBe('rejected');
    expect(rejectedState.can_download).toBe(false);
    await expectDownload(f,brandOwner.context,`${library}/reuses/${rReject.id}/download`,409,'library_locked');

    // Stale admin reject form: the requester already cancelled through the API; the confirm hits a real 409,
    // disables the confirmation, keeps the typed reason, and re-reads the current record.
    await adminPage.goto(`/app/${bw.id}/library?reuse_id=${rStale.id}`);
    const staleDetail=adminPage.getByRole('region',{name:'复用完整详情',exact:true});
    await staleDetail.getByRole('button',{name:'拒绝复用',exact:true}).click();
    const staleForm=adminPage.getByRole('region',{name:'拒绝复用',exact:true});
    await staleForm.getByLabel('办理原因',{exact:true}).fill('旧页上的拒绝理由');
    await staleForm.getByRole('button',{name:'核对办理',exact:true}).click();
    await f.json(member.context,`${library}/reuses/${rStale.id}/cancel`,'POST',{version:rStale.version,reason:'申请人先行取消'});
    const staleReply=adminPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/reuses/${rStale.id}/decision`));
    await confirm(adminPage,'拒绝复用');
    expect((await staleReply).status()).toBe(409);
    const staleDialog=adminPage.getByRole('alertdialog',{name:'拒绝复用',exact:true});
    await expect(staleDialog.getByRole('alert')).toContainText('当前版本或范围已变化，本次确认停用');
    await expect(staleDialog.getByRole('button',{name:'确认提交',exact:true})).toBeDisabled();
    await cancelDialog(adminPage,'拒绝复用');
    await expect(staleForm.getByLabel('办理原因',{exact:true})).toHaveValue('旧页上的拒绝理由');
    await expect(staleForm.getByRole('button',{name:'重新读取当前记录',exact:true})).toBeVisible();
    await staleForm.getByRole('button',{name:'重新读取当前记录',exact:true}).click();
    await expect(staleForm.getByRole('button',{name:'核对后继续编辑',exact:true})).toBeEnabled();
    expect((await f.json(brandOwner.context,`${library}/reuses/${rStale.id}`)).status).toBe('cancelled');

    // Stale requester cancel form: the admin already rejected; the confirm hits a real 409 and the record stays rejected.
    await memberPage.goto(`/app/${bw.id}/library?reuse_id=${rLate.id}`);
    const lateDetail=memberPage.getByRole('region',{name:'复用完整详情',exact:true});
    await lateDetail.getByRole('button',{name:'取消申请',exact:true}).click();
    const lateForm=memberPage.getByRole('region',{name:'取消申请',exact:true});
    await lateForm.getByLabel('办理原因',{exact:true}).fill('迟到的取消理由');
    await lateForm.getByRole('button',{name:'核对办理',exact:true}).click();
    await f.json(brandOwner.context,`${library}/reuses/${rLate.id}/decision`,'POST',{version:rLate.version,asset_version:asset.version,decision:'rejected',reason:'管理员先行拒绝'});
    const lateReply=memberPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/reuses/${rLate.id}/cancel`));
    await confirm(memberPage,'取消申请');
    expect((await lateReply).status()).toBe(409);
    const lateDialog=memberPage.getByRole('alertdialog',{name:'取消申请',exact:true});
    await expect(lateDialog.getByRole('alert')).toContainText('当前版本或范围已变化，本次确认停用');
    await expect(lateDialog.getByRole('button',{name:'确认提交',exact:true})).toBeDisabled();
    await cancelDialog(memberPage,'取消申请');
    await expect(lateForm.getByLabel('办理原因',{exact:true})).toHaveValue('迟到的取消理由');
    expect((await f.json(brandOwner.context,`${library}/reuses/${rLate.id}`)).status).toBe('rejected');
    await memberPage.close();
    await adminPage.close();
  }finally{
    await f.close();
  }
});

test('U06-01 real pages: archive/restore and policy revision lock downloads and stale approvals until re-application',async({browser})=>{
  test.setTimeout(240000);
  const f=await platformFixture(browser);
  try{
    const brandOwner=await f.account('U06B brand owner');
    const creatorOwner=await f.account('U06B creator owner');
    const bw=await f.json(brandOwner.context,'/workspaces','POST',{name:'U06B brand workspace',kind:'client'});
    const cw=await f.json(creatorOwner.context,'/workspaces','POST',{name:'U06B creator workspace',kind:'creator'});
    const bp=`/workspaces/${bw.id}`,cp=`/workspaces/${cw.id}`;
    const admin=await invite(f,brandOwner,bp,'admin','U06B admin');
    const member=await invite(f,brandOwner,bp,'member','U06B member');
    const viewer=await invite(f,brandOwner,bp,'viewer','U06B viewer');
    const brandRow=await f.json(brandOwner.context,`${bp}/catalog/brands`,'POST',{name:'U06B brand'});
    const product=await f.json(brandOwner.context,`${bp}/catalog/products`,'POST',{brand_id:brandRow.id,name:'U06B product',description:'U06B synthetic product'});
    const partner=await f.json(brandOwner.context,`${bp}/brand/partners`,'POST',{name:'U06B studio',kind:'team',specialty:'',contact:'',notes:''});
    let brief=await f.json(brandOwner.context,`${bp}/brand/briefs`,'POST',{brand_id:brandRow.id,product_id:product.id,title:'U06B brief',objective:'U06B source',requirements:'One image',audience:'',channel:'website',content_type:'image',quantity:1,due_date:'2028-01-20',budget_minor:10000});
    brief=await f.json(brandOwner.context,`${bp}/brand/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
    let coop=await f.json(brandOwner.context,`${bp}/cooperations`,'POST',{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[]});
    const cc=`${cp}/cooperations/${coop.id}`;
    coop=await f.json(creatorOwner.context,cc+'/respond','POST',{version:coop.version,decision:'accepted'});
    coop=await f.json(creatorOwner.context,cc+'/quotes','POST',{version:coop.version,quantity:1,amount_minor:10000,due_date:'2028-01-19',scope:'U06B image',revision_limit:1,notes:''});
    coop=await f.json(creatorOwner.context,`${cc}/quotes/${coop.quotes[0].id}/submit`,'POST',{version:coop.version});
    coop=await f.json(brandOwner.context,`${bp}/cooperations/${coop.id}/quotes/${coop.quotes[0].id}/confirm`,'POST',{version:coop.version,brief_version:brief.version,quote_version:coop.quotes[0].version});
    const pp=`${cp}/production/projects/${coop.project_id}`,brandProjectPath=`${bp}/brand/projects/${coop.project_id}`;
    const project=await f.json(creatorOwner.context,pp);
    const task=await f.json(creatorOwner.context,`${pp}/tasks`,'POST',{project_version:project.version,title:'U06B task',specification:'One image',assignee_id:creatorOwner.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
    const upload=await creatorOwner.context.request.post(f.apiBase+`/api/v1${pp}/uploads`,{headers,multipart:{file:{name:'u06b.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')}}});
    expect(upload.status()).toBe(201);
    const image=await upload.json();
    let taskState=await f.json(creatorOwner.context,`${pp}/tasks/${task.id}/draft`,'POST',{version:task.version,note:'U06B proof',declared_quantity:1,media_ids:[image.id]});
    taskState=await f.json(creatorOwner.context,`${pp}/tasks/${task.id}/submit`,'POST',{version:taskState.version});
    const brandTasks=await f.json(brandOwner.context,`${brandProjectPath}/tasks`);
    const brandTask=brandTasks.items.find((row:{id:string})=>row.id===taskState.brand_task_id);
    const submissionId=taskState.submissions[taskState.submissions.length-1].id;
    await f.json(brandOwner.context,`${brandProjectPath}/tasks/${brandTask.id}/submissions/${submissionId}/review`,'POST',{version:brandTask.version,decision:'accepted',comment:'U06B accepted'});
    const library=`${bp}/library`;
    let asset=await f.json(brandOwner.context,`${library}/assets`,'POST',{request_id:crypto.randomUUID(),submission_id:submissionId,title:'U06B 成果图片',category:'photography',tags:[],usage_scope:'U06B website only',allowed_channels:['website'],rights_confirmed:true});
    const plan=await f.json(brandOwner.context,`${bp}/content-plans`,'POST',{brand_id:brandRow.id,name:'U06B 复用目标计划',start_date:'2028-01-01',end_date:'2028-01-31'});
    async function newItem(title:string,channel='website'){
      const item=await f.json(brandOwner.context,`${bp}/content-plans/${plan.id}/items`,'POST',{title,product_id:product.id,channel,content_type:'image',quantity:1,due_date:'2028-01-21'});
      const targets=await f.json(brandOwner.context,`${library}/targets?kind=plan_item&limit=100`);
      return {item,target:targets.items.find((row:{id:string})=>row.id===item.id)};
    }
    function reuseBody(item:{id:string},targetVersion:number,purpose:string,channel='website'){
      return {request_id:crypto.randomUUID(),asset_id:asset.id,asset_version:asset.version,target_kind:'plan_item',target_id:item.id,target_version:targetVersion,channel,purpose};
    }
    const itemR1=await newItem('U06B 批准目标');
    const itemStale=await newItem('U06B 陈旧批准目标');
    const itemR2=await newItem('U06B 重新申请目标');
    const itemXhs=await newItem('U06B 小红书目标','xiaohongshu');
    const rStale=await f.json(member.context,`${library}/reuses`,'POST',reuseBody(itemStale.item,itemStale.target.version,'U06B 陈旧批准用途'));

    // Viewer has no manage controls on the real asset detail; backend refuses archive writes.
    const viewerPage=await viewer.context.newPage();
    await viewerPage.goto(`/app/${bw.id}/library?asset=${asset.id}`);
    const viewerAsset=viewerPage.getByRole('region',{name:'成果完整详情',exact:true});
    await expect(viewerAsset).toContainText('U06B 成果图片');
    for(const name of ['修订成果政策','归档成果','申请复用'])await expect(viewerAsset.getByRole('button',{name,exact:true})).toHaveCount(0);
    await expect(viewerPage.getByRole('button',{name:'登记成果',exact:true})).toHaveCount(0);
    await expectApiError(f,viewer.context,'PATCH',`${library}/assets/${asset.id}`,{version:asset.version,archived:true},403,'forbidden');
    await viewerPage.close();

    // Member applies for reuse on the real page; admin approves on the real page and the download really works.
    const memberPage=await member.context.newPage();
    await memberPage.goto(`/app/${bw.id}/library`);
    const memberReuse=await applyReuse(memberPage,'U06B 成果图片',`U06B 批准目标 · 网站 · V${itemR1.target.version}`,'U06B 首次批准用途');
    await expectUpdated(memberPage);
    const r1Id=new URL(memberPage.url()).searchParams.get('reuse_id');
    expect(r1Id).toBeTruthy();
    const adminPage=await admin.context.newPage();
    await adminPage.goto(`/app/${bw.id}/library?reuse_id=${r1Id}`);
    const approveDetail=adminPage.getByRole('region',{name:'复用完整详情',exact:true});
    await approveDetail.getByRole('button',{name:'批准复用',exact:true}).click();
    const approveForm=adminPage.getByRole('region',{name:'批准复用',exact:true});
    await approveForm.getByLabel('办理原因',{exact:true}).fill('目标与政策已核对，批准本次用途');
    await approveForm.getByLabel('已核对目标及当前政策范围',{exact:true}).check();
    await approveForm.getByRole('button',{name:'核对办理',exact:true}).click();
    const approveReply=adminPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/reuses/${r1Id}/decision`));
    await confirm(adminPage,'批准复用');
    expect((await approveReply).status()).toBe(200);
    await expectUpdated(adminPage);
    await expect(approveDetail).toContainText('已批准');
    await expect(approveDetail.getByRole('button',{name:'下载用途包',exact:true})).toBeVisible();
    await expectDownload(f,brandOwner.context,`${library}/reuses/${r1Id}/download`,200);

    // Admin archives the asset on the real page: hidden from the default list, shown under 已归档,
    // new reuse applications are refused with library_locked, while the approved purpose keeps downloading.
    await adminPage.goto(`/app/${bw.id}/library?asset=${asset.id}`);
    const archiveAsset=adminPage.getByRole('region',{name:'成果完整详情',exact:true});
    await archiveAsset.getByRole('button',{name:'归档成果',exact:true}).click();
    const archiveForm=adminPage.getByRole('region',{name:'归档与恢复',exact:true});
    await expect(archiveForm).toContainText('归档后不能新申请或批准复用，已有记录保留。');
    await archiveForm.getByRole('button',{name:'核对办理',exact:true}).click();
    const archiveReply=adminPage.waitForResponse(r=>r.request().method()==='PATCH'&&new URL(r.url()).pathname.endsWith(`/assets/${asset.id}`));
    await confirm(adminPage,'变更归档状态');
    expect((await archiveReply).status()).toBe(200);
    await expectUpdated(adminPage);
    await expect(archiveAsset).toContainText('已归档');
    await expect(archiveAsset.getByRole('button',{name:'恢复成果',exact:true})).toBeVisible();
    await expect(archiveAsset.getByRole('button',{name:'申请复用',exact:true})).toHaveCount(0);
    asset=await f.json(brandOwner.context,`${library}/assets/${asset.id}`);
    expect(asset.archived).toBe(true);
    expect((await f.json(brandOwner.context,`${library}/assets`)).items.some((row:{id:string})=>row.id===asset.id)).toBe(false);
    await expectApiError(f,member.context,'POST',`${library}/reuses`,reuseBody(itemR2.item,itemR2.target.version,'U06B 归档后新申请'),409,'library_locked');
    await expectDownload(f,brandOwner.context,`${library}/reuses/${r1Id}/download`,200);
    await adminPage.goto(`/app/${bw.id}/library`);
    await expect(adminPage.getByRole('button',{name:'查看 U06B 成果图片',exact:true})).toHaveCount(0);
    await adminPage.getByLabel('已归档',{exact:true}).check();
    await expect(adminPage.getByRole('button',{name:'查看 U06B 成果图片',exact:true})).toBeVisible();

    // Restore on the real page unlocks new applications again.
    const restoredDetail=await openAsset(adminPage,'U06B 成果图片');
    await restoredDetail.getByRole('button',{name:'恢复成果',exact:true}).click();
    await adminPage.getByRole('region',{name:'归档与恢复',exact:true}).getByRole('button',{name:'核对办理',exact:true}).click();
    await confirm(adminPage,'变更归档状态');
    await expectUpdated(adminPage);
    await expect(restoredDetail).toContainText('有效');
    asset=await f.json(brandOwner.context,`${library}/assets/${asset.id}`);
    expect(asset.archived).toBe(false);

    // Stale admin approval: the policy changed through the API while the approve form stayed open;
    // the real 409 disables the confirmation, keeps the typed reason and re-reads the now-stale record.
    await adminPage.goto(`/app/${bw.id}/library?reuse_id=${rStale.id}`);
    const staleDetail=adminPage.getByRole('region',{name:'复用完整详情',exact:true});
    await staleDetail.getByRole('button',{name:'批准复用',exact:true}).click();
    const staleForm=adminPage.getByRole('region',{name:'批准复用',exact:true});
    await staleForm.getByLabel('办理原因',{exact:true}).fill('旧页上的批准理由');
    await staleForm.getByLabel('已核对目标及当前政策范围',{exact:true}).check();
    await staleForm.getByRole('button',{name:'核对办理',exact:true}).click();
    asset=await f.json(brandOwner.context,`${library}/assets/${asset.id}`,'PATCH',{version:asset.version,usage_scope:'U06B 收窄后的政策',rights_confirmed:true});
    const staleApproveReply=adminPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/reuses/${rStale.id}/decision`));
    await confirm(adminPage,'批准复用');
    expect((await staleApproveReply).status()).toBe(409);
    const staleDialog=adminPage.getByRole('alertdialog',{name:'批准复用',exact:true});
    await expect(staleDialog.getByRole('alert')).toContainText('当前版本或范围已变化，本次确认停用');
    await expect(staleDialog.getByRole('button',{name:'确认提交',exact:true})).toBeDisabled();
    await cancelDialog(adminPage,'批准复用');
    await expect(staleForm.getByLabel('办理原因',{exact:true})).toHaveValue('旧页上的批准理由');
    await staleForm.getByRole('button',{name:'重新读取当前记录',exact:true}).click();
    await expect(staleForm.getByRole('button',{name:'核对后继续编辑',exact:true})).toBeEnabled();
    expect((await f.json(brandOwner.context,`${library}/reuses/${rStale.id}`)).status).toBe('pending');
    expect((await f.json(brandOwner.context,`${library}/reuses/${rStale.id}`)).scope_current).toBe(false);
    await expectDownload(f,brandOwner.context,`${library}/reuses/${r1Id}/download`,409,'library_scope_conflict');
    await memberPage.reload();
    await expect(memberReuse).toContainText('已变化，须重新申请');
    await expect(memberReuse.getByRole('button',{name:'下载用途包',exact:true})).toHaveCount(0);

    // Admin widens the policy on the real edit form: new scope text plus the 小红书 channel with rights re-confirmed.
    await adminPage.goto(`/app/${bw.id}/library?asset=${asset.id}`);
    const editAsset=adminPage.getByRole('region',{name:'成果完整详情',exact:true});
    await editAsset.getByRole('button',{name:'修订成果政策',exact:true}).click();
    const editForm=adminPage.getByRole('region',{name:'修订成果政策',exact:true});
    await editForm.getByLabel('使用范围',{exact:true}).fill('U06B 官网与小红书展示');
    await editForm.getByLabel('小红书',{exact:true}).check();
    await editForm.getByLabel('确认登记政策与使用权',{exact:true}).check();
    await editForm.getByRole('button',{name:'核对办理',exact:true}).click();
    const editReply=adminPage.waitForResponse(r=>r.request().method()==='PATCH'&&new URL(r.url()).pathname.endsWith(`/assets/${asset.id}`));
    await confirm(adminPage,'修订成果政策');
    expect((await editReply).status()).toBe(200);
    await expectUpdated(adminPage);
    await expect(editAsset).toContainText('U06B 官网与小红书展示');
    await expect(editAsset).toContainText('网站、小红书');
    asset=await f.json(brandOwner.context,`${library}/assets/${asset.id}`);
    expect(asset.usage_scope).toBe('U06B 官网与小红书展示');
    expect([...asset.allowed_channels].sort()).toEqual(['website','xiaohongshu']);
    const history=await f.json(brandOwner.context,`${library}/assets/${asset.id}/history`);
    expect(history.items[0].usage_scope).toBe('U06B 官网与小红书展示');

    // The old approved purpose stays locked after the real policy revision; a fresh application on the
    // new channel is applied for on the real page, approved, and downloads a real zip.
    await expectDownload(f,brandOwner.context,`${library}/reuses/${r1Id}/download`,409,'library_scope_conflict');
    await memberPage.goto(`/app/${bw.id}/library`);
    const r2Detail=await applyReuse(memberPage,'U06B 成果图片',`U06B 小红书目标 · 小红书 · V${itemXhs.target.version}`,'U06B 小红书重新申请用途');
    await expectUpdated(memberPage);
    const r2Id=new URL(memberPage.url()).searchParams.get('reuse_id');
    expect(r2Id).toBeTruthy();
    await adminPage.goto(`/app/${bw.id}/library?reuse_id=${r2Id}`);
    const r2Approve=adminPage.getByRole('region',{name:'复用完整详情',exact:true});
    await r2Approve.getByRole('button',{name:'批准复用',exact:true}).click();
    const r2Form=adminPage.getByRole('region',{name:'批准复用',exact:true});
    await r2Form.getByLabel('办理原因',{exact:true}).fill('新政策范围内批准');
    await r2Form.getByLabel('已核对目标及当前政策范围',{exact:true}).check();
    await r2Form.getByRole('button',{name:'核对办理',exact:true}).click();
    await confirm(adminPage,'批准复用');
    await expectUpdated(adminPage);
    await expect(r2Approve).toContainText('已批准');
    await expectDownload(f,brandOwner.context,`${library}/reuses/${r2Id}/download`,200);
    await memberPage.reload();
    await expect(r2Detail).toContainText('已批准');
    await expect(r2Detail).toContainText('仍符合');
    await memberPage.close();
    await adminPage.close();
  }finally{
    await f.close();
  }
});
