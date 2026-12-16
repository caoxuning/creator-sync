import {test,expect,type Page,type Locator} from '@playwright/test';
import {mkdir,readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';

async function capture(page:Page,name:string,detail?:Locator){
  for(const width of [390,1024]){
    await page.setViewportSize({width,height:900});
    if(detail){
      await detail.scrollIntoViewIfNeeded();
      await expect(detail).toBeInViewport();
    }
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    await page.screenshot({path:`.runtime/package-h-${name}-${width}.png`,fullPage:true});
  }
}

test('H canonical tasks, multiple items, sibling closeout and authorized project predecessor',async({browser})=>{
  test.setTimeout(240000);
  await mkdir('.runtime',{recursive:true});
  const f=await platformFixture(browser);
  try{
    const brand=await f.account('H品牌'),a=await f.account('H摄影A'),b=await f.account('H内容B');
    const bw=await f.json(brand.context,'/workspaces','POST',{name:'H隔离品牌',kind:'client'});
    const aw=await f.json(a.context,'/workspaces','POST',{name:'H摄影A团队',kind:'creator'});
    const bw2=await f.json(b.context,'/workspaces','POST',{name:'H内容B团队',kind:'creator'});
    const wp=`/workspaces/${bw.id}`,base=wp+'/brand';
    const productBrand=await f.json(brand.context,wp+'/catalog/brands','POST',{name:'H品牌',description:'隔离验收',guidelines:''});
    let brief=await f.json(brand.context,base+'/briefs','POST',{brand_id:productBrand.id,title:'H两笔独立合作',objective:'H隔离验收',requirements:'构造图片凭证',audience:'',channel:'website',content_type:'image',quantity:2,due_date:'2028-03-31',budget_minor:20000});
    brief=await f.json(brand.context,`${base}/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
    const orders=[];
    for(const [actor,ws,label] of [[a,aw,'摄影A'],[b,bw2,'内容B']] as const){
      const partner=await f.json(brand.context,base+'/partners','POST',{name:label,kind:'team',contact:'',notes:''});
      brief=await f.json(brand.context,`${base}/briefs/${brief.id}`);
      let coop=await f.json(brand.context,wp+'/cooperations','POST',{brief_id:brief.id,brief_version:brief.version,partner_id:partner.id,creator_workspace_id:ws.id,share_product_facts:false,shared_media_ids:[]});
      const cp=`/workspaces/${ws.id}/cooperations/${coop.id}`,bp=`${wp}/cooperations/${coop.id}`;
      coop=await f.json(actor.context,cp+'/respond','POST',{version:coop.version,decision:'accepted'});
      coop=await f.json(actor.context,cp+'/quotes','POST',{version:coop.version,quantity:1,amount_minor:10000,due_date:'2028-03-31',scope:'独立图片交付',revision_limit:1,notes:''});
      coop=await f.json(actor.context,`${cp}/quotes/${coop.quotes[0].id}/submit`,'POST',{version:coop.version});
      coop=await f.json(brand.context,`${bp}/quotes/${coop.quotes[0].id}/confirm`,'POST',{version:coop.version,brief_version:coop.brief_version,quote_version:coop.quotes[0].version});
      orders.push({actor,ws,coop,cp,bp,production:`/workspaces/${ws.id}/production/projects/${coop.project_id}`,project:`${base}/projects/${coop.project_id}`});
    }
    const first=orders[0],sibling=orders[1];
    let change=await f.json(a.context,first.cp+'/changes','POST',{base_terms_version:1,title:'细节图',reason:'新增交付项',scope:'主图与细节图',delta_amount_minor:100,new_due_date:null,deliverables:[{title:'细节图',content_type:'image',required_quantity:1}]});
    change=await f.json(brand.context,`${first.bp}/changes/${change.id}/confirm`,'POST',{version:change.version});
    await f.json(a.context,`${first.cp}/changes/${change.id}/confirm`,'POST',{version:change.version});
    let project=await f.json(a.context,first.production);
    expect(project.deliverables).toHaveLength(2);
    const page=await a.context.newPage();
    await page.goto(`/app/${aw.id}/projects/${first.coop.project_id}`);
    await page.getByRole('button',{name:'新建制作任务',exact:true}).click();
    const dialog=page.getByRole('dialog');
    await dialog.getByLabel('任务名称',{exact:true}).fill('H主图制作');
    await dialog.getByLabel('制作负责人',{exact:true}).selectOption(a.user.id);
    await dialog.getByLabel('制作要求',{exact:true}).fill('显式对应主图交付项');
    await dialog.getByLabel('任务名称',{exact:true}).press('Tab');
    await expect(dialog.getByLabel('对应交付项',{exact:true})).toBeFocused();
    await dialog.getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(a.context,first.production)).tasks).toHaveLength(0);
    await page.getByRole('button',{name:'新建制作任务',exact:true}).click();
    await dialog.getByLabel('任务名称',{exact:true}).fill('H主图制作');
    await dialog.getByLabel('制作负责人',{exact:true}).selectOption(a.user.id);
    await dialog.getByRole('button',{name:'确认创建任务',exact:true}).click();
    await expect(dialog).toHaveCount(0);
    project=await f.json(a.context,first.production);
    const main=project.tasks[0];
    await f.json(a.context,first.production+'/tasks','POST',{project_version:project.version,title:'H细节制作',specification:'对应细节图',assignee_id:a.user.id,due_date:'2028-03-30',deliverable_id:project.deliverables[1].id});
    project=await f.json(a.context,first.production);
    await f.json(a.context,first.production+'/milestones','POST',{request_id:randomUUID(),project_version:project.version,title:'H准备阶段',description:'制作核对',kind:'checkpoint',due_date:'2028-03-29',task_ids:[main.id],deliverable_ids:[]});
    await page.goto(`/app/${aw.id}/projects/${first.coop.project_id}`);
    await expect(page.getByRole('heading',{name:'制作任务',exact:true})).toBeVisible();
    await capture(page,'tasks');
    await page.getByRole('button',{name:/H主图制作/}).click();
    await expect(page.getByRole('heading',{name:'H主图制作',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'开始制作',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(a.context,first.production)).tasks.find((t:{id:string})=>t.id===main.id).status).toBe('todo');
    await capture(page,'task-detail');
    await page.getByRole('button',{name:'返回任务清单',exact:true}).click();
    await page.getByRole('tab',{name:'看板',exact:true}).click();
    const board=page.getByRole('region',{name:'任务看板',exact:true});
    await expect(board.locator('[data-board-column]')).toHaveCount(5);
    const move=board.getByLabel('移动任务 H主图制作',{exact:true});
    await move.selectOption('in_progress');
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(a.context,first.production)).tasks.find((t:{id:string})=>t.id===main.id).status).toBe('todo');
    await move.selectOption('in_progress');
    await page.getByRole('alertdialog').getByRole('button',{name:'确认移动任务',exact:true}).click();
    await expect(board.locator('[data-board-column="in_progress"]')).toContainText('H主图制作');
    await page.reload();
    await expect(page.getByRole('tab',{name:'看板',exact:true})).toHaveAttribute('aria-selected','true');
    await capture(page,'board');
    await page.getByRole('tab',{name:'里程碑',exact:true}).click();
    await expect(page.getByRole('heading',{name:'本方里程碑',exact:true})).toBeVisible();
    await expect(page.getByRole('heading',{name:'H准备阶段',exact:true})).toBeVisible();
    await capture(page,'milestone');
    const bytes=await readFile('apps/web/public/design-lab/forest.jpg');
    const tasks=(await f.json(a.context,first.production)).tasks;
    for(let task of tasks){
      const uploaded=await a.context.request.post(f.apiBase+'/api/v1'+first.production+'/uploads',{headers,multipart:{file:{name:'h-photo.jpg',mimeType:'image/jpeg',buffer:bytes}}});
      expect(uploaded.status()).toBe(201);const image=await uploaded.json();
      task=await f.json(a.context,`${first.production}/tasks/${task.id}/draft`,'POST',{version:task.version,note:'H独立验收凭证',declared_quantity:1,media_ids:[image.id]});
      task=await f.json(a.context,`${first.production}/tasks/${task.id}/submit`,'POST',{version:task.version});
      const formal=(await f.json(brand.context,first.project+'/tasks')).items.find((t:{id:string})=>t.id===task.brand_task_id);
      await f.json(brand.context,`${first.project}/tasks/${formal.id}/submissions/${task.submissions[0].id}/review`,'POST',{version:formal.version,decision:'accepted',comment:''});
    }
    await page.goto(`/app/${aw.id}/projects/${first.coop.project_id}`);
    await page.getByRole('button',{name:'确认本方收尾',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await f.json(a.context,first.production)).creator_completed_at).toBeNull();
    await page.getByRole('button',{name:'确认本方收尾',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认本方已完成',exact:true}).click();
    await expect(page.getByText('本方已确认收尾',{exact:true})).toBeVisible();
    const bp=await f.json(brand.context,first.project);
    await f.json(brand.context,first.project+'/archive','POST',{version:bp.version});
    expect((await f.json(b.context,sibling.production)).creator_completed_at).toBeNull();
    const library=wp+'/library';
    const source=(await f.json(brand.context,library+'/sources')).items[0];
    const asset=await f.json(brand.context,library+'/assets','POST',{request_id:randomUUID(),submission_id:source.submission_id,title:'H授权前置成片',category:'photography',tags:[],usage_scope:'同品牌官网内部复用',allowed_channels:['website'],rights_confirmed:true});
    const target=(await f.json(brand.context,library+'/targets?kind=project')).items.find((t:{id:string})=>t.id===sibling.coop.project_id);
    let reuse=await f.json(brand.context,library+'/reuses','POST',{request_id:randomUUID(),asset_id:asset.id,asset_version:asset.version,target_kind:'project',target_id:target.id,target_version:target.version,channel:'website',purpose:'B项目的授权前置成果'});
    const resultPath=`${library}/reuses/${reuse.id}/download`;
    console.log(`H authorized predecessor result: /api/v1${resultPath}; target project=${target.id}; accepted submission=${source.submission_id}`);
    expect((await brand.context.request.get(f.apiBase+'/api/v1'+resultPath)).status()).toBe(409);
    const brandPage=await brand.context.newPage();
    await brandPage.goto(`/app/${bw.id}/projects/${target.id}`);
    await brandPage.getByRole('link',{name:'成果复用',exact:true}).click();
    await expect(brandPage).toHaveURL(new RegExp(`/library\\?target_kind=project&target_id=${target.id}`));
    const filteredRequest=brandPage.waitForRequest(request=>{
      const url=new URL(request.url());
      return url.pathname.endsWith('/library/reuses')&&url.searchParams.get('target_kind')==='project'&&url.searchParams.get('target_id')===target.id;
    });
    await brandPage.getByRole('tab',{name:'复用记录',exact:true}).click();
    await filteredRequest;
    await brandPage.getByRole('button',{name:`查看用途 ${target.title}`,exact:true}).click();
    const pendingDetail=brandPage.getByRole('region',{name:'复用完整详情',exact:true});
    await expect(pendingDetail).toBeVisible();
    await expect(pendingDetail.getByRole('heading',{name:`用途：${target.title}`,exact:true})).toBeVisible();
    await expect(pendingDetail.getByText(`待审批 · V${reuse.version}`,{exact:true})).toBeVisible();
    await expect(pendingDetail).toContainText('B项目的授权前置成果');
    await expect(pendingDetail.getByRole('button',{name:'下载用途包',exact:true})).toHaveCount(0);
    await capture(brandPage,'predecessor-pending',pendingDetail);
    reuse=await f.json(brand.context,`${library}/reuses/${reuse.id}/decision`,'POST',{version:reuse.version,asset_version:asset.version,decision:'approved',reason:'核对同品牌官网用途',scope_confirmed:true});
    await brandPage.reload();
    await brandPage.getByRole('button',{name:`查看用途 ${target.title}`,exact:true}).click();
    await expect(brandPage.getByRole('button',{name:'下载用途包',exact:true})).toBeVisible();
    const download=brandPage.waitForEvent('download');
    await brandPage.getByRole('button',{name:'下载用途包',exact:true}).click();
    expect((await download).suggestedFilename()).toBe('accepted-assets.zip');
    await capture(brandPage,'predecessor-approved');
    expect((await b.context.request.get(f.apiBase+'/api/v1'+resultPath)).status()).toBe(404);
    console.log('H: one order / two items / two canonical tasks; A archived while B incomplete; pending download 409; approved ZIP; sibling creator 404; 390/1024 overflow=0. Isolated schema disposed after run.');
  }finally{await f.close();}
});
