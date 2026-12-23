import {test,expect} from '@playwright/test';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';
import {execFileSync} from 'node:child_process';
import {mkdir} from 'node:fs/promises';

test('formal video real upload playback timestamp and cancel',async({browser},testInfo)=>{
  test.setTimeout(180000);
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
  }finally{await f.close();}
});
