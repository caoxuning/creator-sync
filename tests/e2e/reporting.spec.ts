import {test,expect,type Page} from '@playwright/test';
import {mkdir,readFile} from 'node:fs/promises';
import {creativeFixture,creativeJson} from './helpers/creative';
import {headers} from './helpers/roles';

function today(){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const part=(name:string)=>parts.find(p=>p.type===name)!.value;return `${part('year')}-${part('month')}-${part('day')}`;}

async function reportingPixels(page:Page,name:string){
  await mkdir('.runtime/roles',{recursive:true});
  for(const [width,height] of [[1920,1080],[1440,900],[1024,768],[390,844]]){
    await page.setViewportSize({width,height});await page.evaluate(async()=>{await document.fonts.ready;if(document.activeElement instanceof HTMLElement)document.activeElement.blur();window.scrollTo(0,0);});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    await page.screenshot({path:`.runtime/roles/reporting-${name}-${width}.png`,fullPage:true,animations:'disabled'});
  }
  await page.setViewportSize({width:1440,height:900});
}

test('real reporting reconciles both private ledgers and CSV to actual same-day entries and paid-on records',async({browser})=>{
  const f=await creativeFixture(browser);
  try{
    const day=today(),query=new URLSearchParams({start_date:day,end_date:day}),creator=`${f.wp}/finance`,brand=`${f.brand.wp}/finance`,project=`${creator}/projects/${f.coop.project_id}`;
    let data=await creativeJson(f.owner.context,`${project}/entries`,'POST',{request_id:crypto.randomUUID(),kind:'payable',category:'production',title:'=1+1',amount_minor:12345,due_date:'2028-01-20',counterparty:'本方构造协作者',notes:'不得在报表暴露此内部备注'}),entry=data.entries[0];
    data=await creativeJson(f.owner.context,`${creator}/entries/${entry.id}/settlements`,'POST',{request_id:crypto.randomUUID(),entry_version:entry.version,amount_minor:2345,paid_on:day,reference:'私有凭据字段',notes:''});entry=data.entries[0];
    await creativeJson(f.brand.owner.context,`${brand}/projects/${f.coop.project_id}/entries`,'POST',{request_id:crypto.randomUUID(),kind:'payable',category:'outsourcing',title:'品牌私有外包',amount_minor:70001,due_date:'2028-01-20',counterparty:'品牌内部往来方',notes:''});
    const report=await creativeJson(f.owner.context,`${f.wp}/reports/overview?${query}`);expect(report.finance).toEqual({currency:'CNY',receivable_created_minor:0,payable_created_minor:12345,received_minor:0,paid_minor:2345});expect(report.cooperation.created_total).toBe(1);expect(report.cooperation.by_status.find((r:{status:string})=>r.status==='confirmed').count).toBe(1);expect(report.delivery.submitted_versions).toBe(0);
    const rows=await creativeJson(f.owner.context,`${f.wp}/reports/records?category=finance&${query}&limit=1`);expect(rows.total).toBe(2);expect(rows.items).toHaveLength(1);const next=await creativeJson(f.owner.context,`${f.wp}/reports/records?category=finance&${query}&limit=1&offset=1`);expect(next.items[0].id).not.toBe(rows.items[0].id);expect([...rows.items,...next.items].every((r:{source_href:string})=>r.source_href===`/app/${f.cw.id}/finance?project_id=${f.coop.project_id}`)).toBe(true);
    const exported=await f.owner.context.request.get(`/api/v1${f.wp}/reports/export?category=finance&${query}`);expect(exported.status()).toBe(200);expect(exported.headers()['content-type']).toContain('text/csv');expect(exported.headers()['content-disposition']).toContain('attachment');const csv=await exported.text();expect(csv).toContain("'=1+1");expect(csv).toContain('12345');expect(csv).toContain('2345');for(const secret of ['70001','品牌私有外包','私有凭据字段','不得在报表暴露此内部备注'])expect(csv).not.toContain(secret);
    expect((await creativeJson(f.brand.owner.context,`${f.brand.wp}/reports/overview?${query}`)).finance.payable_created_minor).toBe(70001);
    for(const user of [f.member,f.viewer])for(const path of ['overview','records?category=finance','export?category=finance']){const join=path.includes('?')?'&':'?';expect((await user.context.request.get(`/api/v1${f.wp}/reports/${path}${join}${query}`)).status()).toBe(403);}
    expect((await f.brand.owner.context.request.get(`/api/v1${f.wp}/reports/overview?${query}`)).status()).toBe(404);
    const payment=entry.settlements[0];await creativeJson(f.owner.context,`${creator}/entries/${entry.id}/settlements/${payment.id}/void`,'POST',{entry_version:entry.version,reason:'构造测试重复记录作废'});expect((await creativeJson(f.owner.context,`${f.wp}/reports/overview?${query}`)).finance.paid_minor).toBe(0);
    expect((await creativeJson(f.owner.context,f.pp)).deliverables[0].accepted_quantity).toBe(0);
  }finally{await f.close();}
});

test('actual formal versions and own-team task rows reconcile without leaking private drafts or double-counting mirrors',async({browser})=>{
  const f=await creativeFixture(browser);
  try{
    const day=today(),query=new URLSearchParams({start_date:day,end_date:day}),project=await creativeJson(f.owner.context,f.pp);let task=await creativeJson(f.owner.context,`${f.pp}/tasks`,'POST',{project_version:project.version,title:'统计正式版本 · 构造',specification:'私有制作细节不进入报表',assignee_id:f.member.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
    await f.brand.task('品牌内部任务 · 构造',f.brand.owner.user.id);
    const upload=await f.member.context.request.post(`/api/v1${f.pp}/uploads`,{headers,multipart:{file:{name:'report.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')}}});expect(upload.status()).toBe(201);
    task=await creativeJson(f.member.context,`${f.pp}/tasks/${task.id}/draft`,'POST',{version:task.version,note:'私有草稿不算正式交付',declared_quantity:1,media_ids:[(await upload.json()).id]});expect((await creativeJson(f.owner.context,`${f.wp}/reports/overview?${query}`)).delivery.submitted_versions).toBe(0);
    task=await creativeJson(f.owner.context,`${f.pp}/tasks/${task.id}/submit`,'POST',{version:task.version});const mirror=(await creativeJson(f.brand.owner.context,`${f.bp}/tasks`)).items.find((v:{id:string})=>v.id===task.brand_task_id);await creativeJson(f.brand.owner.context,`${f.bp}/tasks/${mirror.id}/submissions/${task.submissions[0].id}/review`,'POST',{version:mirror.version,decision:'accepted',comment:'正式版本统计构造'});
    for(const [actor,wp] of [[f.owner,f.wp],[f.brand.owner,f.brand.wp]] as const){const report=await creativeJson(actor.context,`${wp}/reports/overview?${query}`);expect(report.delivery).toEqual({submitted_versions:1,accepted_versions:1,returned_versions:0});expect(report.workload.created_tasks).toBe(1);const rows=await creativeJson(actor.context,`${wp}/reports/records?category=delivery&${query}`);expect(rows.total).toBe(2);expect(new Set(rows.items.map((v:{id:string})=>v.id)).size).toBe(2);expect(rows.items.every((v:{source_href:string})=>v.source_href.endsWith(`task=${wp===f.wp?task.id:mirror.id}`))).toBe(true);expect(JSON.stringify(rows)).not.toContain('私有草稿');}
  }finally{await f.close();}
});

test('real manager reporting applies dates explicitly, downloads the same range and opens the authorized ledger',async({browser})=>{
  test.setTimeout(120000);const f=await creativeFixture(browser);
  try{
    const day=today(),start=day.slice(0,8)+'01',finance=`${f.wp}/finance/projects/${f.coop.project_id}`;await creativeJson(f.owner.context,`${finance}/entries`,'POST',{request_id:crypto.randomUUID(),kind:'payable',category:'production',title:'报表中的本方制作支出 · 构造',amount_minor:12345,due_date:'2028-01-20',counterparty:'构造往来方',notes:''});
    const page=await f.owner.context.newPage();page.setDefaultTimeout(10000);await page.goto(`/app/${f.cw.id}/reports`);await expect(page.getByRole('heading',{name:'经营统计',exact:true})).toBeVisible();await page.getByRole('tab',{name:'费用',exact:true}).click();await expect(page.getByRole('region',{name:'来源记录',exact:true})).toContainText('报表中的本方制作支出 · 构造');await expect(page.getByLabel('统计摘要',{exact:true})).toContainText('123.45');await reportingPixels(page,'actual-creator-finance');
    await page.getByLabel('开始日期',{exact:true}).fill(day);await expect(page.getByLabel('已应用日期',{exact:true})).toContainText(`${start} 至 ${day}`);const exports:string[]=[];page.on('request',r=>{if(r.url().includes('/reports/export?'))exports.push(r.url());});
    const before=page.waitForEvent('download');await page.getByRole('button',{name:'导出CSV',exact:true}).click();expect((await before).suggestedFilename()).toBe(`report-finance-${start}-${day}.csv`);expect(new URL(exports[0]).searchParams.get('start_date')).toBe(start);
    await page.getByRole('button',{name:'应用范围',exact:true}).click();await expect(page.getByLabel('已应用日期',{exact:true})).toContainText(`${day} 至 ${day}`);await expect(page.getByLabel('统计摘要',{exact:true})).toContainText('123.45');const after=page.waitForEvent('download');await page.getByRole('button',{name:'导出CSV',exact:true}).click();expect((await after).suggestedFilename()).toBe(`report-finance-${day}-${day}.csv`);expect(new URL(exports[1]).searchParams.get('start_date')).toBe(day);
    await page.getByRole('link',{name:'查看来源 报表中的本方制作支出 · 构造',exact:true}).click();await expect(page).toHaveURL(new RegExp(`/finance\\?project_id=${f.coop.project_id}`));await expect(page.getByRole('heading',{name:'财务台账',exact:true})).toBeVisible();
    const brand=await f.brand.owner.context.newPage();await brand.goto(`/app/${f.brand.ws.id}/reports`);await expect(brand.getByRole('tab',{name:'合作',exact:true})).toHaveAttribute('aria-selected','true');await expect(brand.getByLabel('统计摘要',{exact:true})).toContainText('1');await reportingPixels(brand,'actual-brand-cooperation');
    for(const actor of [f.member,f.viewer]){const denied=await actor.context.newPage();let requests=0;denied.on('request',r=>{if(r.url().includes('/reports/'))requests++;});await denied.goto(`/app/${f.cw.id}/reports`);await expect(denied.getByRole('button',{name:'导出CSV',exact:true})).toHaveCount(0);await expect(denied.getByRole('alert')).toBeVisible();expect(requests).toBe(0);}
  }finally{await f.close();}
});
