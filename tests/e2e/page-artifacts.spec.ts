import {test,expect,type Browser,type BrowserContext,type Page} from '@playwright/test';
import {creativeFixture,creativeJson} from './helpers/creative';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';

async function setup(browser:Browser){
  const f=await creativeFixture(browser,'detail_page');
  async function task(title:string){
    const project=await creativeJson(f.owner.context,f.pp);
    return creativeJson(f.owner.context,`${f.pp}/tasks`,'POST',{project_version:project.version,title,specification:'真实构造详情页，不能以保存或导出代替验收',assignee_id:f.member.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
  }
  async function save(context:BrowserContext,taskId:string,title:string){
    const ep=`${f.pp}/tasks/${taskId}/page`,current=await creativeJson(context,ep);
    await creativeJson(context,`${ep}/draft`,'POST',{version:current.version,task_version:current.task_version,project_version:current.project_version,source_version:current.source_version,content:{title,blocks:[{id:crypto.randomUUID(),type:'heading',level:2,text:'按确认要求编排商品信息'},{id:crypto.randomUUID(),type:'image',kind:'shared',media_id:f.image.id,alt:'正式交付中的独立图片资源',caption:'构造测试，不是真实客户交付'},{id:crypto.randomUUID(),type:'text',text:'<script>window.artifactInjected=true</script> 保持普通文字。'}]}});
    const saved=await creativeJson(context,ep);
    return creativeJson(context,`${ep}/versions`,'POST',{version:saved.version,task_version:saved.task_version,project_version:saved.project_version,source_version:saved.source_version,request_id:crypto.randomUUID()});
  }
  return {...f,task,save};
}

async function capture(page:Page,name:string){
  await mkdir('.runtime/roles',{recursive:true});
  for(const [width,height] of [[1920,1080],[1440,900],[1024,768],[390,844]]){
    await page.setViewportSize({width,height});
    await page.evaluate(async()=>{await document.fonts.ready;if(document.activeElement instanceof HTMLElement)document.activeElement.blur();window.scrollTo(0,0);});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),`${name} at ${width}`).toBe(0);
    await page.screenshot({path:`.runtime/roles/${name}-${width}.png`,fullPage:true,animations:'disabled'});
  }
}

test('a creator manager can explicitly submit a saved detail page, while the assigned member cannot',async({browser})=>{
  const f=await setup(browser);
  try{
    const task=await f.task('详情页正式提交入口 · 构造'),saved=await f.save(f.member.context,task.id,'入口核对详情页');
    const url=`/app/${f.cw.id}/projects/${f.coop.project_id}/pages/${task.id}`,owner=await f.owner.context.newPage();await owner.goto(url);
    await owner.getByLabel('查看版本',{exact:true}).selectOption(saved.versions[0].id);
    await expect(owner.getByRole('button',{name:'正式提交详情页',exact:true})).toBeVisible({timeout:5000});
    const member=await f.member.context.newPage();await member.goto(url);
    await expect(member.getByRole('heading',{name:'详情页编辑',exact:true})).toBeVisible();
    await member.getByLabel('查看版本',{exact:true}).selectOption(saved.versions[0].id);
    await expect(member.getByRole('button',{name:'正式提交详情页',exact:true})).toHaveCount(0);
    expect((await creativeJson(f.brand.owner.context,`${f.bp}/tasks`)).total).toBe(0);
  }finally{await f.close();}
});

test('formal page delivery preserves history through return, revision, two-set acceptance and bilateral archive',async({browser})=>{
  test.setTimeout(180000);const f=await setup(browser);
  try{
    const first=await f.task('详情页第一套 · 构造'),second=await f.task('详情页第二套 · 构造');
    const initial=await f.save(f.member.context,first.id,'露营灯详情 · 初稿');
    const firstVersion=initial.versions[0];
    const pageUrl=`/app/${f.cw.id}/projects/${f.coop.project_id}/pages/${first.id}`;
    const creator=await f.owner.context.newPage();await creator.goto(pageUrl);
    await creator.getByLabel('查看版本',{exact:true}).selectOption(firstVersion.id);
    await creator.getByRole('button',{name:'正式提交详情页',exact:true}).click();
    await creator.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await creativeJson(f.brand.owner.context,`${f.bp}/tasks`)).total).toBe(0);
    await creator.getByRole('button',{name:'正式提交详情页',exact:true}).click();
    await capture(creator,'page-artifact-submit-real');await creator.setViewportSize({width:1440,height:900});
    await creator.getByRole('alertdialog').getByRole('button',{name:'确认正式提交',exact:true}).click();
    await expect(creator.getByRole('alertdialog')).toHaveCount(0);
    let project=await creativeJson(f.owner.context,f.pp),task=project.tasks.find((item:{id:string})=>item.id===first.id);
    expect(task.status).toBe('submitted');expect(project.deliverables[0].accepted_quantity).toBe(0);
    expect(task.submissions).toHaveLength(1);const original=task.submissions[0];
    expect(original.declared_quantity).toBe(1);expect(original.artifact.kind).toBe('detail_page');expect(original.artifact.content.title).toBe('露营灯详情 · 初稿');
    const brand=await f.brand.owner.context.newPage();
    const brandUrl=`/app/${f.brand.ws.id}/projects/${f.coop.project_id}?task=${task.brand_task_id}`;
    await brand.goto(brandUrl);
    await expect(brand.getByText('露营灯详情 · 初稿',{exact:true}).first()).toBeVisible();
    await capture(brand,'page-artifact-brand-real');
    for(const width of [390,1440]){
      await brand.setViewportSize({width,height:900});
      const preview=brand.getByRole('region',{name:'正式详情页交付',exact:true});
      await expect.poll(()=>preview.locator('img').evaluateAll(images=>images.length>0&&images.every(image=>(image as HTMLImageElement).complete&&(image as HTMLImageElement).naturalWidth>0))).toBe(true);
      await preview.screenshot({path:`.runtime/roles/page-artifact-brand-detail-${width}.png`,animations:'disabled'});
    }
    await brand.setViewportSize({width:1440,height:900});
    const formalBase=`${f.bp}/tasks/${task.brand_task_id}/submissions/${original.id}`;
    const zip=await f.brand.owner.context.request.get(`/api/v1${formalBase}/artifact/export/zip`);
    expect(zip.status()).toBe(200);expect(zip.headers()['content-disposition']).toContain('attachment');
    const folder=resolve('.runtime/page-artifact-exports');await mkdir(folder,{recursive:true});
    const archive=resolve(folder,`${original.artifact.id}.zip`);await writeFile(archive,await zip.body());
    const program="import hashlib,json,pathlib,sys,zipfile\nwith zipfile.ZipFile(sys.argv[1]) as z:\n names=z.namelist()\n assert len(names)==len(set(names)) and 'index.html' in names\n for n in names:\n  p=pathlib.PurePosixPath(n)\n  assert not p.is_absolute() and '..' not in p.parts and '\\\\' not in n\n for item in json.loads(sys.argv[2]):\n  data=z.read('assets/'+item['name'])\n  assert len(data)==item['size'] and hashlib.sha256(data).hexdigest()==item['sha256']\n assert b'<script>window.artifactInjected=true</script>' not in z.read('index.html')\n print('Verified immutable formal artifact ZIP and real image hashes.')";
    expect(execFileSync(resolve(process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python'),['-c',program,archive,JSON.stringify(original.artifact.manifest)],{encoding:'utf8'})).toContain('Verified immutable');
    await brand.getByRole('button',{name:'退回修改',exact:true}).click();
    const returned=brand.getByRole('dialog',{name:'退回修改',exact:true});
    await returned.getByLabel('审核意见',{exact:true}).fill('请修改页面标题，保留商品图片与既有事实。');
    await returned.getByRole('button',{name:'确认退回',exact:true}).click();await expect(returned).toHaveCount(0);
    const revised=await f.save(f.member.context,first.id,'露营灯详情 · 修订稿');expect(revised.versions).toHaveLength(2);
    expect(revised.versions.find((item:{id:string})=>item.id===firstVersion.id).content.title).toBe('露营灯详情 · 初稿');
    const current=await creativeJson(f.owner.context,`${f.pp}/tasks/${first.id}/page`);
    const body={version:current.version,task_version:current.task_version,project_version:current.project_version,source_version:current.source_version,request_id:crypto.randomUUID(),note:'根据品牌退回意见修订'};
    const result=await creativeJson(f.owner.context,`${f.pp}/tasks/${first.id}/page/versions/${revised.versions[0].id}/submit`,'POST',body);
    const replay=await creativeJson(f.owner.context,`${f.pp}/tasks/${first.id}/page/versions/${revised.versions[0].id}/submit`,'POST',body);
    expect(result.submissions).toHaveLength(2);expect(replay.submissions).toHaveLength(2);
    expect(replay.submissions[0].artifact).toEqual(original.artifact);
    await brand.reload();await expect(brand.getByText('露营灯详情 · 修订稿',{exact:true}).first()).toBeVisible();
    await brand.getByRole('button',{name:'验收通过',exact:true}).click();
    await brand.getByRole('dialog',{name:'验收通过',exact:true}).getByRole('button',{name:'确认验收',exact:true}).click();
    await expect(brand.getByRole('dialog',{name:'验收通过',exact:true})).toHaveCount(0);
    expect((await creativeJson(f.owner.context,f.pp)).deliverables[0].accepted_quantity).toBe(1);
    const secondSaved=await f.save(f.member.context,second.id,'露营灯详情 · 第二套');
    const secondState=await creativeJson(f.owner.context,`${f.pp}/tasks/${second.id}/page`);
    const secondTask=await creativeJson(f.owner.context,`${f.pp}/tasks/${second.id}/page/versions/${secondSaved.versions[0].id}/submit`,'POST',{version:secondState.version,task_version:secondState.task_version,project_version:secondState.project_version,source_version:secondState.source_version,request_id:crypto.randomUUID()});
    const bt=await creativeJson(f.brand.owner.context,`${f.bp}/tasks`),mirror=bt.items.find((item:{id:string})=>item.id===secondTask.brand_task_id);
    await creativeJson(f.brand.owner.context,`${f.bp}/tasks/${mirror.id}/submissions/${secondTask.submissions[0].id}/review`,'POST',{version:mirror.version,decision:'accepted',comment:'第二套详情页已核对'});
    project=await creativeJson(f.owner.context,f.pp);expect(project.deliverables[0].accepted_quantity).toBe(2);
    expect((await creativeJson(f.brand.owner.context,f.bp)).archive_blockers).toContain('creator_completion_required');
    await creator.goto(`/app/${f.cw.id}/projects/${f.coop.project_id}?task=${first.id}`);
    await expect(creator.getByText('露营灯详情 · 修订稿',{exact:true}).first()).toBeVisible();
    await capture(creator,'page-artifact-creator-real');await creator.setViewportSize({width:1440,height:900});
    await creator.getByRole('button',{name:'确认本方收尾',exact:true}).click();
    await creator.getByRole('alertdialog').getByRole('button',{name:'确认本方已完成',exact:true}).click();await expect(creator.getByText('本方已确认收尾',{exact:true})).toBeVisible();
    await brand.reload();await brand.getByRole('button',{name:'归档项目',exact:true}).click();
    await brand.getByRole('dialog',{name:'归档项目',exact:true}).getByRole('button',{name:'归档项目',exact:true}).click();await expect(brand.getByRole('dialog',{name:'归档项目',exact:true})).toHaveCount(0);
    expect((await f.viewer.context.request.get(`/api/v1${f.pp}/tasks/${first.id}/submissions/${original.id}/artifact/export/html`)).status()).toBe(200);
    expect((await f.brand.owner.context.request.get(`/api/v1${f.pp}/tasks/${first.id}/page`)).status()).toBe(404);
    expect((await f.brand.owner.context.request.get(`/api/v1${formalBase}/artifact/export/zip`)).status()).toBe(200);
  }finally{await f.close();}
});
