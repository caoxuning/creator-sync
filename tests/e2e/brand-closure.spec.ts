import {test,expect,type BrowserContext} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {fixture,headers,capture} from './helpers/roles';

test.setTimeout(90000);

type Fixture=Awaited<ReturnType<typeof fixture>>;
async function read(context:BrowserContext,path:string) {
  // Task API exposes a project-scoped list, not a task GET endpoint.
  const taskPath=path.match(/^(.*\/tasks)\/([^/]+)$/);
  if(taskPath) {
    const list=await read(context,taskPath[1]);
    const task=list.items.find((item:{id:string})=>item.id===taskPath[2]);
    expect(task,`task ${taskPath[2]} exists in scoped list`).toBeTruthy();return task;
  }
  const response=await context.request.get('/api/v1'+path);
  expect(response.ok(),`GET ${path}: ${response.status()}`).toBeTruthy();
  return response.json();
}
async function patch(f:Fixture,path:string,data:unknown) {
  const response=await f.owner.context.request.patch('/api/v1'+path,{headers,data});
  expect(response.ok(),`PATCH ${path}: ${response.status()}`).toBeTruthy();return response.json();
}
async function image(f:Fixture,name:string) {
  const response=await f.owner.context.request.post(`/api/v1${f.wp}/catalog/media`,{headers,multipart:{brand_id:f.brand.id,file:{name,mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/mountain.jpg')}}});
  expect(response.status()).toBe(201);return response.json();
}
async function accept(f:Fixture,task:{id:string},mediaIds:string[],quantity=mediaIds.length) {
  const path=`${f.base}/projects/${f.project.id}/tasks/${task.id}`;
  const current=await read(f.owner.context,path);
  const submission=await f.post(path+'/submissions',{version:current.version,note:'真实业务数量验收',media_ids:mediaIds,declared_quantity:quantity});
  const fresh=await read(f.owner.context,path);
  await f.post(`${path}/submissions/${submission.id}/review`,{version:fresh.version,decision:'accepted',comment:'核对实际交付数量'});
  return submission;
}

test('six images cannot close with one; additive delivery and task progress keep terms approvals valid',async({browser})=>{
  const f=await fixture(browser,6);
  try {
    const pp=`${f.base}/projects/${f.project.id}`;
    const task=await f.task('六张主图首张',f.owner.user.id);
    const first=await image(f,'closure-first.jpg');
    await accept(f,task,[first.id]);
    let project=await read(f.owner.context,pp);
    expect(project.deliverables[0].accepted_quantity).toBe(1);
    expect(project.archive_blockers).toContain('deliveries_incomplete');
    expect((await f.owner.context.request.post('/api/v1'+pp+'/archive',{headers,data:{version:project.version}})).status()).toBe(409);
    const duplicate=await f.task('不能重复计数',f.owner.user.id);
    const reused=await f.owner.context.request.post(`/api/v1${pp}/tasks/${duplicate.id}/submissions`,{headers,data:{version:duplicate.version,media_ids:[first.id],declared_quantity:1,note:''}});
    expect(reused.status()).toBe(409);expect((await reused.json()).error.code).toBe('delivery_media_reused');
    await patch(f,`${pp}/tasks/${duplicate.id}`,{version:duplicate.version,status:'cancelled'});
    const rest=await f.task('其余五张主图',f.owner.user.id);
    const proofs=[];for(let i=0;i<5;i++)proofs.push((await image(f,`closure-rest-${i}.jpg`)).id);
    const page=await f.owner.context.newPage();
    await page.goto(`/app/${f.ws.id}/projects/${f.project.id}`);
    await expect(page.getByRole('region',{name:'约定交付清单',exact:true})).toContainText('归档前待处理');
    await expect(page.getByRole('button',{name:'归档项目',exact:true})).toBeDisabled();
    await page.getByRole('button',{name:'发起范围变更',exact:true}).click();
    const editor=page.getByRole('dialog',{name:'发起范围变更',exact:true});
    await expect(editor).toContainText('仅追加新交付项');
    await editor.getByLabel('变更标题',{exact:true}).fill('追加详情页');
    await editor.getByLabel('变更原因',{exact:true}).fill('增加商品详情渠道');
    await editor.getByLabel('变更后范围',{exact:true}).fill('六张主图及一套详情页');
    await editor.getByRole('button',{name:'添加交付项',exact:true}).click();
    await editor.getByLabel('交付项名称 1',{exact:true}).fill('详情页一套');
    await editor.getByLabel('内容类型',{exact:true}).selectOption('detail_page');
    const progressed=await patch(f,`${pp}/tasks/${rest.id}`,{version:rest.version,status:'in_progress'});
    await capture(page,'closure-change-editor');
    await page.setViewportSize({width:1440,height:900});
    await editor.getByRole('button',{name:'提交变更',exact:true}).click();
    await expect(editor).not.toBeVisible();
    const pending=(await read(f.owner.context,pp+'/changes')).items[0];
    const terms=project.terms_version;
    await patch(f,`${pp}/tasks/${rest.id}`,{version:progressed.version,status:'todo'});
    expect((await read(f.owner.context,pp)).terms_version).toBe(terms);
    await page.reload();await expect(page.getByRole('button',{name:'批准变更',exact:true})).toBeEnabled();
    await page.getByRole('button',{name:'批准变更',exact:true}).click();
    await page.getByRole('button',{name:'确认批准',exact:true}).click();
    await expect(page.getByText('已批准',{exact:true})).toBeVisible();
    expect((await read(f.owner.context,pp+'/changes')).items.find((x:{id:string})=>x.id===pending.id).outdated).toBe(false);
    await accept(f,rest,proofs);
    project=await read(f.owner.context,pp);
    expect(project.archive_blockers).toContain('deliveries_incomplete');
    const detail=project.deliverables.find((x:{title:string})=>x.title==='详情页一套');
    const detailTask=await f.post(pp+'/tasks',{title:'完成新增详情页',specification:'',due_date:project.due_date,assignee_id:f.owner.user.id,deliverable_id:detail.id});
    await page.reload();
    await page.getByRole('button',{name:'打开任务 完成新增详情页',exact:true}).click();
    await page.getByRole('button',{name:'提交新版本',exact:true}).click();
    const submissionEditor=page.getByRole('dialog',{name:'提交新版本',exact:true});
    await submissionEditor.getByLabel('申报交付数量（套）',{exact:true}).fill('1');
    for(const name of ['closure-first.jpg','closure-rest-0.jpg']) await submissionEditor.getByRole('checkbox',{name:`选择图片 ${name}`,exact:true}).check();
    await submissionEditor.getByRole('button',{name:'提交版本',exact:true}).click();
    await expect(submissionEditor).not.toBeVisible();
    await page.getByRole('button',{name:'验收通过',exact:true}).click();
    await expect(page.getByRole('dialog',{name:'验收通过',exact:true})).toContainText('申报 1 套');
    await page.getByRole('button',{name:'确认验收',exact:true}).click();
    await expect(page.getByRole('button',{name:'归档项目',exact:true})).toBeEnabled();
    await capture(page,'closure-quantities');
    await page.setViewportSize({width:1440,height:900});
    await page.getByRole('button',{name:'归档项目',exact:true}).click();
    await page.getByRole('dialog',{name:'归档项目',exact:true}).getByRole('button',{name:'取消',exact:true}).click();
    expect((await read(f.owner.context,pp)).status).toBe('active');
    expect((await read(f.owner.context,`${pp}/tasks/${detailTask.id}/submissions`)).items[0].declared_quantity).toBe(1);
  } finally {await f.owner.context.close();}
});

test('source correction preserves original snapshot and requires explicit acknowledgement and resubmission',async({browser})=>{
  const f=await fixture(browser);
  try {
    const pp=`${f.base}/projects/${f.project.id}`;
    const task=await f.task('资料核对任务',f.owner.user.id);
    const media=await image(f,'source-proof.jpg');
    const old=await f.post(`${pp}/tasks/${task.id}/submissions`,{version:task.version,media_ids:[media.id],declared_quantity:1,note:'旧资料稿件'});
    const snapshot=f.project.scope_snapshot;
    const beforeCorrection=await read(f.owner.context,pp);
    const pending=await f.post(pp+'/changes',{project_version:beforeCorrection.version,terms_version:beforeCorrection.terms_version,title:'待审批费用调整',reason:'核对当前约定',scope:beforeCorrection.current_scope,delta_amount_minor:100});
    const page=await f.owner.context.newPage();
    await page.goto(`/app/${f.ws.id}/projects/${f.project.id}?task=${task.id}`);
    await page.getByRole('button',{name:'纠正项目资料',exact:true}).click();
    const editor=page.getByRole('dialog',{name:'纠正项目资料',exact:true});
    await editor.getByLabel('资料更新原因',{exact:true}).fill('补充当前商品规格依据');
    await editor.getByLabel('关联商品',{exact:true}).selectOption(f.product.id);
    await expect(editor.getByRole('button',{name:'确认更新资料',exact:true})).toBeEnabled();
    await capture(page,'closure-source-editor');
    await page.setViewportSize({width:1440,height:900});
    await editor.getByRole('button',{name:'确认更新资料',exact:true}).click();
    await expect(editor).not.toBeVisible();
    let project=await read(f.owner.context,pp);
    expect(project.scope_snapshot).toEqual(snapshot);
    expect(project.source_version).toBe(2);
    expect(project.current_source_snapshot.product.id).toBe(f.product.id);
    expect((await read(f.owner.context,pp+'/changes')).items.find((item:{id:string})=>item.id===pending.id).outdated).toBe(true);
    await expect(page.getByRole('button',{name:'批准变更',exact:true})).toBeDisabled();
    await expect(page.getByText('约定已更新，此变更已过期。请驳回后按最新约定重新发起。',{exact:true})).toBeVisible();
    const current=await read(f.owner.context,`${pp}/tasks/${task.id}`);
    const staleReview=await f.owner.context.request.post(`/api/v1${pp}/tasks/${task.id}/submissions/${old.id}/review`,{headers,data:{version:current.version,decision:'accepted',comment:''}});
    expect(staleReview.status()).toBe(409);
    await expect(page.getByRole('region',{name:'当前有效资料',exact:true})).toContainText(f.product.name);
    await expect(page.getByRole('region',{name:'立项资料快照',exact:true})).not.toContainText(f.product.name);
    await page.getByRole('button',{name:'核对当前资料',exact:true}).click();
    const confirmation=page.getByRole('dialog',{name:'确认已核对当前资料',exact:true});
    await confirmation.getByRole('button',{name:'取消',exact:true}).click();
    expect((await read(f.owner.context,`${pp}/tasks/${task.id}`)).source_ack_required).toBe(true);
    await page.getByRole('button',{name:'核对当前资料',exact:true}).click();
    await confirmation.getByRole('checkbox').check();await confirmation.getByRole('button',{name:'确认资料已核对',exact:true}).click();
    await expect(confirmation).not.toBeVisible();
    const acknowledged=await read(f.owner.context,`${pp}/tasks/${task.id}`);
    expect(acknowledged.source_ack_required).toBe(false);
    const bypass=await f.owner.context.request.post(`/api/v1${pp}/tasks/${task.id}/submissions/${old.id}/review`,{headers,data:{version:acknowledged.version,decision:'accepted',comment:''}});
    expect(bypass.status()).toBe(409);
    await page.getByRole('button',{name:'退回修改',exact:true}).click();
    await page.getByRole('dialog',{name:'退回修改',exact:true}).getByLabel('审核意见',{exact:true}).fill('当前资料已更新，请按版本2重新提交');
    await page.getByRole('button',{name:'确认退回',exact:true}).click();
    await expect(page.getByRole('button',{name:'提交新版本',exact:true})).toBeEnabled();
    await capture(page,'closure-sources');
    await accept(f,acknowledged,[media.id]);
    project=await read(f.owner.context,pp);expect(project.scope_snapshot).toEqual(snapshot);
    const versions=(await read(f.owner.context,`${pp}/tasks/${task.id}/submissions`)).items;
    expect(versions.find((x:{id:string})=>x.id===old.id).source_version).toBe(1);
    expect(versions.find((x:{source_version:number})=>x.source_version===2).decision).toBe('accepted');
  } finally {await f.owner.context.close();}
});

test('viewer is hidden from assignees and cannot write; removed member assignment is visibly handed over',async({browser})=>{
  const f=await fixture(browser);const viewer=await f.invite('viewer');const member=await f.invite('member');
  try {
    const pp=`${f.base}/projects/${f.project.id}`;
    const task=await f.task('需要交接的制作',member.user.id);
    const page=await f.owner.context.newPage();await page.goto(`/app/${f.ws.id}/projects/${f.project.id}`);
    await page.getByRole('button',{name:`编辑任务 ${task.title}`,exact:true}).click();
    const editor=page.getByRole('dialog',{name:'编辑任务',exact:true});
    await expect(editor.getByLabel('负责人',{exact:true}).locator(`option[value="${viewer.user.id}"]`)).toHaveCount(0);
    await editor.getByRole('button',{name:'取消',exact:true}).click();
    const invalid=await f.owner.context.request.patch(`/api/v1${pp}/tasks/${task.id}`,{headers,data:{version:task.version,assignee_id:viewer.user.id}});
    expect(invalid.status()).toBe(409);expect((await invalid.json()).error.code).toBe('assignee_ineligible');
    const readonly=await viewer.context.newPage();await readonly.goto(`/app/${f.ws.id}/projects/${f.project.id}`);
    for(const name of ['新建任务','纠正项目资料','发起范围变更','建立交付清单']) await expect(readonly.getByRole('button',{name,exact:true})).toHaveCount(0);
    expect((await viewer.context.request.post(`/api/v1${pp}/sources`,{headers,data:{version:f.project.version,reason:'不允许只读修改',product_id:null,sku_id:null,reference_media_ids:[]}})).status()).toBe(403);
    expect((await viewer.context.request.patch(`/api/v1${pp}/tasks/${task.id}`,{headers,data:{version:task.version,status:'in_progress'}})).status()).toBe(403);
    expect((await viewer.context.request.post(`/api/v1${pp}/delivery-baseline`,{headers,data:{version:f.project.version,deliverables:[{title:'越权基线',content_type:'image',required_quantity:1}]}})).status()).toBe(403);
    expect((await viewer.context.request.post(`/api/v1${pp}/tasks/${task.id}/acknowledge-sources`,{headers,data:{version:task.version,source_version:1}})).status()).toBe(403);
    const proof=await image(f,'handover-existing.jpg');
    const submitted=await f.post(`${pp}/tasks/${task.id}/submissions`,{version:task.version,media_ids:[proof.id],declared_quantity:1,note:'交接前待审核版本'});
    const membership=(await read(f.owner.context,f.wp+'/members')).items.find((x:{user_id:string})=>x.user_id===member.user.id);
    expect((await f.owner.context.request.delete(`/api/v1${f.wp}/members/${membership.id}`,{headers})).status()).toBe(200);
    await page.reload();await expect(page.getByRole('row').filter({hasText:task.title})).toContainText('待交接');
    await expect(page.getByRole('button',{name:`取消任务 ${task.title}`,exact:true})).toHaveCount(0);
    const handover=await read(f.owner.context,`${pp}/tasks/${task.id}`);expect(handover.handover_required).toBe(true);
    await page.getByRole('button',{name:`编辑任务 ${task.title}`,exact:true}).click();
    await expect(editor).toContainText(member.user.name);
    await editor.getByLabel('负责人',{exact:true}).selectOption(f.owner.user.id);
    await editor.getByRole('button',{name:'保存任务',exact:true}).click();await expect(editor).not.toBeVisible();
    const reassigned=await read(f.owner.context,`${pp}/tasks/${task.id}`);expect(reassigned.handover_required).toBe(false);expect(reassigned.assignee_id).toBe(f.owner.user.id);expect(reassigned.status).toBe('changes_requested');
    const preserved=(await read(f.owner.context,`${pp}/tasks/${task.id}/submissions`)).items.find((item:{id:string})=>item.id===submitted.id);
    expect(preserved.media_ids).toEqual([proof.id]);expect(preserved.decision).toBe('changes_requested');
    expect(reassigned.assignment_history.some((item:{assignee_id:string;reason:string})=>item.assignee_id===member.user.id&&item.reason==='member_removed')).toBe(true);
    await capture(page,'closure-handover');
  } finally {await viewer.context.close();await member.context.close();await f.owner.context.close();}
});

test('member cannot implicitly return a submitted task during handover but can reassign after manager return',async({browser})=>{
  const f=await fixture(browser);
  const maker=await f.invite('admin');
  const writer=await f.invite('member');
  try {
    const pp=`${f.base}/projects/${f.project.id}`;
    const task=await f.task('待审核交接权限',maker.user.id);
    const proof=await image(f,'member-handover-review.jpg');
    const submission=await f.post(`${pp}/tasks/${task.id}/submissions`,{version:task.version,media_ids:[proof.id],declared_quantity:1,note:''});
    const members=(await read(f.owner.context,f.wp+'/members')).items;
    const membership=members.find((item:{user_id:string})=>item.user_id===maker.user.id);
    await patch(f,`${f.wp}/members/${membership.id}`,{role:'viewer'});
    const page=await writer.context.newPage();
    await page.goto(`/app/${f.ws.id}/projects/${f.project.id}`);
    await expect(page.getByRole('row').filter({hasText:task.title})).toContainText('待交接');
    await expect(page.getByRole('button',{name:`编辑任务 ${task.title}`,exact:true})).toHaveCount(0);
    await page.getByRole('button',{name:`打开任务 ${task.title}`,exact:true}).click();
    await expect(page.getByText('待审核版本的交接需由所有者或管理员处理。',{exact:true})).toBeVisible();
    const current=await read(f.owner.context,`${pp}/tasks/${task.id}`);
    expect((await writer.context.request.patch(`/api/v1${pp}/tasks/${task.id}`,{headers,data:{version:current.version,assignee_id:writer.user.id}})).status()).toBe(403);
    await f.post(`${pp}/tasks/${task.id}/submissions/${submission.id}/review`,{version:current.version,decision:'changes_requested',comment:'明确退回后交接'});
    await page.reload();
    await page.getByRole('button',{name:`编辑任务 ${task.title}`,exact:true}).click();
    const editor=page.getByRole('dialog',{name:'编辑任务',exact:true});
    await editor.getByLabel('负责人',{exact:true}).selectOption(writer.user.id);
    await editor.getByRole('button',{name:'保存任务',exact:true}).click();
    await expect(editor).toHaveCount(0);
    const assigned=await read(f.owner.context,`${pp}/tasks/${task.id}`);
    expect(assigned.assignee_id).toBe(writer.user.id);
    expect(assigned.handover_required).toBe(false);
  } finally {await writer.context.close();await maker.context.close();await f.owner.context.close();}
});

test('plan execution follows linked brief and archived project without overwriting planned status',async({browser})=>{
  const f=await fixture(browser);
  try {
    const cp=f.wp+'/content-plans';
    const plan=await f.post(cp,{brand_id:f.brand.id,name:'执行结果独立核对',description:'',start_date:'2028-01-01',end_date:'2028-01-31'});
    const item=await f.post(`${cp}/${plan.id}/items`,{title:'关联制作图片',channel:'website',content_type:'image',quantity:1,due_date:'2028-01-20',specification:'保留外观',purpose:'商品上新',reference_media_ids:[]});
    expect(item.execution_status).toBe('not_started');
    const fresh=await read(f.owner.context,`${cp}/${plan.id}`);
    await patch(f,`${cp}/${plan.id}`,{version:fresh.version,status:'active'});
    let brief=await f.post(f.base+'/briefs/from-plan-item',{item_id:item.id});
    const page=await f.owner.context.newPage();
    const url=`/app/${f.ws.id}/plans?plan=${plan.id}`;
    await page.goto(url);
    const row=page.locator(`[data-plan-item-id="${item.id}"]`);
    await expect(row).toContainText('需求整理中');
    await expect(row.getByRole('link',{name:'查看关联简报',exact:true})).toHaveAttribute('href',`/app/${f.ws.id}/briefs/${brief.id}`);
    await expect(row.getByRole('button',{name:`创建需求简报 ${item.title}`,exact:true})).toHaveCount(0);
    brief=await patch(f,`${f.base}/briefs/${brief.id}`,{version:brief.version,objective:'商品上新',requirements:'交付一张主图',status:'ready'});
    await page.reload();await expect(row).toContainText('待立项');
    const proposal=await f.post(`${f.base}/briefs/${brief.id}/proposals`,{partner_id:f.partner.id,amount_minor:100,due_date:'2028-01-20',notes:''});
    brief=await read(f.owner.context,`${f.base}/briefs/${brief.id}`);
    const project=await f.post(`${f.base}/briefs/${brief.id}/start-project`,{version:brief.version,proposal_id:proposal.id,proposal_version:proposal.version});
    await page.reload();await expect(row).toContainText('制作中');
    await expect(row.getByRole('link',{name:'查看合作项目',exact:true})).toHaveAttribute('href',`/app/${f.ws.id}/projects/${project.id}`);
    const pp=`${f.base}/projects/${project.id}`;
    const task=await f.post(pp+'/tasks',{title:'计划主图交付',specification:'',assignee_id:f.owner.user.id,deliverable_id:project.deliverables[0].id,due_date:'2028-01-20'});
    const media=await image(f,'plan-execution.jpg');
    const submitted=await f.post(`${pp}/tasks/${task.id}/submissions`,{version:task.version,media_ids:[media.id],declared_quantity:1,note:''});
    const current=await read(f.owner.context,`${pp}/tasks/${task.id}`);
    await f.post(`${pp}/tasks/${task.id}/submissions/${submitted.id}/review`,{version:current.version,decision:'accepted',comment:''});
    const closing=await read(f.owner.context,pp);expect(closing.archive_blockers).toEqual([]);
    await f.post(pp+'/archive',{version:closing.version});
    const result=(await read(f.owner.context,`${cp}/${plan.id}/items`)).items.find((x:{id:string})=>x.id===item.id);
    expect(result.status).toBe('planned');expect(result.execution_status).toBe('archived');expect(result.project_id).toBe(project.id);
    await page.reload();await expect(row).toContainText('合作已归档');
    await expect(row.getByText('已排期',{exact:true})).toBeVisible();
    await capture(page,'closure-plan-execution');
  } finally {await f.owner.context.close();}
});
