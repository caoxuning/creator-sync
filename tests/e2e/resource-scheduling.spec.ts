import {test,expect,type Browser,type Page} from '@playwright/test';
import {creativeFixture,creativeJson} from './helpers/creative';
import {headers,account} from './helpers/roles';
import {mkdir} from 'node:fs/promises';

async function setup(browser:Browser){
  const f=await creativeFixture(browser),project=await creativeJson(f.owner.context,f.pp);
  const task=await creativeJson(f.owner.context,`${f.pp}/tasks`,'POST',{project_version:project.version,title:'资源联动摄影任务 · 构造',specification:'团队内部拍摄准备',assignee_id:f.member.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
  return {...f,task};
}
async function capture(page:Page,name:string){
  await mkdir('.runtime/roles',{recursive:true});
  for(const [width,height] of [[1920,1080],[1440,900],[1024,768],[390,844]]){
    await page.setViewportSize({width,height});await page.evaluate(async()=>{await document.fonts.ready;if(document.activeElement instanceof HTMLElement)document.activeElement.blur();window.scrollTo(0,0);});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),`${name} ${width}`).toBe(0);await page.screenshot({path:`.runtime/roles/${name}-${width}.png`,fullPage:true,animations:'disabled'});
  }
}

test('a production task opens its own team schedule instead of a foreign resource calendar',async({browser})=>{
  const f=await setup(browser);
  try{
    const page=await f.member.context.newPage();await page.goto(`/app/${f.cw.id}/projects/${f.coop.project_id}?task=${f.task.id}`);
    const task=page.getByRole('region',{name:'制作与交付',exact:true});
    await expect(task.getByRole('link',{name:'资源排期',exact:true})).toBeVisible({timeout:5000});
    await task.getByRole('link',{name:'资源排期',exact:true}).click();await expect(page).toHaveURL(new RegExp(`/app/${f.cw.id}/resources\\?project_id=${f.coop.project_id}`));
    await expect(page.getByRole('heading',{name:'资源排期',exact:true})).toBeVisible();
  }finally{await f.close();}
});

function futureDay(){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(Date.now()+7*86400000));
  const part=(type:string)=>parts.find(item=>item.type===type)!.value;return `${part('year')}-${part('month')}-${part('day')}`;
}
function weekOf(day:string){const date=new Date(`${day}T00:00:00Z`);date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));return date.toISOString().slice(0,10);}

test('three-resource bookings detect overlaps, release rescheduled and cancelled slots and respect personal unavailability',async({browser})=>{
  test.setTimeout(150000);const f=await setup(browser);
  try{
    async function resource(kind:'person'|'equipment'|'venue',name:string){return creativeJson(f.owner.context,`${f.wp}/resources`,'POST',{request_id:crypto.randomUUID(),kind,name,user_id:kind==='person'?f.member.user.id:null,skills:kind==='person'?['摄影','商品布光']:[],notes:'独立构造排期，不是真实对外预约'});}
    const person=await resource('person','摄影师 · 验收成员'),camera=await resource('equipment','产品摄影相机 · 构造'),venue=await resource('venue','自然光摄影棚 · 构造'),resources=[person,camera,venue];
    async function refs(){const current=[];for(const item of resources){const row=await creativeJson(f.owner.context,`${f.wp}/resources/${item.id}`);current.push({id:row.id,version:row.version});}return current;}
    const day=futureDay(),at=(hour:number)=>`${day}T${String(hour).padStart(2,'0')}:00:00+08:00`;
    const project=await creativeJson(f.owner.context,f.pp),task=project.tasks.find((item:{id:string})=>item.id===f.task.id);
    const payload={request_id:crypto.randomUUID(),title:'商品拍摄 · 三资源联动构造',resources:await refs(),starts_at:at(9),ends_at:at(11),notes:'人员、相机、场地原子预约',project_id:f.coop.project_id,task_id:f.task.id,project_version:project.version,task_version:task.version};
    let booking=await creativeJson(f.owner.context,`${f.wp}/resource-bookings`,'POST',payload);
    expect(booking.resources).toHaveLength(3);expect(booking.task.id).toBe(f.task.id);expect(booking.state).toBe('confirmed');
    expect((await creativeJson(f.owner.context,`${f.wp}/resource-bookings`,'POST',payload)).id).toBe(booking.id);
    const overlap=await creativeJson(f.owner.context,`${f.wp}/resource-bookings/check`,'POST',{resources:await refs(),starts_at:at(10),ends_at:at(12),exclude_booking_id:null});expect(overlap.available).toBe(false);expect(overlap.conflicts.length).toBeGreaterThanOrEqual(3);
    const conflict=await f.owner.context.request.post(`/api/v1${f.wp}/resource-bookings`,{headers,data:{...payload,request_id:crypto.randomUUID(),starts_at:at(10),ends_at:at(12)}});expect(conflict.status()).toBe(409);
    const adjacent=await creativeJson(f.owner.context,`${f.wp}/resource-bookings`,'POST',{...payload,request_id:crypto.randomUUID(),title:'相接时段 · 构造',resources:await refs(),starts_at:at(11),ends_at:at(12)});
    expect(adjacent.state).toBe('confirmed');
    booking=await creativeJson(f.owner.context,`${f.wp}/resource-bookings/${booking.id}/reschedule`,'POST',{version:booking.version,title:booking.title,resources:await refs(),starts_at:at(13),ends_at:at(15),notes:booking.notes,reason:'团队确认改为下午',project_version:project.version,task_version:task.version});
    expect(booking.events).toHaveLength(1);expect(booking.events[0].action).toBe('rescheduled');
    expect((await creativeJson(f.owner.context,`${f.wp}/resource-bookings/check`,'POST',{resources:await refs(),starts_at:at(9),ends_at:at(11),exclude_booking_id:null})).available).toBe(true);
    let currentPerson=await creativeJson(f.member.context,`${f.wp}/resources/${person.id}`);
    const unavailable=await creativeJson(f.member.context,`${f.wp}/resources/${person.id}/unavailability`,'POST',{request_id:crypto.randomUUID(),resource_version:currentPerson.version,starts_at:at(9),ends_at:at(10),reason:'本人登记其他安排'});
    expect(unavailable.can_manage).toBe(true);
    expect((await creativeJson(f.owner.context,`${f.wp}/resource-bookings/check`,'POST',{resources:await refs(),starts_at:at(9),ends_at:at(11),exclude_booking_id:null})).available).toBe(false);
    expect((await f.brand.owner.context.request.get(`/api/v1${f.wp}/resource-bookings/${booking.id}`)).status()).toBe(404);
    const page=await f.owner.context.newPage();await page.goto(`/app/${f.cw.id}/resources?week=${weekOf(day)}&project_id=${f.coop.project_id}`);
    await expect(page.getByRole('heading',{name:'资源排期',exact:true})).toBeVisible();await expect(page.getByText(booking.title,{exact:true}).first()).toBeVisible();await capture(page,'resource-scheduling-real');
    const readOnly=await f.viewer.context.newPage();await readOnly.goto(`/app/${f.cw.id}/resources?week=${weekOf(day)}`);await expect(readOnly.getByRole('heading',{name:'资源排期',exact:true})).toBeVisible();await expect(readOnly.getByRole('button',{name:'新建预约',exact:true})).toHaveCount(0);
    const inUse=await f.owner.context.request.patch(`/api/v1${f.wp}/resources/${venue.id}`,{headers,data:{version:(await creativeJson(f.owner.context,`${f.wp}/resources/${venue.id}`)).version,archived:true}});expect(inUse.status()).toBe(409);
    await creativeJson(f.owner.context,`${f.wp}/resource-bookings/${adjacent.id}/cancel`,'POST',{version:adjacent.version,reason:'取消相接的准备时段'});
    expect((await creativeJson(f.owner.context,`${f.wp}/resource-bookings/check`,'POST',{resources:await refs(),starts_at:at(11),ends_at:at(12),exclude_booking_id:null})).available).toBe(true);
    currentPerson=await creativeJson(f.member.context,`${f.wp}/resources/${person.id}`);
    await creativeJson(f.member.context,`${f.wp}/resources/${person.id}/unavailability/${unavailable.id}/cancel`,'POST',{version:unavailable.version,resource_version:currentPerson.version});
    booking=await creativeJson(f.owner.context,`${f.wp}/resource-bookings/${booking.id}/cancel`,'POST',{version:booking.version,reason:'取消预约仅释放资源，不取消制作任务'});expect(booking.state).toBe('cancelled');expect(booking.events).toHaveLength(2);
    const archive=await creativeJson(f.owner.context,`${f.wp}/resources/${venue.id}`,'PATCH',{version:(await creativeJson(f.owner.context,`${f.wp}/resources/${venue.id}`)).version,archived:true});expect(archive.archived).toBe(true);
    const final=await creativeJson(f.owner.context,f.pp);expect(final.tasks[0].status).toBe('todo');expect(final.deliverables[0].accepted_quantity).toBe(0);
  }finally{await f.close();}
});

test('the real scheduling UI creates a resource and confirms, reschedules and cancels a task booking',async({browser})=>{
  test.setTimeout(150000);const f=await setup(browser),day=futureDay(),title='界面预约全流程 · 构造',name='外拍相机 · 界面登记';
  let releaseMove:()=>void=()=>{};
  try{
    const page=await f.owner.context.newPage();await page.goto(`/app/${f.cw.id}/resources?week=${weekOf(day)}&project_id=${f.coop.project_id}`);
    await page.getByRole('tab',{name:'资源',exact:true}).click();await page.getByRole('button',{name:'新建资源',exact:true}).click();
    const resource=page.getByRole('dialog',{name:'新建资源',exact:true});await resource.getByLabel('资源名称',{exact:true}).fill(name);await resource.getByLabel('资源类型',{exact:true}).selectOption('equipment');await resource.getByLabel('能力标签',{exact:true}).fill('摄影、商品细节');
    await resource.getByRole('button',{name:'核对资源',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();expect((await creativeJson(f.owner.context,`${f.wp}/resources`)).total).toBe(0);
    await resource.getByRole('button',{name:'核对资源',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认创建资源',exact:true}).click();await expect(resource).toHaveCount(0);await expect(page.getByRole('button',{name:`查看资源 ${name}`,exact:true})).toBeVisible();
    await page.getByRole('tab',{name:'排期',exact:true}).click();await page.getByRole('button',{name:'新建预约',exact:true}).click();
    const booking=page.getByRole('dialog',{name:'新建预约',exact:true});await booking.getByLabel('预约名称',{exact:true}).fill(title);await booking.getByLabel('开始时间（上海）',{exact:true}).fill(`${day}T09:00`);await booking.getByLabel('结束时间（上海）',{exact:true}).fill(`${day}T10:00`);await booking.getByRole('checkbox',{name,exact:true}).check();
    await booking.getByLabel('关联项目',{exact:true}).selectOption(f.coop.project_id);await expect(booking.getByLabel('关联任务',{exact:true})).toBeEnabled();await booking.getByLabel('关联任务',{exact:true}).selectOption(f.task.id);
    await booking.getByRole('button',{name:'检查冲突',exact:true}).click();await expect(booking.getByRole('status').filter({hasText:'检查通过，尚未预留资源。'})).toBeVisible();
    await booking.getByRole('button',{name:'核对预约',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    const range=new URLSearchParams({from:`${day}T00:00:00+08:00`,to:`${day}T23:59:59+08:00`});expect((await creativeJson(f.owner.context,`${f.wp}/resource-bookings?${range}`)).total).toBe(0);
    await booking.getByRole('button',{name:'核对预约',exact:true}).click();await capture(page,'resource-scheduling-confirm-real');await page.setViewportSize({width:1440,height:900});await page.getByRole('alertdialog').getByRole('button',{name:'确认创建预约',exact:true}).click();await expect(booking).toHaveCount(0);await expect(page.getByText(title,{exact:true}).first()).toBeVisible();
    let saved=(await creativeJson(f.owner.context,`${f.wp}/resource-bookings?${range}`)).items[0];expect(saved.task.id).toBe(f.task.id);expect(saved.resources).toHaveLength(1);
    await page.getByText(title,{exact:true}).first().click();const detail=page.getByRole('dialog',{name:`预约详情 · ${title}`,exact:true});await detail.getByRole('button',{name:'改期',exact:true}).click();
    const moved=page.getByRole('dialog',{name:'改期预约',exact:true});await moved.getByLabel('开始时间（上海）',{exact:true}).fill(`${day}T11:00`);await moved.getByLabel('结束时间（上海）',{exact:true}).fill(`${day}T12:00`);await moved.getByLabel('改期说明',{exact:true}).fill('拍摄准备完成后调整时段');await moved.getByRole('button',{name:'检查冲突',exact:true}).click();await expect(moved.getByRole('status').filter({hasText:'检查通过，尚未预留资源。'})).toBeVisible();
    let held=false;const moveGate=new Promise<void>(resolve=>{releaseMove=resolve;});
    await page.route(`**/api/v1${f.wp}/resource-bookings/${saved.id}/reschedule`,async route=>{held=true;await moveGate;await route.continue();});
    await moved.getByRole('button',{name:'核对预约',exact:true}).click();
    const movedResponse=page.waitForResponse(response=>response.request().method()==='POST'&&response.url().endsWith(`/resource-bookings/${saved.id}/reschedule`));
    await page.getByRole('alertdialog').getByRole('button',{name:'确认改期',exact:true}).click();await expect.poll(()=>held).toBe(true);
    await expect(page.getByRole('alertdialog')).toBeVisible();expect((await creativeJson(f.owner.context,`${f.wp}/resource-bookings/${saved.id}`)).events).toHaveLength(0);
    releaseMove();expect((await movedResponse).status()).toBe(200);await expect(page.getByRole('alertdialog')).toHaveCount(0);await expect(moved).toHaveCount(0);
    saved=await creativeJson(f.owner.context,`${f.wp}/resource-bookings/${saved.id}`);expect(saved.events).toHaveLength(1);expect(new Date(saved.starts_at).toISOString()).toBe(new Date(`${day}T11:00:00+08:00`).toISOString());
    await page.getByText(title,{exact:true}).first().click();await detail.getByLabel('取消原因',{exact:true}).fill('内部准备取消，释放本方资源');await detail.getByRole('button',{name:'取消预约',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认取消预约',exact:true}).click();await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(detail.getByText('已取消',{exact:true})).toBeVisible();await capture(page,'resource-scheduling-history-real');
    saved=await creativeJson(f.owner.context,`${f.wp}/resource-bookings/${saved.id}`);expect(saved.state).toBe('cancelled');expect(saved.events).toHaveLength(2);
    const project=await creativeJson(f.owner.context,f.pp);expect(project.tasks[0].status).toBe('todo');expect(project.deliverables[0].accepted_quantity).toBe(0);
  }finally{releaseMove();await f.close();}
});

test('a former person can be deselected and replaced in the same booking after losing eligibility',async({browser})=>{
  const f=await setup(browser);
  try{
    const old=await creativeJson(f.owner.context,`${f.wp}/resources`,'POST',{request_id:crypto.randomUUID(),kind:'person',name:'原摄影师 · 构造',user_id:f.member.user.id,skills:[],notes:''});
    const replacement=await creativeJson(f.owner.context,`${f.wp}/resources`,'POST',{request_id:crypto.randomUUID(),kind:'person',name:'接替摄影师 · 构造',user_id:f.owner.user.id,skills:[],notes:''}),day=futureDay();
    const before=await creativeJson(f.owner.context,`${f.wp}/resource-bookings`,'POST',{request_id:crypto.randomUUID(),title:'人员交接预约 · 构造',resources:[{id:old.id,version:old.version}],starts_at:`${day}T09:00:00+08:00`,ends_at:`${day}T10:00:00+08:00`,notes:'',project_id:null,task_id:null,project_version:null,task_version:null});
    const memberships=await creativeJson(f.owner.context,`${f.wp}/members`);
    const membership=memberships.items.find((item:{user_id:string})=>item.user_id===f.member.user.id);
    expect(membership).toBeDefined();
    const demoted=await creativeJson(f.owner.context,`${f.wp}/members/${membership.id}`,'PATCH',{role:'viewer'});expect(demoted.role).toBe('viewer');
    const page=await f.owner.context.newPage();await page.goto(`/app/${f.cw.id}/resources?week=${weekOf(day)}`);await page.getByText(before.title,{exact:true}).first().click();await page.getByRole('dialog',{name:`预约详情 · ${before.title}`,exact:true}).getByRole('button',{name:'改期',exact:true}).click();
    const editor=page.getByRole('dialog',{name:'改期预约',exact:true});await expect(editor.getByRole('checkbox',{name:old.name,exact:true})).toBeEnabled();await editor.getByRole('checkbox',{name:old.name,exact:true}).uncheck();await editor.getByRole('checkbox',{name:replacement.name,exact:true}).check();await editor.getByLabel('改期说明',{exact:true}).fill('原成员只读后由本方合格摄影师接替');
    await editor.getByRole('button',{name:'检查冲突',exact:true}).click();await expect(editor.getByRole('status').filter({hasText:'检查通过，尚未预留资源。'})).toBeVisible();await editor.getByRole('button',{name:'核对预约',exact:true}).click();
    const written=page.waitForResponse(response=>response.request().method()==='POST'&&response.url().endsWith(`/resource-bookings/${before.id}/reschedule`));await page.getByRole('alertdialog').getByRole('button',{name:'确认改期',exact:true}).click();expect((await written).status()).toBe(200);await expect(page.getByRole('alertdialog')).toHaveCount(0);
    const after=await creativeJson(f.owner.context,`${f.wp}/resource-bookings/${before.id}`);expect(after.id).toBe(before.id);expect(after.resources.map((item:{id:string})=>item.id)).toEqual([replacement.id]);expect(after.events).toHaveLength(1);
  }finally{await f.close();}
});

test('the UI permits exclusive next-midnight endings but rejects occupied time beyond project and task deadlines',async({browser})=>{
  test.setTimeout(120000);const f=await setup(browser);
  try{
    const resource=await creativeJson(f.owner.context,`${f.wp}/resources`,'POST',{request_id:crypto.randomUUID(),kind:'equipment',name:'夜间灯架 · 边界构造',user_id:null,skills:[],notes:''}),project=await creativeJson(f.owner.context,f.pp);
    const page=await f.owner.context.newPage();await page.goto(`/app/${f.cw.id}/resources?week=${weekOf(f.task.due_date)}`);
    for(const [index,due,taskId] of [[1,f.task.due_date,f.task.id],[2,project.due_date,'']] as const){
      const date=new Date(`${due}T00:00:00Z`);date.setUTCDate(date.getUTCDate()+1);const next=date.toISOString().slice(0,10);
      await page.getByRole('button',{name:'新建预约',exact:true}).click();const editor=page.getByRole('dialog',{name:'新建预约',exact:true});await editor.getByLabel('预约名称',{exact:true}).fill(`零点边界 ${index} · 构造`);await editor.getByLabel('开始时间（上海）',{exact:true}).fill(`${due}T23:00`);await editor.getByLabel('结束时间（上海）',{exact:true}).fill(`${next}T00:01`);await editor.getByRole('checkbox',{name:resource.name,exact:true}).check();await editor.getByLabel('关联项目',{exact:true}).selectOption(f.coop.project_id);await expect(editor.getByLabel('关联任务',{exact:true})).toBeEnabled();if(taskId)await editor.getByLabel('关联任务',{exact:true}).selectOption(taskId);
      await editor.getByRole('button',{name:'检查冲突',exact:true}).click();await expect(editor.getByRole('alert')).toContainText('交期');
      await editor.getByLabel('结束时间（上海）',{exact:true}).fill(`${next}T00:00`);await editor.getByRole('button',{name:'检查冲突',exact:true}).click();await expect(editor.getByRole('status').filter({hasText:'检查通过，尚未预留资源。'})).toBeVisible();await editor.getByRole('button',{name:'核对预约',exact:true}).click();
      const written=page.waitForResponse(response=>response.request().method()==='POST'&&response.url().endsWith('/resource-bookings'));await page.getByRole('alertdialog').getByRole('button',{name:'确认创建预约',exact:true}).click();expect((await written).status()).toBe(200);await expect(page.getByRole('alertdialog')).toHaveCount(0);await expect(editor).toHaveCount(0);
    }
    expect((await creativeJson(f.owner.context,f.pp)).deliverables[0].accepted_quantity).toBe(0);
  }finally{await f.close();}
});

test('a resource edit conflict retains local fields and saves only after explicit current-version reconciliation',async({browser})=>{
  test.setTimeout(120000);const f=await setup(browser),other=await account(browser,'资源协同管理员');
  try{
    const invite=await creativeJson(f.owner.context,`${f.wp}/invitations`,'POST',{email:other.email,role:'admin'});await creativeJson(other.context,'/invitations/accept','POST',{token:invite.token});
    const resource=await creativeJson(f.owner.context,`${f.wp}/resources`,'POST',{request_id:crypto.randomUUID(),kind:'equipment',name:'初始相机 · 并发构造',user_id:null,skills:[],notes:'初始备注'}),page=await f.owner.context.newPage();await page.goto(`/app/${f.cw.id}/resources`);await page.getByRole('tab',{name:'资源',exact:true}).click();await page.getByRole('button',{name:`查看资源 ${resource.name}`,exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'编辑资源',exact:true}).click();
    const editor=page.getByRole('dialog',{name:'编辑资源',exact:true});await editor.getByLabel('资源名称',{exact:true}).fill('保留的本地资源名');await editor.getByLabel('资源备注',{exact:true}).fill('保留的未提交备注');
    await creativeJson(other.context,`${f.wp}/resources/${resource.id}`,'PATCH',{version:resource.version,name:'另一管理员修改的名称',notes:'当前服务器备注'});
    await editor.getByRole('button',{name:'核对资源',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认保存资源',exact:true}).click();await expect(page.getByRole('alertdialog').getByRole('alert')).toContainText('版本');await expect(page.getByRole('alertdialog').getByRole('button',{name:'确认保存资源',exact:true})).toBeDisabled();await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    await expect(editor.getByLabel('资源名称',{exact:true})).toHaveValue('保留的本地资源名');await expect(editor.getByLabel('资源备注',{exact:true})).toHaveValue('保留的未提交备注');await expect(editor.getByText('另一管理员修改的名称',{exact:true})).toBeVisible();await editor.getByRole('button',{name:'核对后继续编辑',exact:true}).click();
    await editor.getByRole('button',{name:'核对资源',exact:true}).click();const written=page.waitForResponse(response=>response.request().method()==='PATCH'&&response.url().endsWith(`/resources/${resource.id}`));await page.getByRole('alertdialog').getByRole('button',{name:'确认保存资源',exact:true}).click();expect((await written).status()).toBe(200);await expect(page.getByRole('alertdialog')).toHaveCount(0);
    const saved=await creativeJson(f.owner.context,`${f.wp}/resources/${resource.id}`);expect(saved.version).toBe(resource.version+2);expect(saved.name).toBe('保留的本地资源名');expect(saved.notes).toBe('保留的未提交备注');
  }finally{await other.context.close();await f.close();}
});
