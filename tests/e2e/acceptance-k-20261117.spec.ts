import {test,expect,type Page} from '@playwright/test';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';
import {readFile,mkdir} from 'node:fs/promises';

test('K isolated image v2 to v3 feedback handling and bilateral English page terms',async({browser})=>{
  test.setTimeout(180000);const f=await platformFixture(browser);
  await mkdir('.runtime/jp-K-screens',{recursive:true});
  try{
    const brand=await f.account('K brand'),creator=await f.account('K creator');
    const bw=await f.json(brand.context,'/workspaces','POST',{name:'K isolated brand',kind:'client'});
    const cw=await f.json(creator.context,'/workspaces','POST',{name:'K isolated studio',kind:'creator'});
    const b=`/workspaces/${bw.id}`,c=`/workspaces/${cw.id}`;
    const br=await f.json(brand.context,b+'/catalog/brands','POST',{name:'K brand'});
    const partner=await f.json(brand.context,b+'/brand/partners','POST',{name:'K studio',kind:'team'});
    let brief=await f.json(brand.context,b+'/brand/briefs','POST',{brand_id:br.id,title:'K image review',objective:'Manual',requirements:'Isolated',audience:'',channel:'website',content_type:'image',quantity:2,due_date:'2028-01-20',budget_minor:20000});
    brief=await f.json(brand.context,b+'/brand/briefs/'+brief.id,'PATCH',{version:brief.version,status:'ready'});
    let coop=await f.json(brand.context,b+'/cooperations','POST',{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[]});
    const cc=c+'/cooperations/'+coop.id,bc=b+'/cooperations/'+coop.id;
    coop=await f.json(creator.context,cc+'/respond','POST',{version:coop.version,decision:'accepted'});
    coop=await f.json(creator.context,cc+'/quotes','POST',{version:coop.version,quantity:2,amount_minor:15000,due_date:'2028-01-19',scope:'Two images',revision_limit:3,notes:''});
    coop=await f.json(creator.context,cc+'/quotes/'+coop.quotes[0].id+'/submit','POST',{version:coop.version});
    const quote=coop.quotes[0];coop=await f.json(brand.context,bc+'/quotes/'+quote.id+'/confirm','POST',{version:coop.version,brief_version:brief.version,quote_version:quote.version});
    const pp=c+'/production/projects/'+coop.project_id,bp=b+'/brand/projects/'+coop.project_id,project=await f.json(creator.context,pp);
    let task=await f.json(creator.context,pp+'/tasks','POST',{project_version:project.version,title:'K version review',specification:'Version-bound',assignee_id:creator.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
    const upload=await creator.context.request.post(f.apiBase+'/api/v1'+pp+'/uploads',{headers,multipart:{file:{name:'production.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')}}});expect(upload.status()).toBe(201);const image=await upload.json();
    async function submit(){task=await f.json(creator.context,pp+'/tasks/'+task.id+'/draft','POST',{version:task.version,note:'K version',declared_quantity:1,media_ids:[image.id]});task=await f.json(creator.context,pp+'/tasks/'+task.id+'/submit','POST',{version:task.version});}
    async function review(){const tasks=await f.json(brand.context,bp+'/tasks'),mirror=tasks.items.find((t:any)=>t.id===task.brand_task_id);await f.json(brand.context,bp+'/tasks/'+mirror.id+'/submissions/'+task.submissions.at(-1).id+'/review','POST',{version:mirror.version,decision:'changes_requested',comment:'Revise current version'});task=(await f.json(creator.context,pp)).tasks.find((t:any)=>t.id===task.id);}
    await submit();await review();await submit();
    const v2sid=task.submissions.at(-1).id,v2=bp+'/tasks/'+task.brand_task_id+'/submissions/'+v2sid+'/feedback';
    expect((await f.json(brand.context,v2)).submission_sequence).toBe(2);
    const page=await brand.context.newPage();page.setDefaultTimeout(15000);await page.goto(`/app/${bw.id}/projects/${coop.project_id}?task=${task.brand_task_id}`);
    await page.getByRole('button',{name:'批注与处理',exact:true}).first().click();
    const region=page.getByRole('region',{name:'交付版本批注',exact:true}).first();
    await expect(region).toContainText('正式版本 2');
    const w=await f.json(brand.context,v2);await region.getByLabel('批注图片',{exact:true}).selectOption(w.images[0].id);
    await expect.poll(()=>region.locator('img').evaluateAll(xs=>xs.some(x=>(x as HTMLImageElement).naturalWidth>0))).toBe(true);
    await region.getByLabel('批注意见',{exact:true}).fill('K v2 only region');
    await region.getByRole('button',{name:'整图',exact:true}).click();
    await region.getByRole('button',{name:'添加批注',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();expect((await f.json(brand.context,v2)).items).toEqual([]);
    await region.getByRole('button',{name:'添加批注',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认添加批注',exact:true}).click();await expect(page.getByRole('alertdialog')).toHaveCount(0);
    for(const width of [390,1024]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/jp-K-screens/feedback-${width}.png`,fullPage:true});}
    let state=await f.json(creator.context,pp+'/tasks/'+task.id+'/submissions/'+v2sid+'/feedback');
    const item=state.items[0];state=await f.json(creator.context,pp+'/tasks/'+task.id+'/submissions/'+v2sid+'/feedback/'+item.id+'/status','POST',{task_version:state.task_version,project_version:state.project_version,version:item.version,status:'addressed',note:'Addressed v2'});
    let latest=await f.json(brand.context,v2);await f.json(brand.context,v2+'/'+item.id+'/status','POST',{task_version:latest.task_version,project_version:latest.project_version,version:latest.items[0].version,status:'resolved',note:'Checked v2 only'});
    await review();await submit();
    const v3=bp+'/tasks/'+task.brand_task_id+'/submissions/'+task.submissions.at(-1).id+'/feedback';
    latest=await f.json(brand.context,v3);expect(latest.submission_sequence).toBe(3);expect(latest.items).toEqual([]);expect(latest.decision).toBe('pending');expect((await f.json(brand.context,v2)).items[0].id).toBe(item.id);expect((await f.json(brand.context,v2)).can_write).toBe(false);
    expect((await f.json(creator.context,pp)).deliverables[0].accepted_quantity).toBe(0);
    let terms=await f.json(creator.context,cc+'/changes');
    let change=await f.json(creator.context,cc+'/changes','POST',{base_terms_version:terms.terms_version,title:'English detail page',reason:'Additional language requested',scope:'Two images plus one English detail page',delta_amount_minor:3000,new_due_date:'2028-01-22',deliverables:[{title:'English detail page',content_type:'detail_page',required_quantity:1}]});
    expect((await f.json(creator.context,pp)).deliverables).toHaveLength(1);
    change=await f.json(brand.context,bc+'/changes/'+change.id+'/confirm','POST',{version:change.version});expect(change.status).toBe('pending');expect((await f.json(creator.context,pp)).amount_minor).toBe(15000);
    const cp=await creator.context.newPage();await cp.goto(`/app/${cw.id}/cooperations/${coop.id}/changes`);await expect(cp.getByText('English detail page',{exact:true}).first()).toBeVisible();await cp.screenshot({path:'.runtime/jp-K-screens/terms-pending.png',fullPage:true});
    change=await f.json(creator.context,cc+'/changes/'+change.id+'/confirm','POST',{version:change.version});expect(change.status).toBe('applied');
    const changed=await f.json(creator.context,pp);expect(changed.deliverables).toHaveLength(2);expect(changed.amount_minor).toBe(18000);expect(changed.due_date).toBe('2028-01-22');expect(changed.scope).toContain('English');
  }finally{await f.close();}
});
