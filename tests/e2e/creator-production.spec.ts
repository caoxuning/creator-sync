import {test,expect,type Browser,type BrowserContext,type Page,type Locator} from '@playwright/test';
import {account,fixture,headers} from './helpers/roles';

async function json(context:BrowserContext,path:string,method='GET',data?:unknown) {
  const response=await context.request.fetch(`/api/v1${path}`,{method,headers,data});
  expect(response.ok(),`${method} ${path}: ${response.status()}`).toBeTruthy();
  return response.json();
}
async function setup(browser:Browser) {
  const brand=await fixture(browser);
  const owner=await account(browser,'创作团队所有者');
  const cw=await json(owner.context,'/workspaces','POST',{name:'光合创作 · 制作交付验收',kind:'creator',description:'独立构造场景，非真实合作'});
  const wp=`/workspaces/${cw.id}`;
  async function join(role:'admin'|'member'|'viewer') {
    const user=await account(browser,`创作团队${role}`);
    const invite=await json(owner.context,`${wp}/invitations`,'POST',{email:user.email,role});
    await json(user.context,'/invitations/accept','POST',{token:invite.token});
    return user;
  }
  const admin=await join('admin'),member=await join('member'),viewer=await join('viewer');
  let brief=await brand.post(`${brand.base}/briefs`,{brand_id:brand.brand.id,title:'新品主视觉 · 双方制作交付验收',objective:'展示真实外观',audience:'户外消费者',requirements:'两张商品主视觉图片；演示图片仅为测试凭证，非真实创作。',channel:'website',content_type:'image',quantity:2,due_date:'2028-01-20',budget_minor:20000});
  brief=await json(brand.owner.context,`${brand.base}/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
  let coop=await json(brand.owner.context,`${brand.wp}/cooperations`,'POST',{brief_id:brief.id,partner_id:brand.partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[]});
  const cpath=`${wp}/cooperations/${coop.id}`;
  coop=await json(owner.context,`${cpath}/respond`,'POST',{version:coop.version,decision:'accepted'});
  coop=await json(owner.context,`${cpath}/quotes`,'POST',{version:coop.version,amount_minor:15000,due_date:'2028-01-19',scope:'两张主视觉图片，含两轮修改。',revision_limit:2,notes:'【演示】非真实报价'});
  coop=await json(owner.context,`${cpath}/quotes/${coop.quotes[0].id}/submit`,'POST',{version:coop.version});
  const quote=coop.quotes[0];
  coop=await json(brand.owner.context,`${brand.wp}/cooperations/${coop.id}/quotes/${quote.id}/confirm`,'POST',{version:coop.version,brief_version:brief.version,quote_version:quote.version});
  return {brand,owner,admin,member,viewer,cw,wp,coop,pp:`${wp}/production/projects/${coop.project_id}`,bp:`${brand.base}/projects/${coop.project_id}`};
}
async function capture(page:Page,name:string,target?:Locator) {
  for(const width of [1440,1024,390]) {
    await page.setViewportSize({width,height:900});
    await page.evaluate(async()=>{await document.fonts.ready;if(document.activeElement instanceof HTMLElement)document.activeElement.blur();window.scrollTo(0,0);});
    if(target)await target.scrollIntoViewIfNeeded();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    await page.screenshot({path:`.runtime/roles/${name}-${width}.png`,fullPage:true,animations:'disabled'});
  }
}

test('creator private draft becomes formal brand review, revision, quantity acceptance and bilateral closeout',async({browser})=>{
  test.setTimeout(120000);
  const f=await setup(browser);
  try {
    const cp=await f.owner.context.newPage();
    await cp.goto(`/app/${f.cw.id}/cooperations/${f.coop.id}`);
    await cp.getByRole('link',{name:'进入制作项目',exact:true}).click();
    await expect(cp.getByRole('heading',{name:'新品主视觉 · 双方制作交付验收',exact:true})).toBeVisible();
    await cp.getByRole('button',{name:'新建制作任务',exact:true}).click();
    const modal=cp.getByRole('dialog',{name:'新建制作任务',exact:true});
    await modal.getByLabel('任务名称',{exact:true}).fill('主视觉成片制作');
    await modal.getByLabel('制作负责人',{exact:true}).selectOption(f.member.user.id);
    await modal.getByLabel('制作要求',{exact:true}).fill('交付两张横版成片，核对商品外观。');
    await modal.getByRole('button',{name:'确认创建任务',exact:true}).click();
    await expect(modal).toHaveCount(0);
    let project=await json(f.owner.context,f.pp);
    const taskId=project.tasks[0].id;
    const taskUrl=`/app/${f.cw.id}/projects/${f.coop.project_id}?task=${taskId}`;
    const mp=await f.member.context.newPage();await mp.goto(taskUrl);
    await expect(mp.getByRole('button',{name:'正式提交交付',exact:true})).toHaveCount(0);
    await mp.getByLabel('交付说明',{exact:true}).fill('【演示草稿】两张视觉占位图，非真实商品交付。');
    for(const image of ['mountain.jpg','forest.jpg']) {
      await mp.getByLabel('上传制作图片',{exact:true}).setInputFiles(`apps/web/public/design-lab/${image}`);
      await expect(mp.getByRole('img',{name:image,exact:true}).first()).toBeVisible();
      await expect(mp.getByRole('button',{name:'保存制作草稿',exact:true})).toBeEnabled();
    }
    await mp.getByRole('button',{name:'保存制作草稿',exact:true}).click();
    await expect(mp.getByText('已保存于本方团队',{exact:true})).toBeVisible();
    expect((await json(f.brand.owner.context,`${f.bp}/tasks`)).total).toBe(0);
    const vp=await f.viewer.context.newPage();await vp.goto(taskUrl);
    await expect(vp.getByRole('heading',{name:'本方制作草稿',exact:true})).toBeVisible();
    await expect(vp.getByRole('button',{name:'保存制作草稿',exact:true})).toHaveCount(0);
    await expect(vp.getByRole('button',{name:'正式提交交付',exact:true})).toHaveCount(0);
    expect((await f.viewer.context.request.post(`/api/v1${f.pp}/tasks/${taskId}/submit`,{headers,data:{version:project.tasks[0].version}})).status()).toBe(403);
    await cp.reload();
    await expect(cp.getByRole('button',{name:'正式提交交付',exact:true})).toBeEnabled();
    await capture(cp,'creator-production-draft');
    await cp.setViewportSize({width:1440,height:900});
    await cp.getByRole('button',{name:'正式提交交付',exact:true}).click();
    await cp.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await json(f.brand.owner.context,`${f.bp}/tasks`)).total).toBe(0);
    await cp.getByRole('button',{name:'正式提交交付',exact:true}).click();
    await cp.getByRole('alertdialog').getByRole('button',{name:'确认提交品牌审阅',exact:true}).click();
    await expect(cp.getByText('已正式提交，等待品牌审阅',{exact:true})).toBeVisible();
    project=await json(f.owner.context,f.pp);
    const brandTask=project.tasks[0].brand_task_id;
    const bp=await f.brand.owner.context.newPage();
    await bp.goto(`/app/${f.brand.ws.id}/projects/${f.coop.project_id}?task=${brandTask}`);
    await expect(bp.getByRole('button',{name:'提交新版本',exact:true})).toHaveCount(0);
    const brandDetail=bp.getByRole('region',{name:'主视觉成片制作',exact:true});
    await expect(brandDetail.getByText('外部创作者负责',{exact:true})).toBeVisible();
    await expect(bp.getByRole('region',{name:'当前工作',exact:true})).toContainText('外部创作者负责');
    await expect(bp.getByRole('table',{name:'项目任务清单',exact:true})).toContainText('外部创作者负责');
    await bp.getByRole('tab',{name:'看板',exact:true}).click();
    await expect(bp.getByRole('region',{name:'任务看板',exact:true})).toContainText('外部创作者负责');
    await expect(bp.getByRole('combobox',{name:'筛选看板负责人',exact:true})).toHaveCount(0);
    await capture(bp,'external-responsibility-board',bp.getByRole('region',{name:'任务看板',exact:true}).getByText('外部创作者负责',{exact:true}));
    await bp.getByRole('tab',{name:'列表',exact:true}).click();
    await bp.getByRole('button',{name:'打开任务 主视觉成片制作',exact:true}).click();
    await expect(brandDetail.getByText('外部创作者负责',{exact:true})).toBeVisible();
    await capture(bp,'external-responsibility-detail');
    await bp.setViewportSize({width:1440,height:900});
    await bp.getByRole('button',{name:'退回修改',exact:true}).click();
    const review=bp.getByRole('dialog',{name:'退回修改',exact:true});
    await review.getByLabel('审核意见',{exact:true}).fill('请将首图构图说明写清楚，保留两张成片。');
    await review.getByRole('button',{name:'确认退回',exact:true}).click();
    await expect(review).toHaveCount(0);
    await cp.reload();await expect(cp.getByText('品牌要求修改 · 版本 1',{exact:true})).toBeVisible();
    await cp.getByLabel('交付说明',{exact:true}).fill('【演示修订】首图为全景，第二张为细节；两张占位图仅用于流程验收。');
    await cp.getByRole('button',{name:'保存制作草稿',exact:true}).click();
    await expect(cp.getByText('已保存于本方团队',{exact:true})).toBeVisible();
    await cp.getByRole('button',{name:'正式提交交付',exact:true}).click();
    await cp.getByRole('alertdialog').getByRole('button',{name:'确认提交品牌审阅',exact:true}).click();
    await expect(cp.getByText('已正式提交，等待品牌审阅',{exact:true})).toBeVisible();
    await bp.reload();await bp.getByRole('button',{name:'验收通过',exact:true}).click();
    await bp.getByRole('dialog',{name:'验收通过',exact:true}).getByRole('button',{name:'确认验收',exact:true}).click();
    await expect(bp.getByRole('dialog',{name:'验收通过',exact:true})).toHaveCount(0);
    const final=await json(f.owner.context,f.pp);
    expect(final.deliverables[0].accepted_quantity).toBe(2);
    expect(final.tasks[0].submissions).toHaveLength(2);
    expect((await json(f.brand.owner.context,f.bp)).archive_blockers).toContain('creator_completion_required');
    const ap=await f.admin.context.newPage();await ap.goto(`/app/${f.cw.id}/projects/${f.coop.project_id}`);
    await ap.getByRole('button',{name:'确认本方收尾',exact:true}).click();
    await ap.getByRole('alertdialog').getByRole('button',{name:'确认本方已完成',exact:true}).click();
    await expect(ap.getByText('本方已确认收尾',{exact:true})).toBeVisible();
    await capture(ap,'creator-production-complete');
    await bp.reload();await bp.getByRole('button',{name:'归档项目',exact:true}).click();
    await bp.getByRole('dialog',{name:'归档项目',exact:true}).getByRole('button',{name:'归档项目',exact:true}).click();
    await expect(bp.getByRole('dialog',{name:'归档项目',exact:true})).toHaveCount(0);
    await cp.reload();await expect(cp.getByText('合作已归档',{exact:true})).toBeVisible();
    await expect(cp.getByRole('button',{name:'正式提交交付',exact:true})).toHaveCount(0);
  } finally {for(const user of [f.owner,f.admin,f.member,f.viewer,f.brand.owner])await user.context.close();}
});

test('unsaved production survives cancelled navigation, refresh failure and workspace switching until explicit discard',async({browser})=>{
  const f=await setup(browser);
  try {
    const project=await json(f.owner.context,f.pp);
    const task=await json(f.owner.context,`${f.pp}/tasks`,'POST',{project_version:project.version,title:'脏草稿导航验收',specification:'只用于验收，不是真实任务',assignee_id:f.owner.user.id,due_date:project.due_date,deliverable_id:project.deliverables[0].id});
    const page=await f.owner.context.newPage();
    const url=`/app/${f.cw.id}/projects/${project.id}?task=${task.id}`;
    await page.goto(`/app/${f.cw.id}/projects`);
    await page.goto(url);
    await page.getByLabel('交付说明',{exact:true}).fill('尚未保存的重要制作说明');
    await expect(page.getByText('未保存修改',{exact:true})).toBeVisible();
    page.on('dialog',dialog=>dialog.accept());
    await page.goBack();
    await expect(page.getByRole('heading',{name:'我的项目',exact:true})).toBeVisible();
    await page.goto(url);
    await expect(page.getByLabel('交付说明',{exact:true})).toHaveValue('尚未保存的重要制作说明');
    const dialog=page.getByRole('alertdialog',{name:'离开未保存的制作草稿',exact:true});
    await page.getByRole('link',{name:'返回我的项目',exact:true}).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button',{name:'取消',exact:true}).click();
    await expect(page.getByLabel('交付说明',{exact:true})).toHaveValue('尚未保存的重要制作说明');
    await page.getByRole('link',{name:'合作约定',exact:true}).click();
    await expect(dialog).toBeVisible();await dialog.getByRole('button',{name:'取消',exact:true}).click();
    await page.getByLabel('切换工作区',{exact:true}).selectOption('');
    await expect(dialog).toBeVisible();await dialog.getByRole('button',{name:'取消',exact:true}).click();
    await page.getByRole('button',{name:'退出登录',exact:true}).click();
    await expect(dialog).toBeVisible();await dialog.getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.owner.context.request.get('/api/v1/auth/me')).status()).toBe(200);
    await page.route(`**/api/v1${f.pp}`,route=>route.fulfill({status:503,contentType:'application/json',body:'{"error":{"code":"database_unavailable"}}'}));
    await page.getByRole('button',{name:'刷新制作项目详情',exact:true}).click();
    await expect(page.getByRole('button',{name:'重试',exact:true})).toBeVisible();
    await expect(page.getByText('未保存的制作草稿仍保留',{exact:true})).toBeVisible();
    await page.getByRole('link',{name:'我的项目',exact:true}).click();
    await expect(dialog).toBeVisible();await dialog.getByRole('button',{name:'取消',exact:true}).click();
    await page.unroute(`**/api/v1${f.pp}`);
    await page.getByRole('button',{name:'重试',exact:true}).click();
    await expect(page.getByLabel('交付说明',{exact:true})).toHaveValue('尚未保存的重要制作说明');
    await page.getByRole('link',{name:'返回我的项目',exact:true}).click();
    await dialog.getByRole('button',{name:'放弃修改并离开',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/app/${f.cw.id}/projects$`));
    expect((await json(f.owner.context,f.pp)).tasks[0].draft.note).toBe('');
  } finally {for(const user of [f.owner,f.admin,f.member,f.viewer,f.brand.owner])await user.context.close();}
});
