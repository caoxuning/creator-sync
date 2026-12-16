import {test,expect,type Browser,type Page} from '@playwright/test';
import {mkdir,readFile} from 'node:fs/promises';
import {creativeFixture,creativeJson} from './helpers/creative';
import {fixture,headers} from './helpers/roles';

function tomorrow(){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(Date.now()+86400000));const part=(name:string)=>parts.find(p=>p.type===name)!.value;return `${part('year')}-${part('month')}-${part('day')}`;}
function monday(day:string){const d=new Date(`${day}T00:00:00Z`);d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10);}

async function inboxPixels(page:Page,name:string){
  await mkdir('.runtime/roles',{recursive:true});
  for(const [width,height] of [[1920,1080],[1440,900],[1024,768],[390,844]]){
    await page.setViewportSize({width,height});await page.evaluate(async()=>{await document.fonts.ready;if(document.activeElement instanceof HTMLElement)document.activeElement.blur();window.scrollTo(0,0);});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    await page.screenshot({path:`.runtime/roles/inbox-${name}-${width}.png`,fullPage:true,animations:'disabled'});
  }
  await page.setViewportSize({width:1440,height:900});
}

async function reuseFixture(browser:Browser){
  const f=await fixture(browser),member=await f.invite('member');
  let task=await f.task('通知落点验收图片 · 构造',f.owner.user.id);
  const uploaded=await f.owner.context.request.post(`/api/v1${f.wp}/catalog/media`,{headers,multipart:{brand_id:f.brand.id,file:{name:'accepted.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')}}});expect(uploaded.status()).toBe(201);
  const pp=`${f.base}/projects/${f.project.id}`,submission=await creativeJson(f.owner.context,`${pp}/tasks/${task.id}/submissions`,'POST',{version:task.version,note:'独立构造正式版本',media_ids:[(await uploaded.json()).id],declared_quantity:1});task=(await creativeJson(f.owner.context,`${pp}/tasks`)).items.find((t:{id:string})=>t.id===task.id);
  await creativeJson(f.owner.context,`${pp}/tasks/${task.id}/submissions/${submission.id}/review`,'POST',{version:task.version,decision:'accepted',comment:'已核对构造版本'});
  const library=`${f.wp}/library`,asset=await creativeJson(f.owner.context,`${library}/assets`,'POST',{request_id:crypto.randomUUID(),submission_id:submission.id,title:'已验收图片 · 通知验收',category:'photography',tags:[],usage_scope:'同品牌网站展示',allowed_channels:['website'],rights_confirmed:true}),project=await creativeJson(f.owner.context,pp);
  const reuse=await creativeJson(member.context,`${library}/reuses`,'POST',{request_id:crypto.randomUUID(),asset_id:asset.id,asset_version:asset.version,target_kind:'project',target_id:f.project.id,target_version:project.version,channel:'website',purpose:'新用途申请 · 构造'});
  return {...f,member,asset,reuse,library,async close(){await member.context.close();await f.owner.context.close();}};
}

test('real actionable notices are deduplicated, snapshot-bounded and private across cooperating teams',async({browser})=>{
  const f=await creativeFixture(browser),admin=await f.brand.invite('admin');
  try{
    const root=f.brand.wp,day=tomorrow(),resource=await creativeJson(f.brand.owner.context,`${root}/resources`,'POST',{request_id:crypto.randomUUID(),kind:'equipment',name:'通知预约相机 · 构造',user_id:null,skills:[],notes:''}),project=await creativeJson(f.brand.owner.context,f.bp);
    const body={request_id:crypto.randomUUID(),title:'预约通知一 · 构造',resources:[{id:resource.id,version:resource.version}],starts_at:`${day}T09:00:00+08:00`,ends_at:`${day}T10:00:00+08:00`,project_id:f.coop.project_id,task_id:null,project_version:project.version,task_version:null,notes:'不对外共享的本方排期'};
    const booking=await creativeJson(admin.context,`${root}/resource-bookings`,'POST',body),inbox=`${root}/inbox`;
    const first=await creativeJson(f.brand.owner.context,`${inbox}/notifications?category=schedule`),notice=first.items.find((n:{resource_title:string})=>n.resource_title===booking.title);expect(notice).toBeDefined();expect(notice.source_href).toContain(`booking_id=${booking.id}`);expect(notice.read).toBe(false);
    const repeated=await creativeJson(f.brand.owner.context,`${inbox}/notifications?category=schedule&as_of=${encodeURIComponent(first.as_of)}`);expect(repeated.items.map((n:{id:string})=>n.id)).toEqual(first.items.map((n:{id:string})=>n.id));expect((await creativeJson(f.owner.context,`${f.wp}/inbox/notifications?category=schedule`)).items).toHaveLength(0);
    const second=await creativeJson(admin.context,`${root}/resource-bookings`,'POST',{...body,request_id:crypto.randomUUID(),title:'预约通知二 · 构造',starts_at:`${day}T10:00:00+08:00`,ends_at:`${day}T11:00:00+08:00`});
    const frozen=await creativeJson(f.brand.owner.context,`${inbox}/notifications?category=schedule&as_of=${encodeURIComponent(first.as_of)}`);expect(frozen.items.some((n:{resource_title:string})=>n.resource_title===second.title)).toBe(false);expect((await creativeJson(f.brand.owner.context,`${inbox}/notifications?category=schedule`)).items.some((n:{resource_title:string})=>n.resource_title===second.title)).toBe(true);
    expect((await f.brand.owner.context.request.post(`/api/v1${inbox}/notifications/read`,{headers,data:{event_ids:[notice.id,crypto.randomUUID()]}})).status()).toBe(404);expect((await creativeJson(f.brand.owner.context,`${inbox}/notifications?category=schedule`)).items.find((n:{id:string})=>n.id===notice.id).read).toBe(false);
    await creativeJson(f.brand.owner.context,`${inbox}/notifications/${notice.id}/read`,'POST');await creativeJson(f.brand.owner.context,`${inbox}/notifications/${notice.id}/read`,'POST');expect((await creativeJson(f.brand.owner.context,`${inbox}/notifications?category=schedule`)).items.find((n:{id:string})=>n.id===notice.id).read).toBe(true);
    const todos=await creativeJson(f.brand.owner.context,`${inbox}/todos?category=booking`);expect(todos.items.some((n:{source_href:string})=>n.source_href.includes(booking.id))).toBe(true);expect((await creativeJson(f.brand.owner.context,f.bp)).deliverables).toEqual(project.deliverables);
  }finally{await admin.context.close();await f.close();}
});

test('a protected booking deep link opens the exact existing booking and closing clears its URL identity',async({browser})=>{
  const f=await fixture(browser);
  try{
    const resource=await creativeJson(f.owner.context,`${f.wp}/resources`,'POST',{request_id:crypto.randomUUID(),kind:'equipment',name:'深链器材 · 构造',user_id:null,skills:[],notes:''}),project=await creativeJson(f.owner.context,`${f.base}/projects/${f.project.id}`),day=tomorrow();
    const booking=await creativeJson(f.owner.context,`${f.wp}/resource-bookings`,'POST',{request_id:crypto.randomUUID(),title:'精确预约落点 · 构造',resources:[{id:resource.id,version:resource.version}],starts_at:`${day}T09:00:00+08:00`,ends_at:`${day}T10:00:00+08:00`,project_id:f.project.id,task_id:null,project_version:project.version,task_version:null,notes:''});
    const page=await f.owner.context.newPage();page.setDefaultTimeout(10000);await page.goto(`/app/${f.ws.id}/resources?booking_id=${booking.id}&week=${monday(day)}`);await expect(page.getByRole('dialog',{name:`预约详情 · ${booking.title}`,exact:true})).toBeVisible();await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);expect(new URL(page.url()).searchParams.has('booking_id')).toBe(false);await page.reload();await expect(page.getByRole('dialog')).toHaveCount(0);
  }finally{await f.owner.context.close();}
});

test('an accepted-asset reuse deep link opens the actual request rather than just the asset list',async({browser})=>{
  const f=await reuseFixture(browser);
  try{
    const page=await f.owner.context.newPage();page.setDefaultTimeout(10000);await page.goto(`/app/${f.ws.id}/library?reuse_id=${f.reuse.id}`);await expect(page.getByRole('tab',{name:'复用记录',exact:true})).toHaveAttribute('aria-selected','true');const detail=page.getByRole('region',{name:'复用完整详情',exact:true});await expect(detail).toContainText(f.reuse.purpose);await expect(detail).toContainText(f.reuse.target_title);await expect(detail.getByRole('button',{name:'批准复用',exact:true})).toBeVisible();expect((await creativeJson(f.owner.context,`${f.library}/reuses/${f.reuse.id}`)).status).toBe('pending');
  }finally{await f.close();}
});

test('actual inbox UI preserves a committed unknown read set, confirms scope and reaches the real reuse request',async({browser})=>{
  test.setTimeout(120000);const f=await reuseFixture(browser),viewer=await f.invite('viewer');
  try{
    const root=`${f.wp}/inbox`,page=await f.owner.context.newPage();page.setDefaultTimeout(10000);
    await page.goto(`/app/${f.ws.id}/notifications`);const row=page.getByRole('article').filter({hasText:f.asset.title});await expect(row).toHaveCount(1);await expect(page.locator('.InboxBell')).toContainText('1');
    await inboxPixels(page,'actual-notifications');await page.getByRole('tab',{name:'我的待办',exact:true}).click();await expect(page.getByRole('article').filter({hasText:f.asset.title})).toContainText('待审阅');await inboxPixels(page,'actual-todos');
    await page.getByRole('tab',{name:'通知',exact:true}).click();const requests:string[]=[];
    await page.route(`**/api/v1${root}/notifications/read`,async route=>{requests.push(JSON.stringify(route.request().postDataJSON()));if(requests.length===1){const actual=await route.fetch();expect(actual.status()).toBe(200);return route.fulfill({status:503,json:{error:{code:'database_unavailable'}}});}return route.continue();});
    await page.getByRole('button',{name:'标记本页已读',exact:true}).click();await page.getByRole('alertdialog',{name:'确认标为已读',exact:true}).getByRole('button',{name:'取消',exact:true}).click();expect(requests).toHaveLength(0);expect((await creativeJson(f.owner.context,`${root}/unread`)).unread_count).toBe(1);
    await page.getByRole('button',{name:'标记本页已读',exact:true}).click();await page.getByRole('alertdialog',{name:'确认标为已读',exact:true}).getByRole('button',{name:'确认标为已读',exact:true}).click();await expect(page.getByRole('alertdialog').getByRole('alert')).toContainText('结果未知');expect((await creativeJson(f.owner.context,`${root}/unread`)).unread_count).toBe(0);
    await page.getByRole('alertdialog').getByRole('button',{name:'重试原请求',exact:true}).click();await expect(page.getByRole('alertdialog')).toHaveCount(0);expect(requests).toHaveLength(2);expect(requests[1]).toBe(requests[0]);await expect(page.locator('.InboxBell')).toContainText('0');await expect(row).toContainText('已读');
    await row.getByRole('link',{name:'查看来源',exact:true}).click();await expect(page).toHaveURL(new RegExp(`reuse_id=${f.reuse.id}`));await expect(page.getByRole('region',{name:'复用完整详情',exact:true})).toContainText(f.reuse.purpose);expect((await creativeJson(f.owner.context,`${f.library}/reuses/${f.reuse.id}`)).status).toBe('pending');
    await page.getByRole('button',{name:'关闭成果详情',exact:true}).click();expect(new URL(page.url()).searchParams.has('reuse_id')).toBe(false);await page.reload();await expect(page.getByRole('region',{name:'复用完整详情',exact:true})).toHaveCount(0);
    await creativeJson(f.owner.context,`${f.library}/reuses/${f.reuse.id}/decision`,'POST',{version:f.reuse.version,asset_version:f.asset.version,decision:'approved',reason:'独立验收范围核对',scope_confirmed:true});
    const member=await f.member.context.newPage();await member.goto(`/app/${f.ws.id}/notifications`);await expect(member.getByRole('article').filter({hasText:f.asset.title})).toContainText('复用申请已批准');await member.getByRole('article').filter({hasText:f.asset.title}).getByRole('link',{name:'查看来源',exact:true}).click();await expect(member.getByRole('region',{name:'复用完整详情',exact:true})).toContainText('已批准');
    const vp=await viewer.context.newPage();await vp.goto(`/app/${f.ws.id}/notifications`);await expect(vp.getByText('暂无通知',{exact:true})).toBeVisible();await vp.getByRole('tab',{name:'我的待办',exact:true}).click();await expect(vp.getByText('暂无待办',{exact:true})).toBeVisible();expect((await creativeJson(viewer.context,`${root}/todos`)).total).toBe(0);
  }finally{await viewer.context.close();await f.close();}
});

test('formal review notifies the assigned creator with its own task ID and current role revocation clears access',async({browser})=>{
  const f=await creativeFixture(browser);
  try{
    const project=await creativeJson(f.owner.context,f.pp);let task=await creativeJson(f.owner.context,`${f.pp}/tasks`,'POST',{project_version:project.version,title:'正式审阅通知 · 构造',specification:'仅用于跨方通知验收',assignee_id:f.member.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
    const upload=await f.member.context.request.post(`/api/v1${f.pp}/uploads`,{headers,multipart:{file:{name:'notice.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')}}});expect(upload.status()).toBe(201);
    task=await creativeJson(f.member.context,`${f.pp}/tasks/${task.id}/draft`,'POST',{version:task.version,note:'私有草稿不通知对方',declared_quantity:1,media_ids:[(await upload.json()).id]});expect((await creativeJson(f.brand.owner.context,`${f.brand.wp}/inbox/notifications?category=delivery`)).total).toBe(0);
    task=await creativeJson(f.owner.context,`${f.pp}/tasks/${task.id}/submit`,'POST',{version:task.version});const brandTasks=await creativeJson(f.brand.owner.context,`${f.bp}/tasks`),mirror=brandTasks.items.find((v:{id:string})=>v.id===task.brand_task_id);
    await creativeJson(f.brand.owner.context,`${f.bp}/tasks/${mirror.id}/submissions/${task.submissions[0].id}/review`,'POST',{version:mirror.version,decision:'changes_requested',comment:'请修改正面角度'});
    const inbox=`${f.wp}/inbox`,notes=await creativeJson(f.member.context,`${inbox}/notifications?category=delivery`),notice=notes.items.find((v:{title:string})=>v.title==='成果有审阅更新');expect(notice.source_href).toBe(`/app/${f.cw.id}/projects/${f.coop.project_id}?task=${task.id}`);expect(notice.source_href).not.toContain(mirror.id);expect((await creativeJson(f.viewer.context,`${inbox}/notifications`)).total).toBe(0);
    const page=await f.member.context.newPage();await page.goto(notice.source_href);await expect(page.getByRole('heading',{name:task.title,exact:true})).toBeVisible();
    const members=(await creativeJson(f.owner.context,`${f.wp}/members`)).items,member=members.find((v:{user_id:string})=>v.user_id===f.member.user.id);await creativeJson(f.owner.context,`${f.wp}/members/${member.id}`,'DELETE');expect((await f.member.context.request.post(`/api/v1${inbox}/notifications/${notice.id}/read`,{headers})).status()).toBe(404);await page.goto(`/app/${f.cw.id}/notifications`);await expect(page.getByRole('article')).toHaveCount(0);
  }finally{await f.close();}
});

test('a live membership removal clears private rows and badge on real unread 404 and stops polling',async({browser})=>{
  const f=await reuseFixture(browser);
  try{
    await creativeJson(f.owner.context,`${f.library}/reuses/${f.reuse.id}/decision`,'POST',{version:f.reuse.version,asset_version:f.asset.version,decision:'approved',reason:'通知撤权测试',scope_confirmed:true});
    const page=await f.member.context.newPage();page.setDefaultTimeout(6000);await page.clock.install();const unreadRequests:string[]=[];page.on('request',r=>{if(r.url().endsWith(`${f.wp}/inbox/unread`))unreadRequests.push(r.url());});
    await page.goto(`/app/${f.ws.id}/notifications`);await expect(page.getByRole('article').filter({hasText:f.asset.title})).toHaveCount(1);await expect(page.locator('.InboxBell')).toContainText('1');await page.getByRole('checkbox',{name:'选择通知 复用申请已批准',exact:true}).check();
    const members=(await creativeJson(f.owner.context,`${f.wp}/members`)).items,member=members.find((v:{user_id:string})=>v.user_id===f.member.user.id);await creativeJson(f.owner.context,`${f.wp}/members/${member.id}`,'DELETE');
    const refusal=page.waitForResponse(r=>r.url().endsWith(`${f.wp}/inbox/unread`)&&r.status()===404);await page.clock.runFor(15100);await refusal;await expect(page.getByRole('article')).toHaveCount(0);await expect(page.locator('.InboxBell')).toContainText('—');await expect(page.getByRole('button',{name:'标记所选已读',exact:true})).toBeDisabled();const after=unreadRequests.length;await page.clock.runFor(45000);expect(unreadRequests).toHaveLength(after);
  }finally{await f.close();}
});
