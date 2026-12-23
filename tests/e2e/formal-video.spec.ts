import {test,expect,type BrowserContext} from '@playwright/test';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';
import {execFileSync} from 'node:child_process';
import {mkdir} from 'node:fs/promises';

// U04-05 (owner decision 2026-12-23): the independent S10 video fixture now also
// covers the creator handling/resolution and read-only lifecycle on real pages.
// It stays an INDEPENDENT short_video project — not the U04 detail_page chain.
type Fixture = Awaited<ReturnType<typeof platformFixture>>;
type Account = Awaited<ReturnType<Fixture['account']>>;
async function expectApiError(f:Fixture,context:BrowserContext,method:string,path:string,data:unknown,status:number,code?:string){
  const response=await context.request.fetch(f.apiBase+`/api/v1${path}`,{method,headers,data});
  expect(response.status(),`${method} ${path}`).toBe(status);
  if(code)expect((await response.json()).error.code).toBe(code);
}

test('formal video real upload playback timestamp and cancel',async({browser},testInfo)=>{
  test.setTimeout(300000);
  const f=await platformFixture(browser);
  try{
    const brand=await f.account('Video brand'),creator=await f.account('Video creator');
    const bw=await f.json(brand.context,'/workspaces','POST',{name:'Video brand',kind:'client'});
    const cw=await f.json(creator.context,'/workspaces','POST',{name:'Video creator',kind:'creator'});
    const b=`/workspaces/${bw.id}`,c=`/workspaces/${cw.id}`;
    const br=await f.json(brand.context,b+'/catalog/brands','POST',{name:'Video brand'});
    const partner=await f.json(brand.context,b+'/brand/partners','POST',{name:'Video creator',kind:'team'});
    let brief=await f.json(brand.context,b+'/brand/briefs','POST',{brand_id:br.id,title:'Video review',objective:'Manual',requirements:'Video proof',audience:'',channel:'website',content_type:'short_video',quantity:2,due_date:'2028-01-20',budget_minor:20000});
    brief=await f.json(brand.context,b+'/brand/briefs/'+brief.id,'PATCH',{version:brief.version,status:'ready'});
    let coop=await f.json(brand.context,b+'/cooperations','POST',{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[]});
    const cc=c+'/cooperations/'+coop.id,bc=b+'/cooperations/'+coop.id;
    coop=await f.json(creator.context,cc+'/respond','POST',{version:coop.version,decision:'accepted'});
    coop=await f.json(creator.context,cc+'/quotes','POST',{version:coop.version,quantity:2,amount_minor:15000,due_date:'2028-01-19',scope:'Two videos',revision_limit:3,notes:''});
    coop=await f.json(creator.context,cc+'/quotes/'+coop.quotes[0].id+'/submit','POST',{version:coop.version});
    const q=coop.quotes[0];coop=await f.json(brand.context,bc+'/quotes/'+q.id+'/confirm','POST',{version:coop.version,brief_version:brief.version,quote_version:q.version});
    const pp=c+'/production/projects/'+coop.project_id,bp=b+'/brand/projects/'+coop.project_id;
    const project=await f.json(creator.context,pp);
    let task=await f.json(creator.context,pp+'/tasks','POST',{project_version:project.version,title:'Video task',specification:'Video proof',assignee_id:creator.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
    const clip=execFileSync(process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python',['-c','import sys; sys.path[:0]=["apps/api/tests"]; from test_formal_videos import mp4; sys.stdout.buffer.write(mp4())'],{windowsHide:true,env:{...process.env,PYTHONPATH:'apps/api'}});
    const page=await creator.context.newPage();page.setDefaultTimeout(15000);await page.goto(`/app/${cw.id}/projects/${coop.project_id}?task=${task.id}`,{timeout:25000});
    const uploaded=page.waitForResponse(r=>r.url().endsWith('/videos')&&r.request().method()==='POST',{timeout:35000});
    await page.getByLabel('上传制作视频',{exact:true}).setInputFiles({name:'clip.mp4',mimeType:'video/mp4',buffer:clip});
    const uploadResponse=await uploaded;expect(uploadResponse.status(),await uploadResponse.text()).toBe(201);
    await expect(page.getByRole('button',{name:'正式提交视频',exact:true})).toBeEnabled();
    await page.getByRole('button',{name:'正式提交视频',exact:true}).click();
    await page.getByRole('alertdialog').screenshot({path:testInfo.outputPath('submit-confirmation.png')});
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(creator.context,pp)).tasks[0].submissions).toHaveLength(0);
    await page.getByRole('button',{name:'正式提交视频',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认提交视频',exact:true}).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    task=(await f.json(creator.context,pp)).tasks[0];
    const formal=bp+'/tasks/'+task.brand_task_id+'/submissions/'+task.submissions[0].id;
    const brandPage=await brand.context.newPage();await brandPage.goto(`/app/${bw.id}/projects/${coop.project_id}?task=${task.brand_task_id}`);
    await brandPage.getByRole('button',{name:'批注与处理',exact:true}).click();
    const player=brandPage.locator('video');await expect(player).toHaveCount(1);
    await expect.poll(()=>player.evaluate((v:HTMLVideoElement)=>v.readyState)).toBeGreaterThanOrEqual(2);
    await player.evaluate((v:HTMLVideoElement)=>{v.muted=true;return v.play();});
    await expect.poll(()=>player.evaluate((v:HTMLVideoElement)=>v.currentTime)).toBeGreaterThan(0.1);
    await player.evaluate((v:HTMLVideoElement)=>{v.pause();v.currentTime=0.5;});
    await expect.poll(()=>player.evaluate((v:HTMLVideoElement)=>{const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;const ctx=c.getContext('2d')!;ctx.drawImage(v,0,0);return ctx.getImageData(0,0,1,1).data[0];})).toBeGreaterThan(10);
    await brandPage.getByRole('button',{name:'记录当前时间点',exact:true}).click();
    await brandPage.getByLabel('视频时间点意见').fill('Adjust this exact frame');
    await brandPage.getByRole('button',{name:'添加时间点批注',exact:true}).click();
    await brandPage.getByRole('alertdialog').screenshot({path:testInfo.outputPath('timestamp-confirmation.png')});
    for(const width of [390,1024]){await brandPage.setViewportSize({width,height:900});expect(await brandPage.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await brandPage.getByRole('alertdialog').screenshot({path:testInfo.outputPath(`timestamp-confirmation-${width}.png`)});}
    await brandPage.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(brand.context,formal+'/feedback')).items).toHaveLength(0);
    await brandPage.getByRole('button',{name:'添加时间点批注',exact:true}).click();
    await brandPage.getByRole('alertdialog').getByRole('button',{name:'确认添加时间点批注',exact:true}).click();
    await expect(brandPage.getByRole('alertdialog')).toHaveCount(0);
    const w=await f.json(brand.context,formal+'/feedback');expect(w.items[0].target.timestamp_ms).toBe(500);
    const range=await brand.context.request.get(f.apiBase+'/api/v1'+formal+'/videos/'+w.videos[0].id,{headers:{...headers,Range:'bytes=0-31'}});expect(range.status()).toBe(206);
    await mkdir(testInfo.outputDir,{recursive:true});
    for(const width of [390,1024,1440]){await brandPage.setViewportSize({width,height:900});expect(await brandPage.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await brandPage.screenshot({path:testInfo.outputPath(`brand-${width}.png`),fullPage:true});}
    expect((await f.json(creator.context,pp)).deliverables[0].accepted_quantity).toBe(0);

    // ---- U04-05: creator handles the timestamp feedback on the real task page ----
    const creatorViewer=await f.account('Video creator viewer');
    const viewerInvite=await f.json(creator.context,c+'/invitations','POST',{email:creatorViewer.email,role:'viewer'});
    await f.json(creatorViewer.context,'/invitations/accept','POST',{token:viewerInvite.token});
    const brandViewer=await f.account('Video brand viewer');
    const brandViewerInvite=await f.json(brand.context,b+'/invitations','POST',{email:brandViewer.email,role:'viewer'});
    await f.json(brandViewer.context,'/invitations/accept','POST',{token:brandViewerInvite.token});

    const creatorFeedbackPath=`${pp}/tasks/${task.id}/submissions/${task.submissions[0].id}/feedback`;
    const creatorWorkspace=await f.json(creator.context,creatorFeedbackPath);
    expect(creatorWorkspace.side).toBe('creator');
    expect(creatorWorkspace.can_write).toBe(true);
    expect(creatorWorkspace.videos).toHaveLength(1);
    const item=creatorWorkspace.items[0];
    expect(item.can_address).toBe(true);
    expect(item.can_resolve).toBe(false); // the creator did not author the brand note
    const creatorTaskUrl=`/app/${cw.id}/projects/${coop.project_id}?task=${task.id}`;
    const creatorFeedbackPage=await creator.context.newPage();
    await creatorFeedbackPage.goto(creatorTaskUrl);
    await creatorFeedbackPage.getByRole('button',{name:'批注与处理',exact:true}).click();
    const creatorPanel=creatorFeedbackPage.getByRole('region',{name:'交付版本批注',exact:true});
    const creatorItem=creatorPanel.locator('li.sf-item',{hasText:'Adjust this exact frame'});
    await expect(creatorItem).toContainText('视频时间点 · 0.500 秒');
    // The creator sees the same video and may author their own-side timestamp notes.
    await expect(creatorPanel.locator('video')).toHaveCount(1);
    await expect(creatorPanel.getByLabel('视频时间点意见',{exact:true})).toBeVisible();
    await expect(creatorItem.getByRole('button',{name:'解决批注',exact:true})).toHaveCount(0);
    await expect(creatorItem.getByRole('button',{name:'标记已处理',exact:true})).toBeVisible();
    // Addressing without a note is refused client-side before any write.
    await creatorItem.getByRole('button',{name:'标记已处理',exact:true}).click();
    await expect(creatorPanel.getByRole('alert').filter({hasText:'标记已处理必须填写处理说明'})).toBeVisible();
    expect((await f.json(creator.context,creatorFeedbackPath)).items[0].status).toBe('open');
    await creatorPanel.getByLabel('处理说明',{exact:true}).fill('Creator reframed the shot at 0.5s');
    await creatorItem.getByRole('button',{name:'标记已处理',exact:true}).click();
    const addressDialog=creatorFeedbackPage.getByRole('alertdialog',{name:'标记已处理',exact:true});
    await addressDialog.getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(creator.context,creatorFeedbackPath)).items[0].status).toBe('open');
    await creatorItem.getByRole('button',{name:'标记已处理',exact:true}).click();
    const addressReply=creatorFeedbackPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/status'));
    await creatorFeedbackPage.getByRole('alertdialog',{name:'标记已处理',exact:true}).getByRole('button',{name:'确认标记已处理',exact:true}).click();
    expect((await addressReply).ok()).toBeTruthy();
    await expect(creatorItem).toContainText('已处理');
    let creatorState=await f.json(creator.context,creatorFeedbackPath);
    expect(creatorState.items[0].status).toBe('addressed');
    expect(creatorState.items[0].events.map((event:{side:string;to_status:string})=>[event.side,event.to_status])).toEqual([['creator','addressed']]);
    // Handling feedback never changes acceptance quantity.
    expect((await f.json(creator.context,pp)).deliverables[0].accepted_quantity).toBe(0);

    // The creator viewer reads the same item without any write affordance; API refuses.
    const viewerPage=await creatorViewer.context.newPage();
    await viewerPage.goto(creatorTaskUrl);
    await viewerPage.getByRole('button',{name:'批注与处理',exact:true}).click();
    const viewerPanel=viewerPage.getByRole('region',{name:'交付版本批注',exact:true});
    await expect(viewerPanel).toContainText('此版本只读');
    await expect(viewerPanel.locator('li.sf-item',{hasText:'Adjust this exact frame'})).toContainText('已处理');
    await expect(viewerPanel.getByRole('button',{name:'标记已处理',exact:true})).toHaveCount(0);
    await expect(viewerPanel.getByRole('button',{name:'解决批注',exact:true})).toHaveCount(0);
    await expect(viewerPanel.getByLabel('处理说明',{exact:true})).toHaveCount(0);
    const afterAddress=await f.json(creator.context,creatorFeedbackPath);
    await expectApiError(f,creatorViewer.context,'POST',`${creatorFeedbackPath}/${afterAddress.items[0].id}/status`,{task_version:afterAddress.task_version,project_version:afterAddress.project_version,version:afterAddress.items[0].version,status:'resolved',note:'viewer 越权'},403,'forbidden');
    await viewerPage.close();
    // The creator cannot resolve or reopen a note authored by the brand side.
    await expectApiError(f,creator.context,'POST',`${creatorFeedbackPath}/${afterAddress.items[0].id}/status`,{task_version:afterAddress.task_version,project_version:afterAddress.project_version,version:afterAddress.items[0].version,status:'resolved',note:'越侧解决'},403,'forbidden');

    // ---- U04-05: the brand author resolves on the real page; a brand viewer stays read-only ----
    await brandPage.getByRole('button',{name:'刷新批注',exact:true}).click();
    const brandPanel=brandPage.getByRole('region',{name:'交付版本批注',exact:true});
    const brandItem=brandPanel.locator('li.sf-item',{hasText:'Adjust this exact frame'});
    await expect(brandItem).toContainText('已处理');
    const brandViewerPage=await brandViewer.context.newPage();
    await brandViewerPage.goto(`/app/${bw.id}/projects/${coop.project_id}?task=${task.brand_task_id}`);
    await brandViewerPage.getByRole('button',{name:'批注与处理',exact:true}).click();
    const brandViewerPanel=brandViewerPage.getByRole('region',{name:'交付版本批注',exact:true});
    await expect(brandViewerPanel).toContainText('此版本只读');
    await expect(brandViewerPanel.getByRole('button',{name:'解决批注',exact:true})).toHaveCount(0);
    await expect(brandViewerPanel.getByLabel('视频时间点意见',{exact:true})).toHaveCount(0);
    await brandViewerPage.close();
    await brandItem.getByRole('button',{name:'解决批注',exact:true}).click();
    const resolveDialog=brandPage.getByRole('alertdialog',{name:'解决批注',exact:true});
    await resolveDialog.getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(brand.context,formal+'/feedback')).items[0].status).toBe('addressed');
    await brandItem.getByRole('button',{name:'解决批注',exact:true}).click();
    const resolveReply=brandPage.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/status'));
    await brandPage.getByRole('alertdialog',{name:'解决批注',exact:true}).getByRole('button',{name:'确认解决批注',exact:true}).click();
    expect((await resolveReply).ok()).toBeTruthy();
    await expect(brandItem).toContainText('已解决');
    const resolvedState=await f.json(brand.context,formal+'/feedback');
    expect(resolvedState.items[0].events.map((event:{side:string;to_status:string})=>[event.side,event.to_status])).toEqual([['creator','addressed'],['brand','resolved']]);
    // Feedback resolution alone never accepts the submission.
    expect((await f.json(creator.context,pp)).deliverables[0].accepted_quantity).toBe(0);

    // ---- U04-05: acceptance locks feedback for BOTH sides on pages and API ----
    let brandTask=(await f.json(brand.context,bp+'/tasks')).items.find((row:{id:string})=>row.id===task.brand_task_id);
    await f.json(brand.context,`${bp}/tasks/${task.brand_task_id}/submissions/${task.submissions[0].id}/review`,'POST',{version:brandTask.version,decision:'accepted',comment:'视频验收通过'});
    await creatorFeedbackPage.reload();
    await creatorFeedbackPage.getByRole('button',{name:'批注与处理',exact:true}).click();
    await expect(creatorFeedbackPage.getByRole('region',{name:'交付版本批注',exact:true})).toContainText('此版本只读');
    await expect(creatorFeedbackPage.getByText('已验收',{exact:true}).first()).toBeVisible();
    await brandPage.getByRole('button',{name:'刷新批注',exact:true}).click();
    await expect(brandPanel).toContainText('此版本只读');
    await expect(brandPanel.getByLabel('视频时间点意见',{exact:true})).toHaveCount(0);
    const lockedState=await f.json(brand.context,formal+'/feedback');
    expect(lockedState.can_write).toBe(false);
    expect(lockedState.decision).toBe('accepted');
    await expectApiError(f,brand.context,'POST',`${formal}/feedback`,{task_version:lockedState.task_version,project_version:lockedState.project_version,request_id:crypto.randomUUID(),target:{kind:'video',resource_id:lockedState.videos[0].id,timestamp_ms:200},comment:'验收后越权批注'},409,'feedback_locked');
    await expectApiError(f,creator.context,'POST',`${creatorFeedbackPath}/${lockedState.items[0].id}/status`,{task_version:lockedState.task_version,project_version:lockedState.project_version,version:lockedState.items[0].version,status:'open',note:'验收后越权重开'},409,'feedback_locked');
    // The accepted video task refuses further uploads and formal submissions for real.
    const lateUpload=await creator.context.request.post(f.apiBase+`/api/v1${pp}/tasks/${task.id}/videos`,{headers,multipart:{file:{name:'late.mp4',mimeType:'video/mp4',buffer:clip}}});
    expect(lateUpload.status()).toBe(409);
    expect((await lateUpload.json()).error.code).toBe('task_locked');
    const acceptedUploads=await f.json(creator.context,`${pp}/tasks/${task.id}/videos`);
    await expectApiError(f,creator.context,'POST',`${pp}/tasks/${task.id}/videos/submit`,{version:(await f.json(creator.context,pp)).tasks[0].version,video_id:acceptedUploads.items[0].id},409,'task_locked');
    expect((await f.json(creator.context,pp)).deliverables[0].accepted_quantity).toBe(1);

    // ---- U04-05: the confirmed quantity is two videos; one acceptance leaves closeout blocked ----
    await creatorFeedbackPage.goto(`/app/${cw.id}/projects/${coop.project_id}`);
    await expect(creatorFeedbackPage.getByRole('button',{name:'确认本方收尾',exact:true})).toBeDisabled();
    await expect(creatorFeedbackPage.locator('#production-closeout')).toContainText('交付数量尚未验收齐全');
    await expectApiError(f,creator.context,'POST',`${pp}/complete`,{version:(await f.json(creator.context,pp)).version},409,'project_incomplete');
    // Reusing the accepted video proof as the second delivery is refused for real.
    const task2=await f.json(creator.context,pp+'/tasks','POST',{project_version:(await f.json(creator.context,pp)).version,title:'Video task two',specification:'Second video proof',assignee_id:creator.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
    const reuseUpload=await creator.context.request.post(f.apiBase+`/api/v1${pp}/tasks/${task2.id}/videos`,{headers,multipart:{file:{name:'reused.mp4',mimeType:'video/mp4',buffer:clip}}});
    expect(reuseUpload.status(),await reuseUpload.text()).toBe(201);
    await expectApiError(f,creator.context,'POST',`${pp}/tasks/${task2.id}/videos/submit`,{version:task2.version,video_id:(await reuseUpload.json()).id},409,'video_proof_reused');
    // A genuinely different second video completes the agreed quantity after acceptance.
    const clip2=execFileSync(process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python',['-c',
      'import sys,av,io\nout=io.BytesIO()\nc=av.open(out,"w",format="mp4")\ns=c.add_stream("libx264",rate=10)\ns.width,s.height,s.pix_fmt=160,96,"yuv420p"\nfor i in range(20):\n    fr=av.VideoFrame(160,96,"yuv420p")\n    for j,p in enumerate(fr.planes): p.update(bytes([200-i*7 if j==0 else 128])*p.buffer_size)\n    for pkt in s.encode(fr): c.mux(pkt)\nfor pkt in s.encode(): c.mux(pkt)\nc.close()\nsys.stdout.buffer.write(out.getvalue())'],
      {windowsHide:true,env:{...process.env,PYTHONPATH:'apps/api'}});
    const task2Now=(await f.json(creator.context,pp)).tasks.find((row:{id:string})=>row.id===task2.id);
    const upload2=await creator.context.request.post(f.apiBase+`/api/v1${pp}/tasks/${task2.id}/videos`,{headers,multipart:{file:{name:'clip2.mp4',mimeType:'video/mp4',buffer:clip2}}});
    expect(upload2.status(),await upload2.text()).toBe(201);
    const upload2Id=(await upload2.json()).id;
    await f.json(creator.context,`${pp}/tasks/${task2.id}/videos/submit`,'POST',{version:task2Now.version,video_id:upload2Id});
    const task2After=(await f.json(creator.context,pp)).tasks.find((row:{id:string})=>row.id===task2.id);
    const brandTask2=(await f.json(brand.context,bp+'/tasks')).items.find((row:{id:string})=>row.id===task2After.brand_task_id);
    await f.json(brand.context,`${bp}/tasks/${task2After.brand_task_id}/submissions/${task2After.submissions[0].id}/review`,'POST',{version:brandTask2.version,decision:'accepted',comment:'第二条视频验收通过'});
    const completed=await f.json(creator.context,pp);
    expect(completed.deliverables[0].accepted_quantity).toBe(2);
    expect(completed.deliverables[0].remaining_quantity).toBe(0);

    // ---- U04-05: creator completion keeps history readable but writes locked ----
    await creatorFeedbackPage.reload();
    await expect(creatorFeedbackPage.getByRole('button',{name:'确认本方收尾',exact:true})).toBeEnabled();
    await creatorFeedbackPage.getByRole('button',{name:'确认本方收尾',exact:true}).click();
    await creatorFeedbackPage.getByRole('alertdialog',{name:'确认创作者方收尾',exact:true}).getByRole('button',{name:'确认本方已完成',exact:true}).click();
    await expect(creatorFeedbackPage.getByText('本方已确认收尾',{exact:true})).toBeVisible();
    await creatorFeedbackPage.goto(creatorTaskUrl);
    await creatorFeedbackPage.getByRole('button',{name:'批注与处理',exact:true}).click();
    const closedPanel=creatorFeedbackPage.getByRole('region',{name:'交付版本批注',exact:true});
    await expect(closedPanel).toContainText('此版本只读');
    await expect(closedPanel.locator('li.sf-item',{hasText:'Adjust this exact frame'})).toContainText('已解决');
    await expect(closedPanel.locator('video')).toHaveCount(1); // history stays playable
    const closedState=await f.json(creator.context,creatorFeedbackPath);
    expect(closedState.can_write).toBe(false);
    await expectApiError(f,creator.context,'POST',`${creatorFeedbackPath}/${closedState.items[0].id}/status`,{task_version:closedState.task_version,project_version:closedState.project_version,version:closedState.items[0].version,status:'open',note:'收尾后越权重开'},409,'feedback_locked');
    await creatorFeedbackPage.close();
    await brandPage.close();
  }finally{await f.close();}
});
