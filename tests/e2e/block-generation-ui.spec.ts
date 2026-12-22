// Real React and production domain; synthetic HTTP only, NOT PostgreSQL integration.
import {test,expect,type Page} from '@playwright/test';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdir} from 'node:fs/promises';

let harness:{origin:string;close:()=>Promise<void>};
const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const oldText='Original target text';
const newText='TEST ONLY generated replacement';
const content=()=>({title:'Generation contract fixture',blocks:[{id:id(11),type:'heading',text:'Unchanged heading',level:2},{id:id(12),type:'text',text:oldText},{id:id(13),type:'image',kind:'shared',media_id:id(20),alt:'Product fixture',caption:'Unchanged image'},{id:id(14),type:'parameters',rows:[{key:'Capacity',value:'150',unit:'ml'}]}]});
const workspace=()=>({project_id:'project-1',task_id:id(5),cooperation_id:'cooperation-1',version:3,task_version:6,project_version:9,source_version:2,draft_source_version:2,draft:content(),versions:[],can_edit:true,can_snapshot:true,locked:false});
test.beforeAll(async()=>{const load=new Function('url','return import(url)');harness=await (await load(pathToFileURL(path.resolve('apps/web/tests/detail-page-contract.test.mjs')).href)).startDetailHarness();});
test.afterAll(async()=>{await harness?.close();});
const errors=new WeakMap<Page,string[]>();
test.beforeEach(async({page})=>{const list:string[]=[];errors.set(page,list);page.on('pageerror',e=>list.push(e.message));});
test.afterEach(async({page})=>expect(errors.get(page)).toEqual([]));
async function fixture(page:Page){
  let state=workspace(),gets=0;
  const writes:{path:string;body:any}[]=[];
  await page.route('**/api/v1/**',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.pathname.includes('/media/'))return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64')});
    if(req.method()==='GET'){gets++;return route.fulfill({json:state});}
    const body=req.postDataJSON();writes.push({path:url.pathname,body});
    if(!url.pathname.endsWith('/page/draft'))return route.fulfill({status:422,json:{error:{code:'unexpected_fixture_write'}}});
    state={...state,version:state.version+1,task_version:state.task_version+1,project_version:state.project_version+1,draft:body.content};
    return route.fulfill({json:state});
  });
  return {writes,get gets(){return gets;},change:(key:string)=>{state={...state,[key]:(state as any)[key]+1};}};
}
async function open(page:Page,query='provider=test'){
  await page.goto(`${harness.origin}/?${query}`);
  await expect(page.getByLabel('页面标题',{exact:true})).toHaveValue(content().title);
}
const proposal=(page:Page)=>page.getByRole('dialog',{name:'采用区块修改建议',exact:true});
async function generate(page:Page){
  await expect(page.getByLabel('生成目标区块',{exact:true})).toBeVisible();
  await page.getByLabel('生成目标区块',{exact:true}).selectOption(id(12));
  await page.getByLabel('局部修改要求',{exact:true}).fill('TEST ONLY replace the target text');
  await page.getByRole('button',{name:'生成修改建议',exact:true}).click();
}
test('explicit test provider stages old/new blocks without writing',async({page})=>{
  const f=await fixture(page);await open(page);await generate(page);
  await expect(proposal(page)).toBeVisible();
  const blocks=await proposal(page).locator('pre').allTextContents();
  expect(blocks.map(x=>JSON.parse(x))).toEqual([content().blocks[1],{...content().blocks[1],text:newText}]);
  expect(await page.evaluate(()=>(window as any).generationFixture.requests[0].request)).toEqual({request_id:expect.stringMatching(/^[0-9a-f-]{36}$/),scope:`/workspaces/fixture/production/projects/project-1/tasks/${id(5)}/page:user-1:owner`,version:3,task_version:6,project_version:9,source_version:2,instruction:'TEST ONLY replace the target text',block:content().blocks[1]});
  await expect(page.getByLabel('区块 2 正文',{exact:true})).toHaveValue(oldText);
  expect(f.writes).toHaveLength(0);
});

for(const query of ['', 'provider=unknown'])test(`no injected provider means no AI entry (${query||'default'})`,async({page})=>{
  const f=await fixture(page);await open(page,query);
  await expect(page.getByRole('region',{name:'局部内容修改',exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'生成修改建议',exact:true})).toHaveCount(0);
  await page.getByLabel('区块 2 正文',{exact:true}).fill('Manual default path');
  await save(page);expect(f.writes[0].body.content.blocks[1].text).toBe('Manual default path');
});
async function save(page:Page){
  await page.getByRole('button',{name:'保存草稿',exact:true}).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.getByRole('alertdialog').getByRole('button',{name:'确认保存',exact:true}).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
}
for(const dismissal of ['button','Escape'])test(`proposal ${dismissal} cancellation preserves draft and sends no write`,async({page})=>{
  const f=await fixture(page);await open(page);await generate(page);await expect(proposal(page)).toBeVisible();
  if(dismissal==='Escape')await page.keyboard.press('Escape');else await proposal(page).getByRole('button',{name:'取消建议',exact:true}).click();
  await expect(proposal(page)).toHaveCount(0);await expect(page.getByText('已保存草稿',{exact:true})).toBeVisible();
  await expect(page.getByLabel('区块 2 正文',{exact:true})).toHaveValue(oldText);expect(f.writes).toHaveLength(0);
  await save(page);expect(f.writes[0].body.content).toEqual(content());
});
test('adoption changes exactly one local block; existing save requires a second confirmation',async({page})=>{
  const f=await fixture(page);await open(page);await generate(page);await expect(proposal(page)).toBeVisible();
  await proposal(page).getByRole('button',{name:'采用到本地草稿',exact:true}).click();
  await expect(proposal(page)).toHaveCount(0);await expect(page.getByLabel('区块 2 正文',{exact:true})).toHaveValue(newText);
  await expect(page.getByText('有未保存修改',{exact:true})).toBeVisible();expect(f.writes).toHaveLength(0);
  await page.getByRole('button',{name:'保存草稿',exact:true}).click();await expect(page.getByRole('alertdialog')).toBeVisible();expect(f.writes).toHaveLength(0);
  await page.keyboard.press('Escape');await expect(page.getByRole('alertdialog')).toHaveCount(0);expect(f.writes).toHaveLength(0);
  await save(page);expect(f.writes).toHaveLength(1);
  expect(f.writes[0]).toEqual({path:`/api/v1/workspaces/fixture/production/projects/project-1/tasks/${id(5)}/page/draft`,body:{version:3,task_version:6,project_version:9,source_version:2,content:{...content(),blocks:content().blocks.map((b,i)=>i===1?{...b,text:newText}:b)}}});
  await page.reload();await expect(page.getByLabel('区块 2 正文',{exact:true})).toHaveValue(newText);
});
test('provider failure leaves manual editing and confirmed save usable',async({page})=>{
  const f=await fixture(page);await open(page,'provider=failing');await generate(page);
  await expect(page.getByRole('alert')).toContainText('TEST ONLY provider failure');await expect(proposal(page)).toHaveCount(0);
  await expect(page.getByLabel('区块 2 正文',{exact:true})).toHaveValue(oldText);expect(f.writes).toHaveLength(0);
  await page.getByLabel('区块 2 正文',{exact:true}).fill('Manual after failure');await save(page);
  expect(f.writes[0].body.content.blocks[1].text).toBe('Manual after failure');
});
async function release(page:Page,index=0){
  await page.evaluate(i=>(window as any).generationFixture.pending[i](),index);
  await page.waitForFunction(i=>(window as any).generationFixture.requests[i].settled,index);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
}
test('cancel pending provider ignores its late result and manual save still works',async({page})=>{
  const f=await fixture(page);await open(page,'provider=deferred');await generate(page);
  await expect(page.getByRole('button',{name:'取消生成',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'取消生成',exact:true}).click();await release(page);
  await expect(proposal(page)).toHaveCount(0);await expect(page.getByLabel('区块 2 正文',{exact:true})).toHaveValue(oldText);
  expect(await page.evaluate(()=>(window as any).generationFixture.requests[0].aborted)).toBe(true);expect(f.writes).toHaveLength(0);
  await page.getByLabel('区块 2 正文',{exact:true}).fill('Manual after cancellation');await save(page);
  expect(f.writes[0].body.content.blocks[1].text).toBe('Manual after cancellation');
});

const transitions=['local','version','task_version','project_version','source_version','account','task','switch','role','logout','unmount'] as const;
for(const phase of ['staged','pending'])for(const transition of transitions)test(`${phase} proposal discarded after ${transition}; no late result writes`,async({page})=>{
  const f=await fixture(page);await open(page,`provider=${phase==='pending'?'deferred':'test'}`);await generate(page);
  if(phase==='staged')await expect(proposal(page)).toBeVisible();else await expect(page.getByRole('button',{name:'取消生成',exact:true})).toBeVisible();
  if(transition==='local'){
    // Simulate a queued editor event arriving while the proposal modal has focus.
    await page.getByLabel('区块 2 正文',{exact:true}).evaluate((element:HTMLTextAreaElement)=>{
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(element,'Concurrent local edit');
      element.dispatchEvent(new Event('input',{bubbles:true}));
    });
  }else if(['version','task_version','project_version','source_version'].includes(transition)){
    const before=f.gets;f.change(transition);await page.evaluate(()=>window.dispatchEvent(new Event('bcp:detail-page-refresh')));
    await expect.poll(()=>f.gets).toBeGreaterThan(before);
    await expect(page.getByRole('button',{name:'刷新详情页',exact:true})).toBeEnabled();
  }else await page.evaluate(t=>window.dispatchEvent(new Event(t==='logout'?'bcp:unauthenticated':`page-fixture-${t}`)),transition);
  await expect(proposal(page)).toHaveCount(0);
  if(phase==='pending'){
    await expect.poll(()=>page.evaluate(()=>(window as any).generationFixture.requests[0].aborted)).toBe(true);
    await release(page);
  }
  await expect(proposal(page)).toHaveCount(0);expect(f.writes).toHaveLength(0);
  if(transition==='local')await expect(page.getByLabel('区块 2 正文',{exact:true})).toHaveValue('Concurrent local edit');
  else if(!['role','logout','unmount'].includes(transition))await expect(page.getByLabel('区块 2 正文',{exact:true})).toHaveValue(oldText);
});
test('an older cancelled provider cannot replace a newer staged result',async({page})=>{
  const f=await fixture(page);await open(page,'provider=deferred');await generate(page);
  await page.getByRole('button',{name:'取消生成',exact:true}).click();await generate(page);
  await release(page,1);await expect(proposal(page)).toBeVisible();
  expect(JSON.parse((await proposal(page).locator('pre').allTextContents())[1]).text).toBe(`${newText} #2`);
  const before=await proposal(page).locator('pre').allTextContents();await release(page,0);
  expect(await proposal(page).locator('pre').allTextContents()).toEqual(before);expect(f.writes).toHaveLength(0);
});
for(const width of [390,1024])test(`real editor and old/new confirmation overflow zero at ${width}px`,async({page})=>{
  const f=await fixture(page);await page.setViewportSize({width,height:900});await open(page);
  await mkdir('.runtime/J-generation-ui',{recursive:true});
  await expect(page.locator('.detail-page img').first()).toHaveJSProperty('naturalWidth',1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
  await page.screenshot({path:`.runtime/J-generation-ui/editor-${width}.png`,fullPage:true,animations:'disabled'});
  await generate(page);await expect(proposal(page)).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
  expect(await proposal(page).evaluate(e=>e.scrollWidth-e.clientWidth)).toBe(0);
  const compared=await proposal(page).locator('pre').allTextContents();expect(compared.map(x=>JSON.parse(x).text)).toEqual([oldText,newText]);
  await page.screenshot({path:`.runtime/J-generation-ui/proposal-${width}.png`,animations:'disabled'});
  await page.keyboard.press('Escape');await expect(proposal(page)).toHaveCount(0);expect(f.writes).toHaveLength(0);
});
