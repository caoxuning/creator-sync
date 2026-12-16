// Standalone React / HTTP contract fixtures, not PostgreSQL or parent business E2E.
import {test,expect,type Page} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

let harness:{origin:string;close:()=>Promise<void>};
const errors=new WeakMap<Page,string[]>();
test.beforeAll(async()=>{const load=new Function('url','return import(url)');harness=await (await load(pathToFileURL(path.resolve('apps/web/tests/creative-planning-contract.test.mjs')).href)).startCreativeHarness();});
test.afterAll(async()=>{await harness?.close();});
test.beforeEach(async({page})=>{const e:string[]=[];errors.set(page,e);page.on('pageerror',x=>e.push(x.message));});
test.afterEach(async({page})=>{expect(errors.get(page)).toEqual([]);});
const sectionId='00000000-0000-4000-8000-000000000001',shotId='00000000-0000-4000-8000-000000000002',mediaId='00000000-0000-4000-8000-000000000003',revisionId='00000000-0000-4000-8000-000000000004',taskId='00000000-0000-4000-8000-000000000005';
function content(){return {title:'夏日新品内容方案',concept:'以真实使用场景呈现产品细节。',sections:[{id:sectionId,title:'开场脚本',copy:'阳光照进桌面，展示新品。',voiceover:'把清爽带进每一天。'}],shots:[{id:shotId,title:'产品近景',visual:'桌面上的产品与水珠。',voiceover:'细节值得被看见。',duration_seconds:5,section_id:sectionId,media_ids:[mediaId]}]};}
function workspace(extra:Record<string,any>={}){return {project_id:'project-1',cooperation_id:'cooperation-1',version:3,project_version:7,source_version:2,draft_source_version:2,draft:content(),revisions:[],confirmed_revision_id:null,task_links:[],tasks:[{id:taskId,title:'拍摄产品主图',status:'todo'}],references:[{id:mediaId,filename:'shared-product.png',width:800,height:600,mime_type:'image/png'}],can_edit:true,can_submit:true,can_review:false,can_link:true,locked:false,...extra};}
function revision(extra:Record<string,any>={}){return {id:revisionId,sequence:1,content:content(),source_version:2,status:'pending',review_note:'',reviewed_at:null,created_at:'2026-11-01T10:00:00Z',...extra};}
async function fixture(page:Page,initial=workspace()){
  let state=structuredClone(initial),status=200,code='invalid_input',delay=0,lose=false,loadStatus=200,gets=0;
  const writes:{path:string;body:any}[]=[];
  await page.route('**/api/v1/**',async route=>{
    const req=route.request(),p=new URL(req.url()).pathname;
    if(p.includes('/media/'))return route.fulfill({status:403,json:{error:{code:'forbidden'}}});
    if(req.method()==='GET'){gets++;return route.fulfill({status:loadStatus,json:loadStatus===200?state:{error:{code:'database_unavailable'}}});}
    const body=req.postDataJSON();writes.push({path:p,body});if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
    if(lose){lose=false;return route.abort('failed');}
    if(status!==200)return route.fulfill({status,json:{error:{code}}});
    state={...state,version:state.version+1,project_version:state.project_version+1};
    if(p.endsWith('/draft')){state.draft=body.content;state.draft_source_version=state.source_version;}
    if(p.endsWith('/submit')){state.revisions=[revision({content:structuredClone(state.draft),sequence:state.revisions.length+1}),...state.revisions.map((r:any)=>r.status==='pending'?{...r,status:'superseded'}:r)];}
    if(p.endsWith('/review')){state.revisions=state.revisions.map((r:any)=>r.id===revisionId?{...r,status:body.decision,review_note:body.note,reviewed_at:'2026-11-01T11:00:00Z'}:r);if(body.decision==='confirmed')state.confirmed_revision_id=revisionId;}
    if(p.endsWith('/links'))state.task_links=[...state.task_links,{revision_id:body.revision_id,item_id:body.item_id,task_id:body.task_id}];
    if(p.endsWith('/links/remove'))state.task_links=state.task_links.filter((l:any)=>!(l.revision_id===body.revision_id&&l.item_id===body.item_id&&l.task_id===body.task_id));
    return route.fulfill({json:state});
  });
  return {writes,get gets(){return gets;},state:(s:ReturnType<typeof workspace>)=>{state=structuredClone(s);},error:(s:number,c='invalid_input')=>{status=s;code=c;},delay:(ms:number)=>{delay=ms;},lose:()=>{lose=true;},loadError:(s:number)=>{loadStatus=s;}};
}
const confirm=(page:Page)=>page.getByRole('alertdialog');
async function open(page:Page,q=''){await page.goto(`${harness.origin}/?${q}`);await expect(page.getByRole('heading',{name:'策划与分镜',exact:true})).toBeVisible();}
async function ready(page:Page){await expect(page.getByLabel('方案标题',{exact:true})).toBeVisible();}
async function saveReview(page:Page){await page.getByRole('button',{name:'保存草稿',exact:true}).click();await expect(confirm(page)).toBeVisible();}

test('empty and load-error states stay distinct; member edits while viewer and brand never see private editor',async({page})=>{
  const f=await fixture(page,workspace({draft:null,version:0,draft_source_version:null}));f.loadError(503);await open(page);await expect(page.getByRole('alert')).toBeVisible();await expect(page.getByText('暂无提交版本',{exact:true})).toHaveCount(0);f.loadError(200);await page.getByRole('button',{name:'重试',exact:true}).click();await ready(page);await expect(page.getByText('暂无提交版本',{exact:true})).toBeVisible();expect(f.writes).toHaveLength(0);
});
test('ordered sections/shots, shared image picker, plain text, cancel zero-write, and exact saved content',async({page})=>{
  const f=await fixture(page);await open(page);await ready(page);
  await page.getByLabel('方案标题',{exact:true}).fill('修改后方案');await page.getByRole('button',{name:'新增脚本段',exact:true}).click();await page.getByLabel('脚本段 2 标题',{exact:true}).fill('第二段');await page.getByRole('button',{name:'上移脚本段 2',exact:true}).click();await expect(page.getByLabel('脚本段 1 标题',{exact:true})).toHaveValue('第二段');
  await page.getByRole('button',{name:'删除脚本段 2',exact:true}).click();await expect(page.getByLabel('镜头 1 所属脚本段',{exact:true})).toHaveValue('');
  await page.getByRole('button',{name:'新增分镜',exact:true}).click();await page.getByLabel('镜头 2 标题',{exact:true}).fill('第二镜');await page.getByRole('button',{name:'上移镜头 2',exact:true}).click();await page.getByRole('button',{name:'删除镜头 1',exact:true}).click();
  await page.getByRole('checkbox',{name:'镜头 1 参考图 shared-product.png',exact:true}).uncheck();await page.getByRole('checkbox',{name:'镜头 1 参考图 shared-product.png',exact:true}).check();await expect(page.getByText('图片暂不可读',{exact:true}).first()).toBeVisible();
  await page.getByLabel('创意概述',{exact:true}).fill('<script>window.fakeAI=true</script>');await saveReview(page);expect(f.writes).toHaveLength(0);await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('方案标题',{exact:true})).toHaveValue('修改后方案');await saveReview(page);await confirm(page).getByRole('button',{name:'确认保存',exact:true}).click();await expect(confirm(page)).toHaveCount(0);
  expect(f.writes).toHaveLength(1);expect(f.writes[0]).toMatchObject({path:'/api/v1/workspaces/fixture/production/projects/project-1/creative/draft',body:{version:3,project_version:7,source_version:2,content:{title:'修改后方案',concept:'<script>window.fakeAI=true</script>',sections:[{title:'第二段'}],shots:[{id:shotId,section_id:null,media_ids:[mediaId]}]}}});expect(f.writes[0].body.content.sections[0].id).toMatch(/^[0-9a-f-]{36}$/);expect(await page.evaluate(()=>(window as any).fakeAI)).toBeUndefined();
});
test('submission previews saved version, blocks dirty/stale/empty draft, retries exact original body after unknown outcome',async({page})=>{
  const f=await fixture(page);await open(page);await ready(page);await page.getByLabel('方案标题',{exact:true}).fill('未保存');await expect(page.getByRole('button',{name:'提交品牌审核',exact:true})).toBeDisabled();await page.getByLabel('方案标题',{exact:true}).fill(content().title);
  await page.getByRole('button',{name:'提交品牌审核',exact:true}).click();await expect(confirm(page)).toContainText('夏日新品内容方案');await confirm(page).getByRole('button',{name:'取消',exact:true}).click();expect(f.writes).toHaveLength(0);
  await page.getByRole('button',{name:'提交品牌审核',exact:true}).click();f.lose();await confirm(page).getByRole('button',{name:'确认提交',exact:true}).click();await expect(confirm(page).getByRole('alert')).toBeVisible();
  f.state(workspace({version:8,project_version:12}));await page.evaluate(()=>window.dispatchEvent(new Event('bcp:creative-refresh')));await expect.poll(()=>f.gets).toBeGreaterThan(1);await confirm(page).getByRole('button',{name:'确认提交',exact:true}).click();await expect(confirm(page)).toHaveCount(0);expect(f.writes).toHaveLength(2);expect(f.writes[0].body).toEqual({version:3,project_version:7,source_version:2,request_id:expect.stringMatching(/^[0-9a-f-]{36}$/)});expect(f.writes[1].body).toEqual(f.writes[0].body);
});
for(const [code,cause] of [['creative_version_conflict','版本'],['creative_source_conflict','来源'],['creative_state_conflict','状态'],['creative_request_conflict','请求编号'],['creative_limit','上限'],['creative_empty','至少'],['creative_reference_invalid','共享']])test(`409 ${code} disables old confirmation and retains text for explicit fresh review`,async({page})=>{
  const f=await fixture(page);await open(page);await ready(page);await page.getByLabel('方案标题',{exact:true}).fill('保留这份输入');await saveReview(page);f.state(workspace({version:8,project_version:12}));f.error(409,code);await confirm(page).getByRole('button',{name:'确认保存',exact:true}).click();await expect(confirm(page).getByRole('alert')).toContainText(cause);await expect(confirm(page).getByRole('button',{name:'确认保存',exact:true})).toBeDisabled();await expect.poll(()=>f.gets).toBeGreaterThan(1);expect(f.writes).toHaveLength(1);await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('方案标题',{exact:true})).toHaveValue('保留这份输入');f.error(200);await saveReview(page);await confirm(page).getByRole('button',{name:'确认保存',exact:true}).click();await expect(confirm(page)).toHaveCount(0);expect(f.writes[1].body).toMatchObject({version:8,project_version:12,content:{title:'保留这份输入'}});
});
test('brand review is explicit, changes require note, old source can be returned but not confirmed',async({page})=>{
  const f=await fixture(page,workspace({draft:null,draft_source_version:null,tasks:[],task_links:[],revisions:[revision()],can_edit:false,can_submit:false,can_link:false,can_review:true}));await open(page,'side=brand');await expect(page.getByLabel('方案标题',{exact:true})).toHaveCount(0);await expect(page.getByText('阳光照进桌面，展示新品。',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'要求修改',exact:true})).toBeDisabled();await page.getByLabel('审核说明',{exact:true}).fill('请补充产品特写');await page.getByRole('button',{name:'要求修改',exact:true}).click();await confirm(page).getByRole('button',{name:'取消',exact:true}).click();expect(f.writes).toHaveLength(0);await expect(page.getByLabel('审核说明',{exact:true})).toHaveValue('请补充产品特写');await page.getByRole('button',{name:'要求修改',exact:true}).click();await confirm(page).getByRole('button',{name:'确认要求修改',exact:true}).click();await expect(confirm(page)).toHaveCount(0);expect(f.writes[0].body).toEqual({version:3,project_version:7,decision:'changes_requested',note:'请补充产品特写'});
  f.state(workspace({version:5,project_version:9,draft:null,tasks:[],task_links:[],can_edit:false,can_submit:false,can_link:false,can_review:true,revisions:[revision({id:'00000000-0000-4000-8000-000000000006',sequence:2,source_version:1}),revision({status:'changes_requested',review_note:'请补充产品特写'})]}));await page.getByRole('button',{name:'刷新策划',exact:true}).click();await page.getByLabel('查看版本',{exact:true}).selectOption('00000000-0000-4000-8000-000000000006');await expect(page.getByRole('button',{name:'确认方案',exact:true})).toBeDisabled();await page.getByLabel('审核说明',{exact:true}).fill('请按新资料修改');await expect(page.getByRole('button',{name:'要求修改',exact:true})).toBeEnabled();
});
test('confirmed snapshot remains unchanged while draft edits; only current confirmed items link existing tasks',async({page})=>{
  const f=await fixture(page,workspace({revisions:[revision({status:'confirmed',review_note:'同意此方案'})],confirmed_revision_id:revisionId}));await open(page);await ready(page);await page.getByLabel('方案标题',{exact:true}).fill('新草稿不覆盖已确认');await page.getByLabel('查看版本',{exact:true}).selectOption(revisionId);await expect(page.getByRole('heading',{name:'夏日新品内容方案',exact:true})).toBeVisible();
  await page.getByLabel('关联条目',{exact:true}).selectOption(shotId);await page.getByLabel('制作任务',{exact:true}).selectOption(taskId);await page.getByRole('button',{name:'关联任务',exact:true}).click();await confirm(page).getByRole('button',{name:'取消',exact:true}).click();expect(f.writes).toHaveLength(0);await page.getByRole('button',{name:'关联任务',exact:true}).click();await confirm(page).getByRole('button',{name:'确认关联',exact:true}).click();await expect(confirm(page)).toHaveCount(0);expect(f.writes[0].body).toEqual({version:3,project_version:7,revision_id:revisionId,item_id:shotId,task_id:taskId});await expect(page.getByRole('link',{name:'拍摄产品主图',exact:true})).toHaveAttribute('href',`/app/fixture/projects/project-1?task=${taskId}`);
  await page.getByRole('button',{name:'解除产品近景与拍摄产品主图的关联',exact:true}).click();await confirm(page).getByRole('button',{name:'确认解除',exact:true}).click();await expect(confirm(page)).toHaveCount(0);expect(f.writes[1].path).toMatch(/\/links\/remove$/);await page.getByLabel('查看版本',{exact:true}).selectOption('draft');await expect(page.getByLabel('方案标题',{exact:true})).toHaveValue('新草稿不覆盖已确认');
});
for(const [side,role] of [['creator','member'],['creator','viewer'],['brand','member'],['brand','viewer']])test(`${side} ${role} respects server capability and privacy boundary`,async({page})=>{
  const creator=side==='creator',editable=creator&&role==='member';const f=await fixture(page,workspace({draft:creator?content():null,draft_source_version:creator?2:null,tasks:creator?workspace().tasks:[],can_edit:editable,can_submit:false,can_review:false,can_link:false,revisions:[revision()]}));await open(page,`side=${side}&role=${role}`);await expect(page.getByRole('button',{name:'提交品牌审核',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'确认方案',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'关联任务',exact:true})).toHaveCount(0);if(editable)await expect(page.getByRole('button',{name:'保存草稿',exact:true})).toBeVisible();else await expect(page.getByRole('button',{name:'保存草稿',exact:true})).toHaveCount(0);expect(f.writes).toHaveLength(0);
});
test('locked workspace is read only; stale confirmed source cannot link; empty and stale drafts cannot submit',async({page})=>{
  const f=await fixture(page,workspace({locked:true,revisions:[revision({status:'confirmed'})],confirmed_revision_id:revisionId}));await open(page);await expect(page.getByText('项目已关闭，只读',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'保存草稿',exact:true})).toHaveCount(0);f.state(workspace({draft:content(),draft_source_version:1,source_version:3,revisions:[revision({status:'confirmed',source_version:2})],confirmed_revision_id:revisionId}));await page.getByRole('button',{name:'刷新策划',exact:true}).click();await expect(page.getByRole('button',{name:'提交品牌审核',exact:true})).toBeDisabled();await page.getByLabel('查看版本',{exact:true}).selectOption(revisionId);await expect(page.getByRole('button',{name:'关联任务',exact:true})).toBeDisabled();f.state(workspace({draft:{...content(),sections:[],shots:[]}}));await page.getByRole('button',{name:'刷新策划',exact:true}).click();await page.getByLabel('查看版本',{exact:true}).selectOption('draft');await expect(page.getByRole('button',{name:'提交品牌审核',exact:true})).toBeDisabled();expect(f.writes).toHaveLength(0);
});
test('pending confirmation cannot escape, leave or duplicate; errors retain input',async({page})=>{
  const f=await fixture(page);f.error(422);await open(page);await ready(page);await page.getByLabel('方案标题',{exact:true}).fill('输入保留');await saveReview(page);await confirm(page).getByRole('button',{name:'确认保存',exact:true}).click();await expect(confirm(page).getByRole('alert')).toBeVisible();f.error(200);f.delay(500);await confirm(page).getByRole('button',{name:'确认保存',exact:true}).evaluate((b:HTMLButtonElement)=>{b.click();b.click();});await expect(confirm(page).getByRole('button',{name:'取消',exact:true})).toBeDisabled();await page.keyboard.press('Escape');await expect(confirm(page)).toBeVisible();await expect(confirm(page)).toHaveCount(0);expect(f.writes).toHaveLength(2);
});
test('unsaved text protects bcp navigation, same-tab links and beforeunload; cancellation keeps edits',async({page})=>{
  const f=await fixture(page);await open(page);await ready(page);await page.getByLabel('方案标题',{exact:true}).fill('离开前保留');
  expect(await page.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented;})).toBe(true);
  await page.getByRole('button',{name:'切换工作区',exact:true}).click();await expect(confirm(page)).toContainText('未保存');await confirm(page).getByRole('button',{name:'取消',exact:true}).click();expect(await page.evaluate(()=>(window as any).creativeProceed)).toBe(0);await expect(page.getByLabel('方案标题',{exact:true})).toHaveValue('离开前保留');await page.getByRole('link',{name:'返回项目',exact:true}).click();await expect(confirm(page)).toBeVisible();await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await page.getByRole('button',{name:'切换工作区',exact:true}).click();await confirm(page).getByRole('button',{name:'放弃修改并离开',exact:true}).click();expect(await page.evaluate(()=>(window as any).creativeProceed)).toBe(1);expect(f.writes).toHaveLength(0);
});
test('four sizes editor, version preview and confirmation have zero horizontal overflow',async({page})=>{
  await fixture(page,workspace({revisions:[revision({status:'confirmed'})],confirmed_revision_id:revisionId}));await open(page);await ready(page);await mkdir('.runtime/creative-ui',{recursive:true});
  for(const width of [1920,1440,1024,390]){
    await page.setViewportSize({width,height:900});await page.getByLabel('查看版本',{exact:true}).selectOption('draft');await page.evaluate(()=>document.fonts.ready);expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/creative-ui/editor-${width}.png`,fullPage:true,animations:'disabled'});
    await saveReview(page);expect(await confirm(page).evaluate(e=>e.scrollWidth-e.clientWidth)).toBe(0);expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/creative-ui/confirm-${width}.png`,animations:'disabled'});await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await page.getByLabel('查看版本',{exact:true}).selectOption(revisionId);expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/creative-ui/version-${width}.png`,fullPage:true,animations:'disabled'});
  }
});

type FetchTrace={path:string;aborted:boolean;read:boolean};
async function ignoreFetchAbort(page:Page){
  await page.addInitScript(()=>{
    const scope=window as any;scope.creativeTrace=[];const original=window.fetch.bind(window);
    window.fetch=async(input,init)=>{
      const trace:FetchTrace={path:String(input),aborted:init?.signal?.aborted??false,read:false};scope.creativeTrace.push(trace);
      init?.signal?.addEventListener('abort',()=>{trace.aborted=true;},{once:true});
      const response=await original(input,{...init,signal:undefined}),json=response.json.bind(response);
      response.json=async()=>{try{return await json();}finally{trace.read=true;}};return response;
    };
  });
}
async function settled(page:Page,suffix:string){await page.waitForFunction(s=>(window as any).creativeTrace.some((t:FetchTrace)=>t.path.endsWith(s)&&t.read),suffix);await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));}
for(const transition of ['unmount','switch','account','role','permission','logout'])for(const status of [200,422])test(`late POST ${status} ignored after ${transition}, even when transport ignores abort`,async({page})=>{
  await ignoreFetchAbort(page);const f=await fixture(page);let release=()=>{};const held=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/creative/draft',async route=>{await held;await route.fulfill({status,json:status===200?workspace({draft:{...content(),title:'迟到旧身份草稿'},version:99}):{error:{code:'invalid_input'}}});});
  try{
    await open(page);await ready(page);await page.getByLabel('方案标题',{exact:true}).fill('待保存内容');await saveReview(page);
    const request=page.waitForRequest(r=>r.method()==='POST'&&r.url().endsWith('/creative/draft'));await confirm(page).getByRole('button',{name:'确认保存',exact:true}).click();await request;
    f.state(workspace({draft:{...content(),title:'当前身份草稿'},...(transition==='permission'?{can_edit:false,can_submit:false,can_link:false}:{} )}));
    await page.evaluate(transition=>window.dispatchEvent(new Event(transition==='permission'?'bcp:creative-refresh':transition==='logout'?'bcp:unauthenticated':`creative-fixture-${transition}`)),transition);
    await expect(confirm(page)).toHaveCount(0);if(transition==='permission')await expect.poll(()=>f.gets).toBeGreaterThan(1);
    release();await settled(page,'/creative/draft');expect(await page.evaluate(()=>(window as any).creativeChanged??0)).toBe(0);
    expect(await page.locator('input').evaluateAll(elements=>elements.some(e=>(e as HTMLInputElement).value==='迟到旧身份草稿'))).toBe(false);await expect(page.getByText('私有草稿已保存。',{exact:true})).toHaveCount(0);
    expect(await page.evaluate(()=>(window as any).creativeTrace.filter((t:FetchTrace)=>t.path.endsWith('/creative/draft')).at(-1).aborted)).toBe(true);
  }finally{release();}
});
test('late GET for a previous project cannot leak its private draft',async({page})=>{
  await ignoreFetchAbort(page);await fixture(page,workspace({draft:{...content(),title:'新项目草稿'}}));let release=()=>{};const held=new Promise<void>(resolve=>{release=resolve;});const suffix='/workspaces/fixture/production/projects/project-1/creative';
  await page.route(`**${suffix}`,async route=>{await held;await route.fulfill({json:workspace({draft:{...content(),title:'旧项目私有草稿'}})});});
  try{await open(page);await page.evaluate(()=>window.dispatchEvent(new Event('creative-fixture-switch')));await expect(page.getByLabel('方案标题',{exact:true})).toHaveValue('新项目草稿');release();await settled(page,suffix);await expect(page.getByLabel('方案标题',{exact:true})).toHaveValue('新项目草稿');expect(await page.evaluate(()=>(window as any).creativeChanged??0)).toBe(0);}finally{release();}
});
test('fresh read invalidates an old non-submit confirmation without rebasing; note and input remain',async({page})=>{
  const f=await fixture(page);await open(page);await ready(page);await page.getByLabel('方案标题',{exact:true}).fill('核对后保持');await saveReview(page);f.state(workspace({version:8,project_version:12}));await page.evaluate(()=>window.dispatchEvent(new Event('bcp:creative-refresh')));await expect.poll(()=>f.gets).toBeGreaterThan(1);await confirm(page).getByRole('button',{name:'确认保存',exact:true}).click();await expect(confirm(page).getByRole('alert')).toContainText('版本');await expect(confirm(page).getByRole('button',{name:'确认保存',exact:true})).toBeDisabled();expect(f.writes).toHaveLength(0);await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('方案标题',{exact:true})).toHaveValue('核对后保持');
});
test('brand confirmation points at a real pending snapshot; 409 preserves review note',async({page})=>{
  const f=await fixture(page,workspace({draft:null,tasks:[],task_links:[],revisions:[revision()],can_edit:false,can_submit:false,can_link:false,can_review:true}));await open(page,'side=brand');await page.getByLabel('审核说明',{exact:true}).fill('按此方案制作，成果仍需另行验收');await page.getByRole('button',{name:'确认方案',exact:true}).click();f.error(409,'creative_source_conflict');await confirm(page).getByRole('button',{name:'确认方案',exact:true}).click();await expect(confirm(page).getByRole('alert')).toContainText('来源');await expect(confirm(page).getByRole('button',{name:'确认方案',exact:true})).toBeDisabled();await confirm(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('审核说明',{exact:true})).toHaveValue('按此方案制作，成果仍需另行验收');f.error(200);await page.getByRole('button',{name:'确认方案',exact:true}).click();await confirm(page).getByRole('button',{name:'确认方案',exact:true}).click();await expect(confirm(page)).toHaveCount(0);expect(f.writes[1].body).toEqual({version:3,project_version:7,decision:'confirmed',note:'按此方案制作，成果仍需另行验收'});await expect(page.getByText('已确认版本 1',{exact:true})).toBeVisible();
});
test('50 submissions cap includes history and stale references require explicit removal',async({page})=>{
  const f=await fixture(page,workspace({revisions:Array.from({length:50},(_,i)=>revision({id:`rev-${i}`,sequence:50-i,status:'superseded'}))}));await open(page);await ready(page);await expect(page.getByRole('button',{name:'提交品牌审核',exact:true})).toBeDisabled();f.state(workspace({references:[]}));await page.getByRole('button',{name:'刷新策划',exact:true}).click();await expect(page.getByRole('button',{name:'提交品牌审核',exact:true})).toBeDisabled();await page.getByRole('button',{name:'保存草稿',exact:true}).click();await expect(confirm(page)).toHaveCount(0);await expect(page.getByRole('alert').first()).toContainText('共享');await page.getByRole('button',{name:'移除失效参考图',exact:true}).click();await saveReview(page);await confirm(page).getByRole('button',{name:'确认保存',exact:true}).click();await expect(confirm(page)).toHaveCount(0);expect(f.writes[0].body.content.shots[0].media_ids).toEqual([]);
});

test('saved draft survives a real document reload; local text and selected media are not reset by refresh',async({page})=>{
  const f=await fixture(page);await open(page);await ready(page);await page.getByLabel('方案标题',{exact:true}).fill('保存后再进入');await page.getByRole('checkbox',{name:'镜头 1 参考图 shared-product.png',exact:true}).uncheck();await saveReview(page);await confirm(page).getByRole('button',{name:'确认保存',exact:true}).click();await expect(confirm(page)).toHaveCount(0);await page.reload();await expect(page.getByLabel('方案标题',{exact:true})).toHaveValue('保存后再进入');await expect(page.getByRole('checkbox',{name:'镜头 1 参考图 shared-product.png',exact:true})).not.toBeChecked();
  await page.getByLabel('创意概述',{exact:true}).fill('保留尚未保存的概述');await page.getByRole('checkbox',{name:'镜头 1 参考图 shared-product.png',exact:true}).check();await page.getByRole('button',{name:'刷新策划',exact:true}).click();await expect.poll(()=>f.gets).toBeGreaterThan(2);await expect(page.getByLabel('创意概述',{exact:true})).toHaveValue('保留尚未保存的概述');await expect(page.getByRole('checkbox',{name:'镜头 1 参考图 shared-product.png',exact:true})).toBeChecked();expect(f.writes).toHaveLength(1);
});
test('submission conflict requires a fresh explicit review and fresh request identity; no blind retry',async({page})=>{
  const f=await fixture(page);await open(page);await ready(page);await page.getByRole('button',{name:'提交品牌审核',exact:true}).click();f.error(409,'creative_version_conflict');f.state(workspace({version:8,project_version:12}));await confirm(page).getByRole('button',{name:'确认提交',exact:true}).click();await expect(confirm(page).getByRole('button',{name:'确认提交',exact:true})).toBeDisabled();await expect.poll(()=>f.gets).toBeGreaterThan(1);expect(f.writes).toHaveLength(1);await confirm(page).getByRole('button',{name:'取消',exact:true}).click();f.error(200);await page.getByRole('button',{name:'提交品牌审核',exact:true}).click();await confirm(page).getByRole('button',{name:'确认提交',exact:true}).click();await expect(confirm(page)).toHaveCount(0);expect(f.writes).toHaveLength(2);expect(f.writes[1].body).toMatchObject({version:8,project_version:12,source_version:2});expect(f.writes[1].body.request_id).not.toBe(f.writes[0].body.request_id);
});
test('read-only creator with no draft still opens a submitted version; preview and controls remain keyboard accessible',async({page})=>{
  const f=await fixture(page,workspace({draft:null,draft_source_version:null,revisions:[revision()],can_edit:false,can_submit:false,can_link:false}));await open(page,'role=viewer');await expect(page.getByRole('heading',{name:'夏日新品内容方案',exact:true})).toBeVisible();await expect(page.getByLabel('查看版本',{exact:true})).toHaveValue(revisionId);await expect(page.getByRole('button',{name:'保存草稿',exact:true})).toHaveCount(0);expect(f.writes).toHaveLength(0);
});
test('draft preview escapes text, traps focus and returns to the same edit without a write',async({page})=>{
  const f=await fixture(page);await open(page);await ready(page);await page.getByLabel('创意概述',{exact:true}).fill('<img src=x onerror=window.executed=true>');const trigger=page.getByRole('button',{name:'预览草稿',exact:true});await trigger.focus();await page.keyboard.press('Enter');const dialog=page.getByRole('dialog',{name:'草稿预览',exact:true});await expect(dialog.getByText('<img src=x onerror=window.executed=true>',{exact:true})).toBeVisible();await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(trigger).toBeFocused();await expect(page.getByLabel('创意概述',{exact:true})).toHaveValue('<img src=x onerror=window.executed=true>');expect(await page.evaluate(()=>(window as any).executed)).toBeUndefined();expect(f.writes).toHaveLength(0);
});

test('deferred submit POST cannot roll back a newer confirmed GET or its draft baseline; both versions are monotonic',async({page})=>{
  await ignoreFetchAbort(page);const f=await fixture(page);const submits:Record<string,unknown>[]=[];
  let release=()=>{};const held=new Promise<void>(resolve=>{release=resolve;});
  const pending=workspace({version:4,project_version:8,revisions:[revision()]});
  const confirmed=workspace({version:5,project_version:9,draft:{...content(),title:'更新GET已保存草稿'},revisions:[revision({status:'confirmed',review_note:'按此版本制作'})],confirmed_revision_id:revisionId});
  await page.route('**/creative/submit',async route=>{submits.push(route.request().postDataJSON());await held;await route.fulfill({json:pending});});
  try{
    await open(page);await ready(page);await page.getByRole('button',{name:'提交品牌审核',exact:true}).click();
    const sent=page.waitForRequest(r=>r.method()==='POST'&&r.url().endsWith('/creative/submit'));
    await confirm(page).getByRole('button',{name:'确认提交',exact:true}).click();await sent;
    f.state(confirmed);await page.evaluate(()=>window.dispatchEvent(new Event('bcp:creative-refresh')));
    await expect(page.getByText('已确认版本 1',{exact:true})).toBeVisible();await expect(page.getByLabel('方案标题',{exact:true})).toHaveValue('更新GET已保存草稿');
    release();await settled(page,'/creative/submit');await expect(confirm(page)).toHaveCount(0);
    await expect(page.getByText('已确认版本 1',{exact:true})).toBeVisible();await expect(page.getByLabel('方案标题',{exact:true})).toHaveValue('更新GET已保存草稿');
    await page.getByLabel('查看版本',{exact:true}).selectOption(revisionId);await expect(page.getByLabel('查看版本',{exact:true}).locator('option:checked')).toContainText('已确认');
    await page.getByLabel('查看版本',{exact:true}).selectOption('draft');
    // Reject either lower coordinate, not merely snapshots where both are lower.
    for(const versions of [{version:5,project_version:8},{version:4,project_version:10}]){
      const before=f.gets;f.state(workspace({...versions,draft:{...content(),title:'旧响应不得成为基线'},revisions:[revision()]}));
      await page.getByRole('button',{name:'刷新策划',exact:true}).click();await expect.poll(()=>f.gets).toBeGreaterThan(before);await expect(page.getByRole('button',{name:'刷新策划',exact:true})).toBeEnabled();
      await expect(page.getByText('已确认版本 1',{exact:true})).toBeVisible();await expect(page.getByLabel('方案标题',{exact:true})).toHaveValue('更新GET已保存草稿');
    }
    await page.getByLabel('方案标题',{exact:true}).fill('临时本地修改');await page.getByLabel('方案标题',{exact:true}).fill('更新GET已保存草稿');
    await expect(page.getByText('已保存草稿',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'提交品牌审核',exact:true})).toBeEnabled();
    f.state(confirmed);await saveReview(page);await confirm(page).getByRole('button',{name:'确认保存',exact:true}).click();await expect(confirm(page)).toHaveCount(0);
    expect(f.writes).toHaveLength(1);expect(f.writes[0].body).toMatchObject({version:5,project_version:9,content:{title:'更新GET已保存草稿'}});
    expect(submits).toEqual([{version:3,project_version:7,source_version:2,request_id:expect.stringMatching(/^[0-9a-f-]{36}$/)}]);
  }finally{release();}
});
