import {test,expect} from '@playwright/test';
import {platformFixture} from './helpers/platform-api';

test('G real quotation validity, confirmation and responsive detail',async({browser})=>{
  test.setTimeout(120000);
  const f=await platformFixture(browser);
  try {
    const b=await f.account('G brand'),c=await f.account('G creator');
    const bw=await f.json(b.context,'/workspaces','POST',{name:'G isolated brand',kind:'client'});
    const cw=await f.json(c.context,'/workspaces','POST',{name:'G isolated creator',kind:'creator'});
    const bp=`/workspaces/${bw.id}`,cp=`/workspaces/${cw.id}`;
    const brand=await f.json(b.context,bp+'/catalog/brands','POST',{name:'G brand'});
    let brief=await f.json(b.context,bp+'/brand/briefs','POST',{brand_id:brand.id,title:'G quotation validity',objective:'Images',requirements:'Two images',channel:'website',content_type:'image',quantity:2,due_date:'2028-03-31'});
    brief=await f.json(b.context,bp+'/brand/briefs/'+brief.id,'PATCH',{version:brief.version,status:'ready'});
    const partner=await f.json(b.context,bp+'/brand/partners','POST',{name:'G studio',kind:'team'});
    let coop=await f.json(b.context,bp+'/cooperations','POST',{brief_id:brief.id,brief_version:brief.version,partner_id:partner.id,creator_workspace_id:cw.id,share_product_facts:false,shared_media_ids:[]});
    coop=await f.json(c.context,cp+'/cooperations/'+coop.id+'/respond','POST',{version:coop.version,decision:'accepted'});
    coop=await f.json(c.context,cp+'/cooperations/'+coop.id+'/quotes','POST',{version:coop.version,amount_minor:12000,due_date:'2028-03-31',scope:'G two image scope',revision_limit:1,notes:''});
    const page=await c.context.newPage();
    await page.goto(`/app/${cw.id}/cooperations/${coop.id}`);
    const expiry=page.getByLabel('报价有效至',{exact:true});
    await expect(expiry).toBeVisible();
    await expect(expiry).not.toHaveValue('');
    await expect(page.getByText('未设置',{exact:true}).first()).toBeVisible();
    await expect(page.getByRole('button',{name:'添加计价行',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'添加计价行',exact:true}).click();
    const firstLine=page.getByRole('group',{name:'计价行 1',exact:true});
    await firstLine.getByLabel('明细名称',{exact:true}).fill('基础图片');
    await firstLine.getByLabel('计价数量',{exact:true}).fill('2');
    await firstLine.getByLabel('单价（分）',{exact:true}).fill('5000');
    await page.getByRole('button',{name:'添加计价行',exact:true}).click();
    const secondLine=page.getByRole('group',{name:'计价行 2',exact:true});
    await secondLine.getByLabel('明细名称',{exact:true}).fill('可选修图');
    await secondLine.getByLabel('单价（分）',{exact:true}).fill('2000');
    await secondLine.getByLabel('可选项',{exact:true}).check();
    await page.getByRole('button',{name:'添加计价行',exact:true}).click();
    const excludedLine=page.getByRole('group',{name:'计价行 3',exact:true});
    await excludedLine.getByLabel('明细名称',{exact:true}).fill('明确排除项');
    await excludedLine.getByLabel('单价（分）',{exact:true}).fill('999');
    await excludedLine.getByLabel('可选项',{exact:true}).check();
    await excludedLine.getByLabel('选中',{exact:true}).uncheck();
    await expiry.fill('2028-01-01T18:30');
    await page.getByLabel('方案说明',{exact:true}).fill('G two image scope');
    await page.getByRole('button',{name:'保存方案草稿',exact:true}).click();
    await expect(page.getByText('方案草稿已保存',{exact:true})).toBeVisible();
    for(const width of [390,1024]){
      await page.setViewportSize({width,height:900});
      await page.getByRole('heading',{name:'G quotation validity',exact:true}).click();
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
      console.log(JSON.stringify({package:'G',side:'creator',width,overflow}));
      expect(overflow).toBe(0);
      await page.screenshot({path:`.runtime/package-g-creator-${width}.png`,fullPage:true});
    }
    await page.getByRole('button',{name:'正式提交报价',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    coop=await f.json(c.context,cp+'/cooperations/'+coop.id);
    expect(coop.quotes[0].status).toBe('draft');
    await page.getByRole('button',{name:'正式提交报价',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认提交',exact:true}).click();
    await expect(page.getByRole('button',{name:'正式提交报价',exact:true})).toHaveCount(0);
    // Advance only the browser clock: the server remains authoritative and untouched.
    await page.clock.install({time:new Date('2029-01-01T00:00:00Z')});
    await page.reload();
    await expect(page.getByText('报价已过期，请由创作者修订后重新提交。',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'保存方案草稿',exact:true})).toBeVisible();
    await page.screenshot({path:'.runtime/package-g-expired-creator.png',fullPage:true});
    const brandPage=await b.context.newPage();
    await brandPage.goto(`/app/${bw.id}/cooperations/${coop.id}`);
    await expect(brandPage.getByText('报价有效至',{exact:true}).first()).toBeVisible();
    for(const width of [390,1024]){
      await brandPage.setViewportSize({width,height:900});
      await brandPage.getByRole('heading',{name:'G quotation validity',exact:true}).click();
      const overflow=await brandPage.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
      console.log(JSON.stringify({package:'G',side:'brand',width,overflow}));
      expect(overflow).toBe(0);
      await brandPage.screenshot({path:`.runtime/package-g-brand-${width}.png`,fullPage:true});
    }
    await brandPage.getByRole('button',{name:'确认报价并立项',exact:true}).click();
    await brandPage.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(b.context,bp+'/cooperations/'+coop.id)).project_id).toBeNull();
    await brandPage.clock.install({time:new Date('2029-01-01T00:00:00Z')});
    await brandPage.reload();
    await expect(brandPage.getByText('报价已过期，请由创作者修订后重新提交。',{exact:true})).toBeVisible();
    await expect(brandPage.getByRole('button',{name:'确认报价并立项',exact:true})).toBeDisabled();
    await brandPage.screenshot({path:'.runtime/package-g-expired-brand.png',fullPage:true});
    await brandPage.clock.setFixedTime(new Date());
    await brandPage.reload();
    await brandPage.getByRole('button',{name:'确认报价并立项',exact:true}).click();
    await brandPage.getByRole('alertdialog').getByRole('button',{name:'确认立项',exact:true}).click();
    await expect(brandPage.getByText('已确认合作',{exact:true})).toBeVisible();
    const result=await f.json(b.context,bp+'/cooperations/'+coop.id);
    expect(result.quotes[0].line_items).toHaveLength(3);
    expect(result.quotes[0].line_items[2]).toMatchObject({title:'明确排除项',selected:false});
    const project=await f.json(b.context,bp+'/brand/projects/'+result.project_id);
    expect(project.scope_snapshot.external_quote.line_items).toEqual(result.quotes[0].line_items);
  } finally {await f.close();}
});

test('G nonempty service options, same-brief comparison and applicant filters',async({browser})=>{
  test.setTimeout(180000);
  const f=await platformFixture(browser);
  try{
    const b=await f.account('Compare brand'),a=await f.account('Candidate A'),c=await f.account('Candidate B'),d=await f.account('Private candidate');
    const ws=await f.json(b.context,'/workspaces','POST',{name:'Compare brand',kind:'client'}),bp=`/workspaces/${ws.id}`;
    const creators=[];
    for(const [account,name] of [[a,'Candidate A'],[c,'Candidate B'],[d,'Private candidate']] as const){const space=await f.json(account.context,'/workspaces','POST',{name,kind:'creator'});creators.push({account,space,cp:`/workspaces/${space.id}`});}
    const brand=await f.json(b.context,bp+'/catalog/brands','POST',{name:'Comparison brand'});
    const service=await f.json(a.context,creators[0].cp+'/marketplace/listings','POST',{kind:'service',payload:{title:'Selected source service',description:'Public description only',content_type:'image',quantity:3,amount_minor:10000,delivery_days:7,revision_limit:1,due_date:null,options:[{key:'rush',label:'Rush option',amount_minor:500}],media_ids:[]}});
    const published=await f.json(a.context,creators[0].cp+'/marketplace/listings/'+service.id+'/publish','POST',{version:service.version,rights_confirmed:true});
    const consultation=await f.json(b.context,bp+'/marketplace/consultations','POST',{service_id:service.id,service_version:published.published_version,brand_id:brand.id,title:'Same brief comparison',requirements:'Original scope',due_date:'2028-03-31',option_keys:['rush'],request_id:crypto.randomUUID()});
    let brief=await f.json(b.context,bp+'/brand/briefs/'+consultation.brief_id);
    brief=await f.json(b.context,bp+'/brand/briefs/'+brief.id,'PATCH',{version:brief.version,status:'ready'});
    const invitation=await f.json(b.context,bp+'/marketplace/consultations/'+consultation.id+'/invite','POST',{version:consultation.version,brief_version:brief.version});
    let ca=await f.json(a.context,creators[0].cp+'/cooperations/'+invitation.cooperation_id);
    ca=await f.json(a.context,creators[0].cp+'/cooperations/'+ca.id+'/respond','POST',{version:ca.version,decision:'accepted'});
    const demand=await f.json(b.context,bp+'/marketplace/listings','POST',{kind:'demand',brief_id:brief.id,payload:{title:'Comparison demand',description:'Public demand',content_type:'image',quantity:3,amount_minor:10000,delivery_days:7,revision_limit:1,due_date:'2028-03-31',options:[],media_ids:[]}});
    const publicDemand=await f.json(b.context,bp+'/marketplace/listings/'+demand.id+'/publish','POST',{version:demand.version,rights_confirmed:true});
    for(const creator of creators.slice(1)){
      const app=await f.json(creator.account.context,creator.cp+'/marketplace/applications','POST',{listing_id:demand.id,listing_version:publicDemand.published_version,message:'Application',quantity:1});
      const invited=await f.json(b.context,bp+'/marketplace/applications/'+app.id+'/invite','POST',{version:app.version,brief_version:brief.version});
      let co=await f.json(creator.account.context,creator.cp+'/cooperations/'+invited.cooperation_id);
      co=await f.json(creator.account.context,creator.cp+'/cooperations/'+co.id+'/respond','POST',{version:co.version,decision:'accepted'});
      co=await f.json(creator.account.context,creator.cp+'/cooperations/'+co.id+'/quotes','POST',{version:co.version,quantity:1,amount_minor:14000,due_date:'2028-03-31',scope:creator===creators[1]?'Visible B':'PRIVATE DRAFT NEVER SHARE',revision_limit:2,notes:'',valid_until:'2099-01-01T00:00:00Z'});
      if(creator===creators[1])await f.json(creator.account.context,creator.cp+'/cooperations/'+co.id+'/quotes/'+co.quotes[0].id+'/submit','POST',{version:co.version});
    }
    // More than one local page proves filters/counts use all authorized API pages.
    for(let i=0;i<23;i++){
      const extra=await f.account(`Applicant ${i}`),space=await f.json(extra.context,'/workspaces','POST',{name:`Applicant ${i}`,kind:'creator'});
      await f.json(extra.context,`/workspaces/${space.id}/marketplace/applications`,'POST',{listing_id:demand.id,listing_version:publicDemand.published_version,message:'Pending applicant',quantity:1});
    }
    const ap=await a.context.newPage();await ap.goto(`/app/${creators[0].space.id}/cooperations/${ca.id}`);
    await expect(ap.getByText('Rush option（rush）：¥5.00',{exact:true})).toBeVisible();
    await ap.getByRole('button',{name:'引用套餐明细',exact:true}).click();
    await ap.getByLabel('承接数量（张）',{exact:true}).fill('1');
    await ap.getByLabel('报价有效至',{exact:true}).fill('2028-01-01T18:30');
    await ap.getByLabel('方案说明',{exact:true}).fill('Negotiated scope only');
    await ap.getByRole('group',{name:'计价行 2',exact:true}).getByLabel('单价（分）',{exact:true}).fill('2000');
    await ap.getByRole('button',{name:'采用明细合计',exact:true}).click();
    await ap.getByRole('button',{name:'保存方案草稿',exact:true}).click();
    await expect(ap.getByText('方案草稿已保存',{exact:true})).toBeVisible();
    await ap.getByRole('button',{name:'正式提交报价',exact:true}).click();await ap.getByRole('alertdialog').getByRole('button',{name:'确认提交',exact:true}).click();
    await expect(ap.getByRole('button',{name:'正式提交报价',exact:true})).toHaveCount(0);
    const page=await b.context.newPage();page.setDefaultTimeout(10000);await page.goto(`/app/${ws.id}/briefs/${brief.id}`);
    await expect(page.getByRole('link',{name:'比较候选报价',exact:true})).toBeVisible();
    await page.getByRole('link',{name:'比较候选报价',exact:true}).click();
    const comparison=page.getByRole('region',{name:'候选报价比较',exact:true});
    await expect(comparison.getByText('Candidate A',{exact:true})).toBeVisible();
    await expect(comparison.getByText('Candidate B',{exact:true})).toBeVisible();
    await expect(comparison).not.toContainText('PRIVATE DRAFT NEVER SHARE');
    await comparison.getByLabel('候选名称',{exact:true}).fill('Candidate A');
    await expect(comparison.getByText('Candidate B',{exact:true})).toHaveCount(0);
    await comparison.getByLabel('候选名称',{exact:true}).fill('');
    await page.clock.setFixedTime(new Date('2029-01-01T00:00:00Z'));await page.reload();
    await comparison.getByLabel('报价可用性',{exact:true}).selectOption('expired');
    await expect(comparison.getByText('Candidate A',{exact:true})).toBeVisible();
    await expect(comparison.getByText('Candidate B',{exact:true})).toHaveCount(0);
    for(const width of [390,1024]){await page.setViewportSize({width,height:900});const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);console.log(JSON.stringify({package:'G',view:'comparison',width,overflow}));expect(overflow).toBe(0);await page.screenshot({path:`.runtime/package-g-comparison-${width}.png`,fullPage:true});}
    await page.clock.setFixedTime(new Date());await page.goto(`/app/${ws.id}/marketplace?listing=${demand.id}`);
    await expect(page.getByLabel('候选名称',{exact:true})).toBeVisible();
    await expect(page.getByText('匹配 25 / 25 条',{exact:true})).toBeVisible();
    await page.getByRole('navigation',{name:'筛选结果分页'}).getByRole('button',{name:'下一页',exact:true}).click();
    await expect(page.getByRole('navigation',{name:'筛选结果分页'})).toContainText('2 / 2');
    await page.getByLabel('候选名称',{exact:true}).fill('Candidate B');
    await expect(page.getByText('Private candidate',{exact:true})).toHaveCount(0);
    await page.getByLabel('申请状态',{exact:true}).selectOption('invited');
    await page.getByLabel('报价可用性',{exact:true}).selectOption('available');
    await expect(page.getByRole('heading',{name:'Candidate B',exact:true})).toBeVisible();
    await page.getByLabel('候选名称',{exact:true}).fill('no matching candidate');
    await expect(page.getByText('匹配 0 / 25 条',{exact:true})).toBeVisible();
    for(const width of [390,1024]){await page.setViewportSize({width,height:900});const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);console.log(JSON.stringify({package:'G',view:'applications',width,overflow}));expect(overflow).toBe(0);await page.screenshot({path:`.runtime/package-g-applications-${width}.png`,fullPage:true});}
    await page.goto(`/app/${ws.id}/cooperations/list`);
    await page.getByLabel('候选名称',{exact:true}).fill('Candidate B');
    await page.getByLabel('邀请状态',{exact:true}).selectOption('accepted');
    await page.getByLabel('报价可用性',{exact:true}).selectOption('available');
    await expect(page.getByText('匹配 1 / 3 条',{exact:true})).toBeVisible();
    await expect(page.getByRole('heading',{name:'Same brief comparison',exact:true})).toBeVisible();
    for(const width of [390,1024]){await page.setViewportSize({width,height:900});const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);console.log(JSON.stringify({package:'G',view:'invitations',width,overflow}));expect(overflow).toBe(0);await page.screenshot({path:`.runtime/package-g-invitations-${width}.png`,fullPage:true});}
    await page.goto(`/app/${ws.id}/cooperations/${ca.id}`);
    await page.getByRole('button',{name:'确认报价并立项',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认立项',exact:true}).click();
    await expect(page.getByText('已确认合作',{exact:true})).toBeVisible();
    const result=await f.json(b.context,bp+'/cooperations/'+ca.id),project=await f.json(b.context,bp+'/brand/projects/'+result.project_id);
    expect(project.scope_snapshot.service_source.selected_options[0].key).toBe('rush');
    expect(project.scope_snapshot.external_quote.line_items[1]).toMatchObject({source_option_key:'rush',unit_amount_minor:2000,selected:true});
    expect(project.deliverables[0].required_quantity).toBe(1);
  }finally{await f.close();}
});
