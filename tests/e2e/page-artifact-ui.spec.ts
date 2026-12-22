// Production React with synthetic HTTP. Does not verify PostgreSQL/business acceptance.
import {test,expect,type Page} from '@playwright/test';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdir,readFile} from 'node:fs/promises';
let harness:{origin:string;close:()=>Promise<void>};
const id=(i:number)=>`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`;
const content={title:'清透保湿乳详情',blocks:[{id:id(1),type:'heading',text:'清透保湿',level:2},{id:id(2),type:'text',text:'<img src=x onerror=alert(1)>真实文字'},{id:id(3),type:'image',kind:'shared',media_id:id(20),alt:'产品实拍',caption:'冻结图片'},{id:id(4),type:'parameters',rows:[{key:'容量',value:'150',unit:'ml'}]}]};
const version={id:id(101),sequence:1,source_version:2,content,manifest:[],created_at:'2026-11-01T10:00:00Z'};
const workspace=()=>({project_id:'project-1',task_id:'task-1',cooperation_id:'cooperation-1',version:3,task_version:6,project_version:9,source_version:2,draft_source_version:2,draft:content,versions:[version],can_edit:true,can_snapshot:true,can_submit:true,locked:false});
const artifact={id:id(201),kind:'detail_page',title:content.title,version_id:version.id,version_sequence:1,source_version:2,content,manifest:[{kind:'shared',id:id(20),name:`${id(20)}.png`,mime_type:'image/png',size:68,sha256:'a'.repeat(64)}],content_sha256:'b'.repeat(64),created_at:'2026-11-01T10:00:00Z'};
test.beforeAll(async()=>{const load=new Function('url','return import(url)');harness=await (await load(pathToFileURL(path.resolve('apps/web/tests/page-artifact.test.mjs')).href)).startArtifactHarness();});
test.afterAll(async()=>{await harness?.close();});
const browserErrors=new WeakMap<Page,string[]>();
test.beforeEach(async({page})=>{const errors:string[]=[];browserErrors.set(page,errors);page.on('pageerror',error=>errors.push(error.message));});
test.afterEach(async({page})=>{expect(browserErrors.get(page)).toEqual([]);});
async function fixture(page:Page){
  let state=workspace(),status=200,gets=0;
  const writes:{path:string;body:unknown}[]=[];
  await page.route('**/api/v1/**',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.pathname.includes('/media/'))return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j6xkAAAAASUVORK5CYII=','base64')});
    if(request.method()==='GET'){gets++;return route.fulfill({json:state});}
    writes.push({path:url.pathname,body:request.postDataJSON()});
    if(status!==200)return route.fulfill({status,json:{error:{code:status===409?'page_version_conflict':'storage_unavailable'}}});
    state={...state,version:state.version+1,task_version:state.task_version+1,project_version:state.project_version+1,can_submit:false,can_edit:false,can_snapshot:false,locked:true};
    return route.fulfill({json:{id:'task-1',status:'submitted'}});
  });return {writes,get gets(){return gets;},set:(next:ReturnType<typeof workspace>)=>{state=next;},status:(next:number)=>{status=next;}};
}
const dialog=(p:Page)=>p.getByRole('alertdialog');
async function openSaved(page:Page,q=''){await page.goto(`${harness.origin}/?${q}`);await page.getByLabel('查看版本',{exact:true}).selectOption(version.id);}
test('saved version requires explicit one-set confirmation, cancel writes nothing, success refreshes without autoaccept',async({page})=>{
  const f=await fixture(page);await openSaved(page);await page.getByRole('button',{name:'正式提交详情页',exact:true}).click();await expect(dialog(page)).toContainText('1 套');await expect(dialog(page)).toContainText('版本 1');await expect(dialog(page)).toContainText('来源 v2');await expect(dialog(page)).toContainText('品牌');await dialog(page).getByRole('button',{name:'取消',exact:true}).click();expect(f.writes).toHaveLength(0);
  await page.getByRole('button',{name:'正式提交详情页',exact:true}).click();await dialog(page).getByRole('button',{name:'确认正式提交',exact:true}).click();await expect(dialog(page)).toHaveCount(0);await expect(page.getByRole('status').filter({hasText:'详情页已正式提交，待品牌审阅；已验收数量不变。'})).toContainText('待品牌审阅');expect(f.writes).toEqual([{path:`/api/v1/workspaces/fixture/production/projects/project-1/tasks/task-1/page/versions/${id(101)}/submit`,body:{version:3,task_version:6,project_version:9,source_version:2,request_id:expect.stringMatching(/^[0-9a-f-]{36}$/),note:''}}]);expect(f.gets).toBeGreaterThan(1);
});
test('dirty draft cannot be submitted by switching to a saved version',async({page})=>{
  const f=await fixture(page);await page.goto(harness.origin);await page.getByLabel('页面标题',{exact:true}).fill('未保存');await page.getByLabel('查看版本',{exact:true}).selectOption(version.id);await expect(page.getByRole('button',{name:'正式提交详情页',exact:true})).toBeDisabled();expect(f.writes).toHaveLength(0);
});
for(const role of ['member','viewer'])test(`${role} cannot formally submit even if stale server capability says true`,async({page})=>{await fixture(page);await openSaved(page,`role=${role}`);await expect(page.getByRole('button',{name:'正式提交详情页',exact:true})).toHaveCount(0);});
test('missing capability defaults false; stale source and lock cannot submit',async({page})=>{
  const f=await fixture(page);const missing={...workspace(),can_submit:false};Reflect.deleteProperty(missing,'can_submit');f.set(missing);await openSaved(page);await expect(page.getByRole('button',{name:'正式提交详情页',exact:true})).toBeDisabled();f.set({...workspace(),source_version:3});await page.getByRole('button',{name:'刷新详情页',exact:true}).click();await expect(page.getByRole('button',{name:'正式提交详情页',exact:true})).toBeDisabled();expect(f.writes).toHaveLength(0);
});
test('unknown result replays exact body and saved vid after cancel and newer GET',async({page})=>{
  const f=await fixture(page);await openSaved(page);f.status(503);await page.getByRole('button',{name:'正式提交详情页',exact:true}).click();await dialog(page).getByRole('button',{name:'确认正式提交',exact:true}).click();await expect(dialog(page).getByRole('alert')).toContainText('结果');await dialog(page).getByRole('button',{name:'取消',exact:true}).click();f.set({...workspace(),version:4,task_version:7,project_version:10,can_submit:false,can_edit:false,can_snapshot:false,locked:true});await page.getByRole('button',{name:'刷新详情页',exact:true}).click();f.status(200);await page.getByRole('button',{name:'重试原正式提交',exact:true}).click();await dialog(page).getByRole('button',{name:'确认正式提交',exact:true}).click();await expect(dialog(page)).toHaveCount(0);expect(f.writes).toHaveLength(2);expect(f.writes[1]).toEqual(f.writes[0]);
});
test('409 blocks old confirmation and refreshes without another write',async({page})=>{
  const f=await fixture(page);await openSaved(page);f.status(409);await page.getByRole('button',{name:'正式提交详情页',exact:true}).click();await dialog(page).getByRole('button',{name:'确认正式提交',exact:true}).click();await expect(dialog(page).getByRole('button',{name:'确认正式提交',exact:true})).toBeDisabled();await expect.poll(()=>f.gets).toBeGreaterThan(1);expect(f.writes).toHaveLength(1);
});
test('409 keeps the rejected formal confirmation visibly blocked when refresh locks the task',async({page})=>{
  const f=await fixture(page);await openSaved(page);f.status(409);await page.getByRole('button',{name:'正式提交详情页',exact:true}).click();f.set({...workspace(),version:4,task_version:7,project_version:10,can_submit:false,can_edit:false,can_snapshot:false,locked:true});await dialog(page).getByRole('button',{name:'确认正式提交',exact:true}).click();await expect.poll(()=>f.gets).toBeGreaterThan(1);await expect(dialog(page)).toBeVisible();await expect(dialog(page).getByRole('button',{name:'确认正式提交',exact:true})).toBeDisabled();await expect(dialog(page).getByRole('alert')).toContainText('停用');expect(f.writes).toHaveLength(1);
});
test('nonempty note is frozen into an unknown request and pending confirmation latches double clicks',async({page})=>{
  const f=await fixture(page);await openSaved(page);await page.getByLabel('正式提交备注',{exact:true}).fill('请核对新版参数');f.status(503);await page.getByRole('button',{name:'正式提交详情页',exact:true}).click();await dialog(page).getByRole('button',{name:'确认正式提交',exact:true}).evaluate((button:HTMLButtonElement)=>{button.click();button.click();});await expect(dialog(page).getByRole('alert')).toBeVisible();expect(f.writes).toHaveLength(1);expect(f.writes[0].body).toMatchObject({note:'请核对新版参数'});await dialog(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('正式提交备注',{exact:true})).toBeDisabled();f.status(200);await page.getByRole('button',{name:'重试原正式提交',exact:true}).click();await dialog(page).getByRole('button',{name:'确认正式提交',exact:true}).click();await expect(dialog(page)).toHaveCount(0);expect(f.writes[1]).toEqual(f.writes[0]);
});
for(const coordinate of ['version','task_version','project_version','source_version'] as const)test(`fresh ${coordinate} never silently rebases a formal confirmation`,async({page})=>{
  const f=await fixture(page);await openSaved(page);await page.getByRole('button',{name:'正式提交详情页',exact:true}).click();const newer=workspace();newer[coordinate]++;f.set(newer);await page.evaluate(()=>window.dispatchEvent(new Event('bcp:detail-page-refresh')));await expect.poll(()=>f.gets).toBe(2);if(coordinate==='source_version'){await expect(dialog(page)).toHaveCount(0);}else{await dialog(page).getByRole('button',{name:'确认正式提交',exact:true}).click();await expect(dialog(page).getByRole('button',{name:'确认正式提交',exact:true})).toBeDisabled();}expect(f.writes).toHaveLength(0);
});
type RequestTrace={path:string;read:boolean;aborted:boolean};
declare global {interface Window {artifactTrace:RequestTrace[];expired?:number;}}
async function ignoreAbort(page:Page){
  await page.addInitScript(()=>{
    const original=window.fetch.bind(window);window.artifactTrace=[];
    window.fetch=async(input,init)=>{
      const signal=init?.signal,trace={path:String(input),read:false,aborted:!!signal?.aborted};window.artifactTrace.push(trace);
      signal?.addEventListener('abort',()=>{trace.aborted=true;},{once:true});
      const response=await original(input,{...init,signal:undefined});
      const json=response.json.bind(response),blob=response.blob.bind(response);
      response.json=async()=>{const value:unknown=await json();trace.read=true;trace.aborted=!!signal?.aborted;return value;};
      response.blob=async()=>{const value=await blob();trace.read=true;trace.aborted=!!signal?.aborted;return value;};return response;
    };
  });
}
for(const status of [200,401])for(const action of ['account','base','unmount'])test(`late formal submit ${status} after ${action} cannot affect the new lifetime`,async({page})=>{
  await ignoreAbort(page);await fixture(page);let release=()=>{};const held=new Promise<void>(resolve=>{release=resolve;});await page.route('**/versions/*/submit',async route=>{await held;await route.fulfill({status,json:status===200?{status:'submitted'}:{error:{code:'unauthenticated'}}});});
  try{await openSaved(page);await page.getByRole('button',{name:'正式提交详情页',exact:true}).click();const sent=page.waitForRequest(r=>r.url().endsWith('/submit'));await dialog(page).getByRole('button',{name:'确认正式提交',exact:true}).click();await sent;await page.evaluate(action=>window.dispatchEvent(new Event(`fixture-${action}`)),action);await expect(dialog(page)).toHaveCount(0);release();await expect.poll(()=>page.evaluate(()=>window.artifactTrace.some(t=>t.path.endsWith('/submit')&&t.read&&t.aborted))).toBe(true);expect(await page.evaluate(()=>window.expired??0)).toBe(0);await expect(page.getByText('详情页已正式提交，待品牌审阅；已验收数量不变。',{exact:true})).toHaveCount(0);}finally{release();}
});
test('current formal-submit 401 expires private content and prevents any new submit',async({page})=>{
  await fixture(page);await page.route('**/versions/*/submit',r=>r.fulfill({status:401,json:{error:{code:'unauthenticated'}}}));await openSaved(page);await page.getByRole('button',{name:'正式提交详情页',exact:true}).click();await dialog(page).getByRole('button',{name:'确认正式提交',exact:true}).click();await expect(page.getByText('登录已失效，请重新登录。',{exact:true})).toBeVisible();await expect(dialog(page)).toHaveCount(0);await expect(page.getByLabel('查看版本',{exact:true})).toHaveCount(0);expect(await page.evaluate(()=>window.expired)).toBe(1);
});
async function openArtifact(page:Page){await page.route('**/artifact/images/**',r=>r.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j6xkAAAAASUVORK5CYII=','base64')}));await page.goto(`${harness.origin}/?artifact=${encodeURIComponent(JSON.stringify(artifact))}`);}
test('formal preview escapes text, uses only frozen submission image routes and checked real exports',async({page})=>{
  await openArtifact(page);await expect(page.getByText(content.blocks[1].text!,{exact:true})).toBeVisible();await expect(page.getByAltText('产品实拍')).toHaveAttribute('src',`/api/v1/workspaces/fixture/production/projects/project-1/tasks/task-1/submissions/submission-1/artifact/images/shared/${id(20)}`);
  for(const format of ['html','zip']){const payload=format==='html'?'<html>frozen exported page</html>':'ZIP bytes';await page.route(`**/artifact/export/${format}`,r=>r.fulfill({contentType:format==='html'?'text/html':'application/zip',body:payload}));const result=page.waitForEvent('download');await page.getByRole('button',{name:`下载 ${format.toUpperCase()}`,exact:true}).click();const download=await result;expect(download.suggestedFilename()).toBe(`detail-page-${id(201)}.${format}`);expect(await readFile((await download.path())!,'utf8')).toBe(payload);}
});
test('missing formal manifest image never falls back to a creator private media route',async({page})=>{
  const routes:string[]=[];page.on('request',r=>{if(r.url().includes('/api/v1/'))routes.push(r.url());});await page.goto(`${harness.origin}/?artifact=${encodeURIComponent(JSON.stringify({...artifact,manifest:[]}))}`);await expect(page.getByText('尚未选择图片',{exact:true})).toBeVisible();await expect(page.getByAltText('产品实拍')).toHaveCount(0);expect(routes).toEqual([]);
});
test('export HTTP failures are visible and never trigger download',async({page})=>{
  let downloads=0;page.on('download',()=>downloads++);await openArtifact(page);await page.route('**/artifact/export/zip',r=>r.fulfill({status:409,json:{error:{code:'page_reference_invalid'}}}));await page.getByRole('button',{name:'下载 ZIP',exact:true}).click();await expect(page.getByRole('alert')).toBeVisible();expect(downloads).toBe(0);
});
for(const status of [200,401])for(const action of ['account','base','unmount'])test(`late formal export ${status} after ${action} never downloads or expires the new identity`,async({page})=>{
  await ignoreAbort(page);let downloads=0;page.on('download',()=>downloads++);let release=()=>{};const held=new Promise<void>(resolve=>{release=resolve;});await page.route('**/artifact/export/zip',async route=>{await held;await route.fulfill({status,contentType:status===200?'application/zip':'application/json',body:status===200?'frozen ZIP':'{"error":{"code":"unauthenticated"}}'});});
  try{await openArtifact(page);const sent=page.waitForRequest(r=>r.url().endsWith('/artifact/export/zip'));await page.getByRole('button',{name:'下载 ZIP',exact:true}).click();await sent;await page.evaluate(action=>window.dispatchEvent(new Event(`fixture-${action}`)),action);await expect.poll(()=>page.evaluate(()=>window.artifactTrace.some(t=>t.path.endsWith('/artifact/export/zip')&&t.aborted))).toBe(true);release();expect(downloads).toBe(0);expect(await page.evaluate(()=>window.expired??0)).toBe(0);}finally{release();}
});
test('active formal-export 401 hides content and download controls',async({page})=>{
  await openArtifact(page);await page.route('**/artifact/export/html',r=>r.fulfill({status:401,json:{error:{code:'unauthenticated'}}}));await page.getByRole('button',{name:'下载 HTML',exact:true}).click();await expect(page.getByRole('alert')).toContainText('登录已失效');await expect(page.getByRole('button',{name:'下载 ZIP',exact:true})).toHaveCount(0);expect(await page.evaluate(()=>window.expired)).toBe(1);
});
test('four widths have functional confirmation, images, exports and zero overflow',async({page})=>{
  await mkdir('.runtime/page-artifact-ui',{recursive:true});
  for(const width of [390,768,1024,1440]){await page.setViewportSize({width,height:960});const f=await fixture(page);await openSaved(page);await page.getByRole('button',{name:'正式提交详情页',exact:true}).click();await expect(dialog(page)).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);expect(await dialog(page).evaluate(e=>e.scrollWidth-e.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/page-artifact-ui/confirm-${width}.png`,fullPage:true,animations:'disabled'});await dialog(page).getByRole('button',{name:'确认正式提交',exact:true}).click();await expect(dialog(page)).toHaveCount(0);expect(f.writes).toHaveLength(1);await openArtifact(page);await expect(page.getByAltText('产品实拍')).toHaveJSProperty('naturalWidth',1);expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/page-artifact-ui/artifact-${width}.png`,fullPage:true,animations:'disabled'});for(const format of ['html','zip']){await page.route(`**/artifact/export/${format}`,r=>r.fulfill({contentType:format==='html'?'text/html':'application/zip',body:'frozen-response'}));const downloaded=page.waitForEvent('download');await page.getByRole('button',{name:`下载 ${format.toUpperCase()}`,exact:true}).click();expect((await downloaded).suggestedFilename()).toBe(`detail-page-${id(201)}.${format}`);}}
});
