import {test,expect,type Browser,type BrowserContext,type Page} from '@playwright/test';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {creativeFixture,creativeJson} from './helpers/creative';
import {headers} from './helpers/roles';

async function sourceFixture(browser:Browser,kind:'image'|'detail_page'='image'){
  const f=await creativeFixture(browser,kind);
  const project=await creativeJson(f.owner.context,f.pp);
  let task=await creativeJson(f.owner.context,`${f.pp}/tasks`,'POST',{project_version:project.version,title:'成果复用来源 · 独立构造',specification:'仅用于验收协议，不是真实商业许可',assignee_id:f.member.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
  if(kind==='image'){
    const uploaded=await f.member.context.request.post(`/api/v1${f.pp}/uploads`,{headers,multipart:{file:{name:'accepted-photo.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')}}});expect(uploaded.status()).toBe(201);
    task=await creativeJson(f.member.context,`${f.pp}/tasks/${task.id}/draft`,'POST',{version:task.version,note:'成果图片 · 独立构造',declared_quantity:1,media_ids:[(await uploaded.json()).id]});
    task=await creativeJson(f.owner.context,`${f.pp}/tasks/${task.id}/submit`,'POST',{version:task.version});
  }else{
    const ep=`${f.pp}/tasks/${task.id}/page`,state=await creativeJson(f.member.context,ep);
    await creativeJson(f.member.context,`${ep}/draft`,'POST',{version:state.version,task_version:state.task_version,project_version:state.project_version,source_version:state.source_version,content:{title:'已验收详情页 · 构造',blocks:[{id:crypto.randomUUID(),type:'heading',level:2,text:'商品展示'},{id:crypto.randomUUID(),type:'image',kind:'shared',media_id:f.image.id,alt:'真实关联图片',caption:'构造测试'},{id:crypto.randomUUID(),type:'text',text:'<script>window.libraryInjected=true</script>'}]}});
    const saved=await creativeJson(f.member.context,ep),version=await creativeJson(f.member.context,`${ep}/versions`,'POST',{version:saved.version,task_version:saved.task_version,project_version:saved.project_version,source_version:saved.source_version,request_id:crypto.randomUUID()});
    const latest=await creativeJson(f.owner.context,ep);
    task=await creativeJson(f.owner.context,`${ep}/versions/${version.versions[0].id}/submit`,'POST',{version:latest.version,task_version:latest.task_version,project_version:latest.project_version,source_version:latest.source_version,request_id:crypto.randomUUID()});
  }
  const sid=task.submissions[0].id,formal=`${f.bp}/tasks/${task.brand_task_id}/submissions/${sid}`;
  async function accept(){const tasks=await creativeJson(f.brand.owner.context,`${f.bp}/tasks`),mirror=tasks.items.find((row:{id:string})=>row.id===task.brand_task_id);await creativeJson(f.brand.owner.context,`${formal}/review`,'POST',{version:mirror.version,decision:'accepted',comment:'构造来源验收，不是商业授权证明'});}
  async function target(){const plans=`${f.brand.wp}/content-plans`,plan=await creativeJson(f.brand.owner.context,plans,'POST',{brand_id:f.brand.brand.id,name:'后续用途 · 独立构造',start_date:'2028-01-01',end_date:'2028-01-31'});const item=await creativeJson(f.brand.owner.context,`${plans}/${plan.id}/items`,'POST',{title:'官网补充展示 · 独立构造',product_id:f.brand.product.id,channel:'website',content_type:kind,quantity:1,due_date:'2028-01-21'});return {plan,item};}
  const policy=(title='官网成果 · 独立构造')=>({request_id:crypto.randomUUID(),submission_id:sid,title,category:kind==='image'?'photography':'detail_page',tags:['独立构造'],usage_scope:'仅限本商品官网展示，需逐次申请',allowed_channels:['website'],rights_confirmed:true});
  return {...f,task,sid,formal,accept,target,policy,lb:`${f.brand.wp}/library`,lc:`${f.wp}/library`};
}

async function zipCheck(context:BrowserContext,path:string,kind:'image'|'detail_page'){
  const response=await context.request.get(`/api/v1${path}`);expect(response.status()).toBe(200);expect(response.headers()['content-disposition']).toContain('accepted-assets.zip');
  await mkdir('.runtime/library-exports',{recursive:true});const file=resolve('.runtime/library-exports',`${crypto.randomUUID()}.zip`);await writeFile(file,await response.body());
  const code="import json,pathlib,sys,zipfile\nwith zipfile.ZipFile(sys.argv[1]) as z:\n names=z.namelist(); assert len(names)==len(set(names))\n assert 'usage.json' in names and 'manifest.json' in names\n for name in names:\n  p=pathlib.PurePosixPath(name); assert not p.is_absolute() and '..' not in p.parts and '\\\\' not in name\n assert any(n.startswith('assets/') for n in names)\n if sys.argv[2]=='detail_page':\n  assert 'index.html' in names\n  assert b'<script>window.libraryInjected=true</script>' not in z.read('index.html')\n print('Verified actual accepted-library package')";
  expect(execFileSync(resolve(process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python'),['-c',code,file,kind],{encoding:'utf8'})).toContain('Verified actual');
}

async function pixels(page:Page,name:string){
  await mkdir('.runtime/roles',{recursive:true});
  for(const [width,height] of [[1920,1080],[1440,900],[1024,768],[390,844]]){
    await page.setViewportSize({width,height});await page.evaluate(async()=>{await document.fonts.ready;if(document.activeElement instanceof HTMLElement)document.activeElement.blur();window.scrollTo(0,0);});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    await page.screenshot({path:`.runtime/roles/library-${name}-${width}.png`,fullPage:true,animations:'disabled',style:'.skip-link:not(:focus){visibility:hidden}'});
    await page.screenshot({path:`.runtime/roles/library-${name}-viewport-${width}.png`,fullPage:false,animations:'disabled'});
  }
  await page.setViewportSize({width:1440,height:900});
}

test('accepted-only registration, independent party catalogs and purpose approval preserve source quantities',async({browser})=>{
  const f=await sourceFixture(browser);
  try{
    const body=f.policy();
    const before=await f.brand.owner.context.request.post(`/api/v1${f.lb}/assets`,{headers,data:body});expect(before.status()).toBe(404);
    await f.accept();const original=await creativeJson(f.owner.context,f.pp);
    const asset=await creativeJson(f.brand.owner.context,`${f.lb}/assets`,'POST',body);
    expect((await creativeJson(f.brand.owner.context,`${f.lb}/assets`,'POST',body)).id).toBe(asset.id);
    expect((await f.brand.owner.context.request.post(`/api/v1${f.lb}/assets`,{headers,data:{...body,request_id:crypto.randomUUID()}})).status()).toBe(409);
    expect((await creativeJson(f.owner.context,`${f.lc}/assets`)).total).toBe(0);
    const creatorAsset=await creativeJson(f.owner.context,`${f.lc}/assets`,'POST',f.policy('创作者本方目录 · 构造'));expect(creatorAsset.id).not.toBe(asset.id);
    expect((await f.owner.context.request.get(`/api/v1${f.lb}/assets/${asset.id}`)).status()).toBe(404);
    const {plan,item}=await f.target(),targets=await creativeJson(f.brand.owner.context,`${f.lb}/targets?kind=plan_item`),target=targets.items.find((row:{id:string})=>row.id===item.id);expect(target.href).toBe(`/app/${f.brand.ws.id}/plans?plan=${plan.id}&item=${item.id}`);
    const request={request_id:crypto.randomUUID(),asset_id:asset.id,asset_version:asset.version,target_kind:'plan_item',target_id:item.id,target_version:target.version,channel:'website',purpose:'官网补充展示，记录用途而非改变制作完成量'};
    const reuse=await creativeJson(f.brand.owner.context,`${f.lb}/reuses`,'POST',request);expect(reuse.status).toBe('pending');expect((await f.brand.owner.context.request.get(`/api/v1${f.lb}/reuses/${reuse.id}/download`)).status()).toBe(409);
    const approved=await creativeJson(f.brand.owner.context,`${f.lb}/reuses/${reuse.id}/decision`,'POST',{version:reuse.version,asset_version:asset.version,decision:'approved',reason:'本方核对登记范围',scope_confirmed:true});expect(approved.can_download).toBe(true);
    await zipCheck(f.brand.owner.context,`${f.lb}/reuses/${reuse.id}/download`,'image');
    const revised=await creativeJson(f.brand.owner.context,`${f.lb}/assets/${asset.id}`,'PATCH',{version:asset.version,title:'仅修正标题 · 构造'});expect((await f.brand.owner.context.request.get(`/api/v1${f.lb}/reuses/${reuse.id}/download`)).status()).toBe(200);
    await creativeJson(f.brand.owner.context,`${f.lb}/assets/${asset.id}`,'PATCH',{version:revised.version,usage_scope:'新范围，需要重新核对',rights_confirmed:true});expect((await f.brand.owner.context.request.get(`/api/v1${f.lb}/reuses/${reuse.id}/download`)).status()).toBe(409);
    const final=await creativeJson(f.owner.context,f.pp);expect(final.deliverables).toEqual(original.deliverables);expect(final.tasks).toHaveLength(original.tasks.length);
  }finally{await f.close();}
});

test('a real accepted detail page reuses the existing offline exporter without exposing a private draft',async({browser})=>{
  const f=await sourceFixture(browser,'detail_page');
  try{
    await f.accept();const asset=await creativeJson(f.brand.owner.context,`${f.lb}/assets`,'POST',f.policy());
    const {item}=await f.target(),targets=await creativeJson(f.brand.owner.context,`${f.lb}/targets?kind=plan_item`),target=targets.items.find((row:{id:string})=>row.id===item.id);
    const reuse=await creativeJson(f.brand.owner.context,`${f.lb}/reuses`,'POST',{request_id:crypto.randomUUID(),asset_id:asset.id,asset_version:asset.version,target_kind:'plan_item',target_id:item.id,target_version:target.version,channel:'website',purpose:'已验收页面用于同商品官网'});
    await creativeJson(f.brand.owner.context,`${f.lb}/reuses/${reuse.id}/decision`,'POST',{version:reuse.version,asset_version:asset.version,decision:'approved',reason:'核对范围',scope_confirmed:true});await zipCheck(f.brand.owner.context,`${f.lb}/reuses/${reuse.id}/download`,'detail_page');
    expect((await f.brand.owner.context.request.get(`/api/v1${f.pp}/tasks/${f.task.id}/page`)).status()).toBe(404);
  }finally{await f.close();}
});

test('actual registration and purpose approval UI checks cancellation, images, role boundaries and target links',async({browser})=>{
  test.setTimeout(150000);const f=await sourceFixture(browser),member=await f.brand.invite('member'),viewer=await f.brand.invite('viewer');
  try{
    await f.accept();const {plan,item}=await f.target(),page=await f.brand.owner.context.newPage();page.setDefaultTimeout(12000);
    await page.goto(`/app/${f.brand.ws.id}/library`);await page.getByRole('button',{name:'登记成果',exact:true}).click();
    const form=page.getByRole('region',{name:'登记成果',exact:true});await form.getByRole('combobox',{name:'正式验收来源',exact:true}).selectOption(f.sid);await form.getByLabel('成果名称',{exact:true}).fill('官网成片 · 本地验收');await form.getByLabel('使用范围',{exact:true}).fill('仅用于本商品网站展示，逐次审批');await form.getByLabel('网站',{exact:true}).check();await form.getByLabel('确认登记政策与使用权',{exact:true}).check();
    await form.getByRole('button',{name:'核对登记',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();expect((await creativeJson(f.brand.owner.context,`${f.lb}/assets`)).total).toBe(0);
    await form.getByRole('button',{name:'核对登记',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认提交',exact:true}).click();await expect(form).toHaveCount(0);
    const asset=(await creativeJson(f.brand.owner.context,`${f.lb}/assets`)).items[0];expect(asset.title).toBe('官网成片 · 本地验收');const image=page.getByRole('img',{name:asset.title,exact:true}).first();await expect(image).toBeVisible();await expect.poll(()=>image.evaluate((element:HTMLImageElement)=>element.complete&&element.naturalWidth>0&&element.naturalWidth<=320)).toBe(true);await pixels(page,'actual-asset');
    const mp=await member.context.newPage();await mp.goto(`/app/${f.brand.ws.id}/library?target_kind=plan_item&target_id=${item.id}`);await mp.getByRole('button',{name:`查看 ${asset.title}`,exact:true}).click();await expect(mp.getByRole('button',{name:'修订成果政策',exact:true})).toHaveCount(0);await mp.getByRole('button',{name:'申请复用',exact:true}).click();
    const requestForm=mp.getByRole('region',{name:'申请复用',exact:true});await requestForm.getByRole('combobox',{name:'目标类型',exact:true}).selectOption('plan_item');await requestForm.getByRole('combobox',{name:'复用目标',exact:true}).selectOption(item.id);await requestForm.getByLabel('复用用途',{exact:true}).fill('同商品网站补充展示');await requestForm.getByRole('button',{name:'核对申请',exact:true}).click();await mp.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();expect((await creativeJson(member.context,`${f.lb}/reuses`)).total).toBe(0);await requestForm.getByRole('button',{name:'核对申请',exact:true}).click();await mp.getByRole('alertdialog').getByRole('button',{name:'确认提交',exact:true}).click();await expect(requestForm).toHaveCount(0);await expect(mp.getByRole('button',{name:'批准复用',exact:true})).toHaveCount(0);await expect(mp.getByRole('button',{name:'下载用途包',exact:true})).toHaveCount(0);await pixels(mp,'actual-pending');
    const vp=await viewer.context.newPage();await vp.goto(`/app/${f.brand.ws.id}/library`);await vp.getByRole('button',{name:`查看 ${asset.title}`,exact:true}).click();await expect(vp.getByRole('button',{name:'申请复用',exact:true})).toHaveCount(0);
    await page.reload();await page.getByRole('tab',{name:'复用记录',exact:true}).click();await page.getByRole('button',{name:`查看用途 ${item.title}`,exact:true}).click();await page.getByRole('button',{name:'批准复用',exact:true}).click();const approval=page.getByRole('region',{name:'批准复用',exact:true});await approval.getByLabel('办理原因',{exact:true}).fill('已核对商品和网站用途');await approval.getByLabel('已核对目标及当前政策范围',{exact:true}).check();await approval.getByRole('button',{name:'核对办理',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认提交',exact:true}).click();await expect(approval).toHaveCount(0);await expect(page.getByRole('button',{name:'下载用途包',exact:true})).toBeVisible();await pixels(page,'actual-approved');
    await vp.reload();await vp.getByRole('tab',{name:'复用记录',exact:true}).click();await vp.getByRole('button',{name:`查看用途 ${item.title}`,exact:true}).click();const downloaded=vp.waitForEvent('download');await vp.getByRole('button',{name:'下载用途包',exact:true}).click();expect((await downloaded).suggestedFilename()).toBe('accepted-assets.zip');
    await vp.getByRole('region',{name:'复用完整详情',exact:true}).getByRole('link',{name:item.title,exact:true}).click();await expect(vp).toHaveURL(new RegExp(`/plans\\?plan=${plan.id}&item=${item.id}`));const row=vp.locator(`[data-plan-item-id="${item.id}"]`);await row.getByRole('link',{name:'成果复用',exact:true}).click();await expect(vp).toHaveURL(new RegExp(`/library\\?target_kind=plan_item&target_id=${item.id}`));
    await page.goto(`/app/${f.brand.ws.id}/projects/${f.coop.project_id}`);await page.getByRole('link',{name:'成果复用',exact:true}).click();await expect(page).toHaveURL(new RegExp(`/library\\?target_kind=project&target_id=${f.coop.project_id}`));
    const cp=await f.owner.context.newPage();await cp.goto(`/app/${f.cw.id}/projects/${f.coop.project_id}`);await cp.getByRole('link',{name:'成果复用',exact:true}).click();await expect(cp).toHaveURL(new RegExp(`/library\\?target_kind=project&target_id=${f.coop.project_id}`));
  }finally{await member.context.close();await viewer.context.close();await f.close();}
});

test('a committed registration with a lost response replays one exact request without a second asset',async({browser})=>{
  const f=await sourceFixture(browser);
  try{
    await f.accept();const page=await f.brand.owner.context.newPage();page.setDefaultTimeout(12000);
    await page.goto(`/app/${f.brand.ws.id}/library`);await page.getByRole('button',{name:'登记成果',exact:true}).click();const form=page.getByRole('region',{name:'登记成果',exact:true});
    await form.getByRole('combobox',{name:'正式验收来源',exact:true}).selectOption(f.sid);await form.getByLabel('成果名称',{exact:true}).fill('响应丢失登记 · 构造');await form.getByLabel('使用范围',{exact:true}).fill('仅限网站');await form.getByLabel('网站',{exact:true}).check();await form.getByLabel('确认登记政策与使用权',{exact:true}).check();
    const requests:string[]=[];
    await page.route(`**/api/v1${f.lb}/assets`,async route=>{if(route.request().method()!=='POST')return route.continue();requests.push(route.request().postData()!);if(requests.length===1){const actual=await route.fetch();expect(actual.status()).toBe(201);return route.fulfill({status:503,json:{error:{code:'database_unavailable'}}});}return route.continue();});
    await form.getByRole('button',{name:'核对登记',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认提交',exact:true}).click();await expect(page.getByRole('alertdialog').getByRole('alert')).toContainText('结果未知');expect((await creativeJson(f.brand.owner.context,`${f.lb}/assets`)).total).toBe(1);
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();await expect(form.getByLabel('成果名称',{exact:true})).toBeDisabled();await form.getByRole('button',{name:'重试原请求',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认提交',exact:true}).click();await expect(form).toHaveCount(0);
    expect(requests).toHaveLength(2);expect(requests[1]).toBe(requests[0]);expect((await creativeJson(f.brand.owner.context,`${f.lb}/assets`)).total).toBe(1);
  }finally{await f.close();}
});

test('a metadata-only UI revision preserves an approved purpose without resubmitting unchanged policy fields',async({browser})=>{
  const f=await sourceFixture(browser);
  try{
    await f.accept();const asset=await creativeJson(f.brand.owner.context,`${f.lb}/assets`,'POST',f.policy());
    const {item}=await f.target(),targets=await creativeJson(f.brand.owner.context,`${f.lb}/targets?kind=plan_item`),target=targets.items.find((row:{id:string})=>row.id===item.id);
    const reuse=await creativeJson(f.brand.owner.context,`${f.lb}/reuses`,'POST',{request_id:crypto.randomUUID(),asset_id:asset.id,asset_version:asset.version,target_kind:'plan_item',target_id:item.id,target_version:target.version,channel:'website',purpose:'修订标题前已批准用途'});
    await creativeJson(f.brand.owner.context,`${f.lb}/reuses/${reuse.id}/decision`,'POST',{version:reuse.version,asset_version:asset.version,decision:'approved',reason:'核对范围',scope_confirmed:true});
    const page=await f.brand.owner.context.newPage();page.setDefaultTimeout(12000);await page.goto(`/app/${f.brand.ws.id}/library`);await page.getByRole('button',{name:`查看 ${asset.title}`,exact:true}).click();await page.getByRole('button',{name:'修订成果政策',exact:true}).click();
    const editor=page.getByRole('region',{name:'修订成果政策',exact:true});await editor.getByLabel('成果名称',{exact:true}).fill('标题修正 · 不改使用政策');await expect(editor.getByLabel('确认登记政策与使用权',{exact:true})).not.toBeChecked();await editor.getByRole('button',{name:'核对办理',exact:true}).click();
    const committed=page.waitForResponse(r=>r.request().method()==='PATCH'&&r.url().endsWith(`/assets/${asset.id}`));await page.getByRole('alertdialog').getByRole('button',{name:'确认提交',exact:true}).click();const response=await committed;expect(response.status()).toBe(200);const payload=response.request().postDataJSON();expect(payload).not.toHaveProperty('usage_scope');expect(payload).not.toHaveProperty('allowed_channels');expect(payload).not.toHaveProperty('rights_confirmed');await expect(editor).toHaveCount(0);
    const revised=await creativeJson(f.brand.owner.context,`${f.lb}/assets/${asset.id}`);expect(revised.title).toBe('标题修正 · 不改使用政策');expect(revised.policy_hash).toBe(asset.policy_hash);expect((await f.brand.owner.context.request.get(`/api/v1${f.lb}/reuses/${reuse.id}/download`)).status()).toBe(200);
  }finally{await f.close();}
});
