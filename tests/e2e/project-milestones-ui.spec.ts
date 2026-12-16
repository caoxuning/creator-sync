// Independent real React / mocked HTTP contract suite. Never a PostgreSQL claim.
import {test,expect,type Page} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

let harness:{origin:string;close:()=>Promise<void>};
const errors=new WeakMap<Page,string[]>();
test.beforeAll(async()=>{const load=new Function('url','return import(url)');const m=await load(pathToFileURL(path.resolve('apps/web/tests/project-milestones-contract.test.mjs')).href);harness=await m.startMilestonesHarness();});
test.afterAll(async()=>{await harness?.close();});
test.beforeEach(async({page})=>{const e:string[]=[];errors.set(page,e);page.on('pageerror',x=>e.push(x.message));});
test.afterEach(async({page})=>{expect(errors.get(page)).toEqual([]);});
function row(extra:Record<string,unknown>={}){return {id:'milestone-1',workspace_id:'fixture',project_id:'project-1',title:'准备拍摄',description:'核对拍摄清单与素材',kind:'checkpoint',due_date:'2028-01-10',status:'planned',task_ids:['task-1'],deliverable_ids:[],version:3,completion_note:'',completed_at:null,created_at:'2026-11-01T10:00:00Z',updated_at:'2026-11-01T10:00:00Z',can_complete:false,blockers:[],needs_recheck:false,overdue:true,outside_project_deadline:false,...extra};}
async function fixture(page:Page,initial:ReturnType<typeof row>[]=[]){
  let items=structuredClone(initial),conflict=false,conflictCode='milestone_version_conflict',loadFail=false,delay=0,fail=false,gets=0;
  const writes:{path:string;method:string;body:Record<string,unknown>}[]=[];
  await page.route('**/api/v1/**',async route=>{
    const req=route.request(),p=new URL(req.url()).pathname,method=req.method();
    if(method==='GET'){gets++;return route.fulfill({status:loadFail?503:200,json:loadFail?{error:{code:'database_unavailable'}}:{items,total:items.length}});}
    const body=req.postDataJSON();writes.push({path:p,method,body});if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
    if(conflict)return route.fulfill({status:409,json:{error:{code:conflictCode}}});
    if(fail)return route.fulfill({status:422,json:{error:{code:'invalid_input'}}});
    if(p.endsWith('/milestones')){const item=row({...body,version:1});items.push(item);return route.fulfill({status:201,json:item});}
    const id=p.split('/milestones/')[1].split('/')[0],index=items.findIndex(x=>x.id===id),old=items[index];
    const action=p.split('/').at(-1),status=action==='start'?'active':action==='complete'?'completed':action==='cancel'?'cancelled':'planned';
    items[index]=method==='PATCH'?{...old,...body,version:old.version+1}:{...old,status,can_complete:status==='active',version:old.version+1,...(action==='complete'?{completion_note:body.note,completed_at:'2026-11-01T12:00:00Z'}:{})};
    return route.fulfill({json:items[index]});
  });
  await page.addInitScript(()=>{(window as any).milestoneChanged=0;window.addEventListener('milestone-fixture-changed',()=>{(window as any).milestoneChanged++;});});
  return {writes,get gets(){return gets;},conflict:(v:boolean,code='milestone_version_conflict')=>{conflict=v;conflictCode=code;},delay:(v:number)=>{delay=v;},loadFail:(v:boolean)=>{loadFail=v;},fail:(v:boolean)=>{fail=v;},items:(v:ReturnType<typeof row>[])=>{items=v;}};
}
const editor=(page:Page)=>page.getByRole('dialog',{name:/新建里程碑|编辑里程碑/});
const confirm=(page:Page)=>page.getByRole('alertdialog');
const requestIdPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
async function open(page:Page,q=''){await page.goto(`${harness.origin}/?${q}`);await expect(page.getByRole('heading',{name:'本方里程碑',exact:true})).toBeVisible();}
async function create(page:Page){await page.getByRole('button',{name:'新建里程碑',exact:true}).click();await editor(page).getByLabel('阶段名称',{exact:true}).fill('新阶段');await editor(page).getByLabel('目标日',{exact:true}).fill('2028-01-12');}
async function review(page:Page){await editor(page).getByRole('button',{name:'核对并保存',exact:true}).click();await expect(confirm(page)).toBeVisible();}

test('truthful empty state; create/edit each require confirmation and cancel sends zero writes',async({page})=>{
  const f=await fixture(page);await open(page,'side=brand');await expect(page.getByText('暂无里程碑',{exact:true})).toBeVisible();expect(await page.locator('img').count()).toBe(0);
  await create(page);await editor(page).getByLabel('拍摄清单',{exact:true}).check();await review(page);expect(f.writes).toHaveLength(0);
  await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await expect(editor(page).getByLabel('阶段名称',{exact:true})).toHaveValue('新阶段');expect(f.writes).toHaveLength(0);
  await review(page);await confirm(page).getByRole('button',{name:'确认创建',exact:true}).click();await expect(editor(page)).toHaveCount(0);
  expect(f.writes).toEqual([{path:'/api/v1/workspaces/fixture/brand/projects/project-1/milestones',method:'POST',body:{request_id:expect.stringMatching(requestIdPattern),project_version:7,title:'新阶段',description:'',kind:'checkpoint',due_date:'2028-01-12',task_ids:['task-1'],deliverable_ids:[]}}]);
  await page.getByRole('button',{name:'编辑新阶段',exact:true}).click();await expect(editor(page).getByLabel('阶段类型',{exact:true})).toBeDisabled();await editor(page).getByLabel('阶段名称',{exact:true}).fill('修订阶段');await review(page);
  await confirm(page).getByRole('button',{name:'确认保存',exact:true}).click();await expect(editor(page)).toHaveCount(0);expect(f.writes.at(-1)).toMatchObject({method:'PATCH',body:{project_version:8,version:1,title:'修订阶段',description:'',kind:'checkpoint',due_date:'2028-01-12',task_ids:['task-1'],deliverable_ids:[]}});expect(f.writes.at(-1)?.body).not.toHaveProperty('request_id');
});
test('checkpoint start/complete/reopen/cancel all confirm, notes must be explicit and nonblank',async({page})=>{
  const f=await fixture(page,[row()]);await open(page);
  await page.getByRole('button',{name:'开始准备拍摄',exact:true}).click();await confirm(page).getByRole('button',{name:'取消',exact:true}).click();expect(f.writes).toHaveLength(0);
  await page.getByRole('button',{name:'开始准备拍摄',exact:true}).click();await confirm(page).getByRole('button',{name:'确认开始',exact:true}).click();await expect(confirm(page)).toHaveCount(0);
  expect(f.writes[0]).toMatchObject({path:'/api/v1/workspaces/fixture/production/projects/project-1/milestones/milestone-1/start',body:{project_version:7,version:3,note:''}});
  await page.getByRole('button',{name:'完成准备拍摄',exact:true}).click();let note=page.getByRole('dialog',{name:'完成里程碑',exact:true});await expect(note.getByRole('button',{name:'核对并继续',exact:true})).toBeDisabled();await note.getByLabel('核对说明',{exact:true}).fill('   ');await expect(note.getByRole('button',{name:'核对并继续',exact:true})).toBeDisabled();
  await note.getByLabel('核对说明',{exact:true}).fill('已逐项核对拍摄清单与素材');await note.getByRole('button',{name:'核对并继续',exact:true}).click();await confirm(page).getByRole('button',{name:'确认完成',exact:true}).click();await expect(note).toHaveCount(0);
  expect(f.writes[1].body).toEqual({project_version:8,version:4,note:'已逐项核对拍摄清单与素材'});await expect(page.getByText('完成核对：已逐项核对拍摄清单与素材',{exact:true})).toBeVisible();await expect(page.locator('time[datetime="2026-11-01T12:00:00Z"]')).toBeVisible();
  for(const [action,label] of [['reopen','重新打开'],['cancel','取消阶段']]){
    await page.getByRole('button',{name:`${label}准备拍摄`,exact:true}).click();note=page.getByRole('dialog',{name:action==='reopen'?'重新打开里程碑':'取消里程碑',exact:true});await note.getByLabel('操作原因',{exact:true}).fill('计划变更，重新核对');await note.getByRole('button',{name:'核对并继续',exact:true}).click();await confirm(page).getByRole('button',{name:action==='reopen'?'确认重新打开':'确认取消阶段',exact:true}).click();await expect(note).toHaveCount(0);expect(f.writes.at(-1)?.path.endsWith(`/${action}`)).toBe(true);
  }
});
test('acceptance shows actual counts, respects blockers/can_complete and retains historical recheck risks',async({page})=>{
  await fixture(page,[row({kind:'acceptance',status:'active',can_complete:true,deliverable_ids:['delivery-1'],blockers:['milestone_acceptance_incomplete','milestone_source_unverified']}),row({id:'done',title:'历史阶段',status:'completed',needs_recheck:true,outside_project_deadline:true,overdue:false})]);await open(page);
  await expect(page.getByText('商品主图：已验收 2 / 4 张',{exact:true})).toBeVisible();await expect(page.getByText('来源资料待核对',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'完成准备拍摄',exact:true})).toBeDisabled();await expect(page.getByText('完成条件需重新核对',{exact:true})).toBeVisible();await expect(page.getByText('超出项目交期',{exact:true})).toBeVisible();
});
for(const role of ['member','viewer','locked'])test(`${role} reads milestones without write controls`,async({page})=>{const f=await fixture(page,[row()]);await open(page,role==='locked'?'locked=1':`role=${role}`);await expect(page.getByRole('heading',{name:'准备拍摄',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:/新建|编辑|开始|完成|取消阶段|重新打开/})).toHaveCount(0);expect(f.writes).toHaveLength(0);});
test('409 locks current confirmation, refreshes both scopes, and preserves draft for explicit fresh review',async({page})=>{
  const f=await fixture(page,[row()]);await open(page);await page.getByRole('button',{name:'编辑准备拍摄',exact:true}).click();await editor(page).getByLabel('阶段名称',{exact:true}).fill('不应丢失的草稿');await review(page);f.conflict(true);
  await confirm(page).getByRole('button',{name:'确认保存',exact:true}).click();await expect(confirm(page).getByRole('alert')).toContainText('重新核对');await expect(confirm(page).getByRole('button',{name:'确认保存',exact:true})).toBeDisabled();await expect.poll(()=>f.gets).toBeGreaterThan(1);await expect.poll(()=>page.evaluate(()=>(window as any).milestoneChanged)).toBe(1);
  f.items([row({version:9})]);f.conflict(false);await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await expect(editor(page).getByLabel('阶段名称',{exact:true})).toHaveValue('不应丢失的草稿');
  await page.evaluate(()=>window.dispatchEvent(new Event('milestone-fixture-refresh')));await expect.poll(()=>f.gets).toBeGreaterThan(2);await review(page);await confirm(page).getByRole('button',{name:'确认保存',exact:true}).click();await expect(editor(page)).toHaveCount(0);expect(f.writes).toHaveLength(2);expect(f.writes[1].body).toMatchObject({project_version:9,version:9,title:'不应丢失的草稿'});
});
test('pending requests cannot close or duplicate; non-conflict errors remain in confirmation',async({page})=>{
  const f=await fixture(page,[row()]);await open(page);await page.getByRole('button',{name:'开始准备拍摄',exact:true}).click();f.fail(true);await confirm(page).getByRole('button',{name:'确认开始',exact:true}).click();await expect(confirm(page).getByRole('alert')).toBeVisible();await expect(confirm(page).getByRole('button',{name:'确认开始',exact:true})).toBeEnabled();
  f.fail(false);f.delay(500);await confirm(page).getByRole('button',{name:'确认开始',exact:true}).click();await expect(confirm(page).getByRole('button',{name:'处理中...',exact:true})).toBeDisabled();await expect(confirm(page).getByRole('button',{name:'取消',exact:true})).toBeDisabled();await page.keyboard.press('Escape');await expect(confirm(page)).toBeVisible();await expect(confirm(page)).toHaveCount(0);expect(f.writes).toHaveLength(2);
});
test('parent refresh preserves draft; permission loss removes write capability',async({page})=>{
  const f=await fixture(page,[row()]);await open(page);await create(page);await page.evaluate(()=>window.dispatchEvent(new Event('milestone-fixture-refresh')));await expect(editor(page).getByLabel('阶段名称',{exact:true})).toHaveValue('新阶段');await page.evaluate(()=>window.dispatchEvent(new Event('milestone-fixture-readonly')));await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByRole('button',{name:'新建里程碑',exact:true})).toHaveCount(0);expect(f.writes).toHaveLength(0);
});
test('four viewport list/editor/confirmation have no document or dialog overflow',async({page})=>{
  await fixture(page,[row(),row({id:'acceptance',title:'交付验收阶段',kind:'acceptance',status:'active',deliverable_ids:['delivery-1','delivery-2'],blockers:['milestone_acceptance_incomplete']})]);await open(page);await mkdir('.runtime/project-milestones-ui',{recursive:true});
  for(const width of [1920,1440,1024,390]){
    await page.setViewportSize({width,height:900});await page.getByRole('heading',{name:'本方里程碑',exact:true}).click();await page.mouse.move(0,0);await page.evaluate(()=>document.fonts.ready);expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/project-milestones-ui/list-${width}.png`,fullPage:true,animations:'disabled'});
    await page.getByRole('button',{name:'编辑准备拍摄',exact:true}).click();expect(await editor(page).evaluate(e=>e.scrollWidth-e.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/project-milestones-ui/editor-${width}.png`,animations:'disabled'});await review(page);expect(await confirm(page).evaluate(e=>e.scrollWidth-e.clientWidth)).toBe(0);expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/project-milestones-ui/confirm-${width}.png`,animations:'disabled'});await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await page.keyboard.press('Escape');
  }
});

type Trace={path:string;aborted:boolean;read:boolean};
async function ignoreFetchAbort(page:Page){
  await page.addInitScript(()=>{
    const scope=window as any;scope.milestoneTrace=[];const fetch=window.fetch.bind(window);
    window.fetch=async(input,init)=>{
      const entry:Trace={path:String(input),aborted:init?.signal?.aborted??false,read:false};scope.milestoneTrace.push(entry);init?.signal?.addEventListener('abort',()=>{entry.aborted=true;},{once:true});
      // Ignore abort deliberately: lifetime checks, not transport cancellation, must win.
      const response=await fetch(input,{...init,signal:undefined}),json=response.json.bind(response);
      response.json=async()=>{try{return await json();}finally{entry.read=true;}};return response;
    };
  });
}
async function settleLate(page:Page,suffix:string){await page.waitForFunction(suffix=>(window as any).milestoneTrace.some((t:Trace)=>t.path.endsWith(suffix)&&t.read),suffix);await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));}
for(const action of ['create','edit','start'] as const)test(`late ${action} response cannot notify parent after unmount even if abort is ignored`,async({page})=>{
  await ignoreFetchAbort(page);await fixture(page,[row()]);let release=()=>{},count=0;const held=new Promise<void>(resolve=>{release=resolve;});
  const suffix=action==='create'?'/milestones':action==='edit'?'/milestones/milestone-1':'/milestones/milestone-1/start';
  await page.route(`**${suffix}`,async route=>{if(route.request().method()==='GET')return route.fallback();count++;await held;return route.fulfill({json:row({version:4})});});
  await open(page);if(action==='create'){await create(page);await review(page);}else if(action==='edit'){await page.getByRole('button',{name:'编辑准备拍摄',exact:true}).click();await review(page);}else await page.getByRole('button',{name:'开始准备拍摄',exact:true}).click();
  try{
    const request=page.waitForRequest(r=>r.method()!=='GET'&&r.url().endsWith(suffix));await confirm(page).getByRole('button',{name:action==='create'?'确认创建':action==='edit'?'确认保存':'确认开始',exact:true}).click();await request;
    await page.evaluate(()=>window.dispatchEvent(new Event('milestone-fixture-unmount')));await expect(page.locator('.milestones')).toHaveCount(0);await expect(page.getByRole('alertdialog')).toHaveCount(0);release();await settleLate(page,suffix);
    expect(count).toBe(1);expect(await page.evaluate(()=>(window as any).milestoneChanged)).toBe(0);expect(await page.evaluate(suffix=>(window as any).milestoneTrace.filter((t:Trace)=>t.path.endsWith(suffix)).at(-1).aborted,suffix)).toBe(true);
  }finally{release();}
});
test('switching project discards an old GET response without leaking its private rows',async({page})=>{
  await ignoreFetchAbort(page);await fixture(page,[row({title:'新项目阶段'})]);let release=()=>{};const held=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/workspaces/fixture/production/projects/project-1/milestones',async route=>{await held;return route.fulfill({json:{items:[row({title:'旧项目私有阶段'})],total:1}});});
  try{
    const request=page.waitForRequest(r=>r.url().includes('/workspaces/fixture/')&&r.url().endsWith('/milestones'));await open(page);await request;await page.evaluate(()=>window.dispatchEvent(new Event('milestone-fixture-switch')));await expect(page.getByRole('heading',{name:'新项目阶段',exact:true})).toBeVisible();release();await settleLate(page,'/workspaces/fixture/production/projects/project-1/milestones');await expect(page.getByRole('heading',{name:'旧项目私有阶段',exact:true})).toHaveCount(0);expect(await page.evaluate(()=>(window as any).milestoneChanged)).toBe(0);
  }finally{release();}
});
test('double-dispatched confirmation produces one write and one parent notification',async({page})=>{
  const f=await fixture(page,[row()]);f.delay(300);await open(page);await page.getByRole('button',{name:'开始准备拍摄',exact:true}).click();await confirm(page).getByRole('button',{name:'确认开始',exact:true}).evaluate((button:HTMLButtonElement)=>{button.click();button.click();});await expect(confirm(page)).toHaveCount(0);expect(f.writes).toHaveLength(1);await expect.poll(()=>page.evaluate(()=>(window as any).milestoneChanged)).toBe(1);
});
for(const action of ['edit','start'])test(`a refreshed project version invalidates a previous ${action} review without sending a write`,async({page})=>{
  const f=await fixture(page,[row()]);await open(page);if(action==='edit'){await page.getByRole('button',{name:'编辑准备拍摄',exact:true}).click();await review(page);}else await page.getByRole('button',{name:'开始准备拍摄',exact:true}).click();await page.evaluate(()=>window.dispatchEvent(new Event('milestone-fixture-refresh')));await expect.poll(()=>f.gets).toBeGreaterThan(1);const button=confirm(page).getByRole('button',{name:action==='edit'?'确认保存':'确认开始',exact:true});await expect(button).toBeEnabled();await button.click();await expect(confirm(page).getByRole('alert')).toContainText('版本');await expect(button).toBeDisabled();expect(f.writes).toHaveLength(0);await confirm(page).getByRole('button',{name:'取消',exact:true}).click();if(action==='edit')await expect(editor(page).getByLabel('阶段名称',{exact:true})).toHaveValue('准备拍摄');
});
test('load errors are not empty states; retry works and historical cap includes cancelled rows',async({page})=>{
  const f=await fixture(page,Array.from({length:100},(_,i)=>row({id:`m-${i}`,title:`历史 ${i}`,status:'cancelled'})));f.loadFail(true);await open(page);await expect(page.getByRole('alert')).toBeVisible();await expect(page.getByText('暂无里程碑',{exact:true})).toHaveCount(0);f.loadFail(false);await page.getByRole('button',{name:'重试',exact:true}).click();await expect(page.locator('.milestone-row')).toHaveCount(100);await expect(page.getByRole('button',{name:'新建里程碑',exact:true})).toBeDisabled();expect(f.writes).toHaveLength(0);
});
test('acceptance create uses selected delivery IDs; completion does not invent task changes',async({page})=>{
  const f=await fixture(page);await open(page);await create(page);await editor(page).getByLabel('阶段类型',{exact:true}).selectOption('acceptance');await editor(page).getByRole('button',{name:'核对并保存',exact:true}).click();await expect(editor(page).getByRole('alert')).toContainText('至少关联');expect(f.writes).toHaveLength(0);await editor(page).getByLabel('详情页 已验收 1 / 1 套',{exact:true}).check();await review(page);await confirm(page).getByRole('button',{name:'确认创建',exact:true}).click();await expect(editor(page)).toHaveCount(0);expect(f.writes[0].body).toMatchObject({kind:'acceptance',task_ids:[],deliverable_ids:['delivery-2']});
  f.items([row({title:'足量验收',kind:'acceptance',status:'active',can_complete:true,deliverable_ids:['delivery-2'],task_ids:[]})]);await page.getByRole('button',{name:'刷新里程碑',exact:true}).click();await page.getByRole('button',{name:'完成足量验收',exact:true}).click();const note=page.getByRole('dialog',{name:'完成里程碑',exact:true});await note.getByLabel('核对说明',{exact:true}).fill('已核对实际验收数量和来源');await note.getByRole('button',{name:'核对并继续',exact:true}).click();await confirm(page).getByRole('button',{name:'确认完成',exact:true}).click();await expect(note).toHaveCount(0);expect(f.writes).toHaveLength(2);expect(f.writes[1].body).toEqual({project_version:8,version:3,note:'已核对实际验收数量和来源'});expect(f.writes[1].path.endsWith('/milestones/milestone-1/complete')).toBe(true);
});
for(const [code,message] of [['milestone_dates_conflict','交期'],['milestone_limit','100'],['milestone_incomplete','验收'],['milestone_state_conflict','状态']])test(`409 ${code} explains its business cause, disables old retry, and preserves the completion note`,async({page})=>{
  const f=await fixture(page,[row({status:'active',can_complete:true})]);await open(page);await page.getByRole('button',{name:'完成准备拍摄',exact:true}).click();const note=page.getByRole('dialog',{name:'完成里程碑',exact:true});await note.getByLabel('核对说明',{exact:true}).fill('这份核对说明必须保留');await note.getByRole('button',{name:'核对并继续',exact:true}).click();f.conflict(true,code);await confirm(page).getByRole('button',{name:'确认完成',exact:true}).click();await expect(confirm(page).getByRole('alert')).toContainText(message);await expect(confirm(page).getByRole('alert')).not.toContainText('版本或状态已变化');await expect(confirm(page).getByRole('button',{name:'确认完成',exact:true})).toBeDisabled();await expect.poll(()=>page.evaluate(()=>(window as any).milestoneChanged)).toBe(1);await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await expect(note.getByLabel('核对说明',{exact:true})).toHaveValue('这份核对说明必须保留');expect(f.writes).toHaveLength(1);
});

test('create request UUID survives cancelled reviews, errors and 409 refresh; a new editor receives a different UUID',async({page})=>{
  const f=await fixture(page);f.fail(true);await open(page);await create(page);await review(page);await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await review(page);await confirm(page).getByRole('button',{name:'确认创建',exact:true}).click();await expect(confirm(page).getByRole('alert')).toBeVisible();const first=f.writes[0].body;expect(first.request_id).toEqual(expect.stringMatching(requestIdPattern));
  await confirm(page).getByRole('button',{name:'取消',exact:true}).click();f.fail(false);f.conflict(true);await review(page);await confirm(page).getByRole('button',{name:'确认创建',exact:true}).click();await expect(confirm(page).getByRole('button',{name:'确认创建',exact:true})).toBeDisabled();await expect.poll(()=>page.evaluate(()=>(window as any).milestoneChanged)).toBe(1);expect(f.writes[1].body).toEqual(first);
  await confirm(page).getByRole('button',{name:'取消',exact:true}).click();f.conflict(false);await review(page);await confirm(page).getByRole('button',{name:'确认创建',exact:true}).click();await expect(editor(page)).toHaveCount(0);expect(f.writes[2].body).toEqual({...first,project_version:8});
  f.fail(true);await create(page);await review(page);await confirm(page).getByRole('button',{name:'确认创建',exact:true}).click();await expect(confirm(page).getByRole('alert')).toBeVisible();expect(f.writes[3].body.request_id).toEqual(expect.stringMatching(requestIdPattern));expect(f.writes[3].body.request_id).not.toBe(first.request_id);
});
test('lost create response retries the original POST even after parent version changes',async({page})=>{
  await fixture(page);const writes:Record<string,unknown>[]=[];
  await page.route('**/milestones',async route=>{if(route.request().method()!=='POST')return route.fallback();writes.push(route.request().postDataJSON());if(writes.length===1)return route.abort('failed');return route.fulfill({json:row({title:'新阶段',version:1})});});
  await open(page);await create(page);await review(page);await confirm(page).getByRole('button',{name:'确认创建',exact:true}).click();await expect(confirm(page).getByRole('alert')).toBeVisible();await page.evaluate(()=>window.dispatchEvent(new Event('milestone-fixture-refresh')));await expect(confirm(page).getByRole('button',{name:'确认创建',exact:true})).toBeEnabled();await confirm(page).getByRole('button',{name:'确认创建',exact:true}).click();await expect(confirm(page)).toHaveCount(0);expect(writes).toHaveLength(2);expect(writes[0].request_id).toEqual(expect.stringMatching(requestIdPattern));expect(writes[1]).toEqual(writes[0]);expect(writes[1].project_version).toBe(7);await expect.poll(()=>page.evaluate(()=>(window as any).milestoneChanged)).toBe(1);
});
test('an uncommitted create review with an older project version reaches server validation instead of client rebasing',async({page})=>{
  const f=await fixture(page);f.conflict(true);await open(page);await create(page);await review(page);await page.evaluate(()=>window.dispatchEvent(new Event('milestone-fixture-refresh')));await expect.poll(()=>f.gets).toBeGreaterThan(1);await expect(confirm(page).getByRole('button',{name:'确认创建',exact:true})).toBeEnabled();await confirm(page).getByRole('button',{name:'确认创建',exact:true}).click();await expect(confirm(page).getByRole('alert')).toContainText('版本');expect(f.writes).toHaveLength(1);expect(f.writes[0].body.project_version).toBe(7);expect(f.writes[0].body.request_id).toEqual(expect.stringMatching(requestIdPattern));await expect(confirm(page).getByRole('button',{name:'确认创建',exact:true})).toBeDisabled();
});
test('reopened and cancelled milestones label retained completion records as history',async({page})=>{
  await fixture(page,[row({id:'planned-history',title:'重开的阶段',status:'planned',completion_note:'之前已核对',completed_at:'2026-11-01T12:00:00Z'}),row({id:'active-history',title:'再执行阶段',status:'active',completion_note:'旧阶段核对',completed_at:'2026-11-01T12:00:00Z'}),row({id:'cancelled-history',title:'取消的阶段',status:'cancelled',completion_note:'取消前的核对',completed_at:'2026-11-01T12:00:00Z'}),row({id:'complete-history',title:'当前完成阶段',status:'completed',completion_note:'本次核对',completed_at:'2026-11-01T12:00:00Z'})]);await open(page);
  for(const [title,note] of [['重开的阶段','之前已核对'],['再执行阶段','旧阶段核对'],['取消的阶段','取消前的核对']]){const item=page.locator('.milestone-row').filter({has:page.getByRole('heading',{name:title,exact:true})});await expect(item.getByText(`上次完成核对：${note}`,{exact:true})).toBeVisible();await expect(item.locator('.milestone-meta').filter({has:page.locator('time[datetime="2026-11-01T12:00:00Z"]')})).toContainText('上次完成于');}
  await expect(page.getByText('完成核对：本次核对',{exact:true})).toBeVisible();
  await mkdir('.runtime/project-milestones-ui',{recursive:true});
  for(const width of [1920,1440,1024,390]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/project-milestones-ui/history-${width}.png`,fullPage:true,animations:'disabled'});}
});
