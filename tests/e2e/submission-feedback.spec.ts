import {test,expect,type Browser,type Page} from '@playwright/test';
import {creativeFixture,creativeJson} from './helpers/creative';
import {headers} from './helpers/roles';
import {readFile,mkdir} from 'node:fs/promises';

async function imageFixture(browser:Browser){
  const f=await creativeFixture(browser),member=await f.brand.invite('member');
  const project=await creativeJson(f.owner.context,f.pp);
  let task=await creativeJson(f.owner.context,`${f.pp}/tasks`,'POST',{project_version:project.version,title:'图片区域反馈 · 独立构造',specification:'正式v1中的两张图',assignee_id:f.member.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
  const image=await f.member.context.request.post(`/api/v1${f.pp}/uploads`,{headers,multipart:{file:{name:'production.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')}}});expect(image.status()).toBe(201);
  const upload=await image.json();
  task=await creativeJson(f.member.context,`${f.pp}/tasks/${task.id}/draft`,'POST',{version:task.version,note:'第一正式版本，构造测试图片',declared_quantity:1,media_ids:[upload.id]});
  task=await creativeJson(f.owner.context,`${f.pp}/tasks/${task.id}/submit`,'POST',{version:task.version});
  const sid=task.submissions[0].id,bb=`${f.bp}/tasks/${task.brand_task_id}/submissions/${sid}`,cb=`${f.pp}/tasks/${task.id}/submissions/${sid}`;
  return {...f,brandMember:member,task,upload,bb,cb,
    brandUrl:`/app/${f.brand.ws.id}/projects/${f.coop.project_id}?task=${task.brand_task_id}`,
    creatorUrl:`/app/${f.cw.id}/projects/${f.coop.project_id}?task=${task.id}`,
    async close(){await member.context.close();await f.close();}};
}

async function capture(page:Page,name:string){
  await mkdir('.runtime/roles',{recursive:true});
  for(const [width,height] of [[1920,1080],[1440,900],[1024,768],[390,844]]){
    await page.setViewportSize({width,height});await page.evaluate(async()=>{await document.fonts.ready;if(document.activeElement instanceof HTMLElement)document.activeElement.blur();window.scrollTo(0,0);});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),`${name} at ${width}`).toBe(0);
    await page.screenshot({path:`.runtime/roles/${name}-${width}.png`,fullPage:true,animations:'disabled'});
  }
}

test('a formal image delivery exposes version-bound visual feedback to a brand member without acceptance authority',async({browser})=>{
  const f=await imageFixture(browser);
  try{
    const page=await f.brandMember.context.newPage();await page.goto(f.brandUrl);
    await expect(page.getByRole('button',{name:'批注与处理',exact:true})).toBeVisible({timeout:5000});
    await expect(page.getByRole('button',{name:'验收通过',exact:true})).toHaveCount(0);
  }finally{await f.close();}
});

test('same-version image feedback is handled by opposite parties and never migrates onto the next submission',async({browser})=>{
  test.setTimeout(120000);const f=await imageFixture(browser);
  try{
    let brandState=await creativeJson(f.brandMember.context,`${f.bb}/feedback`);
    expect(brandState.can_write).toBe(true);expect(brandState.side).toBe('brand');expect(brandState.images).toHaveLength(1);
    const target={kind:'image',resource_id:brandState.images[0].id,x:0.15,y:0.2,width:0.45,height:0.35},request_id=crypto.randomUUID();
    const payload={task_version:brandState.task_version,project_version:brandState.project_version,request_id,target,comment:'请调整框选区域亮度，保留商品真实外观。'};
    const created=await creativeJson(f.brandMember.context,`${f.bb}/feedback`,'POST',payload);
    expect(created.items).toHaveLength(1);const original=created.items[0];expect(original.target).toEqual(target);expect(original.status).toBe('open');
    const replay=await creativeJson(f.brandMember.context,`${f.bb}/feedback`,'POST',payload);expect(replay.items).toHaveLength(1);
    const bp=await f.brandMember.context.newPage();await bp.goto(f.brandUrl);await bp.getByRole('button',{name:'批注与处理',exact:true}).click();
    await expect(bp.getByText(original.comment,{exact:true})).toBeVisible();await capture(bp,'submission-feedback-brand-real');
    let state=await creativeJson(f.member.context,`${f.cb}/feedback`);expect(state.items[0].can_address).toBe(true);expect(state.items[0].can_resolve).toBe(false);
    state=await creativeJson(f.member.context,`${f.cb}/feedback/${original.id}/status`,'POST',{task_version:state.task_version,project_version:state.project_version,version:state.items[0].version,status:'addressed',note:'已在制作稿中核对并调整该区域。'});
    expect(state.items[0].status).toBe('addressed');expect(state.items[0].events).toHaveLength(1);
    brandState=await creativeJson(f.brandMember.context,`${f.bb}/feedback`);
    brandState=await creativeJson(f.brandMember.context,`${f.bb}/feedback/${original.id}/status`,'POST',{task_version:brandState.task_version,project_version:brandState.project_version,version:brandState.items[0].version,status:'resolved',note:'已核对反馈处理情况；尚未验收。'});
    expect(brandState.items[0].status).toBe('resolved');
    brandState=await creativeJson(f.brandMember.context,`${f.bb}/feedback/${original.id}/status`,'POST',{task_version:brandState.task_version,project_version:brandState.project_version,version:brandState.items[0].version,status:'open',note:'需要进一步核对局部细节。'});
    expect(brandState.items[0].events).toHaveLength(3);
    const cp=await f.member.context.newPage();await cp.goto(f.creatorUrl);await cp.getByRole('button',{name:'批注与处理',exact:true}).click();
    await expect(cp.getByText(original.comment,{exact:true})).toBeVisible();await capture(cp,'submission-feedback-creator-real');
    expect((await creativeJson(f.owner.context,f.pp)).deliverables[0].accepted_quantity).toBe(0);
    const resource=await f.member.context.request.get(`/api/v1${f.cb}/feedback/images/${target.resource_id}`);expect(resource.status()).toBe(200);expect(resource.headers()['content-type']).toContain('image/');
    const viewer=await creativeJson(f.viewer.context,`${f.cb}/feedback`);expect(viewer.can_write).toBe(false);
    expect((await f.viewer.context.request.post(`/api/v1${f.cb}/feedback`,{headers,data:{...payload,task_version:viewer.task_version,project_version:viewer.project_version,request_id:crypto.randomUUID()}})).status()).toBe(403);
    const tasks=await creativeJson(f.brand.owner.context,`${f.bp}/tasks`),mirror=tasks.items.find((item:{id:string})=>item.id===f.task.brand_task_id);
    await creativeJson(f.brand.owner.context,`${f.bb}/review`,'POST',{version:mirror.version,decision:'changes_requested',comment:'按本版本区域意见修改后重新提交。'});
    let task=(await creativeJson(f.owner.context,f.pp)).tasks.find((item:{id:string})=>item.id===f.task.id);
    task=await creativeJson(f.member.context,`${f.pp}/tasks/${task.id}/draft`,'POST',{version:task.version,note:'区域意见修订稿，另存正式v2',declared_quantity:1,media_ids:[f.upload.id]});
    task=await creativeJson(f.owner.context,`${f.pp}/tasks/${task.id}/submit`,'POST',{version:task.version});expect(task.submissions).toHaveLength(2);
    const second=task.submissions[1],nextBase=`${f.bp}/tasks/${task.brand_task_id}/submissions/${second.id}`;
    const old=await creativeJson(f.brandMember.context,`${f.bb}/feedback`),next=await creativeJson(f.brandMember.context,`${nextBase}/feedback`);
    expect(old.can_write).toBe(false);expect(old.items).toHaveLength(1);expect(old.items[0].id).toBe(original.id);expect(old.items[0].status).toBe('open');
    expect(next.items).toHaveLength(0);expect(next.submission_sequence).toBe(2);expect(next.can_write).toBe(true);
    expect((await f.brandMember.context.request.post(`/api/v1${nextBase}/feedback`,{headers,data:{...payload,task_version:next.task_version,project_version:next.project_version,request_id:crypto.randomUUID()}})).status()).toBe(404);
    expect((await creativeJson(f.owner.context,f.pp)).deliverables[0].accepted_quantity).toBe(0);
  }finally{await f.close();}
});

test('page feedback locates an immutable block and a published image without granting private page access',async({browser})=>{
  const f=await creativeFixture(browser,'detail_page');
  try{
    const project=await creativeJson(f.owner.context,f.pp);
    const task=await creativeJson(f.owner.context,`${f.pp}/tasks`,'POST',{project_version:project.version,title:'详情页区块批注 · 构造',specification:'标题和参考图片',assignee_id:f.member.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
    const ep=`${f.pp}/tasks/${task.id}/page`,before=await creativeJson(f.member.context,ep),blockId=crypto.randomUUID();
    const content={title:'露营灯详情 · 区块审阅',blocks:[{id:blockId,type:'heading',level:2,text:'请核对这一条标题'},{id:crypto.randomUUID(),type:'image',kind:'shared',media_id:f.image.id,alt:'仅本份正式交付图片',caption:''}]};
    await creativeJson(f.member.context,`${ep}/draft`,'POST',{version:before.version,task_version:before.task_version,project_version:before.project_version,source_version:before.source_version,content});
    const saved=await creativeJson(f.member.context,ep);
    const frozen=await creativeJson(f.member.context,`${ep}/versions`,'POST',{version:saved.version,task_version:saved.task_version,project_version:saved.project_version,source_version:saved.source_version,request_id:crypto.randomUUID()});
    const state=await creativeJson(f.owner.context,ep);
    const formal=await creativeJson(f.owner.context,`${ep}/versions/${frozen.versions[0].id}/submit`,'POST',{version:state.version,task_version:state.task_version,project_version:state.project_version,source_version:state.source_version,request_id:crypto.randomUUID()});
    const base=`${f.bp}/tasks/${formal.brand_task_id}/submissions/${formal.submissions[0].id}`,creatorBase=`${f.pp}/tasks/${task.id}/submissions/${formal.submissions[0].id}`;
    let workspace=await creativeJson(f.brand.owner.context,`${base}/feedback`);
    expect(workspace.blocks.map((block:{id:string})=>block.id)).toContain(blockId);expect(workspace.images).toHaveLength(1);
    workspace=await creativeJson(f.brand.owner.context,`${base}/feedback`,'POST',{task_version:workspace.task_version,project_version:workspace.project_version,request_id:crypto.randomUUID(),target:{kind:'block',block_id:blockId},comment:'标题应避免未确认的性能表述。'});
    workspace=await creativeJson(f.brand.owner.context,`${base}/feedback`,'POST',{task_version:workspace.task_version,project_version:workspace.project_version,request_id:crypto.randomUUID(),target:{kind:'image',resource_id:workspace.images[0].id,x:0,y:0,width:1,height:1},comment:'整图核对商品外观。'});
    expect(workspace.items).toHaveLength(2);
    const creator=await creativeJson(f.member.context,`${creatorBase}/feedback`);expect(creator.items.map((item:{id:string})=>item.id)).toEqual(workspace.items.map((item:{id:string})=>item.id));
    expect((await f.brand.owner.context.request.get(`/api/v1${ep}`)).status()).toBe(404);
    const page=await f.brand.owner.context.newPage();await page.goto(`/app/${f.brand.ws.id}/projects/${f.coop.project_id}?task=${formal.brand_task_id}`);
    await page.getByRole('button',{name:'批注与处理',exact:true}).click();await expect(page.getByText('标题应避免未确认的性能表述。',{exact:true})).toBeVisible();
    await expect(page.getByText('整图核对商品外观。',{exact:true})).toBeVisible();await capture(page,'submission-feedback-page-real');
    const invalid=await f.brand.owner.context.request.post(`/api/v1${base}/feedback`,{headers,data:{task_version:workspace.task_version,project_version:workspace.project_version,request_id:crypto.randomUUID(),target:{kind:'block',block_id:crypto.randomUUID()},comment:'不应挂到其他版本的块'}});expect(invalid.status()).toBe(404);
    expect((await creativeJson(f.owner.context,f.pp)).deliverables[0].accepted_quantity).toBe(0);
  }finally{await f.close();}
});

test('real image regions support pointer selection, keyboard percentages, explicit confirmation and opposite-party handling',async({browser})=>{
  test.setTimeout(120000);const f=await imageFixture(browser);
  try{
    const page=await f.brand.owner.context.newPage();await page.setViewportSize({width:1440,height:900});await page.goto(f.brandUrl);
    await page.getByRole('button',{name:'批注与处理',exact:true}).click();
    const panel=page.getByRole('region',{name:'交付版本批注',exact:true}),state=await creativeJson(f.brandMember.context,`${f.bb}/feedback`);
    await panel.getByLabel('批注图片',{exact:true}).selectOption(state.images[0].id);
    const frame=panel.getByTestId('feedback-image-frame'),img=frame.locator('img');
    await expect.poll(()=>img.evaluate(image=>(image as HTMLImageElement).complete&&(image as HTMLImageElement).naturalWidth>0)).toBe(true);
    await frame.scrollIntoViewIfNeeded();const bounds=await frame.boundingBox();expect(bounds).not.toBeNull();
    const natural=await img.evaluate(image=>({width:(image as HTMLImageElement).naturalWidth,height:(image as HTMLImageElement).naturalHeight}));
    const scale=Math.min(bounds!.width/natural.width,bounds!.height/natural.height),width=natural.width*scale,height=natural.height*scale,left=bounds!.x+(bounds!.width-width)/2,top=bounds!.y+(bounds!.height-height)/2;
    await page.mouse.move(left+width*0.2,top+height*0.15);await page.mouse.down();await page.mouse.move(left+width*0.55,top+height*0.55,{steps:8});await page.mouse.up();
    await expect(panel.getByTestId('feedback-selected-region')).toBeVisible();
    expect(Number(await panel.getByLabel('区域 X (%)',{exact:true}).inputValue())).toBeCloseTo(20,0);
    expect(Number(await panel.getByLabel('区域宽度 (%)',{exact:true}).inputValue())).toBeCloseTo(35,0);
    for(const [label,value] of [['区域 X (%)','20'],['区域 Y (%)','15'],['区域宽度 (%)','35'],['区域高度 (%)','40']])await panel.getByLabel(label,{exact:true}).fill(value);
    await panel.getByLabel('批注意见',{exact:true}).fill('请核对这个局部，保持其他区域不变。');
    await panel.getByRole('button',{name:'添加批注',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await creativeJson(f.brandMember.context,`${f.bb}/feedback`)).items).toHaveLength(0);
    await panel.getByRole('button',{name:'添加批注',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认添加批注',exact:true}).click();await expect(page.getByRole('alertdialog')).toHaveCount(0);
    const saved=await creativeJson(f.brandMember.context,`${f.bb}/feedback`);expect(saved.items[0].target).toMatchObject({x:0.2,y:0.15,width:0.35,height:0.4});
    await expect(panel.getByText('请核对这个局部，保持其他区域不变。',{exact:true})).toBeVisible();
    await capture(page,'submission-feedback-region-real');
    for(const viewport of [390,1440]){await page.setViewportSize({width:viewport,height:900});await page.evaluate(()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur();});await page.mouse.move(1,1);await panel.screenshot({path:`.runtime/roles/submission-feedback-region-detail-${viewport}.png`,animations:'disabled',style:'.skip-link:not(:focus) { visibility: hidden; }'});}
    const creator=await f.member.context.newPage();await creator.goto(f.creatorUrl);await creator.getByRole('button',{name:'批注与处理',exact:true}).click();
    const other=creator.getByRole('region',{name:'交付版本批注',exact:true});await other.getByLabel('处理说明',{exact:true}).fill('已按此局部意见修改，等待核对。');
    await other.getByRole('button',{name:'标记已处理',exact:true}).click();await creator.getByRole('alertdialog').getByRole('button',{name:'确认标记已处理',exact:true}).click();await expect(creator.getByRole('alertdialog')).toHaveCount(0);
    await page.reload();await page.getByRole('button',{name:'批注与处理',exact:true}).click();
    await page.getByRole('button',{name:'解决批注',exact:true}).click();
    const summaryReload=page.waitForResponse(response=>response.request().method()==='GET'&&response.url().includes(`/brand/projects/${f.coop.project_id}/tasks?`));
    await page.getByRole('alertdialog').getByRole('button',{name:'确认解决批注',exact:true}).click();await expect(page.getByRole('alertdialog')).toHaveCount(0);expect((await summaryReload).ok()).toBe(true);
    expect((await creativeJson(f.brandMember.context,`${f.bb}/feedback`)).items[0].status).toBe('resolved');expect((await creativeJson(f.owner.context,f.pp)).deliverables[0].accepted_quantity).toBe(0);
    await page.getByRole('button',{name:'退回修改',exact:true}).click();
    const review=page.getByRole('dialog',{name:'退回修改',exact:true});await review.getByLabel('审核意见',{exact:true}).fill('区域意见已处理，请提交正式修订版。');await review.getByRole('button',{name:'确认退回',exact:true}).click();await expect(review).toHaveCount(0);
    expect((await creativeJson(f.owner.context,f.pp)).tasks[0].status).toBe('changes_requested');
  }finally{await f.close();}
});

test('a failed background task refresh retains a second committed feedback request for exact unknown-result recovery',async({browser})=>{
  test.setTimeout(120000);const f=await imageFixture(browser);let releaseSummary:()=>void=()=>{},releaseReply:()=>void=()=>{};
  const summaryGate=new Promise<void>(resolve=>{releaseSummary=resolve;}),replyGate=new Promise<void>(resolve=>{releaseReply=resolve;});
  try{
    const page=await f.brand.owner.context.newPage();await page.goto(f.brandUrl);await page.getByRole('button',{name:'批注与处理',exact:true}).click();
    const panel=page.getByRole('region',{name:'交付版本批注',exact:true}),initial=await creativeJson(f.brand.owner.context,`${f.bb}/feedback`);
    await panel.getByLabel('批注图片',{exact:true}).selectOption(initial.images[0].id);await expect(panel.getByRole('button',{name:'整图',exact:true})).toBeEnabled();
    let summaryHeld=false;
    await page.route(`**/api/v1${f.bp}/tasks?**`,async route=>{if(!summaryHeld){summaryHeld=true;await summaryGate;await route.fulfill({status:503,json:{error:{code:'database_unavailable'}}});}else await route.continue();});
    await panel.getByLabel('批注意见',{exact:true}).fill('第一条已保存意见');await panel.getByRole('button',{name:'添加批注',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认添加批注',exact:true}).click();await expect(page.getByRole('alertdialog')).toHaveCount(0);await expect.poll(()=>summaryHeld).toBe(true);
    let committed=false;const bodies:unknown[]=[];
    await page.route(`**/api/v1${f.bb}/feedback`,async route=>{
      if(route.request().method()!=='POST')return route.continue();bodies.push(route.request().postDataJSON());
      if(bodies.length===1){const response=await route.fetch();expect(response.status()).toBe(200);committed=true;await replyGate;return route.fulfill({status:503,json:{error:{code:'database_unavailable'}}});}
      await route.continue();
    });
    await panel.getByLabel('批注意见',{exact:true}).fill('第二条已提交但确认回包未知的意见');await panel.getByRole('button',{name:'添加批注',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认添加批注',exact:true}).click();await expect.poll(()=>committed).toBe(true);
    releaseSummary();
    // The modal intentionally hides background roles; inspect the retained DOM instead.
    const retained=page.locator('section.submission-feedback');
    await expect(retained).toHaveCount(1);
    await expect(retained.getByLabel('批注意见',{exact:true})).toHaveValue('第二条已提交但确认回包未知的意见',{timeout:5000});
    releaseReply();await expect(page.getByRole('alertdialog').getByRole('alert')).toContainText('结果');
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();await panel.getByRole('button',{name:'重试原批注请求',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认添加批注',exact:true}).click();await expect(page.getByRole('alertdialog')).toHaveCount(0);
    expect(bodies).toHaveLength(2);expect(bodies[1]).toEqual(bodies[0]);expect((await creativeJson(f.brand.owner.context,`${f.bb}/feedback`)).items).toHaveLength(2);
    await expect(panel.getByText('第二条已提交但确认回包未知的意见',{exact:true})).toBeVisible();
  }finally{releaseSummary();releaseReply();await f.close();}
});
