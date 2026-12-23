import {test,expect,type BrowserContext,type Page} from '@playwright/test';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';

// U06-02/03 same-chain real-page evidence: the upstream review failure loop
// (return → revise → resubmit, stale-version and duplicate review refusals)
// runs on real pages BEFORE registration, then only the accepted V2 is
// registered in the creator's own library and downloaded by the creator owner
// AND the creator viewer. The viewer download is a direct backend positive
// assertion (the gap named in the U06 closure pre-audit); no route mocks.
// Boundary recorded honestly: the library has no record-export feature — the
// controlled ZIP (assets + manifest + usage) is the only export surface.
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
async function confirm(page:Page,title:string){
  await page.getByRole('alertdialog',{name:title,exact:true}).getByRole('button',{name:'确认提交',exact:true}).click();
}
// Validates the real ZIP bytes the given account downloaded from the isolated API.
async function zipCheck(f:Fixture,context:BrowserContext,path:string,purpose:string){
  const response=await context.request.get(f.apiBase+`/api/v1${path}`,{headers});
  expect(response.status(),path).toBe(200);
  expect(response.headers()['content-disposition']).toContain('accepted-assets.zip');
  await mkdir('.runtime/library-exports',{recursive:true});
  const file=resolve('.runtime/library-exports',`${crypto.randomUUID()}.zip`);
  await writeFile(file,await response.body());
  const code=[
    'import json,pathlib,sys,zipfile',
    'with zipfile.ZipFile(sys.argv[1]) as z:',
    ' names=z.namelist(); assert len(names)==len(set(names))',
    " assert 'usage.json' in names and 'manifest.json' in names",
    ' for name in names:',
    "  p=pathlib.PurePosixPath(name); assert not p.is_absolute() and '..' not in p.parts and '\\\\' not in name",
    " assert any(n.startswith('assets/') for n in names)",
    " manifest=json.loads(z.read('manifest.json')); assert all('media_id' not in m for m in manifest)",
    " usage=json.loads(z.read('usage.json')); assert usage['purpose']==sys.argv[2]",
    " print('Verified creator accepted-library package')",
  ].join('\n');
  expect(execFileSync(resolve(process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python'),['-c',code,file,purpose],{encoding:'utf8'})).toContain('Verified creator');
}

test('U06-02/03 real pages: upstream return/resubmit/review refusals before registration, creator owner and viewer controlled downloads',async({browser})=>{
  test.setTimeout(360000);
  const f=await platformFixture(browser);
  try{
    const brandOwner=await f.account('U06C brand owner');
    const creatorOwner=await f.account('U06C creator owner');
    const bw=await f.json(brandOwner.context,'/workspaces','POST',{name:'U06C brand workspace',kind:'client'});
    const cw=await f.json(creatorOwner.context,'/workspaces','POST',{name:'U06C creator workspace',kind:'creator'});
    const bp=`/workspaces/${bw.id}`,cp=`/workspaces/${cw.id}`;
    const creatorMember=await invite(f,creatorOwner,cp,'member','U06C creator member');
    const creatorViewer=await invite(f,creatorOwner,cp,'viewer','U06C creator viewer');
    const brandRow=await f.json(brandOwner.context,`${bp}/catalog/brands`,'POST',{name:'U06C brand'});
    const product=await f.json(brandOwner.context,`${bp}/catalog/products`,'POST',{brand_id:brandRow.id,name:'U06C product',description:'U06C synthetic product'});
    const partner=await f.json(brandOwner.context,`${bp}/brand/partners`,'POST',{name:'U06C studio',kind:'team',specialty:'',contact:'',notes:''});
    let brief=await f.json(brandOwner.context,`${bp}/brand/briefs`,'POST',{brand_id:brandRow.id,product_id:product.id,title:'U06C 成果项目',objective:'U06C source',requirements:'One image',audience:'',channel:'website',content_type:'image',quantity:1,due_date:'2028-01-20',budget_minor:10000});
    brief=await f.json(brandOwner.context,`${bp}/brand/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
    let coop=await f.json(brandOwner.context,`${bp}/cooperations`,'POST',{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[]});
    const cc=`${cp}/cooperations/${coop.id}`;
    coop=await f.json(creatorOwner.context,cc+'/respond','POST',{version:coop.version,decision:'accepted'});
    coop=await f.json(creatorOwner.context,cc+'/quotes','POST',{version:coop.version,quantity:1,amount_minor:10000,due_date:'2028-01-19',scope:'U06C image',revision_limit:2,notes:''});
    coop=await f.json(creatorOwner.context,`${cc}/quotes/${coop.quotes[0].id}/submit`,'POST',{version:coop.version});
    coop=await f.json(brandOwner.context,`${bp}/cooperations/${coop.id}/quotes/${coop.quotes[0].id}/confirm`,'POST',{version:coop.version,brief_version:brief.version,quote_version:coop.quotes[0].version});
    const projectId=coop.project_id;
    const pp=`${cp}/production/projects/${projectId}`,brandProjectPath=`${bp}/brand/projects/${projectId}`;
    const creatorLibrary=`${cp}/library`;

    // ---- U06-03: task arrangement on the real creator page, member draft on the real page ----
    const ownerPage=await creatorOwner.context.newPage();
    await ownerPage.goto(`/app/${cw.id}/projects/${projectId}`);
    const initialProject=await f.json(creatorOwner.context,pp);
    await ownerPage.getByRole('button',{name:'新建制作任务',exact:true}).click();
    const taskModal=ownerPage.getByRole('dialog',{name:'新建制作任务',exact:true});
    await taskModal.getByLabel('任务名称',{exact:true}).fill('U06C 主图制作');
    await taskModal.getByLabel('对应交付项',{exact:true}).selectOption(initialProject.deliverables[0].id);
    await taskModal.getByLabel('制作负责人',{exact:true}).selectOption(creatorMember.user.id);
    await taskModal.getByLabel('制作要求',{exact:true}).fill('One website product image, isolated test asset.');
    await taskModal.getByRole('button',{name:'确认创建任务',exact:true}).click();
    await expect(taskModal).toHaveCount(0);
    let creatorProject=await f.json(creatorOwner.context,pp);
    const creatorTask=creatorProject.tasks.find((row:{title:string})=>row.title==='U06C 主图制作');
    const taskUrl=`/app/${cw.id}/projects/${projectId}?task=${creatorTask.id}`;
    const memberPage=await creatorMember.context.newPage();
    await memberPage.goto(taskUrl);
    await expect(memberPage.getByRole('button',{name:'正式提交交付',exact:true})).toHaveCount(0);
    await memberPage.getByLabel('交付说明',{exact:true}).fill('U06C 初版凭证');
    // In-memory payload: path-based setInputFiles bodies are truncated when the
    // fixture forwards multipart through route.fetch, so the buffer form is used.
    await memberPage.getByLabel('上传制作图片',{exact:true}).setInputFiles({name:'forest.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')});
    await expect(memberPage.getByRole('img',{name:'forest.jpg',exact:true}).first()).toBeVisible();
    await expect(memberPage.getByLabel('本次交付数量（张）',{exact:true})).toHaveValue('1');
    await memberPage.getByRole('button',{name:'保存制作草稿',exact:true}).click();
    await expect(memberPage.getByText('已保存于本方团队',{exact:true})).toBeVisible();
    expect((await f.json(brandOwner.context,`${brandProjectPath}/tasks`)).total).toBe(0);
    // While the draft is internal, neither side has a registerable library source.
    expect((await f.json(creatorOwner.context,`${creatorLibrary}/sources`)).total).toBe(0);
    expect((await f.json(brandOwner.context,`${bp}/library/sources`)).total).toBe(0);
    await ownerPage.reload();
    const submitReply=ownerPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/tasks/${creatorTask.id}/submit`));
    await ownerPage.getByRole('button',{name:'正式提交交付',exact:true}).click();
    await ownerPage.getByRole('alertdialog',{name:'正式提交交付版本',exact:true}).getByRole('button',{name:'确认提交品牌审阅',exact:true}).click();
    const submitResponse=await submitReply;
    expect(submitResponse.status()).toBe(200);
    let taskState=await submitResponse.json();
    const brandTaskId=taskState.brand_task_id;
    const v1=taskState.submissions[taskState.submissions.length-1];
    expect(v1.sequence).toBe(1);
    await expect(ownerPage.getByText('已正式提交，等待品牌审阅',{exact:true})).toBeVisible();
    // A pending (unaccepted) submission is not a registerable source on either side.
    expect((await f.json(creatorOwner.context,`${creatorLibrary}/sources`)).total).toBe(0);
    expect((await f.json(brandOwner.context,`${bp}/library/sources`)).total).toBe(0);

    // ---- U06-03: brand returns V1 on the real review page; member revises and resubmits V2 ----
    const reviewUrl=`/app/${bw.id}/projects/${projectId}?task=${brandTaskId}`;
    const brandTaskPath=`${brandProjectPath}/tasks/${brandTaskId}`;
    async function brandTaskState(){
      const rows=await f.json(brandOwner.context,`${brandProjectPath}/tasks`);
      return rows.items.find((row:{id:string})=>row.id===brandTaskId);
    }
    const reviewPage=await brandOwner.context.newPage();
    await reviewPage.goto(reviewUrl);
    const returnDialog=reviewPage.getByRole('dialog',{name:'退回修改',exact:true});
    await reviewPage.getByRole('button',{name:'退回修改',exact:true}).click();
    await returnDialog.getByLabel('审核意见',{exact:true}).fill('初版构图不符合要求，请更换主图。');
    const returnReply=reviewPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/submissions/${v1.id}/review`));
    await returnDialog.getByRole('button',{name:'确认退回',exact:true}).click();
    expect((await returnReply).status()).toBe(200);
    await expect(returnDialog).toHaveCount(0);
    await expect(reviewPage.getByText('初版构图不符合要求，请更换主图。',{exact:true})).toBeVisible();
    await expect(reviewPage.getByRole('button',{name:'验收通过',exact:true})).toHaveCount(0);
    let brandTask=await brandTaskState();
    expect(brandTask.status).toBe('changes_requested');
    await memberPage.reload();
    await expect(memberPage.getByText('品牌要求修改 · 版本 1',{exact:true})).toBeVisible();
    await expect(memberPage.getByText('初版构图不符合要求，请更换主图。',{exact:true}).first()).toBeVisible();
    // Replace the proof image: the business quantity stays 1, so the draft must keep one image.
    await memberPage.getByRole('button',{name:'移除草稿图片 forest.jpg',exact:true}).click();
    await memberPage.getByLabel('上传制作图片',{exact:true}).setInputFiles({name:'mountain.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/mountain.jpg')});
    await expect(memberPage.getByRole('img',{name:'mountain.jpg',exact:true}).first()).toBeVisible();
    await expect(memberPage.getByLabel('本次交付数量（张）',{exact:true})).toHaveValue('1');
    await memberPage.getByLabel('交付说明',{exact:true}).fill('U06C 修订版：更换主图');
    await memberPage.getByRole('button',{name:'保存制作草稿',exact:true}).click();
    await expect(memberPage.getByText('已保存于本方团队',{exact:true})).toBeVisible();
    // The returned V1 keeps its review comment; registration still has no accepted source.
    expect((await f.json(creatorOwner.context,`${creatorLibrary}/sources`)).total).toBe(0);
    await ownerPage.reload();
    const resubmitReply=ownerPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/tasks/${creatorTask.id}/submit`));
    await ownerPage.getByRole('button',{name:'正式提交交付',exact:true}).click();
    await ownerPage.getByRole('alertdialog',{name:'正式提交交付版本',exact:true}).getByRole('button',{name:'确认提交品牌审阅',exact:true}).click();
    const resubmitResponse=await resubmitReply;
    expect(resubmitResponse.status()).toBe(200);
    taskState=await resubmitResponse.json();
    const v2=taskState.submissions[taskState.submissions.length-1];
    expect(v2.sequence).toBe(2);
    expect(taskState.submissions[0].decision).toBe('changes_requested');

    // ---- U06-03: stale-version and duplicate review failures on the real page ----
    await reviewPage.reload();
    // The returned V1 no longer offers review controls; the backend refuses an old-version review too.
    await expect(reviewPage.getByRole('button',{name:'退回修改',exact:true})).toHaveCount(0);
    brandTask=await brandTaskState();
    await expectApiError(f,brandOwner.context,'POST',`${brandTaskPath}/submissions/${v1.id}/review`,{version:brandTask.version,decision:'accepted',comment:'旧版验收'},409,'submission_not_reviewable');
    // Open the V2 accept dialog, then let a second manager session accept V2 first:
    // this page's confirm hits a REAL 409 and the dialog blocks with the mapped message.
    const acceptDialog=reviewPage.getByRole('dialog',{name:'验收通过',exact:true});
    await reviewPage.getByRole('button',{name:'验收通过',exact:true}).click();
    await acceptDialog.getByLabel('审核意见',{exact:true}).fill('修订版符合官网要求');
    await f.json(brandOwner.context,`${brandTaskPath}/submissions/${v2.id}/review`,'POST',{version:brandTask.version,decision:'accepted',comment:'修订版验收通过（先行确认）'});
    const staleReviewReply=reviewPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/submissions/${v2.id}/review`));
    await acceptDialog.getByRole('button',{name:'确认验收',exact:true}).click();
    expect((await staleReviewReply).status()).toBe(409);
    await expect(acceptDialog.getByRole('alert')).toContainText('其他成员已修改此资料');
    await expect(acceptDialog.getByRole('button',{name:'确认验收',exact:true})).toHaveCount(0);
    await acceptDialog.getByRole('button',{name:'关闭并核对最新资料',exact:true}).click();
    await expect(acceptDialog).toHaveCount(0);
    // A duplicate review of the already-accepted latest version is refused by the backend.
    brandTask=await brandTaskState();
    await expectApiError(f,brandOwner.context,'POST',`${brandTaskPath}/submissions/${v2.id}/review`,{version:brandTask.version,decision:'accepted',comment:'重复验收'},409,'submission_not_reviewable');
    await reviewPage.reload();
    await expect(reviewPage.getByText('修订版验收通过（先行确认）',{exact:true})).toBeVisible();
    await expect(reviewPage.getByRole('button',{name:'验收通过',exact:true})).toHaveCount(0);
    const acceptedProject=await f.json(brandOwner.context,brandProjectPath);
    expect(acceptedProject.deliverables[0].accepted_quantity).toBe(1);
    await memberPage.reload();
    await expect(memberPage.getByText('已验收',{exact:true}).first()).toBeVisible();
    await expect(memberPage.getByRole('button',{name:'保存制作草稿',exact:true})).toHaveCount(0);

    // ---- U06-03 → U06-02: only the accepted V2 becomes a source; creator registers it on the real page ----
    const creatorSources=await f.json(creatorOwner.context,`${creatorLibrary}/sources`);
    expect(creatorSources.total).toBe(1);
    expect(creatorSources.items[0].submission_id).toBe(v2.id);
    expect(creatorSources.items[0].sequence).toBe(2);
    expect(creatorSources.items[0].registered_asset_id).toBeNull();
    // The returned V1 cannot be registered by anyone: the source itself is refused.
    await expectApiError(f,creatorOwner.context,'POST',`${creatorLibrary}/assets`,{request_id:crypto.randomUUID(),submission_id:v1.id,title:'U06C 旧版成果',category:'photography',tags:[],usage_scope:'不应登记',allowed_channels:['website'],rights_confirmed:true},404,'library_not_found');
    await ownerPage.goto(`/app/${cw.id}/library`);
    await ownerPage.getByRole('button',{name:'登记成果',exact:true}).click();
    const registerForm=ownerPage.getByRole('region',{name:'登记成果',exact:true});
    await registerForm.getByLabel('正式验收来源',{exact:true}).selectOption(v2.id);
    await registerForm.getByLabel('成果名称',{exact:true}).fill('U06C 创作者成果');
    await registerForm.getByLabel('使用范围',{exact:true}).fill('创作者自有官网展示');
    await registerForm.getByLabel('网站',{exact:true}).check();
    await registerForm.getByLabel('确认登记政策与使用权',{exact:true}).check();
    await registerForm.getByRole('button',{name:'核对登记',exact:true}).click();
    const registerReply=ownerPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/library/assets'));
    await confirm(ownerPage,'登记成果');
    expect((await registerReply).status()).toBe(201);
    const asset=await (await registerReply).json();
    expect(asset.submission_id).toBe(v2.id);
    expect(asset.sequence).toBe(2);
    expect(asset.resource_count).toBe(1);
    await expect(ownerPage.getByText('成果目录记录已更新。',{exact:true})).toBeVisible();
    const assetDetail=ownerPage.getByRole('region',{name:'成果完整详情',exact:true});
    await expect(assetDetail).toContainText('U06C 创作者成果');
    // A second registration of the same accepted source conflicts.
    await expectApiError(f,creatorOwner.context,'POST',`${creatorLibrary}/assets`,{request_id:crypto.randomUUID(),submission_id:v2.id,title:'U06C 重复登记',category:'photography',tags:[],usage_scope:'重复',allowed_channels:['website'],rights_confirmed:true},409,'library_source_conflict');

    // ---- U06-02: creator member applies for reuse on the real page; owner approves on the real page ----
    await memberPage.goto(`/app/${cw.id}/library`);
    await memberPage.getByRole('button',{name:'查看 U06C 创作者成果',exact:true}).click();
    const memberAssetDetail=memberPage.getByRole('region',{name:'成果完整详情',exact:true});
    await memberAssetDetail.getByRole('button',{name:'申请复用',exact:true}).click();
    const reuseForm=memberPage.getByRole('region',{name:'申请复用',exact:true});
    await expect(reuseForm.getByLabel('目标类型',{exact:true}).locator('option')).toHaveCount(1); // creator side: project targets only
    await reuseForm.getByLabel('复用目标',{exact:true}).selectOption({label:`U06C 成果项目 · 网站 · V${acceptedProject.version}`});
    await reuseForm.getByLabel('复用用途',{exact:true}).fill('创作者作品集官网展示');
    await reuseForm.getByRole('button',{name:'核对申请',exact:true}).click();
    const applyReply=memberPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/library/reuses'));
    await confirm(memberPage,'申请复用');
    expect((await applyReply).status()).toBe(201);
    const reuse=await (await applyReply).json();
    await expect(memberPage.getByText('成果目录记录已更新。',{exact:true})).toBeVisible();
    const memberReuseDetail=memberPage.getByRole('region',{name:'复用完整详情',exact:true});
    await expect(memberReuseDetail).toContainText('待审批');
    await expect(memberReuseDetail.getByRole('button',{name:'下载用途包',exact:true})).toHaveCount(0);
    // A viewer cannot apply; a pending purpose cannot be downloaded by anyone.
    await expectApiError(f,creatorViewer.context,'POST',`${creatorLibrary}/reuses`,{request_id:crypto.randomUUID(),asset_id:asset.id,asset_version:asset.version,target_kind:'project',target_id:projectId,target_version:acceptedProject.version,channel:'website',purpose:'viewer 越权申请'},403,'forbidden');
    for(const account of [creatorOwner,creatorMember,creatorViewer])
      await expectApiError(f,account.context,'GET',`${creatorLibrary}/reuses/${reuse.id}/download`,undefined,409,'library_locked');
    await ownerPage.goto(`/app/${cw.id}/library?reuse_id=${reuse.id}`);
    const ownerReuseDetail=ownerPage.getByRole('region',{name:'复用完整详情',exact:true});
    await ownerReuseDetail.getByRole('button',{name:'批准复用',exact:true}).click();
    const approveForm=ownerPage.getByRole('region',{name:'批准复用',exact:true});
    await approveForm.getByLabel('办理原因',{exact:true}).fill('目标与政策已核对，批准作品集展示');
    await approveForm.getByLabel('已核对目标及当前政策范围',{exact:true}).check();
    await approveForm.getByRole('button',{name:'核对办理',exact:true}).click();
    const approveReply=ownerPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/reuses/${reuse.id}/decision`));
    await confirm(ownerPage,'批准复用');
    expect((await approveReply).status()).toBe(200);
    await expect(ownerPage.getByText('成果目录记录已更新。',{exact:true})).toBeVisible();
    await expect(ownerReuseDetail).toContainText('已批准');

    // ---- U06-02: creator OWNER downloads the controlled ZIP on the real page ----
    const ownerDownloadEvent=ownerPage.waitForEvent('download');
    await ownerReuseDetail.getByRole('button',{name:'下载用途包',exact:true}).click();
    expect((await ownerDownloadEvent).suggestedFilename()).toBe('accepted-assets.zip');
    await expect(ownerPage.getByText('用途包已下载。',{exact:true})).toBeVisible();
    await zipCheck(f,creatorOwner.context,`${creatorLibrary}/reuses/${reuse.id}/download`,'创作者作品集官网展示');

    // ---- U06-02: creator VIEWER downloads on the real page + direct backend positive assertion ----
    const viewerPage=await creatorViewer.context.newPage();
    await viewerPage.goto(`/app/${cw.id}/library?reuse_id=${reuse.id}`);
    const viewerReuseDetail=viewerPage.getByRole('region',{name:'复用完整详情',exact:true});
    await expect(viewerReuseDetail).toContainText('已批准');
    await expect(viewerReuseDetail).toContainText('创作者作品集官网展示');
    for(const name of ['取消申请','批准复用','拒绝复用'])await expect(viewerReuseDetail.getByRole('button',{name,exact:true})).toHaveCount(0);
    await expect(viewerPage.getByRole('button',{name:'登记成果',exact:true})).toHaveCount(0);
    await viewerPage.getByRole('tab',{name:'成果资产',exact:true}).click();
    await viewerPage.getByRole('button',{name:'查看 U06C 创作者成果',exact:true}).click();
    const viewerAssetDetail=viewerPage.getByRole('region',{name:'成果完整详情',exact:true});
    for(const name of ['申请复用','修订成果政策','归档成果'])await expect(viewerAssetDetail.getByRole('button',{name,exact:true})).toHaveCount(0);
    await expectApiError(f,creatorViewer.context,'PATCH',`${creatorLibrary}/assets/${asset.id}`,{version:asset.version,archived:true},403,'forbidden');
    await expectApiError(f,creatorViewer.context,'POST',`${creatorLibrary}/reuses/${reuse.id}/decision`,{version:reuse.version+1,asset_version:asset.version,decision:'rejected',reason:'viewer 越权审批'},403,'forbidden');
    // Direct backend positive: the creator viewer really downloads the approved package bytes.
    await zipCheck(f,creatorViewer.context,`${creatorLibrary}/reuses/${reuse.id}/download`,'创作者作品集官网展示');
    await viewerPage.getByRole('tab',{name:'复用记录',exact:true}).click();
    await viewerPage.getByRole('button',{name:'查看用途 U06C 成果项目',exact:true}).click();
    const viewerDownloadEvent=viewerPage.waitForEvent('download');
    await viewerReuseDetail.getByRole('button',{name:'下载用途包',exact:true}).click();
    expect((await viewerDownloadEvent).suggestedFilename()).toBe('accepted-assets.zip');
    await expect(viewerPage.getByText('用途包已下载。',{exact:true})).toBeVisible();

    // Cross-workspace boundary: the brand side cannot see or download the creator's private library records.
    await expectApiError(f,brandOwner.context,'GET',`${creatorLibrary}/assets/${asset.id}`,undefined,404);
    await expectApiError(f,brandOwner.context,'GET',`${creatorLibrary}/reuses/${reuse.id}/download`,undefined,404);
    // And the creator's library holds only their own registration, not the brand workspace's records.
    expect((await f.json(creatorOwner.context,`${creatorLibrary}/assets`)).total).toBe(1);
    expect((await f.json(brandOwner.context,`${bp}/library/assets`)).total).toBe(0);
    await viewerPage.close();
    await memberPage.close();
    await reviewPage.close();
    await ownerPage.close();
  }finally{
    await f.close();
  }
});