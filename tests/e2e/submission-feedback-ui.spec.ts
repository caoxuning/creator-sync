// Real production React DOM + mocked HTTP. No actual PostgreSQL/business acceptance.
import {test,expect,type Page} from '@playwright/test';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFile} from 'node:fs/promises';
let harness:{origin:string;close:()=>Promise<void>};
const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const image=id(1),block=id(2),item=id(3);
const state=()=>({task_version:6,project_version:9,submission_id:'submission-1',submission_sequence:1,decision:'pending',can_write:true,side:'brand',images:[{id:image,name:'正式产品图.png',mime_type:'image/png',width:800,height:400}],blocks:[{id:block,type:'text',summary:'<img src=x onerror=alert(1)>冻结产品介绍'}],items:[] as any[]});
const row=(side='creator',status='open')=>({id:item,submission_id:'submission-1',target:{kind:'image',resource_id:image,x:.1,y:.2,width:.5,height:.5},comment:'调整产品标识',status,version:1,author_name:'审阅成员',author_side:side,created_at:'2026-11-01T10:00:00Z',updated_at:'2026-11-01T10:00:00Z',events:[],can_address:true,can_resolve:true,can_reopen:true});
const dialog=(p:Page)=>p.getByRole('alertdialog');
test.beforeAll(async()=>{const load=new Function('url','return import(url)');harness=await (await load(pathToFileURL(path.resolve('apps/web/tests/submission-feedback.test.mjs')).href)).startFeedbackHarness();});
test.afterAll(async()=>{await harness?.close();});
const errors=new WeakMap<Page,string[]>();
test.beforeEach(async({page})=>{const list:string[]=[];errors.set(page,list);page.on('pageerror',e=>list.push(e.message));});
test.afterEach(async({page})=>{expect(errors.get(page)).toEqual([]);});
async function fixture(page:Page){
  let data=state(),status=200,gets=0;const writes:{path:string;body:any}[]=[];
  await page.route('**/api/v1/**',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.pathname.includes('/feedback/images/'))return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j6xkAAAAASUVORK5CYII=','base64')});
    if(req.method()==='GET'){gets++;return route.fulfill({json:data});}
    const body=req.postDataJSON();writes.push({path:url.pathname,body});
    if(status!==200)return route.fulfill({status,json:{error:{code:status===409?'feedback_version_conflict':'storage_unavailable'}}});
    data={...data,task_version:data.task_version+1,project_version:data.project_version+1,items:url.pathname.endsWith('/status')?data.items.map(i=>({...i,status:body.status,version:i.version+1,events:[{id:id(4),actor_name:'本方成员',side:data.side,from_status:i.status,to_status:body.status,note:body.note,created_at:'2026-11-01T11:00:00Z'}]})):[...data.items,{...row(data.side),target:body.target,comment:body.comment}]};
    return route.fulfill({json:data});
  });return {writes,get gets(){return gets;},set:(next:ReturnType<typeof state>)=>{data=next;},status:(s:number)=>{status=s;}};
}
async function open(page:Page,q=''){await page.goto(`${harness.origin}/?${q}`);await page.getByRole('button',{name:'批注与处理',exact:true}).click();await expect(page.getByLabel('批注图片',{exact:true})).toBeVisible();}
async function imageDraft(page:Page){await page.getByLabel('批注图片',{exact:true}).selectOption(image);await expect(page.getByRole('button',{name:'整图',exact:true})).toBeEnabled();await page.getByRole('button',{name:'整图',exact:true}).click();await page.getByLabel('批注意见',{exact:true}).fill('请放大产品标识');}
test('lazy read; real loaded image; confirmed immutable normalized creation, cancel zero writes',async({page})=>{
  const f=await fixture(page);await page.goto(harness.origin);expect(f.gets).toBe(0);await page.getByRole('button',{name:'批注与处理',exact:true}).click();await imageDraft(page);
  await page.getByLabel('区域 X (%)',{exact:true}).fill('25');await page.getByLabel('区域宽度 (%)',{exact:true}).fill('50');await page.getByRole('button',{name:'添加批注',exact:true}).click();await expect(dialog(page)).toContainText('不改变验收数量');await dialog(page).getByRole('button',{name:'取消',exact:true}).click();expect(f.writes).toEqual([]);
  await page.getByRole('button',{name:'添加批注',exact:true}).click();await dialog(page).getByRole('button',{name:'确认添加批注',exact:true}).click();await expect(dialog(page)).toHaveCount(0);expect(f.writes).toEqual([{path:'/api/v1/workspaces/fixture/brand/projects/project-1/tasks/task-1/submissions/submission-1/feedback',body:{task_version:6,project_version:9,request_id:expect.stringMatching(/^[0-9a-f-]{36}$/),target:{kind:'image',resource_id:image,x:.25,y:0,width:.5,height:1},comment:'请放大产品标识'}}]);await expect(page.getByText('请放大产品标识',{exact:true})).toBeVisible();
});
test('frozen block selector renders HTML-looking text literally and creates exact block ID',async({page})=>{
  const f=await fixture(page);await open(page);await page.getByLabel('批注目标',{exact:true}).selectOption('block');await page.getByLabel('批注区块',{exact:true}).selectOption(block);await expect(page.getByText(state().blocks[0].summary,{exact:true})).toBeVisible();expect(await page.locator('img[onerror]').count()).toBe(0);await page.getByLabel('批注意见',{exact:true}).fill('核对文字');await page.getByRole('button',{name:'添加批注',exact:true}).click();await dialog(page).getByRole('button',{name:'确认添加批注',exact:true}).click();await expect(dialog(page)).toHaveCount(0);expect(f.writes[0].body.target).toEqual({kind:'block',block_id:block});
});
test('409 refresh preserves input and blocks the old confirmation',async({page})=>{
  const f=await fixture(page);await open(page);await imageDraft(page);f.status(409);await page.getByRole('button',{name:'添加批注',exact:true}).click();await dialog(page).getByRole('button',{name:'确认添加批注',exact:true}).click();await expect(dialog(page).getByRole('button',{name:'确认添加批注',exact:true})).toBeDisabled();await expect.poll(()=>f.gets).toBe(2);await dialog(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('批注意见',{exact:true})).toHaveValue('请放大产品标识');expect(f.writes).toHaveLength(1);
});
test('unknown creation survives cancel, collapse, refresh and read-only counters; replays exact key/body',async({page})=>{
  const f=await fixture(page);await open(page);await imageDraft(page);f.status(503);
  await page.getByRole('button',{name:'添加批注',exact:true}).click();await dialog(page).getByRole('button',{name:'确认添加批注',exact:true}).click();await expect(dialog(page).getByRole('alert')).toContainText('结果尚不明确');
  await dialog(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('批注意见',{exact:true})).toBeDisabled();await page.getByRole('button',{name:'批注与处理',exact:true}).click();
  f.set({...state(),task_version:7,project_version:10,can_write:false});await page.getByRole('button',{name:'批注与处理',exact:true}).click();await expect(page.getByText('此版本只读',{exact:true})).toBeVisible();f.status(200);
  await page.getByRole('button',{name:'重试原批注请求',exact:true}).click();await dialog(page).getByRole('button',{name:'确认添加批注',exact:true}).click();await expect(dialog(page)).toHaveCount(0);expect(f.writes).toHaveLength(2);expect(f.writes[1]).toEqual(f.writes[0]);
});
for(const side of ['brand','creator'])test(`${side} opposing member addresses only with note and explicit confirmation`,async({page})=>{
  const f=await fixture(page);f.set({...state(),side,items:[row(side==='brand'?'creator':'brand')]});await open(page,`side=${side}`);
  await expect(page.getByRole('button',{name:'解决批注',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'重新打开',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'标记已处理',exact:true}).click();await expect(page.getByRole('alert')).toContainText('必须填写');expect(f.writes).toHaveLength(0);
  await page.getByLabel('处理说明',{exact:true}).fill('已调整构图');await page.getByRole('button',{name:'标记已处理',exact:true}).click();await dialog(page).getByRole('button',{name:'取消',exact:true}).click();expect(f.writes).toHaveLength(0);
  await page.getByRole('button',{name:'标记已处理',exact:true}).click();await dialog(page).getByRole('button',{name:'确认标记已处理',exact:true}).click();await expect(dialog(page)).toHaveCount(0);expect(f.writes[0].body).toEqual({task_version:6,project_version:9,version:1,status:'addressed',note:'已调整构图'});await page.getByText('处理记录（1）',{exact:true}).click();await expect(page.getByText('已调整构图',{exact:true})).toBeVisible();
});
test('author resolves and reopens, history and unresolved filter remain independent of acceptance',async({page})=>{
  const f=await fixture(page);f.set({...state(),items:[row('brand','addressed')]});await open(page);await expect(page.getByRole('button',{name:'标记已处理',exact:true})).toHaveCount(0);
  for(const [action,status] of [['解决批注','resolved'],['重新打开','open']]){await page.getByRole('button',{name:action,exact:true}).click();await dialog(page).getByRole('button',{name:`确认${action}`,exact:true}).click();await expect(dialog(page)).toHaveCount(0);expect(f.writes.at(-1)?.body.status).toBe(status);if(status==='resolved'){await page.getByLabel('批注筛选',{exact:true}).selectOption('unresolved');await expect(page.getByText('暂无未解决批注',{exact:true})).toBeVisible();await page.getByLabel('批注筛选',{exact:true}).selectOption('all');}}
  expect(f.writes.every(w=>w.path.endsWith('/status'))).toBe(true);
});
for(const mode of ['viewer','unknown-role','locked','missing-capability','wrong-side','accepted'])test(`${mode} cannot write despite stale server capabilities`,async({page})=>{
  const f=await fixture(page);let d={...state(),items:[row()]};if(mode==='locked')d.can_write=false;if(mode==='wrong-side')d.side='creator';if(mode==='accepted')d.decision='accepted';if(mode==='missing-capability')Reflect.deleteProperty(d,'can_write');f.set(d);
  await open(page,mode==='viewer'?'role=viewer':mode==='unknown-role'?'role=unknown':'');await expect(page.getByRole('button',{name:'添加批注',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'标记已处理',exact:true})).toHaveCount(0);expect(f.writes).toHaveLength(0);
});
test('read-only frozen blocks remain selectable and image allows vertical touch scrolling',async({page})=>{
  const f=await fixture(page);f.set({...state(),can_write:false});await open(page);await page.getByLabel('批注目标',{exact:true}).selectOption('block');await page.getByLabel('批注区块',{exact:true}).selectOption(block);await expect(page.getByText(state().blocks[0].summary,{exact:true})).toBeVisible();await page.getByLabel('批注目标',{exact:true}).selectOption('image');await page.getByLabel('批注图片',{exact:true}).selectOption(image);await expect(page.getByAltText('正式产品图.png')).toHaveJSProperty('naturalWidth',1);await expect(page.getByTestId('feedback-image-frame')).toHaveCSS('touch-action','pan-y');
});
for(const counter of ['task_version','project_version'])test(`new ${counter} blocks stale confirmation without silently rebasing`,async({page})=>{
  const f=await fixture(page);await open(page);await imageDraft(page);await page.getByRole('button',{name:'添加批注',exact:true}).click();const next=state();next[counter as 'task_version'|'project_version']++;f.set(next);await page.evaluate(()=>window.dispatchEvent(new Event('bcp:submission-feedback-refresh')));await expect.poll(()=>f.gets).toBe(2);await expect(dialog(page).getByRole('button',{name:'确认添加批注',exact:true})).toBeDisabled();expect(f.writes).toHaveLength(0);
});
for(const counter of ['task_version','project_version'])test(`regressing ${counter} cannot lower latest counters or unlock stale data`,async({page})=>{
  const f=await fixture(page);await open(page);const stale=state();stale[counter as 'task_version'|'project_version']--;stale.can_write=false;f.set(stale);await page.getByRole('button',{name:'刷新批注',exact:true}).click();await expect(page.getByRole('alert')).toContainText('过期反馈');await expect(page.getByText('此版本只读',{exact:true})).toHaveCount(0);f.set(state());await page.getByRole('button',{name:'刷新批注',exact:true}).click();await imageDraft(page);await page.getByRole('button',{name:'添加批注',exact:true}).click();await dialog(page).getByRole('button',{name:'确认添加批注',exact:true}).click();await expect(dialog(page)).toHaveCount(0);expect(f.writes[0].body[counter]).toBe(counter==='task_version'?6:9);
});
test('pending write latch prevents duplicate and cancel while HTTP is held',async({page})=>{
  const f=await fixture(page);await open(page);await imageDraft(page);let release=()=>{};const held=new Promise<void>(r=>{release=r;});let writes=0;
  await page.route('**/feedback',async route=>{if(route.request().method()==='GET')return route.fallback();writes++;await held;await route.fulfill({json:{...state(),task_version:7,project_version:10}});});
  try{await page.getByRole('button',{name:'添加批注',exact:true}).click();const sent=page.waitForRequest(r=>r.method()==='POST');await dialog(page).getByRole('button',{name:'确认添加批注',exact:true}).dblclick();await sent;await expect(dialog(page).getByRole('button',{name:'取消',exact:true})).toBeDisabled();await expect(dialog(page).getByRole('button',{name:'处理中...',exact:true})).toBeDisabled();expect(writes).toBe(1);release();await expect(dialog(page)).toHaveCount(0);}finally{release();}expect(f.writes).toHaveLength(0);
});
for(const status of [404,409,503])test(`image ${status} never enables pointer, keyboard or whole-image creation`,async({page})=>{
  const f=await fixture(page);await page.route('**/feedback/images/*',r=>r.fulfill({status,json:{error:{code:'page_reference_invalid'}}}));await open(page);await page.getByLabel('批注图片',{exact:true}).selectOption(image);await expect(page.getByRole('alert')).toBeVisible();await page.getByLabel('批注意见',{exact:true}).fill('图片缺失');await expect(page.getByRole('button',{name:'整图',exact:true})).toBeDisabled();await expect(page.getByLabel('区域 X (%)',{exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'添加批注',exact:true})).toBeDisabled();expect(f.writes).toHaveLength(0);
});
test('undecodable protected bytes cannot create even though HTTP succeeded',async({page})=>{
  await fixture(page);await page.route('**/feedback/images/*',r=>r.fulfill({contentType:'image/png',body:'invalid PNG'}));await open(page);await page.getByLabel('批注图片',{exact:true}).selectOption(image);await expect(page.getByRole('alert')).toContainText('无法解码');await expect(page.getByRole('button',{name:'整图',exact:true})).toBeDisabled();
});
test('actual natural image rect excludes letterboxing; reverse drag and keyboard edit align overlay',async({page})=>{
  await fixture(page);await open(page);await imageDraft(page);const frame=await page.getByTestId('feedback-image-frame').boundingBox();if(!frame)throw Error('No image frame');const size=frame.height,left=frame.x+(frame.width-size)/2,top=frame.y;
  await page.mouse.move(left+size*.75,top+size*.75);await page.mouse.down();await page.mouse.move(left+size*.25,top+size*.25);await page.mouse.up();for(const [label,value] of [['区域 X (%)',25],['区域 Y (%)',25],['区域宽度 (%)',50],['区域高度 (%)',50]])expect(Number(await page.getByLabel(label,{exact:true}).inputValue())).toBeCloseTo(value,1);
  const selected=await page.getByTestId('feedback-selected-region').boundingBox();expect(selected?.x).toBeCloseTo(left+size*.25,0);expect(selected?.width).toBeCloseTo(size*.5,0);
  await page.getByLabel('区域宽度 (%)',{exact:true}).focus();await page.keyboard.press('ControlOrMeta+A');await page.keyboard.type('25');await page.keyboard.press('Tab');const resized=await page.getByTestId('feedback-selected-region').boundingBox();expect(resized?.width).toBeCloseTo(size*.25,0);
  const before=await page.getByLabel('区域 X (%)',{exact:true}).inputValue();await page.mouse.move(frame.x+1,top+10);await page.mouse.down();await page.mouse.move(left+size*.5,top+size*.5);await page.mouse.up();expect(await page.getByLabel('区域 X (%)',{exact:true}).inputValue()).toBe(before);
});
declare global {interface Window {expired?:number;feedbackTrace:{path:string;aborted:boolean}[];}}
async function ignoreAbort(page:Page){
  await page.addInitScript(()=>{const original=window.fetch.bind(window);window.feedbackTrace=[];window.fetch=async(input,init)=>{const response=await original(input,{...init,signal:undefined});window.feedbackTrace.push({path:String(input),aborted:!!init?.signal?.aborted});return response;};});
}
async function switchScope(page:Page,action:string){
  await page.evaluate(a=>window.dispatchEvent(new Event(`fixture-${a}`)),action);
  // root.render schedules a commit; a response is only late after the new lifetime exists.
  if(action==='unmount')await expect(page.getByRole('region',{name:'交付版本批注',exact:true})).toHaveCount(0);
  else await expect(page.getByRole('button',{name:'批注与处理',exact:true})).toHaveAttribute('aria-expanded','false');
}
for(const status of [200,401])for(const action of ['account','base','role','workspace','kind','logout','unmount'])test(`late read ${status} after ${action} cannot paint or broadcast session expiry`,async({page})=>{
  await ignoreAbort(page);await fixture(page);let release=()=>{};const held=new Promise<void>(r=>{release=r;});await page.route('**/feedback',async route=>{await held;await route.fulfill({status,json:status===200?{...state(),items:[row()]}:{error:{code:'unauthenticated'}}});});
  try{await page.goto(harness.origin);const sent=page.waitForRequest(r=>r.url().endsWith('/feedback'));await page.getByRole('button',{name:'批注与处理',exact:true}).click();await sent;await switchScope(page,action);release();await expect.poll(()=>page.evaluate(()=>window.feedbackTrace.some(t=>t.path.endsWith('/feedback')&&t.aborted))).toBe(true);await expect(page.getByText('调整产品标识',{exact:true})).toHaveCount(0);expect(await page.evaluate(()=>window.expired??0)).toBe(0);}finally{release();}
});
for(const status of [200,401])for(const action of ['account','base','role','workspace','kind','logout','unmount'])test(`late write ${status} after ${action} cannot confirm in new lifetime or broadcast expiry`,async({page})=>{
  await ignoreAbort(page);await fixture(page);await open(page);await imageDraft(page);let release=()=>{};const held=new Promise<void>(r=>{release=r;});await page.route('**/feedback',async route=>{if(route.request().method()==='GET')return route.fallback();await held;await route.fulfill({status,json:status===200?{...state(),task_version:7,project_version:10,items:[row()]}:{error:{code:'unauthenticated'}}});});
  try{await page.getByRole('button',{name:'添加批注',exact:true}).click();const sent=page.waitForRequest(r=>r.method()==='POST');await dialog(page).getByRole('button',{name:'确认添加批注',exact:true}).click();await sent;await switchScope(page,action);await expect(dialog(page)).toHaveCount(0);release();await expect.poll(()=>page.evaluate(()=>window.feedbackTrace.some(t=>t.path.endsWith('/feedback')&&t.aborted))).toBe(true);expect(await page.evaluate(()=>window.expired??0)).toBe(0);await expect(page.getByText('批注记录已更新，验收数量不变。',{exact:true})).toHaveCount(0);}finally{release();}
});
for(const operation of ['read','write','image'])test(`current ${operation} 401 clears private content and prevents writes`,async({page})=>{
  await fixture(page);if(operation!=='read')await open(page);if(operation==='write')await imageDraft(page);
  await page.route(operation==='image'?'**/feedback/images/*':'**/feedback',r=>r.fulfill({status:401,json:{error:{code:'unauthenticated'}}}));
  if(operation==='read'){await page.goto(harness.origin);await page.getByRole('button',{name:'批注与处理',exact:true}).click();}else if(operation==='image')await page.getByLabel('批注图片',{exact:true}).selectOption(image);else{await page.getByRole('button',{name:'添加批注',exact:true}).click();await dialog(page).getByRole('button',{name:'确认添加批注',exact:true}).click();}
  await expect(page.getByRole('alert')).toContainText('登录已失效');await expect(page.getByLabel('批注意见',{exact:true})).toHaveCount(0);await expect(dialog(page)).toHaveCount(0);expect(await page.evaluate(()=>window.expired)).toBe(1);
});
for(const status of [200,401])for(const action of ['account','base','role','workspace','kind','logout','unmount'])test(`late image ${status} after ${action} cannot load or expire a new scope`,async({page})=>{
  await ignoreAbort(page);await fixture(page);await open(page);let release=()=>{};const held=new Promise<void>(r=>{release=r;});await page.route('**/feedback/images/*',async route=>{await held;await route.fulfill({status,contentType:status===200?'image/png':'application/json',body:status===200?Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j6xkAAAAASUVORK5CYII=','base64'):'{"error":{"code":"unauthenticated"}}'});});
  try{const sent=page.waitForRequest(r=>r.url().includes('/feedback/images/'));await page.getByLabel('批注图片',{exact:true}).selectOption(image);await sent;await switchScope(page,action);release();await expect.poll(()=>page.evaluate(()=>window.feedbackTrace.some(t=>t.path.includes('/feedback/images/')&&t.aborted))).toBe(true);expect(await page.evaluate(()=>window.expired??0)).toBe(0);await expect(page.getByAltText('正式产品图.png')).toHaveCount(0);}finally{release();}
});
test('in-flight image stays unselectable until actual browser decode',async({page})=>{
  await fixture(page);await open(page);let release=()=>{};const held=new Promise<void>(r=>{release=r;});await page.route('**/feedback/images/*',async route=>{await held;await route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j6xkAAAAASUVORK5CYII=','base64')});});
  try{const sent=page.waitForRequest(r=>r.url().includes('/feedback/images/'));await page.getByLabel('批注图片',{exact:true}).selectOption(image);await sent;await page.getByLabel('批注意见',{exact:true}).fill('等待图片');await expect(page.getByRole('button',{name:'整图',exact:true})).toBeDisabled();await expect(page.getByLabel('区域 X (%)',{exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'添加批注',exact:true})).toBeDisabled();release();await expect(page.getByRole('button',{name:'整图',exact:true})).toBeEnabled();}finally{release();}
});
test('invalid percent region and removed frozen targets never produce a write',async({page})=>{
  const f=await fixture(page);await open(page);await imageDraft(page);await page.getByLabel('区域 X (%)',{exact:true}).fill('80');await page.getByLabel('区域宽度 (%)',{exact:true}).fill('50');await expect(page.getByRole('button',{name:'添加批注',exact:true})).toBeDisabled();f.set({...state(),task_version:7,images:[]});await page.getByRole('button',{name:'刷新批注',exact:true}).click();await expect(page.getByAltText('正式产品图.png')).toHaveCount(0);await expect(page.getByRole('button',{name:'添加批注',exact:true})).toBeDisabled();expect(f.writes).toHaveLength(0);
});
test('missing item capability and 50-event limit block state commands; 500-item limit blocks create',async({page})=>{
  const f=await fixture(page);const missing=row();Reflect.deleteProperty(missing,'can_address');f.set({...state(),items:[missing]});await open(page);await expect(page.getByRole('button',{name:'标记已处理',exact:true})).toHaveCount(0);
  const capped={...row(),version:2,events:Array.from({length:50},(_,n)=>({id:id(n+100),actor_name:'测试成员',side:'brand',from_status:'open',to_status:'addressed',note:'历史',created_at:'2026-11-01T10:00:00Z'}))};f.set({...state(),task_version:7,project_version:10,items:[capped]});await page.getByRole('button',{name:'刷新批注',exact:true}).click();await expect(page.getByText('处理记录（50）',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'标记已处理',exact:true})).toHaveCount(0);
  f.set({...state(),task_version:8,project_version:11,items:Array.from({length:500},(_,n)=>({...row(),id:n===0?item:id(n+1000),version:2,can_address:false}))});await page.getByRole('button',{name:'刷新批注',exact:true}).click();await expect(page.getByText('正式版本 1 · 500 条批注',{exact:true})).toBeVisible();await imageDraft(page);await expect(page.getByRole('button',{name:'添加批注',exact:true})).toBeDisabled();expect(f.writes).toHaveLength(0);
});
test('regressing item versions never replace the newer history even with higher task/project counters',async({page})=>{
  const f=await fixture(page);f.set({...state(),items:[{...row('brand','resolved'),version:3}]});await open(page);f.set({...state(),task_version:7,project_version:10,items:[row('brand','open')]});await page.getByRole('button',{name:'刷新批注',exact:true}).click();await expect(page.getByRole('alert')).toContainText('过期反馈');await expect(page.getByText('#1 · 已解决',{exact:true})).toBeVisible();expect(f.writes).toHaveLength(0);
});
test('dirty opinion intercepts workspace navigation, cancellation preserves it and sends zero writes',async({page})=>{
  const f=await fixture(page);await open(page);await imageDraft(page);await page.evaluate(()=>{window.dispatchEvent(new CustomEvent('bcp:before-navigation',{cancelable:true,detail:{href:'/another-page',proceed:()=>{document.title='navigated';}}}));});await expect(dialog(page)).toContainText('未提交意见');await dialog(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('批注意见',{exact:true})).toHaveValue('请放大产品标识');expect(await page.title()).not.toBe('navigated');expect(f.writes).toHaveLength(0);
});
test('image overlay numbers match the complete feedback list, not the per-image subset',async({page})=>{
  const f=await fixture(page);f.set({...state(),items:[{...row(),id:id(8),target:{kind:'block',block_id:block},comment:'第一条区块意见'},row()]});await open(page);await page.getByLabel('批注图片',{exact:true}).selectOption(image);await expect(page.getByAltText('正式产品图.png')).toHaveJSProperty('naturalWidth',1);await expect(page.getByLabel('批注区域 2',{exact:true})).toBeVisible();await expect(page.getByText('#2 · 待处理',{exact:true})).toBeVisible();
});
test('unknown status write blocks old confirmation, refreshes and asks to inspect history, not blindly retry',async({page})=>{
  const f=await fixture(page);f.set({...state(),items:[row()]});await open(page);await page.getByLabel('处理说明',{exact:true}).fill('已更新图稿');f.status(503);await page.getByRole('button',{name:'标记已处理',exact:true}).click();await dialog(page).getByRole('button',{name:'确认标记已处理',exact:true}).click();await expect(dialog(page).getByRole('button',{name:'确认标记已处理',exact:true})).toBeDisabled();await expect(dialog(page).getByRole('alert')).toContainText('核对处理记录');await expect.poll(()=>f.gets).toBe(2);await dialog(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('处理说明',{exact:true})).toHaveValue('已更新图稿');expect(f.writes).toHaveLength(1);
});
test('four responsive widths: decoded raster, region alignment, keyboard fields, confirmation and zero overflow',async({page},info)=>{
  await fixture(page);const bytes=await readFile('apps/web/public/design-lab/forest.jpg');await page.route('**/feedback/images/*',r=>r.fulfill({contentType:'image/jpeg',body:bytes}));
  for(const width of [390,768,1024,1440]){
    await page.setViewportSize({width,height:960});await open(page);await imageDraft(page);await page.getByLabel('区域 X (%)',{exact:true}).fill('10');await page.getByLabel('区域 Y (%)',{exact:true}).fill('20');await page.getByLabel('区域宽度 (%)',{exact:true}).fill('50');await page.getByLabel('区域高度 (%)',{exact:true}).fill('40');
    const dimensions=await page.getByAltText('正式产品图.png').evaluate((img:HTMLImageElement)=>({width:img.naturalWidth,height:img.naturalHeight}));expect(dimensions.width).toBeGreaterThan(100);expect(dimensions.height).toBeGreaterThan(100);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);const overlay=await page.getByTestId('feedback-selected-region').boundingBox();expect(overlay?.width).toBeGreaterThan(30);expect(overlay?.height).toBeGreaterThan(20);
    await page.screenshot({path:info.outputPath(`feedback-${width}.png`),fullPage:true,animations:'disabled'});await page.getByRole('button',{name:'添加批注',exact:true}).click();await expect(dialog(page)).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);expect(await dialog(page).evaluate(e=>e.scrollWidth-e.clientWidth)).toBe(0);await page.screenshot({path:info.outputPath(`confirmation-${width}.png`),fullPage:true,animations:'disabled'});await dialog(page).getByRole('button',{name:'取消',exact:true}).click();
  }
});
