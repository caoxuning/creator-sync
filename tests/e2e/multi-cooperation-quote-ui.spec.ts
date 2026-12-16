import {test,expect} from '@playwright/test';
import {account,fixture,headers,capture} from './helpers/roles';

async function readModelFixture(browser:Parameters<typeof fixture>[0]) {
  const owner=await account(browser,'多单只读模型验收');
  const workspaceResponse=await owner.context.request.post('/api/v1/workspaces',{headers,data:{name:'多单界面独立验收',kind:'client'}});
  expect(workspaceResponse.ok()).toBeTruthy();const ws=await workspaceResponse.json();
  const wp=`/workspaces/${ws.id}`,base=`${wp}/brand`;
  const brandResponse=await owner.context.request.post(`/api/v1${wp}/catalog/brands`,{headers,data:{name:'界面验收品牌',description:'',guidelines:''}});
  expect(brandResponse.ok()).toBeTruthy();const brand=await brandResponse.json();
  const brief={id:'33333333-3333-4333-8333-333333333333',workspace_id:ws.id,brand_id:brand.id,title:'分批采购需求',objective:'商品图',audience:'',requirements:'保留外观',channel:'website',content_type:'image',quantity:5,due_date:'2028-01-20',budget_minor:50000,status:'ready',version:1,source_item_id:null,product_id:null,sku_id:null,reference_media_ids:[],source_snapshot:{},created_at:'2026-10-31T00:00:00Z',updated_at:'2026-10-31T00:00:00Z',engagement_id:'11111111-1111-4111-8111-111111111111'};
  return {owner,ws,wp,base,brand,brief,project:{id:'44444444-4444-4444-8444-444444444444'}};
}

test('creator explicitly saves quantity and sees the same commitment in publish confirmation',async({browser})=>{
  const creator=await account(browser,'数量报价验收');
  try {
    const spaceResponse=await creator.context.request.post('/api/v1/workspaces',{headers,data:{name:'数量报价创作者',kind:'creator'}});
    expect(spaceResponse.ok()).toBeTruthy();const space=await spaceResponse.json();
    // Mock only the in-flight multi-cooperation contract; session/kind guards and UI are real.
    const id='55555555-5555-4555-8555-555555555555';
    const quote={id:'66666666-6666-4666-8666-666666666666',sequence:1,version:1,status:'draft',quantity:2,amount_minor:50000,due_date:'2028-01-20',scope:'本单承接两张商品图',revision_limit:1,notes:'',comment:'',created_by_name:'数量报价验收',submitted_at:null};
    const coop={id,brand_workspace_id:'11111111-1111-4111-8111-111111111111',creator_workspace_id:space.id,partner_id:id,brief_id:id,brand_name:'验收品牌',creator_name:'数量报价验收',title:'五张图片报价',status:'accepted',version:1,brief_version:1,expires_at:'2099-01-01T00:00:00Z',created_at:'2026-10-31T00:00:00Z',updated_at:'2026-10-31T00:00:00Z',shared_brief:{title:'五张图片报价',objective:'商品图',audience:'',requirements:'保留外观',channel:'website',content_type:'image',quantity:5,due_date:'2028-01-20',budget_minor:50000,product_facts:null},shared_media:[],profile:{workspace_id:space.id,name:'数量报价验收',bio:'',specialty:'',contact_email:null,version:1},quotes:[],events:[],project_id:null,project_status:null};
    const path=`/workspaces/${space.id}/cooperations/${coop.id}`;
    await creator.context.route(`**/api/v1${path}`,route=>route.fulfill({json:coop}));
    await creator.context.route(`**/api/v1${path}/quotes`,route=>route.fulfill({json:{...coop,version:2,quotes:[{...quote,...route.request().postDataJSON(),version:1}]}}));
    const page=await creator.context.newPage();await page.goto(`/app/${space.id}/cooperations/${coop.id}`);
    const quantity=page.getByLabel('承接数量（张）',{exact:true});
    await expect(quantity).toHaveValue('5');await expect(quantity).toHaveAttribute('max','5');
    await quantity.fill('2');await page.getByLabel('方案说明',{exact:true}).fill('本单承接两张商品图');
    const saveRequest=page.waitForRequest(r=>r.url().endsWith(`${path}/quotes`)&&r.method()==='POST');
    await page.getByRole('button',{name:'保存方案草稿',exact:true}).click();
    expect((await saveRequest).postDataJSON().quantity).toBe(2);
    await expect(page.getByText('方案草稿已保存',{exact:true})).toBeVisible();
    await expect(page.getByText('2 张',{exact:true}).first()).toBeVisible();
    await page.getByRole('button',{name:'正式提交报价',exact:true}).click();
    await expect(page.getByRole('alertdialog')).toContainText('承接 2 张');
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    await expect(page.getByRole('button',{name:'正式提交报价',exact:true})).toBeVisible();
    await expect(quantity).toHaveValue('2');
    await capture(page,'multi-cooperation-quote-quantity');
  } finally {await creator.context.close();}
});

test('partially allocated brief stays procurable, lists both orders, and never picks an arbitrary single order',async({browser})=>{
  const f=await readModelFixture(browser);
  try {
    // Deliberately isolate the new read-model UI from migration/execution setup.
    const path=`/api/v1${f.base}/briefs/${f.brief.id}`;
    const brief={...f.brief,status:'ready',quantity:5,engagement_id:f.brief.engagement_id??'11111111-1111-4111-8111-111111111111',demand_version:1,
      allocated_quantity:2,unallocated_quantity:3,accepted_quantity:1,project_id:f.project.id,
      orders:[{project_id:f.project.id,proposal_id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',title:'订单A',partner_name:'A工作室',status:'archived',quantity:1,accepted_quantity:1,reconciled:true},
        {project_id:'22222222-2222-4222-8222-222222222222',proposal_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',title:'订单B',partner_name:'B工作室',status:'active',quantity:1,accepted_quantity:0,reconciled:false}]};
    await f.owner.context.route(`**${path}`,route=>route.fulfill({json:brief}));
    await f.owner.context.route(`**${path}/proposals?**`,route=>route.fulfill({json:{items:[],total:0}}));
    await f.owner.context.route(`**/api/v1${f.wp}/cooperations?**`,route=>route.fulfill({json:{items:[],total:0}}));
    const page=await f.owner.context.newPage();await page.goto(`/app/${f.ws.id}/briefs/${f.brief.id}`);
    await expect(page.getByRole('button',{name:'编辑简报',exact:true})).toHaveCount(0);
    await expect(page.getByRole('button',{name:'归档简报',exact:true})).toHaveCount(0);
    await expect(page.getByRole('button',{name:'邀请创作者',exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'录入报价',exact:true})).toBeVisible();
    await expect(page.getByRole('link',{name:'查看合作项目',exact:true})).toHaveCount(0);
    await expect(page.getByRole('link',{name:'查看总体项目',exact:true})).toHaveAttribute('href',`/app/${f.ws.id}/engagements/${brief.engagement_id}`);
    const orders=page.getByRole('region',{name:'独立合作单',exact:true});
    await expect(orders.getByRole('link',{name:'订单A',exact:true})).toHaveAttribute('href',`/app/${f.ws.id}/projects/${f.project.id}`);
    await expect(orders.getByRole('link',{name:'订单B',exact:true})).toBeVisible();
    await expect(orders.getByText('待核对',{exact:true})).toBeVisible();
    await expect(page.getByText('已分配 2 / 5 张',{exact:true})).toBeVisible();
    await expect(page.getByText('未分配 3 张',{exact:true})).toBeVisible();
    await expect(page.getByText('已验收 1 / 5 张',{exact:true})).toBeVisible();
    await capture(page,'multi-cooperation-brief-orders');
  } finally {await f.owner.context.close();}
});

test('confirmed internal proposal is read-only by proposal ID while other candidates remain actionable at 2 of 5 allocated',async({browser})=>{
  const f=await readModelFixture(browser);
  try {
    const path=`/api/v1${f.base}/briefs/${f.brief.id}`;
    const partner={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',name:'同名工作室',kind:'team',specialty:'',contact:'',notes:'',archived:false,creator_workspace_id:null};
    const confirmed={id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',version:1,partner_id:partner.id,partner_name:partner.name,quantity:2,amount_minor:20000,due_date:'2028-01-20',notes:'已成交的两张报价'};
    const candidate={...confirmed,id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',quantity:3,notes:'尚未成交的三张报价'};
    // Same partner and display name must not mark a different proposal as confirmed.
    const brief={...f.brief,demand_version:1,allocated_quantity:2,unallocated_quantity:3,accepted_quantity:0,project_id:f.project.id,
      orders:[{project_id:f.project.id,proposal_id:confirmed.id,title:'首批两张合作单',partner_name:'成交时的历史名称',status:'active',quantity:2,accepted_quantity:0,reconciled:true}]};
    await f.owner.context.route(`**${path}`,route=>route.fulfill({json:brief}));
    await f.owner.context.route(`**${path}/proposals?**`,route=>route.fulfill({json:{items:[confirmed,candidate],total:2}}));
    await f.owner.context.route(`**/api/v1${f.base}/partners?**`,route=>route.fulfill({json:{items:[partner],total:1}}));
    await f.owner.context.route(`**/api/v1${f.wp}/cooperations?**`,route=>route.fulfill({json:{items:[],total:0}}));
    const page=await f.owner.context.newPage();await page.goto(`/app/${f.ws.id}/briefs/${f.brief.id}`);
    await expect(page.getByText('已分配 2 / 5 张',{exact:true})).toBeVisible();
    await expect(page.getByText('未分配 3 张',{exact:true})).toBeVisible();
    const table=page.getByRole('table',{name:'已录入报价',exact:true});
    const confirmedRow=table.getByRole('row').filter({hasText:confirmed.notes});
    const candidateRow=table.getByRole('row').filter({hasText:candidate.notes});
    await expect(confirmedRow.getByRole('button',{name:`编辑报价 ${partner.name}`,exact:true})).toHaveCount(0);
    await expect(confirmedRow.getByRole('button',{name:'内部确认并立项',exact:true})).toHaveCount(0);
    await expect(confirmedRow.getByText('已确认',{exact:true})).toBeVisible();
    await expect(confirmedRow.getByRole('link',{name:'查看合作单',exact:true})).toHaveAttribute('href',`/app/${f.ws.id}/projects/${f.project.id}`);
    await expect(candidateRow.getByText('已确认',{exact:true})).toHaveCount(0);
    await expect(candidateRow.getByRole('button',{name:`编辑报价 ${partner.name}`,exact:true})).toBeEnabled();
    await expect(candidateRow.getByRole('button',{name:'内部确认并立项',exact:true})).toBeEnabled();
    await candidateRow.getByRole('button',{name:`编辑报价 ${partner.name}`,exact:true}).click();
    const editor=page.getByRole('dialog',{name:'编辑已录入报价',exact:true});
    await expect(editor.getByLabel('承接数量（张）',{exact:true})).toHaveValue('3');
    await editor.getByRole('button',{name:'取消',exact:true}).click();
    await candidateRow.getByRole('button',{name:'内部确认并立项',exact:true}).click();
    const confirm=page.getByRole('dialog',{name:'内部确认并立项',exact:true});
    await expect(confirm).toContainText('承接 3 张');
    await confirm.getByRole('button',{name:'取消',exact:true}).click();
    await capture(page,'multi-cooperation-internal-partial-2-of-5');
  } finally {await f.owner.context.close();}
});

test('brand confirmation shows the creator quantity and never overrides it in the write',async({browser})=>{
  const f=await readModelFixture(browser);
  try {
    const id='55555555-5555-4555-8555-555555555555',quoteId='66666666-6666-4666-8666-666666666666';
    const coop={id,brand_workspace_id:f.ws.id,creator_workspace_id:'77777777-7777-4777-8777-777777777777',partner_id:f.project.id,brief_id:f.brief.id,brand_name:f.brand.name,creator_name:'独立创作者',title:'短视频承接报价',status:'accepted',version:3,brief_version:2,expires_at:'2099-01-01T00:00:00Z',created_at:'2026-10-31T00:00:00Z',updated_at:'2026-10-31T00:00:00Z',shared_brief:{...f.brief,content_type:'short_video',product_facts:null},shared_media:[],profile:{workspace_id:'creator',name:'独立创作者',bio:'',specialty:'',contact_email:null,version:1},quotes:[{id:quoteId,sequence:1,version:2,status:'submitted',quantity:2,amount_minor:20000,due_date:'2028-01-19',scope:'两条视频',revision_limit:1,notes:'',comment:'',created_by_name:'创作者',submitted_at:'2026-10-31T00:00:00Z'}],events:[],project_id:null,project_status:null};
    const apiPath=`/api/v1${f.wp}/cooperations/${id}`;
    await f.owner.context.route(`**${apiPath}`,route=>route.fulfill({json:coop}));
    let writes=0;
    await f.owner.context.route(`**${apiPath}/quotes/${quoteId}/confirm`,route=>{writes++;return route.fulfill({json:{...coop,status:'confirmed',version:4,project_id:f.project.id,project_status:'active'}});});
    const page=await f.owner.context.newPage();await page.goto(`/app/${f.ws.id}/cooperations/${id}`);
    await expect(page.getByText('2 条',{exact:true}).first()).toBeVisible();
    await expect(page.getByLabel(/^承接数量/)).toHaveCount(0);
    await page.getByRole('button',{name:'确认报价并立项',exact:true}).click();
    await expect(page.getByRole('alertdialog')).toContainText('承接 2 条');
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();expect(writes).toBe(0);
    await page.getByRole('button',{name:'确认报价并立项',exact:true}).click();
    const request=page.waitForRequest(r=>r.url().endsWith(`/quotes/${quoteId}/confirm`));
    await page.getByRole('alertdialog').getByRole('button',{name:'确认立项',exact:true}).click();
    expect((await request).postDataJSON()).toEqual({version:3,quote_version:2,brief_version:2});
    await expect(page.getByText('已确认合作',{exact:true})).toBeVisible();expect(writes).toBe(1);
    await capture(page,'multi-cooperation-brand-confirm');
  } finally {await f.owner.context.close();}
});

test('overall add-brief retains its parent and internal proposals require an explicit quantity',async({browser})=>{
  const f=await readModelFixture(browser);
  try {
    const engagement={id:f.brief.engagement_id,brand_id:f.brand.id,title:'绑定总体项目',description:''};
    let brief={...f.brief,status:'draft',allocated_quantity:0,unallocated_quantity:5,accepted_quantity:0,demand_version:1,orders:[],project_id:null};
    const path=`/api/v1${f.base}/briefs/${brief.id}`;
    let savedProposal:Record<string,unknown>|null=null;
    const partner={id:f.project.id,name:'内部代录合作方',kind:'team',specialty:'',contact:'',notes:'',archived:false,creator_workspace_id:null};
    await f.owner.context.route(`**/api/v1${f.base}/partners?**`,route=>route.fulfill({json:{items:[partner,{...partner,id:'88888888-8888-4888-8888-888888888888',name:'已关联创作者',creator_workspace_id:'creator'}],total:2}}));
    await f.owner.context.route(`**/api/v1${f.base}/engagements/${engagement.id}`,route=>route.fulfill({json:engagement}));
    await f.owner.context.route(`**/api/v1${f.base}/briefs?**`,route=>route.fulfill({json:{items:[],total:0}}));
    await f.owner.context.route(`**/api/v1${f.base}/briefs`,route=>{
      brief={...brief,...route.request().postDataJSON()};return route.fulfill({json:brief});
    });
    await f.owner.context.route(`**${path}`,route=>{
      if(route.request().method()==='PATCH')brief={...brief,...route.request().postDataJSON()};
      return route.fulfill({json:brief});
    });
    await f.owner.context.route(`**${path}/proposals?**`,route=>route.fulfill({json:{items:savedProposal?[savedProposal]:[],total:savedProposal?1:0}}));
    await f.owner.context.route(`**${path}/proposals`,route=>{
      savedProposal={id:'99999999-9999-4999-8999-999999999999',version:1,partner_name:partner.name,...route.request().postDataJSON()};
      return route.fulfill({json:savedProposal});
    });
    await f.owner.context.route(`**/api/v1${f.wp}/cooperations?**`,route=>route.fulfill({json:{items:[],total:0}}));
    const page=await f.owner.context.newPage();
    await page.goto(`/app/${f.ws.id}/briefs?new=1&brand_id=${f.brand.id}&engagement_id=${engagement.id}`);
    const editor=page.getByRole('dialog',{name:'新建简报',exact:true});
    await editor.getByLabel('简报标题',{exact:true}).fill('总体项目内新增需求');
    await editor.getByLabel('数量',{exact:true}).fill('5');
    await editor.getByLabel('内容目标',{exact:true}).fill('商品图');
    await editor.getByLabel('交付要求',{exact:true}).fill('保留商品外观');
    await expect(editor.getByLabel('品牌',{exact:true})).toHaveCount(0);
    await expect(editor.getByText(`所属品牌：${f.brand.name}`,{exact:true})).toBeVisible();
    const request=page.waitForRequest(r=>r.url().endsWith(`${f.base}/briefs`)&&r.method()==='POST');
    await editor.getByRole('button',{name:'创建简报',exact:true}).click();
    const body=(await request).postDataJSON();expect(body.engagement_id).toBe(engagement.id);expect(body.brand_id).toBe(f.brand.id);
    await expect(page.getByRole('heading',{name:'总体项目内新增需求',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'标记待立项',exact:true}).click();
    await page.getByRole('dialog',{name:'标记待立项',exact:true}).getByRole('button',{name:'确认',exact:true}).click();
    await page.getByRole('button',{name:'录入报价',exact:true}).click();
    const proposal=page.getByRole('dialog',{name:'录入报价',exact:true});
    await expect(proposal.getByLabel('承接数量（张）',{exact:true})).toHaveValue('');
    await expect(proposal.getByLabel('承接数量（张）',{exact:true})).toHaveAttribute('required','');
    await expect(proposal.getByRole('option',{name:'已关联创作者',exact:true})).toHaveCount(0);
    await proposal.getByLabel('合作方',{exact:true}).selectOption(partner.id);
    await proposal.getByLabel('承接数量（张）',{exact:true}).fill('2');
    const proposalRequest=page.waitForRequest(r=>r.url().endsWith(`${path}/proposals`)&&r.method()==='POST');
    await proposal.getByRole('button',{name:'保存报价',exact:true}).click();
    expect((await proposalRequest).postDataJSON().quantity).toBe(2);
    await page.getByRole('button',{name:'内部确认并立项',exact:true}).click();
    await expect(page.getByRole('dialog',{name:'内部确认并立项',exact:true})).toContainText('承接 2 张');
    await capture(page,'multi-cooperation-internal-confirm');
  } finally {await f.owner.context.close();}
});

test('a mismatched overall-project brand blocks brief creation without dropping the parent',async({browser})=>{
  const f=await readModelFixture(browser);
  try {
    await f.owner.context.route(`**/api/v1${f.base}/briefs?**`,route=>route.fulfill({json:{items:[],total:0}}));
    await f.owner.context.route(`**/api/v1${f.base}/engagements/${f.brief.engagement_id}`,route=>route.fulfill({json:{id:f.brief.engagement_id,brand_id:'wrong-brand'}}));
    const page=await f.owner.context.newPage();await page.goto(`/app/${f.ws.id}/briefs?new=1&brand_id=${f.brand.id}&engagement_id=${f.brief.engagement_id}`);
    const dialog=page.getByRole('dialog',{name:'新建简报',exact:true});
    await expect(dialog.getByRole('alert')).toContainText('总体项目或关联品牌不可用');
    await expect(dialog.getByRole('button',{name:'创建简报',exact:true})).toBeDisabled();
    await expect(dialog.getByRole('button',{name:'清除预填资料',exact:true})).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get('engagement_id')).toBe(f.brief.engagement_id);
  } finally {await f.owner.context.close();}
});
