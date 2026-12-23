import {test,expect,type BrowserContext,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';

// U03-02/03/05 same-projectId real-page chain: creative draft → brand review →
// confirm → task link → task assignment → resource booking/conflict/reschedule →
// member demotion with booking replacement and task handover → delivery →
// brand acceptance → bilateral closeout. Page-level failures are REAL server
// responses (concurrent writes, a genuinely archived brand, held-then-released
// transport for the late-response guard) — no route-injected 503/409 bodies.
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
function futureDay(){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(Date.now()+7*86400000));
  const part=(type:string)=>parts.find(item=>item.type===type)!.value;return `${part('year')}-${part('month')}-${part('day')}`;
}
function weekOf(day:string){const date=new Date(`${day}T00:00:00Z`);date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));return date.toISOString().slice(0,10);}

test('U03 real chain: creative confirm, booking conflicts and reschedule, demotion handover, real page failures, delivery acceptance and closeout',async({browser})=>{
  test.setTimeout(600000);
  const f=await platformFixture(browser);
  try{
    const brandOwner=await f.account('U03R brand owner');
    const creatorOwner=await f.account('U03R creator owner');
    const bw=await f.json(brandOwner.context,'/workspaces','POST',{name:'U03R brand workspace',kind:'client'});
    const cw=await f.json(creatorOwner.context,'/workspaces','POST',{name:'U03R creator workspace',kind:'creator'});
    const bp=`/workspaces/${bw.id}`,cp=`/workspaces/${cw.id}`;
    const brandAdmin=await invite(f,brandOwner,bp,'admin','U03R brand admin');
    const creatorAdmin=await invite(f,creatorOwner,cp,'admin','U03R creator admin');
    const creatorMember=await invite(f,creatorOwner,cp,'member','U03R creator member');
    const creatorMember2=await invite(f,creatorOwner,cp,'member','U03R creator member2');
    const creatorViewer=await invite(f,creatorOwner,cp,'viewer','U03R creator viewer');
    const brandRow=await f.json(brandOwner.context,`${bp}/catalog/brands`,'POST',{name:'U03R brand'});
    const product=await f.json(brandOwner.context,`${bp}/catalog/products`,'POST',{brand_id:brandRow.id,name:'U03R product',description:'U03R synthetic product'});
    const partner=await f.json(brandOwner.context,`${bp}/brand/partners`,'POST',{name:'U03R studio',kind:'team',specialty:'',contact:'',notes:''});
    const reference=await brandOwner.context.request.post(f.apiBase+`/api/v1${bp}/catalog/media`,{headers,multipart:{brand_id:brandRow.id,product_id:product.id,file:{name:'reference.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/mountain.jpg')}}});
    expect(reference.status()).toBe(201);
    const referenceImage=await reference.json();
    let brief=await f.json(brandOwner.context,`${bp}/brand/briefs`,'POST',{brand_id:brandRow.id,product_id:product.id,reference_media_ids:[referenceImage.id],title:'U03R 主图项目',objective:'U03 real chain',requirements:'One website product image',audience:'',channel:'website',content_type:'image',quantity:1,due_date:'2028-01-20',budget_minor:10000});
    brief=await f.json(brandOwner.context,`${bp}/brand/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
    let coop=await f.json(brandOwner.context,`${bp}/cooperations`,'POST',{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[referenceImage.id]});
    const cc=`${cp}/cooperations/${coop.id}`;
    coop=await f.json(creatorOwner.context,cc+'/respond','POST',{version:coop.version,decision:'accepted'});
    coop=await f.json(creatorOwner.context,cc+'/quotes','POST',{version:coop.version,quantity:1,amount_minor:10000,due_date:'2028-01-19',scope:'U03R image',revision_limit:2,notes:''});
    coop=await f.json(creatorOwner.context,`${cc}/quotes/${coop.quotes[0].id}/submit`,'POST',{version:coop.version});
    coop=await f.json(brandOwner.context,`${bp}/cooperations/${coop.id}/quotes/${coop.quotes[0].id}/confirm`,'POST',{version:coop.version,brief_version:brief.version,quote_version:coop.quotes[0].version});
    const projectId=coop.project_id;
    const pp=`${cp}/production/projects/${projectId}`,brandProjectPath=`${bp}/brand/projects/${projectId}`;
    const creativeCreator=`${pp}/creative`,creativeBrand=`${brandProjectPath}/creative`;
    const creatorCreativeUrl=`/app/${cw.id}/projects/${projectId}/creative`;
    const brandCreativeUrl=`/app/${bw.id}/projects/${projectId}/creative`;
    const taskBaseUrl=`/app/${cw.id}/projects/${projectId}`;
    const day=futureDay(),week=weekOf(day);
    const scheduleUrl=`/app/${cw.id}/resources?week=${week}&project_id=${projectId}`;

    // ---- U03-02: member authors the creative draft on the real page; owner submits; brand reviews ----
    const memberCreative=await creatorMember.context.newPage();
    await memberCreative.goto(creatorCreativeUrl);
    await expect(memberCreative.getByRole('heading',{name:'策划与分镜',exact:true})).toBeVisible();
    await memberCreative.getByLabel('方案标题',{exact:true}).fill('U03R 拍摄方案');
    await memberCreative.getByLabel('创意概述',{exact:true}).fill('先环境后材质，保留真实外观。');
    await memberCreative.getByRole('button',{name:'新增脚本段',exact:true}).click();
    await memberCreative.getByLabel('脚本段 1 标题',{exact:true}).fill('开场环境');
    await memberCreative.getByLabel('脚本段 1 正文',{exact:true}).fill('商品完整出现在自然环境中。');
    await memberCreative.getByRole('button',{name:'新增分镜',exact:true}).click();
    await memberCreative.getByLabel('镜头 1 标题',{exact:true}).fill('商品与环境全景');
    await memberCreative.getByLabel('镜头 1 画面',{exact:true}).fill('商品在前景，环境保持自然比例。');
    await memberCreative.getByRole('checkbox',{name:'镜头 1 参考图 reference.jpg',exact:true}).check();
    await memberCreative.getByRole('button',{name:'保存草稿',exact:true}).click();
    await memberCreative.getByRole('alertdialog',{name:'保存策划草稿',exact:true}).getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(creatorMember.context,creativeCreator)).version).toBe(0);
    await memberCreative.getByRole('button',{name:'保存草稿',exact:true}).click();
    await memberCreative.getByRole('alertdialog',{name:'保存策划草稿',exact:true}).getByRole('button',{name:'确认保存',exact:true}).click();
    await expect(memberCreative.getByText('私有草稿已保存。',{exact:true})).toBeVisible();
    await expect(memberCreative.getByRole('button',{name:'提交品牌审核',exact:true})).toHaveCount(0);
    // The private draft never leaks to the brand before formal submission.
    expect((await f.json(brandOwner.context,creativeBrand)).draft).toBeNull();
    const ownerCreative=await creatorOwner.context.newPage();
    await ownerCreative.goto(creatorCreativeUrl);
    await ownerCreative.getByRole('button',{name:'提交品牌审核',exact:true}).click();
    await ownerCreative.getByRole('alertdialog',{name:'提交品牌审核',exact:true}).getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(creatorOwner.context,creativeCreator)).revisions).toHaveLength(0);
    await ownerCreative.getByRole('button',{name:'提交品牌审核',exact:true}).click();
    const submitCreativeReply=ownerCreative.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/creative/submit'));
    await ownerCreative.getByRole('alertdialog',{name:'提交品牌审核',exact:true}).getByRole('button',{name:'确认提交',exact:true}).click();
    expect((await submitCreativeReply).status()).toBe(200);
    await expect(ownerCreative.getByText('已提交品牌审核。',{exact:true})).toBeVisible();
    const brandCreative=await brandAdmin.context.newPage();
    await brandCreative.goto(brandCreativeUrl);
    await brandCreative.getByLabel('审核说明',{exact:true}).fill('补充商品与环境的比例关系。');
    await brandCreative.getByRole('button',{name:'要求修改',exact:true}).click();
    await brandCreative.getByRole('alertdialog',{name:'要求修改方案',exact:true}).getByRole('button',{name:'确认要求修改',exact:true}).click();
    await expect(brandCreative.getByRole('alertdialog')).toHaveCount(0);
    await memberCreative.reload();
    await memberCreative.getByLabel('镜头 1 画面',{exact:true}).fill('商品与环境比例按真实外观绘制。');
    await memberCreative.getByRole('button',{name:'保存草稿',exact:true}).click();
    await memberCreative.getByRole('alertdialog',{name:'保存策划草稿',exact:true}).getByRole('button',{name:'确认保存',exact:true}).click();
    await expect(memberCreative.getByText('私有草稿已保存。',{exact:true})).toBeVisible();
    // ---- U03-03: stale creative draft save hits a REAL server 409 and keeps the local input ----
    const savedCreative=await f.json(creatorMember.context,creativeCreator);
    await memberCreative.getByLabel('创意概述',{exact:true}).fill('本地未保存的新概述，必须保留。');
    await f.json(creatorAdmin.context,`${creativeCreator}/draft`,'POST',{version:savedCreative.version,project_version:savedCreative.project_version,source_version:savedCreative.source_version,content:{...savedCreative.draft,concept:'另一管理员先行保存的概述。'}});
    const staleSaveReply=memberCreative.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/creative/draft'));
    await memberCreative.getByRole('button',{name:'保存草稿',exact:true}).click();
    await memberCreative.getByRole('alertdialog',{name:'保存策划草稿',exact:true}).getByRole('button',{name:'确认保存',exact:true}).click();
    expect((await staleSaveReply).status()).toBe(409);
    const staleCreativeDialog=memberCreative.getByRole('alertdialog',{name:'保存策划草稿',exact:true});
    await expect(staleCreativeDialog.getByRole('alert')).toContainText('策划或项目版本已变化');
    await expect(staleCreativeDialog.getByRole('button',{name:'确认保存',exact:true})).toBeDisabled();
    await staleCreativeDialog.getByRole('button',{name:'取消',exact:true}).click();
    await expect(memberCreative.getByLabel('创意概述',{exact:true})).toHaveValue('本地未保存的新概述，必须保留。');
    await expect(memberCreative.getByText('有未保存修改',{exact:true})).toBeVisible();
    // Reconcile explicitly: rebase on the current server draft, keep the local intent, save again.
    const rebased=await f.json(creatorMember.context,creativeCreator);
    await memberCreative.reload();
    await expect(memberCreative.getByLabel('创意概述',{exact:true})).toHaveValue('另一管理员先行保存的概述。');
    await memberCreative.getByLabel('创意概述',{exact:true}).fill('本地未保存的新概述，必须保留。');
    await memberCreative.getByRole('button',{name:'保存草稿',exact:true}).click();
    await memberCreative.getByRole('alertdialog',{name:'保存策划草稿',exact:true}).getByRole('button',{name:'确认保存',exact:true}).click();
    await expect(memberCreative.getByText('私有草稿已保存。',{exact:true})).toBeVisible();
    expect((await f.json(creatorMember.context,creativeCreator)).version).toBe(rebased.version+1);
    await ownerCreative.reload();
    await ownerCreative.getByRole('button',{name:'提交品牌审核',exact:true}).click();
    await ownerCreative.getByRole('alertdialog',{name:'提交品牌审核',exact:true}).getByRole('button',{name:'确认提交',exact:true}).click();
    await expect(ownerCreative.getByText('已提交品牌审核。',{exact:true})).toBeVisible();
    await brandCreative.reload();
    await brandCreative.getByLabel('审核说明',{exact:true}).fill('按版本 2 执行拍摄。');
    await brandCreative.getByRole('button',{name:'确认方案',exact:true}).click();
    await brandCreative.getByRole('alertdialog',{name:'确认方案',exact:true}).getByRole('button',{name:'确认方案',exact:true}).click();
    await expect(brandCreative.getByRole('alertdialog')).toHaveCount(0);
    const confirmedCreative=await f.json(creatorOwner.context,creativeCreator);
    expect(confirmedCreative.confirmed_revision_id).toBeTruthy();
    expect(confirmedCreative.revisions[0].status).toBe('confirmed');
    // The first version was returned for changes, so it keeps that review outcome.
    expect(confirmedCreative.revisions[1].status).toBe('changes_requested');

    // ---- U03-02: task creation and assignment on the real page, then creative task link ----
    const ownerPage=await creatorOwner.context.newPage();
    await ownerPage.goto(taskBaseUrl);
    const projectBeforeTask=await f.json(creatorOwner.context,pp);
    await ownerPage.getByRole('button',{name:'新建制作任务',exact:true}).click();
    const taskModal=ownerPage.getByRole('dialog',{name:'新建制作任务',exact:true});
    await taskModal.getByLabel('任务名称',{exact:true}).fill('U03R 主图拍摄');
    await taskModal.getByLabel('对应交付项',{exact:true}).selectOption(projectBeforeTask.deliverables[0].id);
    await taskModal.getByLabel('制作负责人',{exact:true}).selectOption(creatorMember.user.id);
    await taskModal.getByLabel('任务截止日期',{exact:true}).fill('2028-01-18');
    await taskModal.getByLabel('制作要求',{exact:true}).fill('按已确认分镜拍摄一张主图。');
    await taskModal.getByRole('button',{name:'确认创建任务',exact:true}).click();
    await expect(taskModal).toHaveCount(0);
    let creatorProject=await f.json(creatorOwner.context,pp);
    const task=creatorProject.tasks.find((row:{title:string})=>row.title==='U03R 主图拍摄');
    const taskUrl=`${taskBaseUrl}?task=${task.id}`;
    await ownerCreative.reload();
    const confirmedRevision=confirmedCreative.revisions[0];
    await ownerCreative.getByLabel('查看版本').selectOption(confirmedRevision.id);
    await ownerCreative.getByLabel('关联条目').selectOption(confirmedRevision.content.shots[0].id);
    await ownerCreative.getByLabel('制作任务',{exact:true}).selectOption(task.id);
    await ownerCreative.getByRole('button',{name:'关联任务',exact:true}).click();
    await ownerCreative.getByRole('alertdialog',{name:'关联制作任务',exact:true}).getByRole('button',{name:'确认关联',exact:true}).click();
    await expect(ownerCreative.getByRole('alertdialog')).toHaveCount(0);
    expect((await f.json(creatorOwner.context,creativeCreator)).task_links).toHaveLength(1);
    // Task link is production evidence only: quantities and terms stay untouched.
    creatorProject=await f.json(creatorOwner.context,pp);
    expect(creatorProject.deliverables[0].accepted_quantity).toBe(0);
    expect(creatorProject.tasks.find((row:{id:string})=>row.id===task.id).status).toBe('todo');

    // ---- U03-02: real scheduling page creates the camera resource and a task booking ----
    const schedulePage=await creatorAdmin.context.newPage();
    await schedulePage.goto(scheduleUrl);
    await expect(schedulePage.getByRole('heading',{name:'资源排期',exact:true})).toBeVisible();
    await schedulePage.getByRole('tab',{name:'资源',exact:true}).click();
    await schedulePage.getByRole('button',{name:'新建资源',exact:true}).click();
    const resourceModal=schedulePage.getByRole('dialog',{name:'新建资源',exact:true});
    await resourceModal.getByLabel('资源名称',{exact:true}).fill('U03R 外拍相机');
    await resourceModal.getByLabel('资源类型',{exact:true}).selectOption('equipment');
    await resourceModal.getByLabel('能力标签',{exact:true}).fill('摄影');
    await resourceModal.getByRole('button',{name:'核对资源',exact:true}).click();
    await schedulePage.getByRole('alertdialog',{name:'创建资源',exact:true}).getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(creatorAdmin.context,`${cp}/resources`)).total).toBe(0);
    await resourceModal.getByRole('button',{name:'核对资源',exact:true}).click();
    await schedulePage.getByRole('alertdialog',{name:'创建资源',exact:true}).getByRole('button',{name:'确认创建资源',exact:true}).click();
    await expect(resourceModal).toHaveCount(0);
    await expect(schedulePage.getByRole('button',{name:'查看资源 U03R 外拍相机',exact:true})).toBeVisible();
    const camera=(await f.json(creatorAdmin.context,`${cp}/resources`)).items[0];
    // Person resources for the member (later demoted) and the replacement member.
    const personOld=await f.json(creatorOwner.context,`${cp}/resources`,'POST',{request_id:crypto.randomUUID(),kind:'person',name:'U03R 原摄影师',user_id:creatorMember.user.id,skills:['摄影'],notes:''});
    const personNew=await f.json(creatorOwner.context,`${cp}/resources`,'POST',{request_id:crypto.randomUUID(),kind:'person',name:'U03R 接替摄影师',user_id:creatorMember2.user.id,skills:['摄影'],notes:''});
    await schedulePage.getByRole('button',{name:'刷新排期',exact:true}).click();
    await schedulePage.getByRole('tab',{name:'排期',exact:true}).click();
    await schedulePage.getByRole('button',{name:'新建预约',exact:true}).click();
    const bookingModal=schedulePage.getByRole('dialog',{name:'新建预约',exact:true});
    await bookingModal.getByLabel('预约名称',{exact:true}).fill('U03R 主图拍摄预约');
    await bookingModal.getByLabel('开始时间（上海）',{exact:true}).fill(`${day}T09:00`);
    await bookingModal.getByLabel('结束时间（上海）',{exact:true}).fill(`${day}T11:00`);
    await bookingModal.getByRole('checkbox',{name:'U03R 外拍相机',exact:true}).check();
    await bookingModal.getByRole('checkbox',{name:'U03R 原摄影师',exact:true}).check();
    await bookingModal.getByLabel('关联项目',{exact:true}).selectOption(projectId);
    await expect(bookingModal.getByLabel('关联任务',{exact:true})).toBeEnabled();
    await bookingModal.getByLabel('关联任务',{exact:true}).selectOption(task.id);
    await bookingModal.getByRole('button',{name:'检查冲突',exact:true}).click();
    await expect(bookingModal.getByRole('status').filter({hasText:'检查通过，尚未预留资源。'})).toBeVisible();
    await bookingModal.getByRole('button',{name:'核对预约',exact:true}).click();
    await schedulePage.getByRole('alertdialog',{name:'创建预约',exact:true}).getByRole('button',{name:'取消',exact:true}).click();
    const range=`from=${day}T00:00:00%2B08:00&to=${day}T23:59:59%2B08:00`;
    expect((await f.json(creatorAdmin.context,`${cp}/resource-bookings?${range}`)).total).toBe(0);
    await bookingModal.getByRole('button',{name:'核对预约',exact:true}).click();
    const bookingReply=schedulePage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/resource-bookings'));
    await schedulePage.getByRole('alertdialog',{name:'创建预约',exact:true}).getByRole('button',{name:'确认创建预约',exact:true}).click();
    expect((await bookingReply).status()).toBe(200);
    let booking=await (await bookingReply).json();
    expect(booking.state).toBe('confirmed');
    expect(booking.task.id).toBe(task.id);
    expect(booking.resources).toHaveLength(2);
    await expect(bookingModal).toHaveCount(0);
    await expect(schedulePage.getByRole('button',{name:'U03R 主图拍摄预约',exact:true})).toBeVisible();
    // Booking creation must not drift the production task or quantities.
    creatorProject=await f.json(creatorOwner.context,pp);
    expect(creatorProject.tasks.find((row:{id:string})=>row.id===task.id).status).toBe('todo');
    expect(creatorProject.deliverables[0].accepted_quantity).toBe(0);

    // ---- U03-03: a real overlapping booking is refused; the reschedule form hits a REAL 409 ----
    await schedulePage.getByRole('button',{name:'新建预约',exact:true}).click();
    const overlapModal=schedulePage.getByRole('dialog',{name:'新建预约',exact:true});
    await overlapModal.getByLabel('预约名称',{exact:true}).fill('U03R 冲突预约');
    await overlapModal.getByLabel('开始时间（上海）',{exact:true}).fill(`${day}T10:00`);
    await overlapModal.getByLabel('结束时间（上海）',{exact:true}).fill(`${day}T12:00`);
    await overlapModal.getByRole('checkbox',{name:'U03R 外拍相机',exact:true}).check();
    await overlapModal.getByRole('button',{name:'检查冲突',exact:true}).click();
    await expect(overlapModal.getByText('存在登记冲突，不能预约。',{exact:true})).toBeVisible();
    await expect(overlapModal.getByRole('button',{name:'核对预约',exact:true})).toBeDisabled();
    await expectApiError(f,creatorAdmin.context,'POST',`${cp}/resource-bookings`,{request_id:crypto.randomUUID(),title:'U03R API 冲突预约',resources:[{id:camera.id,version:camera.version}],starts_at:`${day}T10:00:00+08:00`,ends_at:`${day}T12:00:00+08:00`,notes:''},409,'schedule_conflict');
    await overlapModal.getByRole('button',{name:'关闭对话框',exact:true}).click();
    await schedulePage.getByRole('alertdialog',{name:'放弃预约草稿',exact:true}).getByRole('button',{name:'确认放弃',exact:true}).click();
    // Open the reschedule form, let the OTHER manager reschedule first, then confirm here: real 409.
    await schedulePage.getByRole('button',{name:'U03R 主图拍摄预约',exact:true}).click();
    const bookingDetail=schedulePage.getByRole('dialog',{name:'预约详情 · U03R 主图拍摄预约',exact:true});
    await bookingDetail.getByRole('button',{name:'改期',exact:true}).click();
    const rescheduleModal=schedulePage.getByRole('dialog',{name:'改期预约',exact:true});
    await rescheduleModal.getByLabel('开始时间（上海）',{exact:true}).fill(`${day}T15:00`);
    await rescheduleModal.getByLabel('结束时间（上海）',{exact:true}).fill(`${day}T16:00`);
    await rescheduleModal.getByLabel('改期说明',{exact:true}).fill('本地保留的改期说明');
    await rescheduleModal.getByRole('button',{name:'检查冲突',exact:true}).click();
    await expect(rescheduleModal.getByRole('status').filter({hasText:'检查通过，尚未预留资源。'})).toBeVisible();
    await rescheduleModal.getByRole('button',{name:'核对预约',exact:true}).click();
    const currentCamera=await f.json(creatorOwner.context,`${cp}/resources/${camera.id}`);
    const currentOld=await f.json(creatorOwner.context,`${cp}/resources/${personOld.id}`);
    const currentTask=await f.json(creatorOwner.context,pp);
    const currentTaskRow=currentTask.tasks.find((row:{id:string})=>row.id===task.id);
    booking=await f.json(creatorOwner.context,`${cp}/resource-bookings/${booking.id}/reschedule`,'POST',{version:booking.version,title:booking.title,resources:[{id:camera.id,version:currentCamera.version},{id:personOld.id,version:currentOld.version}],starts_at:`${day}T13:00:00+08:00`,ends_at:`${day}T14:00:00+08:00`,notes:booking.notes,reason:'另一管理员先行改期到下午',project_version:currentTask.version,task_version:currentTaskRow.version});
    const staleRescheduleReply=schedulePage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/resource-bookings/${booking.id}/reschedule`));
    await schedulePage.getByRole('alertdialog',{name:'改期',exact:true}).getByRole('button',{name:'确认改期',exact:true}).click();
    expect((await staleRescheduleReply).status()).toBe(409);
    const staleBookingDialog=schedulePage.getByRole('alertdialog',{name:'改期',exact:true});
    await expect(staleBookingDialog.getByRole('alert')).toContainText('本次确认已停用，输入保留');
    await expect(staleBookingDialog.getByRole('button',{name:'确认改期',exact:true})).toBeDisabled();
    await staleBookingDialog.getByRole('button',{name:'取消',exact:true}).click();
    // Radix marks the background inert while the alertdialog is open; assert the form after cancelling.
    await expect(rescheduleModal.getByLabel('开始时间（上海）',{exact:true})).toHaveValue(`${day}T15:00`);
    await expect(rescheduleModal.getByLabel('改期说明',{exact:true})).toHaveValue('本地保留的改期说明');
    // Recovery auto-rechecks and rebases on the refreshed record, but the stale
    // checked body no longer matches, so the confirmation stays disabled.
    await expect(rescheduleModal.getByRole('status').filter({hasText:'检查通过，尚未预留资源。'})).toBeVisible();
    await expect(rescheduleModal.getByRole('button',{name:'核对预约',exact:true})).toBeDisabled();
    // Explicit re-check on the refreshed record, then the reschedule succeeds.
    await rescheduleModal.getByRole('button',{name:'检查冲突',exact:true}).click();
    await expect(rescheduleModal.getByRole('status').filter({hasText:'检查通过，尚未预留资源。'})).toBeVisible();
    await rescheduleModal.getByRole('button',{name:'核对预约',exact:true}).click();
    const rescheduleReply=schedulePage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/resource-bookings/${booking.id}/reschedule`));
    await schedulePage.getByRole('alertdialog',{name:'改期',exact:true}).getByRole('button',{name:'确认改期',exact:true}).click();
    expect((await rescheduleReply).status()).toBe(200);
    booking=await (await rescheduleReply).json();
    expect(booking.events.map((event:{action:string})=>event.action)).toEqual(['rescheduled','rescheduled']);
    expect(new Date(booking.starts_at).toISOString()).toBe(new Date(`${day}T15:00:00+08:00`).toISOString());
    await expect(rescheduleModal).toHaveCount(0);

    // ---- U03-05: demote the assigned member; booking eligibility warning and task handover ----
    const memberships=await f.json(creatorOwner.context,`${cp}/members`);
    const membership=memberships.items.find((item:{user_id:string})=>item.user_id===creatorMember.user.id);
    await f.json(creatorOwner.context,`${cp}/members/${membership.id}`,'PATCH',{role:'viewer'});
    // The old member's opened task page loses write affordances after a real refresh; the backend refuses writes.
    const demotedTaskPage=await creatorMember.context.newPage();
    await demotedTaskPage.goto(taskUrl);
    await expect(demotedTaskPage.getByRole('button',{name:'保存制作草稿',exact:true})).toHaveCount(0);
    await expect(demotedTaskPage.getByRole('button',{name:'任务安排',exact:true})).toHaveCount(0);
    const staleTask=await f.json(creatorOwner.context,pp);
    const staleTaskRow=staleTask.tasks.find((row:{id:string})=>row.id===task.id);
    await expectApiError(f,creatorMember.context,'POST',`${pp}/tasks/${task.id}/draft`,{version:staleTaskRow.version,note:'viewer 越权草稿',declared_quantity:1,media_ids:[]},403,'forbidden');
    // The confirmed booking survives but flags the ineligible person on the real calendar.
    await schedulePage.getByRole('button',{name:'刷新排期',exact:true}).click();
    const bookingCard=schedulePage.getByRole('button',{name:'U03R 主图拍摄预约',exact:true});
    await expect(bookingCard).toContainText('人员已不符合预约资格');
    await bookingCard.click();
    const warningDetail=schedulePage.getByRole('dialog',{name:'预约详情 · U03R 主图拍摄预约',exact:true});
    await expect(warningDetail).toContainText('人员已不符合预约资格');
    await expect(warningDetail).toContainText('资格失效');
    await warningDetail.getByRole('button',{name:'改期',exact:true}).click();
    const replaceModal=schedulePage.getByRole('dialog',{name:'改期预约',exact:true});
    await expect(replaceModal.getByRole('checkbox',{name:'U03R 原摄影师',exact:true})).toBeEnabled();
    await replaceModal.getByRole('checkbox',{name:'U03R 原摄影师',exact:true}).uncheck();
    await replaceModal.getByRole('checkbox',{name:'U03R 接替摄影师',exact:true}).check();
    await replaceModal.getByLabel('改期说明',{exact:true}).fill('原成员只读后由接替摄影师负责');
    await replaceModal.getByRole('button',{name:'检查冲突',exact:true}).click();
    await expect(replaceModal.getByRole('status').filter({hasText:'检查通过，尚未预留资源。'})).toBeVisible();
    await replaceModal.getByRole('button',{name:'核对预约',exact:true}).click();
    const replaceReply=schedulePage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/resource-bookings/${booking.id}/reschedule`));
    await schedulePage.getByRole('alertdialog',{name:'改期',exact:true}).getByRole('button',{name:'确认改期',exact:true}).click();
    expect((await replaceReply).status()).toBe(200);
    booking=await (await replaceReply).json();
    expect(booking.resources.map((row:{id:string})=>row.id).sort()).toEqual([camera.id,personNew.id].sort());
    expect(booking.warnings).toEqual([]);
    await expect(replaceModal).toHaveCount(0);
    // Reassign the production task on the real arrangement form; the demoted member is not selectable.
    await ownerPage.goto(taskUrl);
    await ownerPage.getByRole('button',{name:'任务安排',exact:true}).click();
    const arrangeModal=ownerPage.getByRole('dialog',{name:'安排制作任务',exact:true});
    await expect(arrangeModal.getByLabel('制作负责人',{exact:true}).locator(`option[value="${creatorMember.user.id}"]`)).toHaveCount(0);
    await arrangeModal.getByLabel('制作负责人',{exact:true}).selectOption(creatorMember2.user.id);
    const arrangeReply=ownerPage.waitForResponse(r=>r.request().method()==='PATCH'&&new URL(r.url()).pathname.endsWith(`/tasks/${task.id}`));
    await arrangeModal.getByRole('button',{name:'确认保存安排',exact:true}).click();
    expect((await arrangeReply).status()).toBe(200);
    await expect(ownerPage.getByText('任务安排已保存。',{exact:true})).toBeVisible();
    creatorProject=await f.json(creatorOwner.context,pp);
    const reassigned=creatorProject.tasks.find((row:{id:string})=>row.id===task.id);
    expect(reassigned.assignee_id).toBe(creatorMember2.user.id);
    // The brand cannot arrange tasks directly on a confirmed external project.
    // (No mirror exists yet: brand_task_id is created at first formal submission.)
    expect(reassigned.brand_task_id).toBeNull();
    await expectApiError(f,brandOwner.context,'POST',`${brandProjectPath}/tasks`,{title:'品牌越权建任务',specification:'',assignee_id:null,due_date:'2028-01-18',deliverable_id:creatorProject.deliverables[0].id},409,'external_project_read_only');
    // Before formal submission no brand mirror exists, so the brand board is honestly empty
    // and the real brand list removes direct task creation for the external project.
    const brandBoardPage=await brandAdmin.context.newPage();
    await brandBoardPage.goto(`/app/${bw.id}/projects/${projectId}?view=board`);
    const brandBoard=brandBoardPage.getByRole('region',{name:'任务看板',exact:true});
    await expect(brandBoard).toContainText('暂无任务');
    await expect(brandBoard).not.toContainText('U03R 主图拍摄');
    await brandBoardPage.goto(`/app/${bw.id}/projects/${projectId}`);
    await expect(brandBoardPage.getByRole('button',{name:'新建任务',exact:true})).toHaveCount(0);
    await brandBoardPage.close();
    // Schedule consistency: after handover the booking still targets the same task, statuses unchanged.
    const afterHandover=await f.json(creatorOwner.context,pp);
    expect(afterHandover.tasks.find((row:{id:string})=>row.id===task.id).status).toBe('todo');
    expect(afterHandover.deliverables[0].accepted_quantity).toBe(0);
    const bookingAfter=await f.json(creatorAdmin.context,`${cp}/resource-bookings/${booking.id}`);
    expect(bookingAfter.task.id).toBe(task.id);
    expect(bookingAfter.state).toBe('confirmed');

    // ---- U03-02: the new assignee drafts on the real page; owner submits; brand accepts ----
    const member2Page=await creatorMember2.context.newPage();
    await member2Page.goto(taskUrl);
    await expect(member2Page.getByRole('button',{name:'正式提交交付',exact:true})).toHaveCount(0);
    await member2Page.getByLabel('交付说明',{exact:true}).fill('U03R 主图成片凭证');
    // In-memory payload: path-based setInputFiles bodies are truncated when the
    // fixture forwards multipart through route.fetch, so the buffer form is used.
    await member2Page.getByLabel('上传制作图片',{exact:true}).setInputFiles({name:'forest.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')});
    await expect(member2Page.getByRole('img',{name:'forest.jpg',exact:true}).first()).toBeVisible();
    await expect(member2Page.getByLabel('本次交付数量（张）',{exact:true})).toHaveValue('1');
    await member2Page.getByRole('button',{name:'保存制作草稿',exact:true}).click();
    await expect(member2Page.getByText('已保存于本方团队',{exact:true})).toBeVisible();
    expect((await f.json(brandOwner.context,`${brandProjectPath}/tasks`)).total).toBe(0);
    await ownerPage.reload();
    await ownerPage.getByRole('button',{name:'正式提交交付',exact:true}).click();
    await ownerPage.getByRole('alertdialog',{name:'正式提交交付版本',exact:true}).getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(brandOwner.context,`${brandProjectPath}/tasks`)).total).toBe(0);
    await ownerPage.getByRole('button',{name:'正式提交交付',exact:true}).click();
    const formalReply=ownerPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/tasks/${task.id}/submit`));
    await ownerPage.getByRole('alertdialog',{name:'正式提交交付版本',exact:true}).getByRole('button',{name:'确认提交品牌审阅',exact:true}).click();
    expect((await formalReply).status()).toBe(200);
    const submittedState=await (await formalReply).json();
    const brandTaskId=submittedState.brand_task_id;
    await expect(ownerPage.getByText('已正式提交，等待品牌审阅',{exact:true})).toBeVisible();
    // Now the mirror exists: the real brand board shows the task under external responsibility.
    const brandBoardAfter=await brandAdmin.context.newPage();
    await brandBoardAfter.goto(`/app/${bw.id}/projects/${projectId}?view=board`);
    const submittedBoard=brandBoardAfter.getByRole('region',{name:'任务看板',exact:true});
    await expect(submittedBoard).toContainText('U03R 主图拍摄');
    await expect(submittedBoard).toContainText('外部创作者负责');
    await brandBoardAfter.close();

    // ---- U03-03: late-response guard — a held old read must not overwrite newer state ----
    // The brand accepts through the API while this page's refresh request is held in transport
    // (delay only, never a fabricated body). After release, the stale response must be discarded.
    const brandTaskRow=(await f.json(brandOwner.context,`${brandProjectPath}/tasks`)).items.find((row:{id:string})=>row.id===brandTaskId);
    // The formal submission created the mirror; direct brand edits of it are refused for real.
    await expectApiError(f,brandOwner.context,'PATCH',`${brandProjectPath}/tasks/${brandTaskId}`,{version:brandTaskRow.version,title:'品牌越权改名'},409,'external_task_read_only');
    const submissionId=submittedState.submissions[submittedState.submissions.length-1].id;
    let releaseOldRead:()=>void=()=>{};
    const oldReadGate=new Promise<void>(resolve=>{releaseOldRead=resolve;});
    let oldReadHeld=false,oldReadDone=false,holdPhase:'hold'|'off'='hold';
    // fallback() defers to the context-level fixture route (real isolated API);
    // continue() would skip it and hit the unrelated :9002 stack instead.
    // The handler stays registered (phase 'off') until the test ends: unrouting
    // mid-flight makes Playwright auto-continue the held request past the
    // fixture route to the unrelated :9002 stack.
    await ownerPage.route(`**/api/v1${pp}`,async route=>{
      if(route.request().method()!=='GET'||holdPhase==='off'){await route.fallback();return;}
      oldReadHeld=true;await oldReadGate;await route.fallback();oldReadDone=true;
    });
    const refreshClick=ownerPage.getByRole('button',{name:'刷新制作项目详情',exact:true}).click();
    await expect.poll(()=>oldReadHeld).toBe(true);
    await f.json(brandOwner.context,`${brandProjectPath}/tasks/${brandTaskId}/submissions/${submissionId}/review`,'POST',{version:brandTaskRow.version,decision:'accepted',comment:'U03R 主图验收通过'});
    // A feedback write from the brand side triggers the guarded execution refresh with the newer version.
    const brandFeedbackPath=`${brandProjectPath}/tasks/${brandTaskId}/submissions/${submissionId}/feedback`;
    const brandPage=await brandAdmin.context.newPage();
    await brandPage.goto(`/app/${bw.id}/projects/${projectId}?task=${brandTaskId}`);
    await brandPage.getByRole('button',{name:'批注与处理',exact:true}).click();
    const brandFeedbackPanel=brandPage.getByRole('region',{name:'交付版本批注',exact:true});
    const feedbackWorkspace=await f.json(brandAdmin.context,brandFeedbackPath);
    // The accepted version is read-only for feedback; assert the lock instead of writing.
    await expect(brandFeedbackPanel).toContainText('此版本只读');
    expect(feedbackWorkspace.can_write).toBe(false);
    await brandPage.close();
    releaseOldRead();
    await refreshClick;
    await expect.poll(()=>oldReadDone).toBe(true);
    holdPhase='off';
    // The stale held read must not roll the accepted task back to submitted.
    await ownerPage.getByRole('button',{name:'刷新制作项目详情',exact:true}).click();
    await expect(ownerPage.getByText('已验收',{exact:true}).first()).toBeVisible();
    const acceptedProject=await f.json(creatorOwner.context,pp);
    expect(acceptedProject.deliverables[0].accepted_quantity).toBe(1);
    expect(acceptedProject.tasks.find((row:{id:string})=>row.id===task.id).status).toBe('accepted');

    // ---- U03-03: a genuinely archived brand produces a REAL write failure; the dirty draft survives ----
    // Boundary: catalog archival locks production WRITES only (creator_production_common.get checks
    // active_brand on the write path); the read path deliberately stays available, so a reload here
    // succeeds and restores the cached draft instead of showing LoadError. The real refresh-failure
    // branch (LoadError + draft-preserved notice) needs a cooperation that stops being confirmed —
    // covered separately by creator-production.spec.ts route-injected 503, not counted as real API here.
    // A second internal task keeps an unsaved draft while the brand is archived through the real API.
    const cleanupProject=await f.json(creatorOwner.context,pp);
    const draftTask=await f.json(creatorOwner.context,`${pp}/tasks`,'POST',{project_version:cleanupProject.version,title:'U03R 脏草稿任务',specification:'仅用于失败保护验收',assignee_id:creatorOwner.user.id,due_date:'2028-01-18',deliverable_id:cleanupProject.deliverables[0].id});
    const draftUrl=`${taskBaseUrl}?task=${draftTask.id}`;
    await ownerPage.goto(draftUrl);
    await ownerPage.getByLabel('交付说明',{exact:true}).fill('尚未保存的重要制作说明');
    await expect(ownerPage.getByText('未保存修改',{exact:true})).toBeVisible();
    // Real server-side failure: archive the brand so the production write path is genuinely locked.
    // (No single-brand GET route exists; read the current row from the brands list.)
    const brandState=(await f.json(brandOwner.context,`${bp}/catalog/brands`)).items.find((row:{id:string})=>row.id===brandRow.id);
    await f.json(brandOwner.context,`${bp}/catalog/brands/${brandRow.id}`,'PATCH',{version:brandState.version,archived:true});
    await expectApiError(f,creatorOwner.context,'POST',`${pp}/tasks/${draftTask.id}/draft`,{version:draftTask.version,note:'归档后写入',declared_quantity:1,media_ids:[]},409,'catalog_archived');
    await ownerPage.getByRole('button',{name:'保存制作草稿',exact:true}).click();
    await expect(ownerPage.getByRole('alert').filter({hasText:'品牌或商品已归档'})).toBeVisible();
    await expect(ownerPage.getByLabel('交付说明',{exact:true})).toHaveValue('尚未保存的重要制作说明');
    await expect(ownerPage.getByText('未保存修改',{exact:true})).toBeVisible();
    // A full reload while archived still loads (read path stays open) and restores the cached dirty draft.
    await ownerPage.goto(draftUrl);
    await expect(ownerPage.getByLabel('交付说明',{exact:true})).toHaveValue('尚未保存的重要制作说明');
    await expect(ownerPage.getByText('未保存修改',{exact:true})).toBeVisible();
    // Saving is still genuinely refused while archived.
    await ownerPage.getByRole('button',{name:'保存制作草稿',exact:true}).click();
    await expect(ownerPage.getByRole('alert').filter({hasText:'品牌或商品已归档'})).toBeVisible();
    // After the real restore the same kept input saves successfully.
    await f.json(brandOwner.context,`${bp}/catalog/brands/${brandRow.id}`,'PATCH',{version:brandState.version+1,archived:false});
    await ownerPage.getByRole('button',{name:'保存制作草稿',exact:true}).click();
    await expect(ownerPage.getByText('已保存于本方团队',{exact:true})).toBeVisible();
    await expect(ownerPage.getByText('未保存修改',{exact:true})).toHaveCount(0);
    // Re-dirty the draft to prove the discard guard still blocks closeout.
    await ownerPage.getByLabel('交付说明',{exact:true}).fill('收尾前再次保留的未保存说明');
    await expect(ownerPage.getByText('未保存修改',{exact:true})).toBeVisible();
    // The dirty draft blocks the closeout button until explicitly discarded.
    await expect(ownerPage.getByRole('button',{name:'确认本方收尾',exact:true})).toBeDisabled();
    await ownerPage.getByRole('button',{name:'放弃修改',exact:true}).click();
    await ownerPage.getByRole('alertdialog',{name:'放弃未保存草稿',exact:true}).getByRole('button',{name:'确认放弃修改',exact:true}).click();
    await expect(ownerPage.getByText('未保存修改',{exact:true})).toHaveCount(0);

    // ---- U03-02: bilateral closeout — cancel the spare task, confirm creator completion, brand archives ----
    await ownerPage.goto(`${taskBaseUrl}?task=${draftTask.id}`);
    await ownerPage.getByRole('button',{name:'取消此制作任务',exact:true}).click();
    await ownerPage.getByRole('alertdialog',{name:'取消制作任务',exact:true}).getByRole('button',{name:'确认取消任务',exact:true}).click();
    await expect(ownerPage.getByText('已取消',{exact:true}).first()).toBeVisible();
    // The confirmed booking still holds the accepted task; cancel it to release resources before archive.
    const finalBooking=await f.json(creatorAdmin.context,`${cp}/resource-bookings/${booking.id}`);
    await f.json(creatorAdmin.context,`${cp}/resource-bookings/${booking.id}/cancel`,'POST',{version:finalBooking.version,reason:'拍摄完成，释放资源'});
    await ownerPage.goto(taskBaseUrl);
    await expect(ownerPage.getByRole('button',{name:'确认本方收尾',exact:true})).toBeEnabled();
    await ownerPage.getByRole('button',{name:'确认本方收尾',exact:true}).click();
    await ownerPage.getByRole('alertdialog',{name:'确认创作者方收尾',exact:true}).getByRole('button',{name:'确认本方已完成',exact:true}).click();
    await expect(ownerPage.getByText('本方已确认收尾',{exact:true})).toBeVisible();
    const brandClosePage=await brandOwner.context.newPage();
    await brandClosePage.goto(`/app/${bw.id}/projects/${projectId}`);
    await brandClosePage.getByRole('button',{name:'归档项目',exact:true}).click();
    await brandClosePage.getByRole('dialog',{name:'归档项目',exact:true}).getByRole('button',{name:'归档项目',exact:true}).click();
    await expect(brandClosePage.getByRole('dialog',{name:'归档项目',exact:true})).toHaveCount(0);
    await ownerPage.reload();
    await expect(ownerPage.getByText('合作已归档',{exact:true})).toBeVisible();
    await expect(ownerPage.getByRole('button',{name:'新建制作任务',exact:true})).toHaveCount(0);
    const finalProject=await f.json(creatorOwner.context,pp);
    expect(finalProject.status).toBe('archived');
    expect(finalProject.deliverables[0].accepted_quantity).toBe(1);
    // Post-archive writes are refused for real on both sides.
    await expectApiError(f,creatorOwner.context,'POST',`${pp}/tasks`,{project_version:finalProject.version,title:'归档后任务',specification:'',assignee_id:null,due_date:'2028-01-18',deliverable_id:finalProject.deliverables[0].id},409,'project_locked');
    await brandClosePage.close();
    await memberCreative.close();
    await ownerCreative.close();
    await brandCreative.close();
    await schedulePage.close();
    await demotedTaskPage.close();
    await member2Page.close();
    await ownerPage.close();
  }finally{
    await f.close();
  }
});

// U03-04: bilateral projects refuse unilateral source updates (real 409 on the
// brand project page), creator mirror tasks stay read-only, the confirmed
// creative snapshot stays frozen, and on an INTERNAL project a source correction
// forces stale acknowledgements to re-read: old ack 409, old delivery cannot be
// accepted, a pending internal change goes outdated, and the real 核对当前资料
// dialog restores execution.
test('U03-04 source-update boundary: bilateral 409, frozen creative snapshot, internal stale ack and outdated change',async({browser})=>{
  test.setTimeout(240000);
  const f=await platformFixture(browser);
  try{
    const brandOwner=await f.account('U03S brand owner');
    const creatorOwner=await f.account('U03S creator owner');
    const bw=await f.json(brandOwner.context,'/workspaces','POST',{name:'U03S brand workspace',kind:'client'});
    const cw=await f.json(creatorOwner.context,'/workspaces','POST',{name:'U03S creator workspace',kind:'creator'});
    const bp=`/workspaces/${bw.id}`,cp=`/workspaces/${cw.id}`;
    const brandAdmin=await invite(f,brandOwner,bp,'admin','U03S brand admin');
    const brandRow=await f.json(brandOwner.context,`${bp}/catalog/brands`,'POST',{name:'U03S brand'});
    const product=await f.json(brandOwner.context,`${bp}/catalog/products`,'POST',{brand_id:brandRow.id,name:'U03S product',description:'U03S synthetic product'});
    const partner=await f.json(brandOwner.context,`${bp}/brand/partners`,'POST',{name:'U03S studio',kind:'team',specialty:'',contact:'',notes:''});
    const reference=await brandOwner.context.request.post(f.apiBase+`/api/v1${bp}/catalog/media`,{headers,multipart:{brand_id:brandRow.id,product_id:product.id,file:{name:'reference.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/mountain.jpg')}}});
    expect(reference.status()).toBe(201);
    const referenceImage=await reference.json();
    let brief=await f.json(brandOwner.context,`${bp}/brand/briefs`,'POST',{brand_id:brandRow.id,product_id:product.id,reference_media_ids:[referenceImage.id],title:'U03S 双边主图',objective:'U03-04 sources',requirements:'One website image',audience:'',channel:'website',content_type:'image',quantity:1,due_date:'2028-02-20',budget_minor:10000});
    brief=await f.json(brandOwner.context,`${bp}/brand/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
    let coop=await f.json(brandOwner.context,`${bp}/cooperations`,'POST',{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[referenceImage.id]});
    const cc=`${cp}/cooperations/${coop.id}`;
    coop=await f.json(creatorOwner.context,cc+'/respond','POST',{version:coop.version,decision:'accepted'});
    coop=await f.json(creatorOwner.context,cc+'/quotes','POST',{version:coop.version,quantity:1,amount_minor:10000,due_date:'2028-02-19',scope:'U03S image',revision_limit:1,notes:''});
    coop=await f.json(creatorOwner.context,`${cc}/quotes/${coop.quotes[0].id}/submit`,'POST',{version:coop.version});
    coop=await f.json(brandOwner.context,`${bp}/cooperations/${coop.id}/quotes/${coop.quotes[0].id}/confirm`,'POST',{version:coop.version,brief_version:brief.version,quote_version:coop.quotes[0].version});
    const pid=coop.project_id;
    const pp=`${cp}/production/projects/${pid}`,bpp=`${bp}/brand/projects/${pid}`;
    const creativeCreator=`${pp}/creative`;
    const upload=await creatorOwner.context.request.post(f.apiBase+`/api/v1${pp}/uploads`,{headers,multipart:{file:{name:'forest.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')}}});
    expect(upload.status()).toBe(201);
    const proof=await upload.json();
    const creatorProject=await f.json(creatorOwner.context,pp);
    const task=await f.json(creatorOwner.context,`${pp}/tasks`,'POST',{project_version:creatorProject.version,title:'U03S 双边拍摄',specification:'',assignee_id:creatorOwner.user.id,due_date:'2028-02-18',deliverable_id:creatorProject.deliverables[0].id});

    // The creative snapshot is confirmed while the cooperation is active…
    let creative=await f.json(creatorOwner.context,creativeCreator);
    const content={title:'U03S 方案',concept:'保留真实外观。',sections:[{id:crypto.randomUUID(),title:'开场',copy:'商品在自然环境中。',voiceover:''}],shots:[]};
    creative=await f.json(creatorOwner.context,`${creativeCreator}/draft`,'POST',{version:creative.version,project_version:creative.project_version,source_version:creative.source_version,content});
    const submitBody={version:creative.version,project_version:creative.project_version,source_version:creative.source_version,request_id:crypto.randomUUID()};
    creative=await f.json(creatorOwner.context,`${creativeCreator}/submit`,'POST',submitBody);
    const revisionId=creative.revisions[0].id;
    const brandCreative=await f.json(brandOwner.context,`${bpp}/creative`);
    await f.json(brandOwner.context,`${bpp}/creative/revisions/${revisionId}/review`,'POST',{version:brandCreative.version,project_version:brandCreative.project_version,decision:'confirmed',note:'按此执行'});
    // …the brand cannot rewrite the sources behind the confirmed snapshot, and
    // the creative submit replay cannot overwrite the reviewed version either.
    const brandProject=await f.json(brandOwner.context,bpp);
    const sourceBody={version:brandProject.version,reason:'U03S 单方改源',product_id:product.id,reference_media_ids:[referenceImage.id]};
    await expectApiError(f,brandOwner.context,'POST',`${bpp}/sources`,sourceBody,409,'bilateral_change_required');
    // Same request_id with a rebased body cannot overwrite the submitted snapshot…
    const submitReplay=await creatorOwner.context.request.fetch(f.apiBase+`/api/v1${creativeCreator}/submit`,{method:'POST',headers,data:{...submitBody,version:creative.version,project_version:creative.project_version}});
    expect(submitReplay.status()).toBe(409);
    expect((await submitReplay.json()).error.code).toBe('creative_request_conflict');
    // …and a fresh submit against the stale pre-review versions is refused too.
    await expectApiError(f,creatorOwner.context,'POST',`${creativeCreator}/submit`,{...submitBody,request_id:crypto.randomUUID()},409,'creative_version_conflict');
    // Real brand project page: no unilateral source correction on a bilateral project.
    const brandProjectPage=await brandAdmin.context.newPage();
    await brandProjectPage.goto(`/app/${bw.id}/projects/${pid}`);
    const sourcesSection=brandProjectPage.getByRole('region',{name:'当前有效资料',exact:true});
    await expect(sourcesSection).toBeVisible();
    await expect(sourcesSection.getByRole('button',{name:'纠正项目资料',exact:true})).toHaveCount(0);
    await brandProjectPage.close();
    // Formal delivery creates the brand mirror; acknowledging its sources is refused.
    let taskState=await f.json(creatorOwner.context,`${pp}/tasks/${task.id}/draft`,'POST',{version:task.version,note:'U03S proof',declared_quantity:1,media_ids:[proof.id]});
    taskState=await f.json(creatorOwner.context,`${pp}/tasks/${task.id}/submit`,'POST',{version:taskState.version});
    const mirrorId=taskState.brand_task_id;
    const mirrorRow=(await f.json(brandOwner.context,`${bpp}/tasks`)).items.find((row:{id:string})=>row.id===mirrorId);
    await expectApiError(f,brandOwner.context,'POST',`${bpp}/tasks/${mirrorId}/acknowledge-sources`,{version:mirrorRow.version,source_version:brandProject.source_version},409,'external_task_read_only');

    // ---- Internal project: source correction, stale acknowledgements, outdated change ----
    let internalBrief=await f.json(brandOwner.context,`${bp}/brand/briefs`,'POST',{brand_id:brandRow.id,product_id:product.id,title:'U03S 内部主图',objective:'internal sources',requirements:'One website image',audience:'',channel:'website',content_type:'image',quantity:1,due_date:'2028-02-20',budget_minor:10000});
    internalBrief=await f.json(brandOwner.context,`${bp}/brand/briefs/${internalBrief.id}`,'PATCH',{version:internalBrief.version,status:'ready'});
    const proposal=await f.json(brandOwner.context,`${bp}/brand/briefs/${internalBrief.id}/proposals`,'POST',{partner_id:partner.id,amount_minor:10000,due_date:'2028-02-20',notes:''});
    internalBrief=await f.json(brandOwner.context,`${bp}/brand/briefs/${internalBrief.id}`);
    const internal=await f.json(brandOwner.context,`${bp}/brand/briefs/${internalBrief.id}/start-project`,'POST',{version:internalBrief.version,proposal_id:proposal.id,proposal_version:proposal.version});
    const ip=`${bp}/brand/projects/${internal.id}`;
    const internalTask=await f.json(brandOwner.context,`${ip}/tasks`,'POST',{title:'U03S 内部拍摄',specification:'',assignee_id:brandAdmin.user.id,due_date:'2028-02-18',deliverable_id:internal.deliverables[0].id});
    let internalProject=await f.json(brandOwner.context,ip);
    // A pending internal change is registered against the pre-correction terms.
    const staleChange=await f.json(brandOwner.context,`${ip}/changes`,'POST',{project_version:internalProject.version,title:'U03S 旧变更',reason:'旧资料下的变更',scope:'旧范围',delta_amount_minor:500,new_due_date:null,deliverables:[]});
    const submission=await f.json(brandAdmin.context,`${ip}/tasks/${internalTask.id}/submissions`,'POST',{version:internalTask.version,note:'按版本 1 资料拍摄',media_ids:[referenceImage.id],declared_quantity:1});
    internalProject=await f.json(brandOwner.context,ip);
    expect(internalProject.archive_blockers).not.toContain('source_ack_required');
    // Correct the sources on the REAL page; zero-write cancel first.
    const internalPage=await brandAdmin.context.newPage();
    await internalPage.goto(`/app/${bw.id}/projects/${internal.id}?task=${internalTask.id}`);
    const internalSources=internalPage.getByRole('region',{name:'当前有效资料',exact:true});
    await internalSources.getByRole('button',{name:'纠正项目资料',exact:true}).click();
    const sourceEditor=internalPage.getByRole('dialog',{name:'纠正项目资料',exact:true});
    await sourceEditor.getByLabel('资料更新原因',{exact:true}).fill('更新商品参考图与说明');
    // Zero-write cancel: the Editor saves directly on submit, so cancel BEFORE saving.
    await sourceEditor.getByRole('button',{name:'取消',exact:true}).click();
    await expect(sourceEditor).toHaveCount(0);
    expect((await f.json(brandOwner.context,ip)).source_version).toBe(internalProject.source_version);
    await internalSources.getByRole('button',{name:'纠正项目资料',exact:true}).click();
    await sourceEditor.getByLabel('资料更新原因',{exact:true}).fill('更新商品参考图与说明');
    const sourceReply=internalPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/projects/${internal.id}/sources`));
    await sourceEditor.getByRole('button',{name:'确认更新资料',exact:true}).click();
    expect((await sourceReply).status()).toBe(200);
    await expect(sourceEditor).toHaveCount(0);
    internalProject=await f.json(brandOwner.context,ip);
    expect([internalProject.source_version,internalProject.terms_version]).toEqual([2,internal.terms_version+1]);
    expect(internalProject.archive_blockers).toContain('source_ack_required');
    const sourcesHistory=await f.json(brandOwner.context,`${ip}/sources`);
    expect(sourcesHistory.total).toBe(2);
    expect(sourcesHistory.items[0].reason).toBe('更新商品参考图与说明');
    // Stale acknowledgement and stale delivery are refused for real.
    const taskBeforeAck=(await f.json(brandOwner.context,`${ip}/tasks`)).items.find((row:{id:string})=>row.id===internalTask.id);
    expect(taskBeforeAck.source_ack_required).toBe(true);
    await expectApiError(f,brandAdmin.context,'POST',`${ip}/tasks/${internalTask.id}/acknowledge-sources`,{version:taskBeforeAck.version,source_version:1},409,'source_version_conflict');
    await expectApiError(f,brandOwner.context,'POST',`${ip}/tasks/${internalTask.id}/submissions/${submission.id}/review`,{version:taskBeforeAck.version,decision:'accepted',comment:'旧稿直接验收'},409,'source_ack_required');
    await expectApiError(f,brandOwner.context,'POST',`${ip}/changes/${staleChange.id}/review`,{version:staleChange.version,decision:'approved'},409,'change_outdated');
    await f.json(brandOwner.context,`${ip}/changes/${staleChange.id}/review`,'POST',{version:staleChange.version,decision:'rejected'});
    // Real acknowledgement dialog: the required checkbox gates the write.
    await internalPage.reload();
    await expect(internalPage.getByText(`当前资料已更新为版本 ${internalProject.source_version}，提交或验收前须核对。`,{exact:true})).toBeVisible();
    await internalPage.getByRole('button',{name:'核对当前资料',exact:true}).click();
    const ackDialog=internalPage.getByRole('dialog',{name:'确认已核对当前资料',exact:true});
    const ackReply=internalPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith(`/tasks/${internalTask.id}/acknowledge-sources`));
    await ackDialog.getByRole('button',{name:'确认资料已核对',exact:true}).click();
    // The required checkbox stops the submit in the browser: no request is sent.
    await expect.poll(()=>ackDialog.isVisible()).toBe(true);
    await ackDialog.getByRole('checkbox',{name:'已核对当前资料与稿件',exact:true}).check();
    await ackDialog.getByRole('button',{name:'确认资料已核对',exact:true}).click();
    expect((await ackReply).status()).toBe(200);
    await expect(ackDialog).toHaveCount(0);
    const acked=(await f.json(brandOwner.context,`${ip}/tasks`)).items.find((row:{id:string})=>row.id===internalTask.id);
    expect(acked.acknowledged_source_version).toBe(internalProject.source_version);
    expect(acked.source_ack_required).toBe(false);
    // The old delivery still used v1 sources: return it and deliver against v2.
    await expectApiError(f,brandOwner.context,'POST',`${ip}/tasks/${internalTask.id}/submissions/${submission.id}/review`,{version:acked.version,decision:'accepted',comment:'旧稿验收'},409,'source_ack_required');
    await f.json(brandOwner.context,`${ip}/tasks/${internalTask.id}/submissions/${submission.id}/review`,'POST',{version:acked.version,decision:'changes_requested',comment:'资料已更新，请按版本 2 重新交付。'});
    const returned=(await f.json(brandOwner.context,`${ip}/tasks`)).items.find((row:{id:string})=>row.id===internalTask.id);
    const uploadSecond=await brandAdmin.context.request.post(f.apiBase+`/api/v1${bp}/catalog/media`,{headers,multipart:{brand_id:brandRow.id,product_id:product.id,file:{name:'second.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')}}});
    expect(uploadSecond.status()).toBe(201);
    const secondImage=await uploadSecond.json();
    const secondSubmission=await f.json(brandAdmin.context,`${ip}/tasks/${internalTask.id}/submissions`,'POST',{version:returned.version,note:'按版本 2 资料拍摄',media_ids:[secondImage.id],declared_quantity:1});
    expect(secondSubmission.source_version).toBe(internalProject.source_version);
    const submittedAgain=(await f.json(brandOwner.context,`${ip}/tasks`)).items.find((row:{id:string})=>row.id===internalTask.id);
    await f.json(brandOwner.context,`${ip}/tasks/${internalTask.id}/submissions/${secondSubmission.id}/review`,'POST',{version:submittedAgain.version,decision:'accepted',comment:'版本 2 验收通过'});
    const finalInternal=await f.json(brandOwner.context,ip);
    expect(finalInternal.deliverables[0].accepted_quantity).toBe(1);
    expect(finalInternal.archive_blockers).not.toContain('source_ack_required');
    // The bilateral project stayed untouched by all internal corrections.
    expect((await f.json(brandOwner.context,bpp)).source_version).toBe(brandProject.source_version);
    await internalPage.close();
  }finally{
    await f.close();
  }
});