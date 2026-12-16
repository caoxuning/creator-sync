import {test,expect,type BrowserContext} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {account,fixture,headers,capture} from './helpers/roles';

async function call(context:BrowserContext,path:string,method='GET',data?:unknown) {
  const r=await context.request.fetch(`/api/v1${path}`,{method,headers,data});
  expect(r.ok(),`${method} ${path}: ${r.status()}`).toBeTruthy();
  return r.json();
}

test('plan progress follows changed demand units while preserving the original planning definition',async({browser})=>{
  const f=await fixture(browser);
  try {
    const plans=`${f.wp}/content-plans`;
    const plan=await call(f.owner.context,plans,'POST',{brand_id:f.brand.id,name:'需求口径修订验收',start_date:'2028-01-01',end_date:'2028-01-31'});
    const item=await call(f.owner.context,`${plans}/${plan.id}/items`,'POST',{title:'原计划五张图片',channel:'website',content_type:'image',quantity:5,purpose:'商品说明',specification:'真实资料',due_date:'2028-01-20',reference_media_ids:[]});
    const fresh=await call(f.owner.context,`${plans}/${plan.id}`);
    await call(f.owner.context,`${plans}/${plan.id}`,'PATCH',{version:fresh.version,status:'active'});
    let brief=await call(f.owner.context,`${f.base}/briefs/from-plan-item`,'POST',{item_id:item.id});
    brief=await call(f.owner.context,`${f.base}/briefs/${brief.id}`,'PATCH',{version:brief.version,content_type:'article',quantity:3,status:'ready'});
    const proposal=await call(f.owner.context,`${f.base}/briefs/${brief.id}/proposals`,'POST',{partner_id:f.partner.id,quantity:3,amount_minor:100,due_date:'2028-01-20',notes:''});
    brief=await call(f.owner.context,`${f.base}/briefs/${brief.id}`);
    const project=await call(f.owner.context,`${f.base}/briefs/${brief.id}/start-project`,'POST',{version:brief.version,proposal_id:proposal.id,proposal_version:proposal.version});
    const pp=`${f.base}/projects/${project.id}`;
    let task=await call(f.owner.context,`${pp}/tasks`,'POST',{title:'图文稿凭证 · 构造验收',specification:'三篇图文，仅用图片作为测试凭证',due_date:'2028-01-19',assignee_id:f.owner.user.id,deliverable_id:project.deliverables[0].id});
    const upload=await f.owner.context.request.post(`/api/v1${f.wp}/catalog/media`,{headers,multipart:{brand_id:f.brand.id,file:{name:'article-proof.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')}}});
    expect(upload.status()).toBe(201);
    const submission=await call(f.owner.context,`${pp}/tasks/${task.id}/submissions`,'POST',{version:task.version,note:'构造凭证，不是真实图文作品',media_ids:[(await upload.json()).id],declared_quantity:3});
    task=(await call(f.owner.context,`${pp}/tasks`)).items.find((row:{id:string})=>row.id===task.id);
    await call(f.owner.context,`${pp}/tasks/${task.id}/submissions/${submission.id}/review`,'POST',{version:task.version,decision:'accepted',comment:'构造数量核对'});
    const page=await f.owner.context.newPage();await page.goto(`/app/${f.ws.id}/plans?plan=${plan.id}&item=${item.id}`);
    const row=page.locator(`[data-plan-item-id="${item.id}"]`);
    await expect(row.getByText('已验收 3 / 3 篇',{exact:true})).toBeVisible();
    await expect(row.getByText('当前需求 3 篇',{exact:true})).toBeVisible();
    await expect(row).toContainText('已交齐，待收尾');
    await expect(row.getByText('已验收 3 / 5 张',{exact:true})).toHaveCount(0);
    const saved=(await call(f.owner.context,`${plans}/${plan.id}/items`)).items[0];
    expect(saved.quantity).toBe(5);expect(saved.content_type).toBe('image');
  } finally {await f.owner.context.close();}
});

test('partial internal confirmation replaces only the confirmed quotation actions with its order link',async({browser})=>{
  const f=await fixture(browser);
  try {
    let brief=await call(f.owner.context,`${f.base}/briefs`,'POST',{brand_id:f.brand.id,title:'部分成交按钮核查',objective:'商品图',audience:'',requirements:'五张图片',channel:'website',content_type:'image',quantity:5,due_date:'2028-01-20',budget_minor:10000});
    const bp=`${f.base}/briefs/${brief.id}`;
    brief=await call(f.owner.context,bp,'PATCH',{version:brief.version,status:'ready'});
    const other=await call(f.owner.context,`${f.base}/partners`,'POST',{name:'另一家未成交工作室',kind:'team',specialty:'',contact:'',notes:''});
    const a=await call(f.owner.context,`${bp}/proposals`,'POST',{partner_id:f.partner.id,quantity:2,amount_minor:100,due_date:'2028-01-20',notes:''});
    await call(f.owner.context,`${bp}/proposals`,'POST',{partner_id:other.id,quantity:3,amount_minor:150,due_date:'2028-01-20',notes:''});
    brief=await call(f.owner.context,bp);
    const project=await call(f.owner.context,`${bp}/start-project`,'POST',{version:brief.version,proposal_id:a.id,proposal_version:a.version});
    const page=await f.owner.context.newPage();await page.goto(`/app/${f.ws.id}/briefs/${brief.id}`);
    const confirmed=page.getByRole('row').filter({has:page.getByText(f.partner.name,{exact:true})});
    await expect(confirmed.getByRole('button',{name:`编辑报价 ${f.partner.name}`,exact:true})).toHaveCount(0);
    await expect(confirmed.getByRole('button',{name:'内部确认并立项',exact:true})).toHaveCount(0);
    await expect(confirmed.getByRole('link',{name:'查看合作单',exact:true})).toHaveAttribute('href',`/app/${f.ws.id}/projects/${project.id}`);
    const pending=page.getByRole('row').filter({has:page.getByText(other.name,{exact:true})});
    await expect(pending.getByRole('button',{name:'内部确认并立项',exact:true})).toBeEnabled();
    await expect(pending.getByRole('button',{name:`编辑报价 ${other.name}`,exact:true})).toBeVisible();
  } finally {await f.owner.context.close();}
});

test('overall project creates confirmed independent orders for two creators and aggregates five images without double counting',async({browser})=>{
  test.setTimeout(180000);
  const f=await fixture(browser);
  const a=await account(browser,'分批验收创作者A'),b=await account(browser,'分批验收创作者B');
  try {
    const aw=await call(a.context,'/workspaces','POST',{name:'影像团队A · 多单验收',kind:'creator'});
    const bw=await call(b.context,'/workspaces','POST',{name:'设计团队B · 多单验收',kind:'creator'});
    const plan=await call(f.owner.context,`${f.wp}/content-plans`,'POST',{brand_id:f.brand.id,name:'五张图片分批采购 · 验收',start_date:'2028-01-01',end_date:'2028-01-31'});
    const item=await call(f.owner.context,`${f.wp}/content-plans/${plan.id}/items`,'POST',{title:'新品商品图5张',channel:'website',content_type:'image',quantity:5,purpose:'完整商品展示',specification:'保留真实外观',due_date:'2028-01-20',reference_media_ids:[]});
    const latestPlan=await call(f.owner.context,`${f.wp}/content-plans/${plan.id}`);
    await call(f.owner.context,`${f.wp}/content-plans/${plan.id}`,'PATCH',{version:latestPlan.version,status:'active'});
    let brief=await call(f.owner.context,`${f.base}/briefs/from-plan-item`,'POST',{item_id:item.id});
    brief=await call(f.owner.context,`${f.base}/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
    expect(brief.engagement_id).toBeTruthy();
    async function quote(user:typeof a,space:{id:string},quantity:number,name:string) {
      const partner=await f.post(`${f.base}/partners`,{name,kind:'team',specialty:'商品图',contact:'',notes:'独立构造验收，不是真实成交'});
      let coop=await call(f.owner.context,`${f.wp}/cooperations`,'POST',{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:space.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[]});
      const path=`/workspaces/${space.id}/cooperations/${coop.id}`;
      coop=await call(user.context,`${path}/respond`,'POST',{version:coop.version,decision:'accepted'});
      coop=await call(user.context,`${path}/quotes`,'POST',{version:coop.version,quantity,amount_minor:quantity*10000,due_date:'2028-01-19',scope:`本单制作${quantity}张图片`,revision_limit:1,notes:'构造报价'});
      coop=await call(user.context,`${path}/quotes/${coop.quotes[0].id}/submit`,'POST',{version:coop.version});
      return {user,space,path,coop};
    }
    const qa=await quote(a,aw,2,'A工作室'),qb=await quote(b,bw,3,'B工作室');
    const page=await f.owner.context.newPage();
    for(const q of [qa,qb]) {
      await page.goto(`/app/${f.ws.id}/cooperations/${q.coop.id}`);
      await expect(page.getByText(`${q.coop.quotes[0].quantity} 张`,{exact:true}).first()).toBeVisible();
      await page.getByRole('button',{name:'确认报价并立项',exact:true}).click();
      const dialog=page.getByRole('alertdialog');
      await expect(dialog).toContainText(`承接 ${q.coop.quotes[0].quantity}`);
      await dialog.getByRole('button',{name:'确认立项',exact:true}).click();
      await expect(page.getByText('已确认合作',{exact:true})).toBeVisible();
      q.coop=await call(q.user.context,q.path);
    }
    const aggregate=await call(f.owner.context,`${f.base}/briefs/${brief.id}`);
    expect(aggregate.project_id).toBeNull();expect(aggregate.orders).toHaveLength(2);
    expect(aggregate.allocated_quantity).toBe(5);expect(aggregate.unallocated_quantity).toBe(0);expect(aggregate.accepted_quantity).toBe(0);
    const overall=`/app/${f.ws.id}/engagements/${brief.engagement_id}`;
    await page.goto(overall);
    await expect(page.getByRole('heading',{name:'新品商品图5张',exact:true}).first()).toBeVisible();
    await expect(page.getByText('A工作室',{exact:true})).toBeVisible();await expect(page.getByText('B工作室',{exact:true})).toBeVisible();
    await capture(page,'multi-cooperation-overall');
    async function deliver(q:typeof qa) {
      const pp=`/workspaces/${q.space.id}/production/projects/${q.coop.project_id}`;
      let p=await call(q.user.context,pp);
      let task=await call(q.user.context,`${pp}/tasks`,'POST',{project_version:p.version,title:'商品图交付 · 构造验收',assignee_id:q.user.user.id,due_date:p.due_date,deliverable_id:p.deliverables[0].id});
      const images=[];
      for(let i=0;i<p.deliverables[0].required_quantity;i++) {
        const r=await q.user.context.request.post(`/api/v1${pp}/uploads`,{headers,multipart:{file:{name:`demo-${i}.jpg`,mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')}}});
        expect(r.status()).toBe(201);images.push((await r.json()).id);
      }
      task=await call(q.user.context,`${pp}/tasks/${task.id}/draft`,'POST',{version:task.version,note:'测试占位图，不是真实创作',declared_quantity:images.length,media_ids:images});
      task=await call(q.user.context,`${pp}/tasks/${task.id}/submit`,'POST',{version:task.version});
      const bp=`${f.base}/projects/${q.coop.project_id}`;
      const formal=(await call(f.owner.context,`${bp}/tasks`)).items.find((row:{id:string})=>row.id===task.brand_task_id);
      await call(f.owner.context,`${bp}/tasks/${formal.id}/submissions/${task.submissions.at(-1).id}/review`,'POST',{version:formal.version,decision:'accepted',comment:''});
      p=await call(q.user.context,pp);await call(q.user.context,`${pp}/complete`,'POST',{version:p.version});
      const brandProject=await call(f.owner.context,bp);expect(brandProject.archive_blockers).toEqual([]);
      await call(f.owner.context,`${bp}/archive`,'POST',{version:brandProject.version});
    }
    await deliver(qa);
    let result=(await call(f.owner.context,`${f.wp}/content-plans/${plan.id}/items`)).items.find((row:{id:string})=>row.id===item.id);
    expect(result.accepted_quantity).toBe(2);expect(result.execution_status).toBe('partially_fulfilled');
    expect(result.order_count).toBe(2);expect(result.project_id).toBeNull();
    expect((await call(qb.user.context,`/workspaces/${bw.id}/production/projects/${qb.coop.project_id}`)).status).toBe('active');
    expect((await a.context.request.get(`/api/v1/workspaces/${aw.id}/production/projects/${qb.coop.project_id}`)).status()).toBe(404);
    expect((await a.context.request.get(`/api/v1/workspaces/${aw.id}/brand/engagements/${brief.engagement_id}`)).status()).toBe(403);
    await deliver(qb);
    result=(await call(f.owner.context,`${f.wp}/content-plans/${plan.id}/items`)).items.find((row:{id:string})=>row.id===item.id);
    expect(result.accepted_quantity).toBe(5);expect(result.execution_status).toBe('archived');
    await page.goto(`/app/${f.ws.id}/plans?plan=${plan.id}&item=${item.id}`);
    await expect(page.getByText('已验收 5 / 5 张',{exact:true})).toBeVisible();
    await expect(page.getByRole('link',{name:'查看总体项目',exact:true})).toHaveAttribute('href',overall);
  } finally {for(const user of [f.owner,a,b])await user.context.close();}
});

test('overall project creation is confirmed and viewer may read but cannot create',async({browser})=>{
  const f=await fixture(browser);
  const viewer=await f.invite('viewer');
  try {
    const page=await f.owner.context.newPage();
    await page.goto(`/app/${f.ws.id}/engagements`);
    await page.getByRole('button',{name:'新建总体项目',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'新建总体项目',exact:true});
    await dialog.getByLabel('所属品牌',{exact:true}).selectOption(f.brand.id);
    await dialog.getByLabel('项目名称',{exact:true}).fill('新品上市内容统筹');
    await dialog.getByLabel('项目说明',{exact:true}).fill('摄影和详情页分开采购，演示非真实委托。');
    await dialog.getByRole('button',{name:'核对并创建',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await call(f.owner.context,`${f.base}/engagements?q=${encodeURIComponent('新品上市内容统筹')}`)).total).toBe(0);
    await dialog.getByRole('button',{name:'核对并创建',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认创建总体项目',exact:true}).click();
    await expect(page.getByRole('heading',{name:'新品上市内容统筹',exact:true})).toBeVisible();
    await expect(page.getByRole('link',{name:'新增需求',exact:true})).toBeVisible();
    const engagementId=new URL(page.url()).pathname.split('/').at(-1);
    const vp=await viewer.context.newPage();await vp.goto(page.url());
    await expect(vp.getByRole('heading',{name:'新品上市内容统筹',exact:true})).toBeVisible();
    await expect(vp.getByRole('link',{name:'新增需求',exact:true})).toHaveCount(0);
    expect((await viewer.context.request.post(`/api/v1${f.base}/engagements`,{headers,data:{brand_id:f.brand.id,title:'越权项目',description:''}})).status()).toBe(403);
    await page.getByRole('link',{name:'新增需求',exact:true}).click();
    const briefEditor=page.getByRole('dialog',{name:'新建简报',exact:true});
    await expect(briefEditor.getByText(`所属品牌：${f.brand.name}`,{exact:true})).toBeVisible();
    await briefEditor.getByLabel('简报标题',{exact:true}).fill('同一总体项目的详情页需求');
    await briefEditor.getByLabel('内容目标',{exact:true}).fill('商品上新');
    await briefEditor.getByLabel('交付要求',{exact:true}).fill('整理事实与图片');
    await briefEditor.getByLabel('数量',{exact:true}).fill('1');
    await capture(page,'multi-cooperation-bound-brief');
    await briefEditor.getByRole('button',{name:'创建简报',exact:true}).click();
    await expect(page.getByRole('heading',{name:'同一总体项目的详情页需求',exact:true})).toBeVisible();
    const grouped=await call(f.owner.context,`${f.base}/engagements/${engagementId}`);
    expect(grouped.brief_count).toBe(1);
    expect(grouped.briefs[0].engagement_id).toBe(engagementId);
  } finally {await f.owner.context.close();await viewer.context.close();}
});
