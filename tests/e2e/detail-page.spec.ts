import {test,expect,type Browser,type BrowserContext,type Page} from '@playwright/test';
import {creativeFixture,creativeJson} from './helpers/creative';
import {headers} from './helpers/roles';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {resolve,join,extname,sep} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';

async function fixture(browser:Browser){
  const f=await creativeFixture(browser,'detail_page'),project=await creativeJson(f.owner.context,f.pp);
  const task=await creativeJson(f.owner.context,`${f.pp}/tasks`,'POST',{project_version:project.version,title:'商品详情页编排 · 构造',specification:'标题、文案、图片及规格',assignee_id:f.member.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
  return {...f,task,ep:`${f.pp}/tasks/${task.id}/page`,url:`/app/${f.cw.id}/projects/${f.coop.project_id}/pages/${task.id}`};
}
function content(mediaId:string){return {title:'山间露营灯 · 商品详情',blocks:[
  {id:crypto.randomUUID(),type:'heading',text:'真实材质，轻装出发',level:2},
  {id:crypto.randomUUID(),type:'text',text:'<img src=x onerror=window.exportInjected=true> 这是要原样显示的普通文字。'},
  {id:crypto.randomUUID(),type:'image',kind:'shared',media_id:mediaId,alt:'当前合作共享的露营参考图',caption:'独立测试素材，不是真实商品图'},
  {id:crypto.randomUUID(),type:'parameters',rows:[{key:'材质',value:'以实际商品资料为准',unit:''},{key:'颜色',value:'绿色',unit:''}]},
]};}
async function save(context:BrowserContext,ep:string,value:unknown){
  const current=await creativeJson(context,ep);return creativeJson(context,`${ep}/draft`,'POST',{version:current.version,task_version:current.task_version,project_version:current.project_version,source_version:current.source_version,content:value});
}
async function snapshot(context:BrowserContext,ep:string){
  const current=await creativeJson(context,ep),payload={version:current.version,task_version:current.task_version,project_version:current.project_version,source_version:current.source_version,request_id:crypto.randomUUID()};
  return {value:await creativeJson(context,`${ep}/versions`,'POST',payload),payload};
}
async function capture(page:Page,name:string){
  await mkdir('.runtime/roles',{recursive:true});
  for(const [width,height] of [[1920,1080],[1440,900],[1024,768],[390,844]]){
    await page.setViewportSize({width,height});await page.evaluate(async()=>{await document.fonts.ready;if(document.activeElement instanceof HTMLElement)document.activeElement.blur();window.scrollTo(0,0);});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),`${name} overflow at ${width}`).toBe(0);
    await page.screenshot({path:`.runtime/roles/${name}-${width}.png`,fullPage:true,animations:'disabled'});
  }
}

test('a real assigned detail-page task opens the private editor rather than treating an image proof as an editable page',async({browser})=>{
  const f=await creativeFixture(browser,'detail_page');
  try{
    const project=await creativeJson(f.owner.context,f.pp);
    const task=await creativeJson(f.owner.context,`${f.pp}/tasks`,'POST',{project_version:project.version,title:'商品详情页编排 · 构造',specification:'标题、文案、图片及规格',assignee_id:f.member.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
    const page=await f.member.context.newPage();await page.goto(`/app/${f.cw.id}/projects/${f.coop.project_id}?task=${task.id}`);
    await expect(page.getByRole('link',{name:'详情页编辑',exact:true})).toBeVisible({timeout:5000});
    await page.getByRole('link',{name:'详情页编辑',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/projects/${f.coop.project_id}/pages/${task.id}$`));
    await expect(page.getByRole('heading',{name:'详情页编辑',exact:true})).toBeVisible();
    await expect(page.getByRole('link',{name:'返回制作任务',exact:true})).toBeVisible();
  }finally{await f.close();}
});

test('immutable page versions export real offline HTML and a resource ZIP with intact images and escaped untrusted text',async({browser})=>{
  test.setTimeout(120000);const f=await fixture(browser),offline=await browser.newContext();
  let server:ReturnType<typeof createServer>|undefined;
  try{
    const uploaded=await f.member.context.request.post(`/api/v1${f.pp}/uploads`,{headers,multipart:{file:{name:'production.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')}}});expect(uploaded.status()).toBe(201);const privateImage=await uploaded.json();
    const original=content(f.image.id);original.blocks.splice(3,0,{id:crypto.randomUUID(),type:'image',kind:'upload',media_id:privateImage.id,alt:'本项目制作参考图',caption:'独立构造图片凭证'});await save(f.member.context,f.ep,original);
    const first=await snapshot(f.member.context,f.ep),v1=first.value.versions[0];
    const replay=await creativeJson(f.member.context,`${f.ep}/versions`,'POST',first.payload);expect(replay.versions).toHaveLength(1);
    const changed=structuredClone(original);changed.title='更新后的详情页草稿';await save(f.member.context,f.ep,changed);await snapshot(f.member.context,f.ep);
    const current=await creativeJson(f.member.context,f.ep);expect(current.versions.find((v:{id:string})=>v.id===v1.id).content).toEqual(original);
    const zip=await f.viewer.context.request.get(`/api/v1${f.ep}/versions/${v1.id}/export/zip`),html=await f.viewer.context.request.get(`/api/v1${f.ep}/versions/${v1.id}/export/html`);
    expect(zip.status()).toBe(200);expect(html.status()).toBe(200);
    expect(zip.headers()['content-disposition']).toContain('attachment');expect(html.headers()['content-disposition']).toContain('attachment');
    const root=resolve('.runtime/detail-page-exports');await mkdir(root,{recursive:true});const dir=await mkdtemp(join(root,'verified-'));
    const archive=join(dir,'export.zip'),standalone=join(dir,'standalone.html');await writeFile(archive,await zip.body());await writeFile(standalone,await html.body());
    const program=`import hashlib,json,pathlib,sys,zipfile\nroot=pathlib.Path(sys.argv[1]).resolve()\nwith zipfile.ZipFile(root/'export.zip') as z:\n names=z.namelist()\n assert len(names)==len(set(names))\n assert 'index.html' in names and 'manifest.json' in names and 'README.txt' in names\n for n in names:\n  p=pathlib.PurePosixPath(n)\n  assert not p.is_absolute() and '..' not in p.parts and '\\\\' not in n\n assert any(n.startswith('assets/') for n in names)\n assert json.loads(z.read('manifest.json')) is not None\n for item in json.loads(sys.argv[2]):\n  data=z.read('assets/'+item['name'])\n  assert len(data)==item['size'] and hashlib.sha256(data).hexdigest()==item['sha256']\n z.extractall(root)\n print('Verified ZIP paths, required entries, JSON manifest and extracted assets.')`;
    const output=execFileSync(resolve(process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python'),['-c',program,dir,JSON.stringify(v1.manifest)],{encoding:'utf8'});expect(output).toContain('Verified ZIP');
    server=createServer(async(req,res)=>{
      const pathname=new URL(req.url??'/','http://offline.local').pathname,path=resolve(dir,`.${pathname}`);
      if(!path.startsWith(dir+sep)){res.writeHead(404);res.end();return;}
      try{const data=await readFile(path),ext=extname(path);res.writeHead(200,{'Content-Type':ext==='.html'?'text/html; charset=utf-8':ext==='.jpg'||ext==='.jpeg'?'image/jpeg':ext==='.png'?'image/png':ext==='.webp'?'image/webp':'application/octet-stream'});res.end(data);}catch{res.writeHead(404);res.end();}
    });
    await new Promise<void>(r=>server!.listen(0,'127.0.0.1',r));const address=server.address();expect(typeof address).toBe('object');const origin=`http://127.0.0.1:${(address as {port:number}).port}`;
    for(const name of ['index.html','standalone.html']){
      const page=await offline.newPage(),network:string[]=[];page.on('request',req=>network.push(req.url()));await page.goto(`${origin}/${name}`);
      await expect(page.getByRole('heading',{name:original.title,exact:true})).toBeVisible();
      await expect(page.getByText(original.blocks[1].text!,{exact:true})).toBeVisible();
      await expect(page.locator('img')).toHaveCount(2);await expect.poll(()=>page.locator('img').evaluateAll(images=>images.every(image=>(image as HTMLImageElement).complete&&(image as HTMLImageElement).naturalWidth>0))).toBe(true);
      expect(await page.evaluate(()=>Boolean((window as unknown as {exportInjected?:boolean}).exportInjected))).toBe(false);
      expect(await page.locator('script').count()).toBe(0);expect(network.every(url=>url.startsWith(origin)||url.startsWith('data:'))).toBe(true);
      for(const width of [1440,390]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:join(dir,`${name}-${width}.png`),fullPage:true});}
    }
    const project=await creativeJson(f.owner.context,f.pp);expect(project.tasks.find((t:{id:string})=>t.id===f.task.id).status).toBe('todo');expect(project.deliverables[0].accepted_quantity).toBe(0);
    expect((await f.brand.owner.context.request.get(`/api/v1${f.ep}`)).status()).toBe(404);
  }finally{if(server)await new Promise<void>((r,j)=>server!.close(error=>error?j(error):r()));await offline.close();await f.close();}
});

test('the real block editor saves, previews, compares and restores history without making a formal delivery',async({browser})=>{
  test.setTimeout(120000);const f=await fixture(browser);
  try{
    const page=await f.member.context.newPage();await page.goto(f.url);
    await page.getByLabel('页面标题',{exact:true}).fill('露营灯 · 详情页第一版');
    await page.getByRole('button',{name:'新增标题区块',exact:true}).click();await page.getByLabel('区块 1 标题',{exact:true}).fill('保留真实外观');
    await page.getByRole('button',{name:'新增正文区块',exact:true}).click();await page.getByLabel('区块 2 正文',{exact:true}).fill('按已共享资料描述，不新增未证实性能。');
    await page.getByRole('button',{name:'新增图片区块',exact:true}).click();await page.getByRole('button',{name:'区块 3 选择图片',exact:true}).click();
    await page.getByRole('dialog',{name:'选择详情页图片',exact:true}).getByRole('button',{name:'选择 reference.jpg',exact:true}).click();
    await page.getByLabel('区块 3 替代文字',{exact:true}).fill('当前合作明确共享的图片');
    await page.getByRole('button',{name:'新增参数区块',exact:true}).click();
    if(await page.getByLabel('区块 4 参数 1 名称',{exact:true}).count()===0)await page.getByRole('button',{name:'区块 4 新增参数',exact:true}).click();
    await page.getByLabel('区块 4 参数 1 名称',{exact:true}).fill('材质');await page.getByLabel('区块 4 参数 1 值',{exact:true}).fill('以商品资料为准');
    await page.getByRole('button',{name:'保存草稿',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();expect((await creativeJson(f.member.context,f.ep)).version).toBe(0);
    await page.getByRole('button',{name:'保存草稿',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认保存',exact:true}).click();await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await page.reload();await expect(page.getByLabel('页面标题',{exact:true})).toHaveValue('露营灯 · 详情页第一版');await capture(page,'detail-page-editor-real');
    await page.getByRole('button',{name:'预览草稿',exact:true}).click();const preview=page.getByRole('dialog',{name:'草稿预览',exact:true});await expect(preview.getByRole('img',{name:'当前合作明确共享的图片',exact:true})).toBeVisible();await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'保存版本',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认保存版本',exact:true}).click();await expect(page.getByRole('alertdialog')).toHaveCount(0);
    let current=await creativeJson(f.member.context,f.ep);const first=current.versions[0];
    await page.getByLabel('页面标题',{exact:true}).fill('露营灯 · 第二版排版');await page.getByRole('button',{name:'保存草稿',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认保存',exact:true}).click();await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await page.getByRole('button',{name:'保存版本',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认保存版本',exact:true}).click();await expect(page.getByRole('alertdialog')).toHaveCount(0);
    current=await creativeJson(f.member.context,f.ep);const second=current.versions[0];await page.getByLabel('查看版本',{exact:true}).selectOption(second.id);await page.getByLabel('比较版本',{exact:true}).selectOption(first.id);
    const comparison=page.getByRole('region',{name:'版本比较',exact:true});await expect(comparison).toContainText('露营灯 · 详情页第一版');await expect(comparison).toContainText('露营灯 · 第二版排版');await capture(page,'detail-page-compare-real');
    await page.getByLabel('查看版本',{exact:true}).selectOption(first.id);const before=await creativeJson(f.member.context,f.ep);
    await page.getByRole('button',{name:'载入此版',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认载入本地',exact:true}).click();await expect(page.getByLabel('页面标题',{exact:true})).toHaveValue('露营灯 · 详情页第一版');
    expect((await creativeJson(f.member.context,f.ep)).version).toBe(before.version);
    await page.getByRole('link',{name:'返回制作任务',exact:true}).click();await page.getByRole('alertdialog',{name:'离开未保存的详情页',exact:true}).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('页面标题',{exact:true})).toHaveValue('露营灯 · 详情页第一版');
    await page.getByRole('button',{name:'保存草稿',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认保存',exact:true}).click();await expect(page.getByRole('alertdialog')).toHaveCount(0);
    const final=await creativeJson(f.member.context,f.ep);expect(final.versions).toHaveLength(2);expect(final.draft.title).toBe(first.content.title);
    const viewer=await f.viewer.context.newPage();await viewer.goto(f.url);await expect(viewer.getByRole('button',{name:'保存草稿',exact:true})).toHaveCount(0);await viewer.getByLabel('查看版本',{exact:true}).selectOption(first.id);
    const downloaded=viewer.waitForEvent('download');await viewer.getByRole('button',{name:'导出 ZIP',exact:true}).click();expect((await downloaded).suggestedFilename()).toMatch(/\.zip$/);
    const project=await creativeJson(f.owner.context,f.pp);expect(project.deliverables[0].accepted_quantity).toBe(0);expect(project.tasks[0].status).toBe('todo');
  }finally{await f.close();}
});
