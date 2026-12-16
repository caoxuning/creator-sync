import {test,expect,type Page} from '@playwright/test';
import {creativeFixture,creativeJson} from './helpers/creative';
import {headers} from './helpers/roles';
import {mkdir} from 'node:fs/promises';

async function capture(page:Page,name:string){
  await mkdir('.runtime/roles',{recursive:true});
  for(const [width,height] of [[1920,1080],[1440,900],[1024,768],[390,844]]){
    await page.setViewportSize({width,height});
    await page.evaluate(async()=>{await document.fonts.ready;if(document.activeElement instanceof HTMLElement)document.activeElement.blur();window.scrollTo(0,0);});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),`${name} overflow at ${width}`).toBe(0);
    await page.screenshot({path:`.runtime/roles/${name}-${width}.png`,fullPage:true,animations:'disabled'});
  }
}

function content(media:string){
  const section=crypto.randomUUID();
  return {title:'露营灯拍摄方案 · 构造',concept:'先展示使用环境，再突出真实材质。',sections:[{id:section,title:'开场环境',copy:'帐篷前的商品全景，不添加未经核实参数。',voiceover:'把光带到每一次出发。'}],shots:[{id:crypto.randomUUID(),title:'环境全景',visual:'保留商品完整外形与环境比例',voiceover:'周末出发',duration_seconds:8,section_id:section,media_ids:[media]}]};
}

test('private plan drafts, revision feedback, explicit confirmation and private task links retain the original shared snapshot',async({browser})=>{
  test.setTimeout(120000);const f=await creativeFixture(browser);
  try{
    const pp=`${f.pp}/creative`,bp=`${f.bp}/creative`,draft=content(f.image.id);
    let current=await creativeJson(f.member.context,pp);
    expect(current.version).toBe(0);
    current=await creativeJson(f.member.context,`${pp}/draft`,'POST',{version:current.version,project_version:current.project_version,source_version:current.source_version,content:draft});
    let brand=await creativeJson(f.brand.owner.context,bp);
    expect(brand.draft).toBeNull();expect(brand.revisions).toEqual([]);expect(brand.tasks).toEqual([]);expect(brand.task_links).toEqual([]);
    expect((await f.member.context.request.post(`/api/v1${pp}/submit`,{headers,data:{version:current.version,project_version:current.project_version,source_version:current.source_version,request_id:crypto.randomUUID()}})).status()).toBe(403);
    const request={version:current.version,project_version:current.project_version,source_version:current.source_version,request_id:crypto.randomUUID()};
    current=await creativeJson(f.owner.context,`${pp}/submit`,'POST',request);
    current=await creativeJson(f.owner.context,`${pp}/submit`,'POST',request);expect(current.revisions).toHaveLength(1);
    const first=current.revisions[0];brand=await creativeJson(f.brand.owner.context,bp);
    brand=await creativeJson(f.brand.owner.context,`${bp}/revisions/${first.id}/review`,'POST',{version:brand.version,project_version:brand.project_version,decision:'changes_requested',note:'开场补充商品与人物比例，仍保持原约定。'});
    current=await creativeJson(f.owner.context,pp);const changed=structuredClone(draft);changed.shots[0].visual='补充人物与商品比例，保留真实外形。';
    current=await creativeJson(f.member.context,`${pp}/draft`,'POST',{version:current.version,project_version:current.project_version,source_version:current.source_version,content:changed});
    current=await creativeJson(f.owner.context,`${pp}/submit`,'POST',{version:current.version,project_version:current.project_version,source_version:current.source_version,request_id:crypto.randomUUID()});
    const second=current.revisions[0];brand=await creativeJson(f.brand.owner.context,bp);
    brand=await creativeJson(f.brand.owner.context,`${bp}/revisions/${second.id}/review`,'POST',{version:brand.version,project_version:brand.project_version,decision:'confirmed',note:'按这个版本拍摄。'});
    current=await creativeJson(f.owner.context,pp);
    let project=await creativeJson(f.owner.context,f.pp);
    const task=await creativeJson(f.owner.context,`${f.pp}/tasks`,'POST',{project_version:project.version,title:'按确认分镜准备拍摄 · 构造',specification:'确认内容是制作依据，不是验收',assignee_id:f.member.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
    current=await creativeJson(f.owner.context,pp);
    current=await creativeJson(f.owner.context,`${pp}/links`,'POST',{version:current.version,project_version:current.project_version,revision_id:second.id,item_id:changed.shots[0].id,task_id:task.id});
    expect(current.task_links).toHaveLength(1);
    const newer=structuredClone(changed);newer.concept='这是未提交的新想法，不应改写确认版本。';
    current=await creativeJson(f.member.context,`${pp}/draft`,'POST',{version:current.version,project_version:current.project_version,source_version:current.source_version,content:newer});
    brand=await creativeJson(f.brand.owner.context,bp);
    expect(brand.draft).toBeNull();expect(brand.task_links).toEqual([]);expect(brand.tasks).toEqual([]);
    expect(brand.confirmed_revision_id).toBe(second.id);expect(brand.revisions.find((r:{id:string})=>r.id===first.id).content).toEqual(draft);
    expect(brand.revisions.find((r:{id:string})=>r.id===second.id).content).toEqual(changed);
    project=await creativeJson(f.owner.context,f.pp);expect(project.deliverables[0].accepted_quantity).toBe(0);expect(project.tasks[0].status).toBe('todo');
    for(const user of [f.owner,f.viewer,f.brand.owner]){
      const wid=user===f.brand.owner?f.brand.ws.id:f.cw.id,page=await user.context.newPage();await page.goto(`/app/${wid}/projects/${f.coop.project_id}/creative`);
      await expect(page.getByRole('heading',{name:'策划与分镜',exact:true})).toBeVisible();
      if(user===f.owner)await capture(page,'creative-draft-real');
      if(user===f.brand.owner){await expect(page.getByText(newer.concept,{exact:true})).toHaveCount(0);await capture(page,'creative-brand-review-real');}
      if(user===f.viewer)await expect(page.getByRole('button',{name:'保存草稿',exact:true})).toHaveCount(0);
    }
    expect((await f.viewer.context.request.post(`/api/v1${pp}/draft`,{headers,data:{version:current.version,project_version:current.project_version,source_version:current.source_version,content:newer}})).status()).toBe(403);
    expect((await f.brand.owner.context.request.get(`/api/v1${pp}`)).status()).toBe(404);
  }finally{await f.close();}
});

test('both parties open the creative workspace from the existing confirmed project without a new primary menu',async({browser})=>{
  const f=await creativeFixture(browser);
  try{
    for(const user of [f.owner,f.brand.owner]){
      const wid=user===f.owner?f.cw.id:f.brand.ws.id,page=await user.context.newPage();
      await page.goto(`/app/${wid}/projects/${f.coop.project_id}`);
      await expect(page.getByRole('link',{name:'策划与分镜',exact:true})).toBeVisible({timeout:5000});
      await page.getByRole('link',{name:'策划与分镜',exact:true}).click();
      await expect(page).toHaveURL(new RegExp(`/app/${wid}/projects/${f.coop.project_id}/creative$`));
      await expect(page.getByRole('heading',{name:'策划与分镜',exact:true})).toBeVisible();
      await expect(page.getByRole('link',{name:'返回合作项目',exact:true})).toBeVisible();
    }
  }finally{await f.close();}
});

test('members author scripts and shots while managers submit, brand requests a new version and confirms before task association',async({browser})=>{
  test.setTimeout(120000);const f=await creativeFixture(browser);
  try{
    const cp=`${f.pp}/creative`,bp=`${f.bp}/creative`,url=(wid:string)=>`/app/${wid}/projects/${f.coop.project_id}/creative`;
    const member=await f.member.context.newPage();await member.goto(url(f.cw.id));
    await member.getByLabel('方案标题',{exact:true}).fill('山间灯光 · 拍摄方案');
    await member.getByLabel('创意概述',{exact:true}).fill('先交代环境，再突出材质，始终保留真实外观。');
    await member.getByRole('button',{name:'新增脚本段',exact:true}).click();
    await member.getByLabel('脚本段 1 标题',{exact:true}).fill('开场：周末出发');
    await member.getByLabel('脚本段 1 正文',{exact:true}).fill('环境建立，商品完整出现在帐篷入口。');
    await member.getByLabel('脚本段 1 口播',{exact:true}).fill('将光带进山间。');
    await member.getByRole('button',{name:'新增分镜',exact:true}).click();
    await member.getByLabel('镜头 1 标题',{exact:true}).fill('商品与环境全景');
    await member.getByLabel('镜头 1 画面',{exact:true}).fill('商品在画面前景，环境保持自然比例。');
    await member.getByLabel('镜头 1 口播',{exact:true}).fill('周末，向山而行。');
    await member.getByRole('checkbox',{name:'镜头 1 参考图 reference.jpg',exact:true}).check();
    await member.getByRole('button',{name:'保存草稿',exact:true}).click();
    await member.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await creativeJson(f.member.context,cp)).version).toBe(0);
    await member.getByRole('button',{name:'保存草稿',exact:true}).click();
    await member.getByRole('alertdialog').getByRole('button',{name:'确认保存',exact:true}).click();
    await expect(member.getByRole('alertdialog')).toHaveCount(0);
    await member.reload();await expect(member.getByLabel('镜头 1 画面',{exact:true})).toHaveValue('商品在画面前景，环境保持自然比例。');
    await expect(member.getByRole('button',{name:'提交品牌审核',exact:true})).toHaveCount(0);
    expect((await creativeJson(f.brand.owner.context,bp)).draft).toBeNull();
    await capture(member,'creative-editor-real');
    const owner=await f.owner.context.newPage();await owner.goto(url(f.cw.id));
    await owner.getByRole('button',{name:'提交品牌审核',exact:true}).click();
    await owner.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await creativeJson(f.owner.context,cp)).revisions).toHaveLength(0);
    await owner.getByRole('button',{name:'提交品牌审核',exact:true}).click();
    await owner.getByRole('alertdialog').getByRole('button',{name:'确认提交',exact:true}).click();
    await expect(owner.getByRole('alertdialog')).toHaveCount(0);
    const brand=await f.brand.owner.context.newPage();await brand.goto(url(f.brand.ws.id));
    await expect(brand.getByLabel('审核说明',{exact:true})).toBeVisible();
    await capture(brand,'creative-review-pending-real');
    await brand.getByLabel('审核说明',{exact:true}).fill('增加商品与人物的比例关系。');
    await brand.getByRole('button',{name:'要求修改',exact:true}).click();
    await brand.getByRole('alertdialog').getByRole('button',{name:'确认要求修改',exact:true}).click();
    await expect(brand.getByRole('alertdialog')).toHaveCount(0);
    await member.reload();await member.getByLabel('镜头 1 画面',{exact:true}).fill('人物在帐篷入口，商品比例按真实外观绘制。');
    await member.getByRole('button',{name:'保存草稿',exact:true}).click();await member.getByRole('alertdialog').getByRole('button',{name:'确认保存',exact:true}).click();await expect(member.getByRole('alertdialog')).toHaveCount(0);
    await owner.reload();await owner.getByRole('button',{name:'提交品牌审核',exact:true}).click();await owner.getByRole('alertdialog').getByRole('button',{name:'确认提交',exact:true}).click();await expect(owner.getByRole('alertdialog')).toHaveCount(0);
    await brand.reload();await brand.getByLabel('审核说明',{exact:true}).fill('按版本2执行。');await brand.getByRole('button',{name:'确认方案',exact:true}).click();await capture(brand,'creative-review-confirm-real');await brand.getByRole('alertdialog').getByRole('button',{name:'确认方案',exact:true}).click();await expect(brand.getByRole('alertdialog')).toHaveCount(0);
    await capture(brand,'creative-confirmed-real');
    let project=await creativeJson(f.owner.context,f.pp);
    const task=await creativeJson(f.owner.context,`${f.pp}/tasks`,'POST',{project_version:project.version,title:'依据已确认镜头准备拍摄',specification:'构造测试',assignee_id:f.member.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
    const current=await creativeJson(f.owner.context,cp),revision=current.revisions[0];
    await owner.reload();await owner.getByLabel('查看版本').selectOption(revision.id);
    await owner.getByLabel('关联条目').selectOption(revision.content.shots[0].id);
    await owner.getByLabel('制作任务',{exact:false}).selectOption(task.id);
    await owner.getByRole('button',{name:'关联任务',exact:true}).click();await owner.getByRole('alertdialog').getByRole('button',{name:'确认关联',exact:true}).click();await expect(owner.getByRole('alertdialog')).toHaveCount(0);
    expect((await creativeJson(f.owner.context,cp)).task_links).toHaveLength(1);
    await capture(owner,'creative-task-link-real');
    project=await creativeJson(f.owner.context,f.pp);expect(project.deliverables[0].accepted_quantity).toBe(0);
  }finally{await f.close();}
});
