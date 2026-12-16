import {test,expect,type Browser,type BrowserContext} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {account,fixture,headers,capture} from './helpers/roles';

async function request(context:BrowserContext,path:string,method='GET',data?:unknown) {
  const response=await context.request.fetch(`/api/v1${path}`,{method,headers,data});
  expect(response.ok(),`${method} ${path}: ${response.status()}`).toBeTruthy();
  return response.json();
}
async function setup(browser:Browser) {
  const brand=await fixture(browser);
  const creator=await account(browser,'变更验收创作者');
  const workspace=await request(creator.context,'/workspaces','POST',{name:'变更验收创作团队',kind:'creator'});
  let brief=await brand.post(`${brand.base}/briefs`,{brand_id:brand.brand.id,title:'双边增项验收 · 演示',objective:'商品图片',audience:'',requirements:'两张商品图片',channel:'website',content_type:'image',quantity:2,due_date:'2028-01-20',budget_minor:20000});
  brief=await request(brand.owner.context,`${brand.base}/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
  let cooperation=await request(brand.owner.context,`${brand.wp}/cooperations`,'POST',{brief_id:brief.id,partner_id:brand.partner.id,creator_workspace_id:workspace.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[]});
  const path=`/workspaces/${workspace.id}/cooperations/${cooperation.id}`;
  cooperation=await request(creator.context,`${path}/respond`,'POST',{version:cooperation.version,decision:'accepted'});
  cooperation=await request(creator.context,`${path}/quotes`,'POST',{version:cooperation.version,amount_minor:15000,due_date:'2028-01-19',scope:'两张商品图片',revision_limit:2,notes:'构造验收，非真实交易'});
  cooperation=await request(creator.context,`${path}/quotes/${cooperation.quotes[0].id}/submit`,'POST',{version:cooperation.version});
  cooperation=await request(brand.owner.context,`${brand.wp}/cooperations/${cooperation.id}/quotes/${cooperation.quotes[0].id}/confirm`,'POST',{version:cooperation.version,brief_version:brief.version,quote_version:cooperation.quotes[0].version});
  return {brand,creator,workspace,cooperation,path,brandPath:`${brand.wp}/cooperations/${cooperation.id}`};
}

test('bilateral proposal requires separate confirmations and exposes current terms to both teams',async({browser})=>{
  test.setTimeout(120000);
  const f=await setup(browser);
  try {
    const bp=await f.brand.owner.context.newPage();
    await bp.goto(`/app/${f.brand.ws.id}/cooperations/${f.cooperation.id}`);
    await bp.getByRole('link',{name:'合作变更',exact:true}).click();
    await expect(bp.getByRole('heading',{name:'合作变更',exact:true})).toBeVisible();
    await bp.getByRole('button',{name:'提出变更',exact:true}).click();
    await bp.getByLabel('变更标题',{exact:true}).fill('增加一张细节图');
    await bp.getByLabel('变更原因',{exact:true}).fill('新增渠道需要近景');
    await bp.getByLabel('变更后完整范围',{exact:true}).fill('原两张商品图片，加一张细节图');
    await bp.getByLabel('费用差额（元）',{exact:true}).fill('50');
    await bp.getByLabel('变更后交付日',{exact:true}).fill('2028-01-22');
    await bp.getByRole('button',{name:'添加交付项',exact:true}).click();
    await bp.getByLabel('新增项1名称',{exact:true}).fill('细节图');
    await bp.getByLabel('新增项1数量',{exact:true}).fill('1');
    await bp.getByRole('button',{name:'提交变更提议',exact:true}).click();
    await bp.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await request(f.brand.owner.context,`${f.brandPath}/changes`)).total).toBe(0);
    await bp.getByRole('button',{name:'提交变更提议',exact:true}).click();
    await bp.getByRole('alertdialog').getByRole('button',{name:'确认提出变更',exact:true}).click();
    await expect(bp.getByRole('heading',{name:'增加一张细节图',exact:true})).toBeVisible();
    await expect(bp.getByText('品牌方待确认',{exact:true})).toBeVisible();
    await bp.getByRole('button',{name:'确认本方同意',exact:true}).click();
    await bp.getByRole('alertdialog').getByRole('button',{name:'确认本方同意',exact:true}).click();
    await expect(bp.getByText('品牌方已确认',{exact:true})).toBeVisible();
    let project=await request(f.brand.owner.context,`${f.brand.base}/projects/${f.cooperation.project_id}`);
    expect(project.amount_minor).toBe(15000);expect(project.deliverables).toHaveLength(1);
    expect(project.archive_blockers).toContain('pending_changes');
    await capture(bp,'bilateral-brand-pending');
    const cp=await f.creator.context.newPage();
    await cp.goto(`/app/${f.workspace.id}/cooperations/${f.cooperation.id}/changes`);
    await expect(cp.getByText('品牌方已确认',{exact:true})).toBeVisible();
    await cp.getByRole('button',{name:'确认本方同意',exact:true}).click();
    await cp.getByRole('alertdialog').getByRole('button',{name:'确认本方同意',exact:true}).click();
    await expect(cp.getByText('已生效',{exact:true})).toBeVisible();
    project=await request(f.brand.owner.context,`${f.brand.base}/projects/${f.cooperation.project_id}`);
    expect(project.amount_minor).toBe(20000);expect(project.deliverables).toHaveLength(2);
    expect(project.due_date).toBe('2028-01-22');
    const current=await request(f.creator.context,`/workspaces/${f.workspace.id}/production/projects/${project.id}`);
    expect(current.scope).toBe('原两张商品图片，加一张细节图');
    await capture(cp,'bilateral-creator-applied');
    await cp.setViewportSize({width:1440,height:900});
    await cp.getByRole('link',{name:'返回合作项目',exact:true}).click();
    await expect(cp.getByText('原两张商品图片，加一张细节图',{exact:true})).toBeVisible();
    const production=`/workspaces/${f.workspace.id}/production/projects/${project.id}`;
    const brandProject=`${f.brand.base}/projects/${project.id}`;
    for(const item of current.deliverables) {
      const latest=await request(f.creator.context,production);
      let task=await request(f.creator.context,`${production}/tasks`,'POST',{project_version:latest.version,title:`增项后制作验收 ${item.title}`,assignee_id:f.creator.user.id,due_date:latest.due_date,deliverable_id:item.id});
      const ids=[];
      for(let i=0;i<item.required_quantity;i++) {
        const image=await f.creator.context.request.post(`/api/v1${production}/uploads`,{headers,multipart:{file:{name:`demo-${i}.jpg`,mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/mountain.jpg')}}});
        expect(image.status()).toBe(201);ids.push((await image.json()).id);
      }
      task=await request(f.creator.context,`${production}/tasks/${task.id}/draft`,'POST',{version:task.version,note:'构造占位图，仅验收数量与业务链',declared_quantity:item.required_quantity,media_ids:ids});
      task=await request(f.creator.context,`${production}/tasks/${task.id}/submit`,'POST',{version:task.version});
      const formal=(await request(f.brand.owner.context,`${brandProject}/tasks`)).items.find((row:{id:string})=>row.id===task.brand_task_id);
      await request(f.brand.owner.context,`${brandProject}/tasks/${formal.id}/submissions/${task.submissions.at(-1).id}/review`,'POST',{version:formal.version,decision:'accepted',comment:''});
    }
    const terms=await request(f.creator.context,`${f.path}/changes`);
    const pending=await request(f.creator.context,`${f.path}/changes`,'POST',{base_terms_version:terms.terms_version,title:'待撤回的改期提议',reason:'验收收尾阻碍',scope:terms.current_scope,delta_amount_minor:0,new_due_date:'2028-01-24',deliverables:[]});
    await cp.reload();
    await expect(cp.getByRole('button',{name:'确认本方收尾',exact:true})).toBeDisabled();
    await request(f.creator.context,`${f.path}/changes/${pending.id}/withdraw`,'POST',{version:pending.version});
    await cp.reload();
    await cp.getByRole('button',{name:'确认本方收尾',exact:true}).click();
    await cp.getByRole('alertdialog').getByRole('button',{name:'确认本方已完成',exact:true}).click();
    await expect(cp.getByText('本方已确认收尾',{exact:true})).toBeVisible();
    project=await request(f.brand.owner.context,brandProject);
    expect(project.archive_blockers).toEqual([]);
    await request(f.brand.owner.context,`${brandProject}/archive`,'POST',{version:project.version});
    await cp.reload();await expect(cp.getByText('合作已归档',{exact:true})).toBeVisible();
  } finally {await f.brand.owner.context.close();await f.creator.context.close();}
});

test('unsent proposal and rejection notes survive Back and row switching until explicit discard',async({browser})=>{
  const f=await setup(browser);
  try {
    const page=await f.brand.owner.context.newPage();
    const projectUrl=`/app/${f.brand.ws.id}/projects/${f.cooperation.project_id}`;
    const url=`/app/${f.brand.ws.id}/cooperations/${f.cooperation.id}/changes`;
    await page.goto(projectUrl);await page.goto(url);
    await page.getByRole('button',{name:'提出变更',exact:true}).click();
    await page.getByLabel('变更标题',{exact:true}).fill('浏览器返回仍保留');
    page.on('dialog',dialog=>dialog.accept());
    await page.goBack();await expect(page).toHaveURL(projectUrl);
    await page.goto(url);await expect(page.getByLabel('变更标题',{exact:true})).toHaveValue('浏览器返回仍保留');
    await page.getByRole('link',{name:'返回合作项目',exact:true}).click();
    const leave=page.getByRole('alertdialog',{name:'离开未提交的变更',exact:true});
    await expect(leave).toBeVisible();await leave.getByRole('button',{name:'取消',exact:true}).click();
    await page.getByRole('button',{name:'放弃填写',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'放弃填写',exact:true}).click();
    const terms=await request(f.brand.owner.context,`${f.brandPath}/changes`);
    for(const title of ['提议甲','提议乙'])await request(f.brand.owner.context,`${f.brandPath}/changes`,'POST',{base_terms_version:terms.terms_version,title,reason:'改期',scope:terms.current_scope,delta_amount_minor:0,new_due_date:'2028-01-24',deliverables:[]});
    await page.reload();
    const first=page.getByRole('article').filter({has:page.getByRole('heading',{name:'提议甲',exact:true})});
    const second=page.getByRole('article').filter({has:page.getByRole('heading',{name:'提议乙',exact:true})});
    await first.getByRole('button',{name:'拒绝变更',exact:true}).click();
    await first.getByLabel('拒绝原因',{exact:true}).fill('甲方案日期不合适');
    await second.getByRole('button',{name:'拒绝变更',exact:true}).click();
    await second.getByLabel('拒绝原因',{exact:true}).fill('乙方案需再核对');
    await first.getByRole('button',{name:'拒绝变更',exact:true}).click();
    await expect(first.getByLabel('拒绝原因',{exact:true})).toHaveValue('甲方案日期不合适');
    await page.getByRole('link',{name:'返回合作项目',exact:true}).click();
    await expect(leave).toBeVisible();await leave.getByRole('button',{name:'取消',exact:true}).click();
    await page.reload();
    await first.getByRole('button',{name:'拒绝变更',exact:true}).click();
    await expect(first.getByLabel('拒绝原因',{exact:true})).toHaveValue('甲方案日期不合适');
    await first.getByRole('button',{name:'提交拒绝',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认拒绝变更',exact:true}).click();
    await expect(first.getByText('已拒绝',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'清除未提交意见',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'放弃填写',exact:true}).click();
    await page.getByRole('link',{name:'返回合作项目',exact:true}).click();
    await expect(page).toHaveURL(projectUrl);
  } finally {await f.brand.owner.context.close();await f.creator.context.close();}
});

test('member proposes without confirming and viewer only reads bilateral history',async({browser})=>{
  const f=await setup(browser);
  const member=await f.brand.invite('member'),viewer=await f.brand.invite('viewer');
  try {
    const mp=await member.context.newPage();
    await mp.goto(`/app/${f.brand.ws.id}/cooperations/${f.cooperation.id}/changes`);
    await expect(mp.getByRole('button',{name:'提出变更',exact:true})).toBeVisible();
    const current=await request(member.context,`${f.brandPath}/changes`);
    const change=await request(member.context,`${f.brandPath}/changes`,'POST',{base_terms_version:current.terms_version,title:'成员拟定改期',reason:'资源安排',scope:'两张商品图片',delta_amount_minor:0,new_due_date:'2028-01-23',deliverables:[]});
    await mp.reload();
    await expect(mp.getByRole('heading',{name:'成员拟定改期',exact:true})).toBeVisible();
    await expect(mp.getByRole('button',{name:'确认本方同意',exact:true})).toHaveCount(0);
    await expect(mp.getByRole('button',{name:'撤回提议',exact:true})).toBeVisible();
    expect((await member.context.request.post(`/api/v1${f.brandPath}/changes/${change.id}/confirm`,{headers,data:{version:change.version}})).status()).toBe(403);
    const vp=await viewer.context.newPage();await vp.goto(mp.url());
    await expect(vp.getByRole('heading',{name:'成员拟定改期',exact:true})).toBeVisible();
    for(const name of ['提出变更','确认本方同意','拒绝变更','撤回提议']) await expect(vp.getByRole('button',{name,exact:true})).toHaveCount(0);
    await capture(vp,'bilateral-viewer');
  } finally {for(const user of [f.brand.owner,f.creator,member,viewer])await user.context.close();}
});

test('restored rejection notes do not trap history pagination',async({browser})=>{
  const f=await setup(browser);
  try {
    const terms=await request(f.brand.owner.context,`${f.brandPath}/changes`);
    for(let index=0;index<25;index++)await request(f.brand.owner.context,`${f.brandPath}/changes`,'POST',{base_terms_version:terms.terms_version,title:`分页提议${index}`,reason:'分页验收',scope:terms.current_scope,delta_amount_minor:1,new_due_date:null,deliverables:[]});
    const page=await f.brand.owner.context.newPage();
    const url=`/app/${f.brand.ws.id}/cooperations/${f.cooperation.id}/changes`;
    await page.goto(`${url}?offset=24`);
    const row=page.getByRole('article').filter({has:page.getByRole('heading',{name:'分页提议0',exact:true})});
    await row.getByRole('button',{name:'拒绝变更',exact:true}).click();
    await row.getByLabel('拒绝原因',{exact:true}).fill('跨页仍保留的拒绝意见');
    await page.getByRole('button',{name:'上一页变更',exact:true}).click();
    await expect(page.getByRole('heading',{name:'分页提议24',exact:true})).toBeVisible();
    page.on('dialog',dialog=>dialog.accept());await page.reload();
    await page.getByRole('button',{name:'下一页变更',exact:true}).click();
    await row.getByRole('button',{name:'拒绝变更',exact:true}).click();
    await expect(row.getByLabel('拒绝原因',{exact:true})).toHaveValue('跨页仍保留的拒绝意见');
  } finally {await f.brand.owner.context.close();await f.creator.context.close();}
});
