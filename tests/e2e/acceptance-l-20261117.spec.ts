import {test,expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {platformFixture} from './helpers/platform-api';

test('L isolated real UI: three kinds, conflict, task reschedule and cancellation',async({browser})=>{
  test.setTimeout(150000);
  const f=await platformFixture(browser);
  try{
    const a=await f.account('L acceptance'),ctx=a.context;
    const j=(p:string,m='GET',d?:unknown)=>f.json(ctx,p,m,d);
    const ws=await j('/workspaces','POST',{name:'L isolated acceptance',kind:'client'}),wp=`/workspaces/${ws.id}`;
    const brand=await j(wp+'/catalog/brands','POST',{name:'L test brand',description:'',guidelines:''});
    const partner=await j(wp+'/brand/partners','POST',{name:'L studio',kind:'team',specialty:'',contact:'',notes:''});
    let brief=await j(wp+'/brand/briefs','POST',{brand_id:brand.id,title:'L acceptance project',objective:'Photo',audience:'',requirements:'Photo',channel:'website',content_type:'image',quantity:1,due_date:'2028-03-31',budget_minor:10000});
    const bp=wp+'/brand/briefs/'+brief.id;
    brief=await j(bp,'PATCH',{version:brief.version,status:'ready'});
    const quote=await j(bp+'/proposals','POST',{partner_id:partner.id,amount_minor:10000,due_date:'2028-03-31',notes:''});
    let project=await j(bp+'/start-project','POST',{version:brief.version,proposal_id:quote.id,proposal_version:quote.version});
    const pp=wp+'/brand/projects/'+project.id;
    const task=await j(pp+'/tasks','POST',{title:'L linked task',specification:'Private task',due_date:'2028-03-01',deliverable_id:project.deliverables[0].id});
    project=await j(pp);
    const resources=[];
    for(const kind of ['person','equipment','venue'])resources.push(await j(wp+'/resources','POST',{request_id:crypto.randomUUID(),kind,name:'L '+kind,user_id:kind==='person'?a.user.id:null,skills:['photography'],notes:'Synthetic isolated acceptance'}));
    const refs=resources.map(r=>({id:r.id,version:r.version}));
    const body={request_id:crypto.randomUUID(),title:'L three-resource shoot',resources:refs,starts_at:'2028-03-01T09:00:00+08:00',ends_at:'2028-03-01T10:00:00+08:00',project_id:project.id,project_version:project.version,task_id:task.id,task_version:task.version};
    const booked=await j(wp+'/resource-bookings','POST',body);
    const conflict=await ctx.request.post(f.apiBase+'/api/v1'+wp+'/resource-bookings',{headers:{Origin:process.env.WEB_BASE_URL!},data:{...body,request_id:crypto.randomUUID()}});
    expect(conflict.status()).toBe(409);
    const other=await f.account('L outsider');
    expect((await other.context.request.get(f.apiBase+'/api/v1'+wp+'/resource-bookings/'+booked.id)).status()).toBe(404);
    const page=await ctx.newPage();
    await page.goto(`/app/${ws.id}/resources?week=2028-02-28&project_id=${project.id}`);
    await expect(page.getByRole('heading',{name:'资源排期',exact:true})).toBeVisible();
    await expect(page.getByText(body.title,{exact:true}).first()).toBeVisible();
    await page.getByText(body.title,{exact:true}).first().click();
    await page.getByRole('dialog').getByRole('button',{name:'改期',exact:true}).click();
    const move=page.getByRole('dialog',{name:'改期预约',exact:true});
    await move.getByLabel('开始时间（上海）',{exact:true}).fill('2028-03-01T11:00');
    await move.getByLabel('结束时间（上海）',{exact:true}).fill('2028-03-01T12:00');
    await move.getByLabel('改期说明',{exact:true}).fill('L acceptance move');
    await move.getByRole('button',{name:'检查冲突',exact:true}).click();
    await expect(move.getByRole('status').filter({hasText:'检查通过，尚未预留资源。'})).toBeVisible();
    await move.getByRole('button',{name:'核对预约',exact:true}).click();
    await expect(page.getByRole('alertdialog')).toContainText('L linked task');
    await expect(page.getByRole('alertdialog')).toContainText('不改变任务状态');
    await mkdir('.runtime/jp-L-screens',{recursive:true});
    for(const width of [390,1024]){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      expect(await page.getByRole('alertdialog').evaluate(e=>e.scrollWidth-e.clientWidth)).toBe(0);
      await page.screenshot({path:`.runtime/jp-L-screens/reschedule-verified-${width}.png`,fullPage:true});
    }
    const movedResponse=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/reschedule'));
    await page.getByRole('alertdialog').getByRole('button',{name:'确认改期',exact:true}).click();
    expect((await movedResponse).status()).toBe(200);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(move).toHaveCount(0);
    let saved=await j(wp+'/resource-bookings/'+booked.id);
    expect(saved.events).toHaveLength(1);expect(saved.task.id).toBe(task.id);
    expect(await j(pp)).toEqual(project);
    const old={resources:refs,starts_at:body.starts_at,ends_at:body.ends_at};
    expect((await j(wp+'/resource-bookings/check','POST',old)).available).toBe(true);
    await page.getByText(body.title,{exact:true}).first().click();
    await page.getByLabel('取消原因',{exact:true}).fill('L acceptance release');
    await page.getByRole('dialog').getByRole('button',{name:'取消预约',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认取消预约',exact:true}).click();
    await expect.poll(async()=> (await j(wp+'/resource-bookings/'+booked.id)).state).toBe('cancelled');
    expect((await j(wp+'/resource-bookings/check','POST',{...old,starts_at:saved.starts_at,ends_at:saved.ends_at})).available).toBe(true);
    await page.reload();await expect(page.getByRole('heading',{name:'资源排期',exact:true})).toBeVisible();
    const detail=page.getByRole('dialog',{name:'预约详情 · '+body.title,exact:true});
    await expect(detail).toContainText('已取消');await expect(detail).toContainText('L acceptance release');
    for(const width of [390,1024]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/jp-L-screens/cancelled-verified-${width}.png`,fullPage:true});}
    await detail.getByRole('button',{name:'关闭对话框',exact:true}).click();
    await page.getByRole('tab',{name:'资源',exact:true}).click();
    for(const r of resources)await expect(page.getByRole('button',{name:'查看资源 '+r.name,exact:true})).toBeVisible();
    for(const width of [390,1024]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/jp-L-screens/resources-verified-${width}.png`,fullPage:true});}
  }finally{await f.close();}
});
