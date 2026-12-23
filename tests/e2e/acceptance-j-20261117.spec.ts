import {test,expect,type Page} from '@playwright/test';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';

async function command(page:Page,open:string,confirm:string){
  await page.getByRole('button',{name:open,exact:true}).click();
  await page.getByRole('alertdialog').getByRole('button',{name:confirm,exact:true}).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
}
test('J blank editor real isolated API editing history preview and offline export',async({browser})=>{
  test.setTimeout(300000);const f=await platformFixture(browser);
  await mkdir('.runtime/jp-J-screens',{recursive:true});
  await mkdir('.runtime/jp-J-logs',{recursive:true});
  try{
    const brand=await f.account('J brand'),creator=await f.account('J creator');
    const bw=await f.json(brand.context,'/workspaces','POST',{name:'J isolated brand',kind:'client'});
    const cw=await f.json(creator.context,'/workspaces','POST',{name:'J isolated studio',kind:'creator'});
    const b=`/workspaces/${bw.id}`,c=`/workspaces/${cw.id}`;
    const br=await f.json(brand.context,b+'/catalog/brands','POST',{name:'J brand'});
    const product=await f.json(brand.context,b+'/catalog/products','POST',{brand_id:br.id,name:'J product'});
    const partner=await f.json(brand.context,b+'/brand/partners','POST',{name:'J studio',kind:'team'});
    const upload=await brand.context.request.post(f.apiBase+'/api/v1'+b+'/catalog/media',{headers,multipart:{brand_id:br.id,product_id:product.id,file:{name:'reference.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/mountain.jpg')}}});
    expect(upload.status()).toBe(201);const image=await upload.json();
    let brief=await f.json(brand.context,b+'/brand/briefs','POST',{brand_id:br.id,product_id:product.id,reference_media_ids:[image.id],title:'J manual page',objective:'Manual',requirements:'Isolated',audience:'',channel:'website',content_type:'detail_page',quantity:1,due_date:'2028-01-20',budget_minor:20000});
    brief=await f.json(brand.context,b+'/brand/briefs/'+brief.id,'PATCH',{version:brief.version,status:'ready'});
    let coop=await f.json(brand.context,b+'/cooperations','POST',{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[image.id]});
    const cc=c+'/cooperations/'+coop.id;
    coop=await f.json(creator.context,cc+'/respond','POST',{version:coop.version,decision:'accepted'});
    coop=await f.json(creator.context,cc+'/quotes','POST',{version:coop.version,quantity:1,amount_minor:15000,due_date:'2028-01-19',scope:'One page',revision_limit:2,notes:''});
    coop=await f.json(creator.context,cc+'/quotes/'+coop.quotes[0].id+'/submit','POST',{version:coop.version});
    const quote=coop.quotes[0];coop=await f.json(brand.context,b+'/cooperations/'+coop.id+'/quotes/'+quote.id+'/confirm','POST',{version:coop.version,brief_version:brief.version,quote_version:quote.version});
    const pp=c+'/production/projects/'+coop.project_id,project=await f.json(creator.context,pp);
    const task=await f.json(creator.context,pp+'/tasks','POST',{project_version:project.version,title:'J page task',specification:'Four blocks',assignee_id:creator.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
    const ep=pp+'/tasks/'+task.id+'/page',page=await creator.context.newPage();
    expect((await f.json(creator.context,ep)).draft).toBeNull();
    await page.goto(`/app/${cw.id}/projects/${coop.project_id}/pages/${task.id}`);
    await page.getByLabel('页面标题',{exact:true}).fill('J 人工详情页');
    await page.getByRole('button',{name:'新增标题区块',exact:true}).click();
    await page.getByLabel('区块 1 标题',{exact:true}).fill('真实商品信息');
    await page.getByRole('button',{name:'新增正文区块',exact:true}).click();
    await page.getByLabel('区块 2 正文',{exact:true}).fill('<script>window.Jxss=true</script>');
    await page.getByRole('button',{name:'新增图片区块',exact:true}).click();
    await page.getByRole('button',{name:'区块 3 选择图片',exact:true}).click();
    await page.getByRole('dialog',{name:'选择详情页图片',exact:true}).getByRole('button',{name:'选择 reference.jpg',exact:true}).click();
    await page.getByLabel('区块 3 替代文字',{exact:true}).fill('J shared image');
    await page.getByRole('button',{name:'新增参数区块',exact:true}).click();
    if(!await page.getByLabel('区块 4 参数 1 名称',{exact:true}).count())await page.getByRole('button',{name:'区块 4 新增参数',exact:true}).click();
    await page.getByLabel('区块 4 参数 1 名称',{exact:true}).fill('材质');
    await page.getByLabel('区块 4 参数 1 值',{exact:true}).fill('按资料');
    await page.getByRole('button',{name:'上移区块 4',exact:true}).click();
    await expect(page.getByLabel('区块 3 参数 1 名称',{exact:true})).toHaveValue('材质');
    await page.getByRole('button',{name:'下移区块 3',exact:true}).click();
    await page.getByRole('button',{name:'新增正文区块',exact:true}).click();
    await page.getByRole('button',{name:'删除区块 5',exact:true}).click();
    await page.getByRole('button',{name:'保存草稿',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(creator.context,ep)).version).toBe(0);
    await command(page,'保存草稿','确认保存');await page.reload();
    await expect(page.getByLabel('页面标题',{exact:true})).toHaveValue('J 人工详情页');
    for(const width of [390,1024]){await page.setViewportSize({width,height:900});const img=page.getByAltText('J shared image',{exact:true});await img.scrollIntoViewIfNeeded();await expect.poll(()=>img.evaluate(i=>(i as HTMLImageElement).complete&&(i as HTMLImageElement).naturalWidth>0)).toBe(true);expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/jp-J-screens/editor-decoded-${width}.png`,fullPage:true});}
    await page.getByRole('button',{name:'预览草稿',exact:true}).click();
    const preview=page.getByRole('dialog',{name:'草稿预览',exact:true});
    await expect(preview.getByText('<script>window.Jxss=true</script>',{exact:true})).toBeVisible();
    await expect.poll(()=>preview.locator('img').evaluateAll(xs=>xs.every(x=>(x as HTMLImageElement).naturalWidth>0))).toBe(true);
    await page.screenshot({path:'.runtime/jp-J-screens/preview.png'});await page.keyboard.press('Escape');
    await command(page,'保存版本','确认保存版本');
    const first=(await f.json(creator.context,ep)).versions[0];
    await page.getByLabel('页面标题',{exact:true}).fill('J 第二版');await command(page,'保存草稿','确认保存');await command(page,'保存版本','确认保存版本');
    const second=(await f.json(creator.context,ep)).versions[0];
    await page.getByLabel('查看版本',{exact:true}).selectOption(second.id);await page.getByLabel('比较版本',{exact:true}).selectOption(first.id);
    await expect(page.getByRole('region',{name:'版本比较',exact:true})).toContainText('J 人工详情页');
    await page.screenshot({path:'.runtime/jp-J-screens/compare.png',fullPage:true});
    await page.getByLabel('查看版本',{exact:true}).selectOption(first.id);
    const before=await f.json(creator.context,ep);await command(page,'载入此版','确认载入本地');
    expect((await f.json(creator.context,ep)).version).toBe(before.version);await command(page,'保存草稿','确认保存');
    expect((await f.json(creator.context,ep)).versions.find((v:any)=>v.id===first.id)).toEqual(first);
    for(const kind of ['html','zip']){const response=await creator.context.request.get(f.apiBase+'/api/v1'+ep+'/versions/'+first.id+'/export/'+kind);expect(response.status()).toBe(200);await writeFile(`.runtime/jp-J-logs/export.${kind}`,await response.body());}
    if(process.platform==='win32')execFileSync('C:/Program Files/PowerShell/7/pwsh.exe',['-NoLogo','-NoProfile','-NonInteractive','-Command','Expand-Archive -LiteralPath .runtime/jp-J-logs/export.zip -DestinationPath .runtime/jp-J-logs/extracted -Force']);
    else execFileSync(resolve('.venv/bin/python'),['-c','import sys,zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])','.runtime/jp-J-logs/export.zip','.runtime/jp-J-logs/extracted']);
    const offline=await browser.newContext();try{const p=await offline.newPage();for(const file of ['export.html','extracted/index.html']){await p.goto('file:///'+process.cwd().replaceAll('\\','/')+'/.runtime/jp-J-logs/'+file);await expect.poll(()=>p.locator('img').evaluateAll(xs=>xs.length===1&&xs.every(x=>(x as HTMLImageElement).naturalWidth>0))).toBe(true);expect(await p.evaluate(()=>Boolean((window as any).Jxss))).toBe(false);expect(await p.locator('script').count()).toBe(0);await p.screenshot({path:'.runtime/jp-J-screens/offline-'+(file==='export.html'?'html':'zip')+'.png',fullPage:true});}}finally{await offline.close();}
    expect((await f.json(creator.context,pp)).tasks[0].submissions).toEqual([]);
    expect((await f.json(creator.context,pp)).deliverables[0].accepted_quantity).toBe(0);
    // Optional headed manual observation holds the real isolated browser, never public data.
    if(process.env.J_MANUAL_HOLD==='1'){await page.getByLabel('查看版本',{exact:true}).selectOption('draft');await page.waitForTimeout(120000);}
  }finally{await f.close();}
});
