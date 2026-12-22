import {test,expect} from '@playwright/test';
import {fixture,account,headers,capture} from './helpers/roles';
import {readFile} from 'node:fs/promises';

async function body(context:import('@playwright/test').BrowserContext,path:string,method='GET',data?:unknown) {
  const response=await context.request.fetch(`/api/v1${path}`,{method,headers,data});
  expect(response.ok(),`${method} ${path}: ${response.status()}`).toBeTruthy();return response.json();
}

async function creatorFixture(browser:import('@playwright/test').Browser) {
  const brand=await fixture(browser),owner=await account(browser,'阶段验收创作者所有者');
  const cw=await body(owner.context,'/workspaces','POST',{name:'阶段管理构造团队',kind:'creator'}),wp=`/workspaces/${cw.id}`;
  async function join(role:'member'|'viewer') {
    const user=await account(browser,`阶段验收${role}`),invitation=await body(owner.context,`${wp}/invitations`,'POST',{email:user.email,role});
    await body(user.context,'/invitations/accept','POST',{token:invitation.token});return user;
  }
  const member=await join('member'),viewer=await join('viewer');
  let brief=await brand.post(`${brand.base}/briefs`,{brand_id:brand.brand.id,title:'阶段管理两张图片 · 构造',requirements:'构造验收凭证',objective:'阶段管理验收',audience:'',channel:'website',content_type:'image',quantity:2,due_date:'2028-01-20',budget_minor:20000});
  brief=await body(brand.owner.context,`${brand.base}/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
  let coop=await body(brand.owner.context,`${brand.wp}/cooperations`,'POST',{brief_id:brief.id,partner_id:brand.partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[]});
  const cpath=`${wp}/cooperations/${coop.id}`;
  coop=await body(owner.context,`${cpath}/respond`,'POST',{version:coop.version,decision:'accepted'});
  coop=await body(owner.context,`${cpath}/quotes`,'POST',{version:coop.version,quantity:2,amount_minor:15000,due_date:'2028-01-19',scope:'两张图片 · 构造验收',revision_limit:2,notes:'测试数据'});
  coop=await body(owner.context,`${cpath}/quotes/${coop.quotes[0].id}/submit`,'POST',{version:coop.version});
  const quote=coop.quotes[0];
  coop=await body(brand.owner.context,`${brand.wp}/cooperations/${coop.id}/quotes/${quote.id}/confirm`,'POST',{version:coop.version,brief_version:brief.version,quote_version:quote.version});
  return {brand,owner,member,viewer,cw,wp,coop,pp:`${wp}/production/projects/${coop.project_id}`,bp:`${brand.base}/projects/${coop.project_id}`};
}

test('creator stages stay private while member board, draft guard and real brand acceptance feed delivery milestone completion',async({browser})=>{
  test.setTimeout(120000);
  const f=await creatorFixture(browser);
  try {
    let project=await body(f.owner.context,f.pp);
    const task=await body(f.owner.context,`${f.pp}/tasks`,'POST',{project_version:project.version,title:'本人制作两张图 · 构造',specification:'测试凭证',assignee_id:f.member.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
    project=await body(f.owner.context,f.pp);
    await body(f.owner.context,`${f.pp}/tasks`,'POST',{project_version:project.version,title:'其他人的准备任务 · 构造',assignee_id:f.owner.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
    project=await body(f.owner.context,f.pp);
    await body(f.owner.context,`${f.pp}/milestones`,'POST',{request_id:crypto.randomUUID(),project_version:project.version,title:'团队内部拍摄准备 · 私有构造',description:'本方准备安排',kind:'checkpoint',due_date:'2028-01-17',task_ids:[task.id],deliverable_ids:[]});
    project=await body(f.owner.context,f.pp);
    let milestone=await body(f.owner.context,`${f.pp}/milestones`,'POST',{request_id:crypto.randomUUID(),project_version:project.version,title:'两张图片正式验收 · 构造',description:'实际数量达标',kind:'acceptance',due_date:'2028-01-19',task_ids:[task.id],deliverable_ids:[project.deliverables[0].id]});
    project=await body(f.owner.context,f.pp);
    milestone=await body(f.owner.context,`${f.pp}/milestones/${milestone.id}/start`,'POST',{project_version:project.version,version:milestone.version,note:''});
    const cp=await f.owner.context.newPage();await cp.goto(`/app/${f.cw.id}/projects/${f.coop.project_id}?view=milestones`);
    await expect(cp.getByRole('button',{name:'完成两张图片正式验收 · 构造',exact:true})).toBeDisabled();
    const mp=await f.member.context.newPage();await mp.goto(`/app/${f.cw.id}/projects/${f.coop.project_id}?view=board`);
    await mp.getByLabel('移动任务 本人制作两张图 · 构造',{exact:true}).selectOption('in_progress');
    await mp.getByRole('alertdialog').getByRole('button',{name:'确认移动任务',exact:true}).click();
    await expect(mp.getByRole('region',{name:'任务看板',exact:true}).locator('[data-board-column="in_progress"]')).toContainText(task.title);
    await expect(mp.getByLabel('移动任务 其他人的准备任务 · 构造',{exact:true})).toHaveCount(0);
    await capture(mp,'creator-task-board-real');
    await mp.getByRole('button',{name:`打开任务 ${task.title}`,exact:true}).click();
    await mp.getByLabel('交付说明',{exact:true}).fill('这是一份尚未保存的制作说明');
    await mp.getByRole('tab',{name:'里程碑',exact:true}).click();
    await mp.getByRole('alertdialog',{name:'离开未保存的制作草稿',exact:true}).getByRole('button',{name:'取消',exact:true}).click();
    await expect(mp.getByLabel('交付说明',{exact:true})).toHaveValue('这是一份尚未保存的制作说明');
    await mp.getByRole('tab',{name:'里程碑',exact:true}).click();
    await mp.getByRole('alertdialog').getByRole('button',{name:'放弃修改并离开',exact:true}).click();
    await expect(mp.getByRole('heading',{name:'本方里程碑',exact:true})).toBeVisible();
    await expect(mp.getByRole('button',{name:'新建里程碑',exact:true})).toHaveCount(0);
    const bp=await f.brand.owner.context.newPage();await bp.goto(`/app/${f.brand.ws.id}/projects/${f.coop.project_id}?view=board`);
    await expect(bp.getByRole('region',{name:'任务看板',exact:true})).toBeVisible();
    await expect(bp.getByRole('tab',{name:'里程碑',exact:true})).toHaveCount(0);
    await expect(bp.getByText('团队内部拍摄准备 · 私有构造',{exact:true})).toHaveCount(0);
    expect((await f.brand.owner.context.request.get(`/api/v1${f.pp}/milestones`)).status()).toBe(404);
    const media=[];
    for(const name of ['mountain.jpg','forest.jpg']) {
      const response=await f.owner.context.request.post(`/api/v1${f.pp}/uploads`,{headers,multipart:{file:{name,mimeType:'image/jpeg',buffer:await readFile(`apps/web/public/design-lab/${name}`)}}});
      expect(response.status()).toBe(201);media.push((await response.json()).id);
    }
    project=await body(f.owner.context,f.pp);
    let current=project.tasks.find((row:{id:string})=>row.id===task.id);
    current=await body(f.owner.context,`${f.pp}/tasks/${task.id}/draft`,'POST',{version:current.version,note:'构造正式凭证',declared_quantity:2,media_ids:media});
    current=await body(f.owner.context,`${f.pp}/tasks/${task.id}/submit`,'POST',{version:current.version});
    const formalTasks=await body(f.brand.owner.context,`${f.bp}/tasks`),formal=formalTasks.items.find((row:{id:string})=>row.id===current.brand_task_id);
    await body(f.brand.owner.context,`${f.bp}/tasks/${formal.id}/submissions/${current.submissions[0].id}/review`,'POST',{version:formal.version,decision:'accepted',comment:'两张测试凭证通过'});
    await cp.reload();await cp.getByRole('button',{name:'完成两张图片正式验收 · 构造',exact:true}).click();
    const modal=cp.getByRole('dialog',{name:'完成里程碑',exact:true});await modal.getByLabel('核对说明',{exact:true}).fill('品牌已验收两张图片，阶段数量核对完成');
    await modal.getByRole('button',{name:'核对并继续',exact:true}).click();
    await cp.getByRole('alertdialog').getByRole('button',{name:'确认完成',exact:true}).click();await expect(modal).toHaveCount(0);
    await expect.poll(async()=>{const phases=await body(f.owner.context,`${f.pp}/milestones`);return phases.items.find((row:{id:string})=>row.id===milestone.id).status;}).toBe('completed');
    project=await body(f.owner.context,f.pp);expect(project.creator_completed_at).toBeNull();expect(project.status).toBe('active');
    await capture(cp,'creator-milestones-real');
    const vp=await f.viewer.context.newPage();await vp.goto(cp.url());await expect(vp.getByRole('heading',{name:'本方里程碑',exact:true})).toBeVisible();
    await expect(vp.getByRole('button',{name:'新建里程碑',exact:true})).toHaveCount(0);
  } finally {for(const user of [f.brand.owner,f.owner,f.member,f.viewer])await user.context.close();}
});

test('internal milestones record preparation separately from actual delivery acceptance and retain reopen history',async({browser})=>{
  const f=await fixture(browser),member=await f.invite('member'),viewer=await f.invite('viewer');
  try {
    const task=await f.task('主图拍摄 · 阶段关联',f.owner.user.id);
    const base=`${f.base}/projects/${f.project.id}`;
    const page=await f.owner.context.newPage();await page.goto(`/app/${f.ws.id}/projects/${f.project.id}?view=milestones`);
    await page.getByRole('button',{name:'新建里程碑',exact:true}).click();
    const editor=page.getByRole('dialog',{name:'新建里程碑',exact:true});
    await editor.getByLabel('阶段名称',{exact:true}).fill('拍摄准备 · 里程碑验收');
    await editor.getByLabel('阶段目标',{exact:true}).fill('核对商品规范与拍摄清单');
    await editor.getByLabel('目标日',{exact:true}).fill('2028-01-18');
    await editor.getByLabel(task.title,{exact:true}).check();
    await editor.getByRole('button',{name:'核对并保存',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await body(f.owner.context,`${base}/milestones`)).total).toBe(0);
    await editor.getByRole('button',{name:'核对并保存',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认创建',exact:true}).click();
    await expect(editor).toHaveCount(0);
    await page.getByRole('button',{name:'开始拍摄准备 · 里程碑验收',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认开始',exact:true}).click();
    await page.getByRole('button',{name:'完成拍摄准备 · 里程碑验收',exact:true}).click();
    let note=page.getByRole('dialog',{name:'完成里程碑',exact:true});
    await note.getByLabel('核对说明',{exact:true}).fill('已核对品牌规范与实物清单，进入拍摄。');
    await note.getByRole('button',{name:'核对并继续',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认完成',exact:true}).click();
    await expect(note).toHaveCount(0);
    let saved=await body(f.owner.context,base);
    expect(saved.deliverables[0].accepted_quantity).toBe(0);
    expect((await body(f.owner.context,`${base}/tasks`)).items.find((row:{id:string})=>row.id===task.id).status).toBe('todo');
    await page.getByRole('button',{name:'重新打开拍摄准备 · 里程碑验收',exact:true}).click();
    note=page.getByRole('dialog',{name:'重新打开里程碑',exact:true});
    await note.getByLabel('操作原因',{exact:true}).fill('补充核对新增参考说明');
    await note.getByRole('button',{name:'核对并继续',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认重新打开',exact:true}).click();
    await expect(note).toHaveCount(0);
    await expect(page.getByText(/上次完成核对/)).toBeVisible();
    saved=await body(f.owner.context,base);
    let stage=await body(f.owner.context,`${base}/milestones`,'POST',{request_id:crypto.randomUUID(),project_version:saved.version,title:'成片数量验收 · 构造',description:'两张成片齐全',kind:'acceptance',due_date:'2028-01-19',task_ids:[task.id],deliverable_ids:[saved.deliverables[0].id]});
    saved=await body(f.owner.context,base);
    stage=await body(f.owner.context,`${base}/milestones/${stage.id}/start`,'POST',{project_version:saved.version,version:stage.version,note:''});
    await page.reload();
    await expect(page.getByRole('button',{name:'完成成片数量验收 · 构造',exact:true})).toBeDisabled();
    await expect(page.getByText('关联交付项尚未足量验收',{exact:true})).toBeVisible();
    await capture(page,'project-milestones-real');
    for(const user of [member,viewer]) {
      const other=await user.context.newPage();await other.goto(page.url());
      await expect(other.getByRole('heading',{name:'本方里程碑',exact:true})).toBeVisible();
      await expect(other.getByRole('button',{name:'新建里程碑',exact:true})).toHaveCount(0);
      const r=await user.context.request.post(`/api/v1${base}/milestones/${stage.id}/complete`,{headers,data:{project_version:(await body(f.owner.context,base)).version,version:stage.version,note:'伪造确认'}});
      expect(r.status()).toBe(403);
    }
  } finally {for(const user of [f.owner,member,viewer])await user.context.close();}
});

test('board conflict keeps old confirmation disabled and refreshes before explicit retry without overwriting task text',async({browser})=>{
  const f=await fixture(browser);
  try {
    let task=await f.task('原任务标题 · 冲突',f.owner.user.id);
    const base=`${f.base}/projects/${f.project.id}`;
    const page=await f.owner.context.newPage();await page.goto(`/app/${f.ws.id}/projects/${f.project.id}?view=board`);
    const board=page.getByRole('region',{name:'任务看板',exact:true});
    await board.locator(`[data-task-id="${task.id}"]`).dragTo(board.locator('[data-board-column="in_progress"]'));
    await expect(page.getByRole('alertdialog',{name:'移动任务',exact:true})).toBeVisible();
    task=await body(f.owner.context,`${base}/tasks/${task.id}`,'PATCH',{version:task.version,title:'他处已修订任务标题'});
    await page.getByRole('alertdialog').getByRole('button',{name:'确认移动任务',exact:true}).click();
    await expect(page.getByRole('alertdialog').getByRole('button',{name:'确认移动任务',exact:true})).toBeDisabled();
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    await board.getByLabel('移动任务 他处已修订任务标题',{exact:true}).selectOption('in_progress');
    await page.getByRole('alertdialog').getByRole('button',{name:'确认移动任务',exact:true}).click();
    await expect(board.locator('[data-board-column="in_progress"]')).toContainText('他处已修订任务标题');
    const tasks=await body(f.owner.context,`${base}/tasks`);
    expect(tasks.items.find((row:{id:string})=>row.id===task.id)).toMatchObject({title:'他处已修订任务标题',status:'in_progress'});
    await page.getByRole('tab',{name:'列表',exact:true}).click();
    await expect(page.getByRole('button',{name:'打开任务 他处已修订任务标题',exact:true})).toBeVisible();
  } finally {await f.owner.context.close();}
});

test('brand task board preserves real state and requires confirmation for movement, cancellation writes nothing',async({browser})=>{
  const f=await fixture(browser),viewer=await f.invite('viewer');
  try {
    const task=await f.task('主图制作 · 看板验收',f.owner.user.id);
    const page=await f.owner.context.newPage();
    await page.goto(`/app/${f.ws.id}/projects/${f.project.id}?view=board`);
    await expect(page.getByRole('tab',{name:'看板',exact:true})).toHaveAttribute('aria-selected','true');
    const board=page.getByRole('region',{name:'任务看板',exact:true});
    await expect(board.locator('[data-board-column]')).toHaveCount(5);
    const move=board.getByLabel(`移动任务 ${task.title}`,{exact:true});
    await move.selectOption('in_progress');
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    let saved=(await (await f.owner.context.request.get(`/api/v1${f.base}/projects/${f.project.id}/tasks`)).json()).items.find((t:{id:string})=>t.id===task.id);
    expect(saved.status).toBe('todo');
    await move.selectOption('in_progress');
    await page.getByRole('alertdialog').getByRole('button',{name:'确认移动任务',exact:true}).click();
    await expect(board.locator('[data-board-column="in_progress"]')).toContainText(task.title);
    await page.reload();await expect(page.getByRole('tab',{name:'看板',exact:true})).toHaveAttribute('aria-selected','true');
    saved=(await (await f.owner.context.request.get(`/api/v1${f.base}/projects/${f.project.id}/tasks`)).json()).items.find((t:{id:string})=>t.id===task.id);
    expect(saved.status).toBe('in_progress');
    await capture(page,'project-task-board');
    const vp=await viewer.context.newPage();await vp.goto(page.url());
    await expect(vp.getByRole('region',{name:'任务看板',exact:true})).toBeVisible();
    await expect(vp.getByLabel(`移动任务 ${task.title}`,{exact:true})).toHaveCount(0);
    expect((await viewer.context.request.patch(`/api/v1${f.base}/projects/${f.project.id}/tasks/${task.id}`,{headers,data:{version:saved.version,status:'todo'}})).status()).toBe(403);
  } finally {await f.owner.context.close();await viewer.context.close();}
});
