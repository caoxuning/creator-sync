import {test,expect,type Page} from '@playwright/test';
import {readFile,writeFile} from 'node:fs/promises';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';

async function capture(page:Page,name:string){
  for(const width of [390,1024]){
    await page.setViewportSize({width,height:900});
    await page.evaluate(()=>document.fonts.ready);
    await page.evaluate(()=>{
      if(document.activeElement instanceof HTMLElement)document.activeElement.blur();
      window.scrollTo(0,0);
      document.querySelectorAll<HTMLElement>('[role="dialog"]').forEach(dialog=>{dialog.scrollTop=0;});
    });
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    const preview=page.getByRole('dialog',{name:'草稿预览',exact:true});
    const modal=await preview.isVisible();
    if(modal)expect(await preview.evaluate(e=>e.scrollWidth-e.clientWidth)).toBe(0);
    await page.screenshot({path:`.runtime/package-i-${name}-${width}.png`,fullPage:!modal,animations:'disabled'});
    if(modal){
      await preview.evaluate(e=>{e.scrollTop=e.scrollHeight;});
      await page.screenshot({path:`.runtime/package-i-${name}-shots-${width}.png`,animations:'disabled'});
    }
  }
}
async function command(page:Page,open:string,confirm:string){
  await page.getByRole('button',{name:open,exact:true}).click();
  await page.getByRole('alertdialog').getByRole('button',{name:confirm,exact:true}).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
}

test('I manual script storyboard preview ordered references confirmed H task and frozen history on isolated real API',async({browser})=>{
  test.setTimeout(180000);
  const f=await platformFixture(browser);
  try{
    const brand=await f.account('I brand manager'),creator=await f.account('I creator manager');
    const bw=await f.json(brand.context,'/workspaces','POST',{name:'I isolated brand',kind:'client'});
    const cw=await f.json(creator.context,'/workspaces','POST',{name:'I isolated studio',kind:'creator'});
    const b=`/workspaces/${bw.id}`,c=`/workspaces/${cw.id}`;
    const productBrand=await f.json(brand.context,b+'/catalog/brands','POST',{name:'I reference brand'});
    const product=await f.json(brand.context,b+'/catalog/products','POST',{brand_id:productBrand.id,name:'I reference product'});
    const partner=await f.json(brand.context,b+'/brand/partners','POST',{name:'I studio',kind:'team',specialty:'',contact:'',notes:''});
    const upload=await brand.context.request.post(f.apiBase+'/api/v1'+b+'/catalog/media',{headers,multipart:{brand_id:productBrand.id,product_id:product.id,file:{name:'reference.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/mountain.jpg')}}});
    expect(upload.status()).toBe(201);const image=await upload.json();
    let brief=await f.json(brand.context,b+'/brand/briefs','POST',{brand_id:productBrand.id,product_id:product.id,reference_media_ids:[image.id],title:'I manual storyboard',objective:'Manual content',requirements:'Keep real appearance',audience:'',channel:'website',content_type:'image',quantity:2,due_date:'2028-01-20',budget_minor:20000});
    brief=await f.json(brand.context,b+'/brand/briefs/'+brief.id,'PATCH',{version:brief.version,status:'ready'});
    let coop=await f.json(brand.context,b+'/cooperations','POST',{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[image.id]});
    const cc=c+'/cooperations/'+coop.id;
    coop=await f.json(creator.context,cc+'/respond','POST',{version:coop.version,decision:'accepted'});
    coop=await f.json(creator.context,cc+'/quotes','POST',{version:coop.version,quantity:2,amount_minor:15000,due_date:'2028-01-19',scope:'Two photographs',revision_limit:2,notes:'Isolated I acceptance'});
    coop=await f.json(creator.context,cc+'/quotes/'+coop.quotes[0].id+'/submit','POST',{version:coop.version});
    const quote=coop.quotes[0];
    coop=await f.json(brand.context,b+'/cooperations/'+coop.id+'/quotes/'+quote.id+'/confirm','POST',{version:coop.version,brief_version:brief.version,quote_version:quote.version});
    const project=c+'/production/projects/'+coop.project_id,cp=project+'/creative',bp=b+'/brand/projects/'+coop.project_id+'/creative';
    const page=await creator.context.newPage();
    await page.goto(`/app/${cw.id}/projects/${coop.project_id}/creative`);
    await page.getByLabel('方案标题',{exact:true}).fill('I 人工拍摄方案');
    await page.getByLabel('创意概述',{exact:true}).fill('展示环境与真实外形，不依赖 AI。');
    await page.getByRole('button',{name:'新增脚本段',exact:true}).click();
    await page.getByLabel('脚本段 1 标题',{exact:true}).fill('出发');
    await page.getByLabel('脚本段 1 正文',{exact:true}).fill('商品在帐篷入口，保留完整外形。');
    await page.getByLabel('脚本段 1 口播',{exact:true}).fill('带上光，出发。');
    for(const [index,title] of ['环境全景','材质特写'].entries()){
      const n=index+1;
      await page.getByRole('button',{name:'新增分镜',exact:true}).click();
      await page.getByLabel(`镜头 ${n} 标题`,{exact:true}).fill(title);
      await page.getByLabel(`镜头 ${n} 画面`,{exact:true}).fill(title+'，按真实商品比例呈现。');
      await page.getByLabel(`镜头 ${n} 口播`,{exact:true}).fill('每一次出发，都有光。');
      await page.getByLabel(`镜头 ${n} 所属脚本段`,{exact:true}).selectOption({label:'出发'});
      await page.getByRole('checkbox',{name:`镜头 ${n} 参考图 reference.jpg`,exact:true}).check();
    }
    await page.getByRole('button',{name:'上移镜头 2',exact:true}).click();
    await expect(page.getByLabel('镜头 1 标题',{exact:true})).toHaveValue('材质特写');
    await page.getByRole('button',{name:'预览草稿',exact:true}).click();
    const preview=page.getByRole('dialog',{name:'草稿预览',exact:true});
    await expect(preview.getByRole('heading',{name:'01 · 材质特写',exact:true})).toBeVisible();
    await expect(preview.getByText('带上光，出发。',{exact:true})).toBeVisible();
    const referenceImages=preview.getByRole('img',{name:'reference.jpg',exact:true});
    await expect(referenceImages).toHaveCount(2);
    for(const img of await referenceImages.all()){
      await img.scrollIntoViewIfNeeded();
      await expect.poll(()=>img.evaluate(i=>(i as HTMLImageElement).complete&&(i as HTMLImageElement).naturalWidth>0)).toBe(true);
    }
    await capture(page,'preview');await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'保存草稿',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(creator.context,cp)).version).toBe(0);
    await command(page,'保存草稿','确认保存');await page.reload();
    await expect(page.getByLabel('镜头 1 标题',{exact:true})).toHaveValue('材质特写');
    await capture(page,'editor');
    await command(page,'提交品牌审核','确认提交');
    const pending=await f.json(creator.context,cp),revision=pending.revisions[0];
    expect(pending.tasks).toEqual([]);
    const client=await brand.context.newPage();await client.goto(`/app/${bw.id}/projects/${coop.project_id}/creative`);
    await expect(client.locator('.creative-status.creative-pending')).toHaveText('版本 1 · 待品牌审核');
    await capture(client,'pending');
    await client.getByRole('button',{name:'确认方案',exact:true}).click();
    await client.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(brand.context,bp)).confirmed_revision_id).toBeNull();
    await command(client,'确认方案','确认方案');
    let state=await f.json(creator.context,cp);expect(state.confirmed_revision_id).toBe(revision.id);expect(state.tasks).toEqual([]);
    let p=await f.json(creator.context,project);
    const task=await f.json(creator.context,project+'/tasks','POST',{project_version:p.version,title:'I 按确认特写拍摄',specification:'依据已确认版本1',assignee_id:creator.user.id,due_date:'2028-01-18',deliverable_id:p.deliverables[0].id});
    await page.reload();await page.getByLabel('查看版本',{exact:true}).selectOption(revision.id);
    await page.getByLabel('关联条目',{exact:true}).selectOption(revision.content.shots[0].id);
    await page.getByLabel('制作任务',{exact:true}).selectOption(task.id);
    await command(page,'关联任务','确认关联');
    state=await f.json(creator.context,cp);expect(state.task_links).toEqual([{revision_id:revision.id,item_id:revision.content.shots[0].id,task_id:task.id}]);
    await capture(page,'confirmed-task');
    await page.getByLabel('查看版本',{exact:true}).selectOption('draft');
    await page.getByLabel('方案标题',{exact:true}).fill('I 新草稿尚未确认');
    await command(page,'保存草稿','确认保存');await command(page,'提交品牌审核','确认提交');
    state=await f.json(creator.context,cp);const brandState=await f.json(brand.context,bp);
    expect(state.confirmed_revision_id).toBe(revision.id);
    expect(state.revisions[0].status).toBe('pending');expect(state.revisions[1].content).toEqual(revision.content);
    expect(brandState.draft).toBeNull();expect(brandState.tasks).toEqual([]);expect(brandState.task_links).toEqual([]);
    await client.reload();await expect(client.getByText('已确认版本 1',{exact:true})).toBeVisible();
    await expect(client.locator('.creative-status.creative-pending')).toHaveText('版本 2 · 待品牌审核');await capture(client,'new-pending-old-confirmed');
    p=await f.json(creator.context,project);expect(p.tasks[0].status).toBe('todo');expect(p.deliverables[0].accepted_quantity).toBe(0);
    await writeFile('.runtime/package-i-records.logs',JSON.stringify({schema:f.schema,project_id:coop.project_id,cooperation_id:coop.id,reference_media_id:image.id,reference_product_id:product.id,confirmed_revision_id:revision.id,confirmed_shot_order:revision.content.shots.map((s:{id:string;title:string})=>({id:s.id,title:s.title})),task_id:task.id,links:state.task_links,pending_revision_id:state.revisions[0].id,accepted_quantity:p.deliverables[0].accepted_quantity},null,2));
  }finally{await f.close();}
});
