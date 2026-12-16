import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {fixture,login,capture,headers} from './helpers/roles';

test.describe.configure({mode:'serial'});

test('owner management stage exposes authorized audit and complete project export',async({browser})=>{
  const f=await fixture(browser);
  try {
    await f.task('所有者待办',f.owner.user.id);
    const page=await login(f.owner.context,f.owner.email);
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/overview$`));
    await page.getByRole('link',{name:'工作区管理',exact:true}).click();
    const nav=page.getByRole('navigation',{name:'工作区管理页面'});
    await nav.getByRole('link',{name:'操作记录',exact:true}).click();
    await expect(page.getByRole('heading',{name:'操作记录',exact:true})).toBeVisible();
    await expect(page.getByRole('table')).toContainText('验收所有者');
    await capture(page,'owner-audit');
    await page.setViewportSize({width:1440,height:900});
    await page.goto(`/app/${f.ws.id}/projects/${f.project.id}`);
    const download=page.waitForEvent('download');
    await page.getByRole('link',{name:'导出项目记录',exact:true}).click();
    const saved=await download;
    expect(saved.suggestedFilename()).toBe(`project-${f.project.id}.json`);
    const data=JSON.parse(await readFile((await saved.path())!,'utf8'));
    expect(data.project.id).toBe(f.project.id);
    expect(data.tasks.some((t:{title:string})=>t.title==='所有者待办')).toBeTruthy();
    expect(data.export_version).toBe(1);
  } finally {await f.owner.context.close();}
});

test('administrator management stage cannot appoint or alter managers and can manage ordinary members',async({browser})=>{
  const f=await fixture(browser);
  const admin=await f.invite('admin');
  const member=await f.invite('member');
  try {
    const page=await login(admin.context,admin.email);
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/overview$`));
    await expect(page.locator('.brand-kicker')).toContainText('品牌管理员');
    await expect(page.getByRole('link',{name:'团队管理',exact:true})).toBeVisible();
    await capture(page,'admin-home');
    await page.setViewportSize({width:1440,height:900});
    await page.goto(`/app/${f.ws.id}/members`);
    await page.getByRole('button',{name:'邀请成员',exact:true}).click();
    expect(await page.getByTestId('invitation-role').locator('option').evaluateAll(nodes=>nodes.map(n=>(n as HTMLOptionElement).value))).toEqual(['member','viewer']);
    await page.getByRole('button',{name:'关闭对话框',exact:true}).click();
    const members=await (await admin.context.request.get('/api/v1'+f.wp+'/members')).json();
    const ownerRow=members.items.find((m:{role:string})=>m.role==='owner');
    const self=members.items.find((m:{user_id:string})=>m.user_id===admin.user.id);
    const target=members.items.find((m:{user_id:string})=>m.user_id===member.user.id);
    for (const row of [ownerRow,self]) expect((await admin.context.request.patch(`/api/v1${f.wp}/members/${row.id}`,{headers,data:{role:'member'}})).status()).toBe(403);
    expect((await admin.context.request.patch(`/api/v1${f.wp}/members/${target.id}`,{headers,data:{role:'admin'}})).status()).toBe(403);
    expect((await admin.context.request.patch(`/api/v1${f.wp}/members/${target.id}`,{headers,data:{role:'viewer'}})).status()).toBe(200);
    expect((await admin.context.request.get(`/api/v1${f.base}/audit`)).status()).toBe(200);
    expect((await admin.context.request.patch(`/api/v1${f.wp}`,{headers,data:{name:'管理员维护后的团队',description:'验收'}})).status()).toBe(200);
    await page.goto(`/app/${f.ws.id}/projects/${f.project.id}`);
    await expect(page.getByRole('button',{name:'归档项目',exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'发起范围变更',exact:true})).toBeVisible();
  } finally {await admin.context.close();await member.context.close();await f.owner.context.close();}
});

test('member defaults to personal work without hiding team tasks or granting management actions',async({browser})=>{
  const f=await fixture(browser);
  const member=await f.invite('member');
  try {
    const mine=await f.task('我的图片任务',member.user.id);
    await f.task('同事的图片任务',f.owner.user.id);
    const page=await login(member.context,member.email);
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/work$`));
    await expect(page.getByRole('heading',{name:'我的工作',exact:true})).toBeVisible();
    await expect(page.getByRole('link',{name:/我的图片任务/})).toBeVisible();
    await expect(page.getByRole('link',{name:/同事的图片任务/})).toHaveCount(0);
    await page.getByRole('link',{name:'工作区管理',exact:true}).click();
    await expect(page.getByRole('navigation',{name:'工作区管理页面',exact:true})).toBeVisible();
    await expect(page.getByRole('navigation',{name:'工作区管理页面'}).getByRole('link',{name:'操作记录',exact:true})).toHaveCount(0);
    await page.getByRole('navigation',{name:'主要导航',exact:true}).getByRole('link',{name:'我的工作',exact:true}).click();
    await expect(page.getByRole('heading',{name:'我的工作',exact:true})).toBeVisible();
    await capture(page,'member-work');
    await page.setViewportSize({width:1440,height:900});
    await page.getByRole('button',{name:'团队任务',exact:true}).click();
    await expect(page.getByRole('link',{name:/同事的图片任务/})).toBeVisible();
    await page.getByRole('button',{name:'分配给我',exact:true}).click();
    await page.getByRole('link',{name:/我的图片任务/}).click();
    await expect(page).toHaveURL(new RegExp(`projects/${f.project.id}\\?task=${mine.id}`));
    await expect(page.getByRole('heading',{name:'我的图片任务',exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'提交新版本',exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'归档项目',exact:true})).toHaveCount(0);
    expect((await member.context.request.patch(`/api/v1${f.base}/projects/${f.project.id}/tasks/${mine.id}`,{headers,data:{version:mine.version,status:'in_progress'}})).status()).toBe(200);
    expect((await member.context.request.get(`/api/v1${f.base}/audit`)).status()).toBe(403);
    expect((await member.context.request.post(`/api/v1${f.base}/briefs/${f.brief.id}/start-project`,{headers,data:{version:f.brief.version,proposal_id:f.proposal.id,proposal_version:f.proposal.version}})).status()).toBe(403);
    const current=await (await member.context.request.get(`/api/v1${f.base}/projects/${f.project.id}`)).json();
    expect((await member.context.request.post(`/api/v1${f.base}/projects/${f.project.id}/archive`,{headers,data:{version:current.version}})).status()).toBe(403);
  } finally {await member.context.close();await f.owner.context.close();}
});

test('member library upload requires an active product and preserves brand-only restrictions',async({browser})=>{
  const f=await fixture(browser);
  const member=await f.invite('member');
  try {
    const page=await member.context.newPage();
    await page.goto(`/app/${f.ws.id}/assets`);
    await page.getByRole('button',{name:'上传图片',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'上传图片资料',exact:true});
    await dialog.getByLabel('所属商品',{exact:true}).selectOption(f.product.id);
    await dialog.getByLabel('图片文件',{exact:true}).setInputFiles('apps/web/public/design-lab/mountain.jpg');
    const upload=page.waitForResponse(r=>r.url().endsWith('/catalog/media')&&r.request().method()==='POST');
    await dialog.getByRole('button',{name:'开始上传',exact:true}).click();
    const response=await upload;
    expect(response.status()).toBe(201);
    const media=await response.json();
    expect(media.product_id).toBe(f.product.id);
    await expect(dialog).not.toBeVisible();
    expect((await member.context.request.post(`/api/v1${f.wp}/catalog/media`,{headers,multipart:{brand_id:f.brand.id,file:{name:'forbidden.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/mountain.jpg')}}})).status()).toBe(403);
  } finally {await member.context.close();await f.owner.context.close();}
});

test('viewer sees a read-only brand overview, can favorite and export, and loses access after removal',async({browser})=>{
  const f=await fixture(browser);
  const viewer=await f.invite('viewer');
  try {
    const task=await f.task('只读可查看的任务',f.owner.user.id);
    const upload=await f.owner.context.request.post(`/api/v1${f.wp}/catalog/media`,{headers,multipart:{brand_id:f.brand.id,file:{name:'role-reference.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/mountain.jpg')}}});
    expect(upload.status()).toBe(201);
    const media=await upload.json();
    const page=await login(viewer.context,viewer.email);
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/overview$`));
    await expect(page.getByRole('heading',{name:'品牌概览',exact:true})).toBeVisible();
    await expect(page.getByRole('link',{name:'新建需求',exact:true})).toHaveCount(0);
    await expect(page.getByRole('link',{name:'团队管理',exact:true})).toHaveCount(0);
    await page.getByRole('link',{name:'工作区管理',exact:true}).click();
    await expect(page.getByRole('navigation',{name:'工作区管理页面',exact:true})).toBeVisible();
    await expect(page.getByRole('navigation',{name:'工作区管理页面'}).getByRole('link',{name:'操作记录',exact:true})).toHaveCount(0);
    await page.getByRole('navigation',{name:'主要导航',exact:true}).getByRole('link',{name:'品牌概览',exact:true}).click();
    await expect(page.getByRole('heading',{name:'品牌概览',exact:true})).toBeVisible();
    await capture(page,'viewer-home');
    await page.setViewportSize({width:1440,height:900});
    await page.goto(`/app/${f.ws.id}/assets`);
    await expect(page.getByRole('button',{name:'上传图片',exact:true})).toHaveCount(0);
    await page.getByRole('button',{name:'收藏 role-reference.jpg',exact:true}).click();
    await expect(page.getByRole('button',{name:'取消收藏 role-reference.jpg',exact:true})).toBeVisible();
    await page.goto(`/app/${f.ws.id}/projects/${f.project.id}`);
    for(const name of ['新建任务','归档项目','发起范围变更']) await expect(page.getByRole('button',{name,exact:true})).toHaveCount(0);
    expect((await viewer.context.request.get(`/api/v1${f.base}/projects/${f.project.id}/export`)).status()).toBe(200);
    const forbidden=[
      await viewer.context.request.patch(`/api/v1${f.wp}/catalog/products/${f.product.id}`,{headers,data:{version:f.product.version,name:'不允许的修改'}}),
      await viewer.context.request.post(`/api/v1${f.base}/partners`,{headers,data:{name:'不能新增',kind:'person'}}),
      await viewer.context.request.patch(`/api/v1${f.base}/projects/${f.project.id}/tasks/${task.id}`,{headers,data:{version:task.version,status:'in_progress'}}),
    ];
    for(const response of forbidden)expect(response.status()).toBe(403);
    expect((await viewer.context.request.get(`/api/v1${f.base}/audit`)).status()).toBe(403);
    const activity=await (await viewer.context.request.get(`/api/v1${f.base}/activity?limit=100`)).json();
    expect(activity.items.every((item:{action:string})=>!item.action.startsWith('invitation.')&&!item.action.startsWith('member.')&&!item.action.startsWith('workspace.'))).toBeTruthy();
    const members=await (await f.owner.context.request.get(`/api/v1${f.wp}/members`)).json();
    const target=members.items.find((m:{user_id:string})=>m.user_id===viewer.user.id);
    expect((await f.owner.context.request.delete(`/api/v1${f.wp}/members/${target.id}`,{headers})).status()).toBe(200);
    expect((await viewer.context.request.get(`/api/v1${f.base}/projects/${f.project.id}/export`)).status()).toBe(404);
    expect((await viewer.context.request.get(`/api/v1${f.wp}/catalog/media/${media.id}/content`)).status()).toBe(404);
    await page.reload();
    await expect(page.getByText('工作区不存在，或你已没有访问权限。',{exact:true})).toBeVisible();
  } finally {await viewer.context.close();await f.owner.context.close();}
});

test('member task pagination recovers when reassignment removes the only last-page item',async({browser})=>{
  const f=await fixture(browser);
  const member=await f.invite('member');
  try {
    for(let index=0;index<25;index++)await f.task(`分页任务${index}`,member.user.id);
    const page=await login(member.context,member.email);
    await expect(page).toHaveURL(new RegExp(`/app/${f.ws.id}/work$`));
    await expect(page.locator('.role-work-item')).toHaveCount(24);
    await page.getByRole('button',{name:'下一页',exact:true}).click();
    await expect(page.locator('.role-work-item')).toHaveCount(1);
    const last=await (await member.context.request.get(`/api/v1${f.base}/work-items?offset=24&limit=24`)).json();
    const task=last.items[0];
    expect((await f.owner.context.request.patch(`/api/v1${f.base}/projects/${f.project.id}/tasks/${task.id}`,{headers,data:{version:task.version,assignee_id:null}})).status()).toBe(200);
    await page.getByRole('button',{name:'刷新任务',exact:true}).click();
    await expect(page.locator('.role-work-item')).toHaveCount(24);
    await expect(page.getByRole('button',{name:'上一页',exact:true})).toBeDisabled();
  } finally {await member.context.close();await f.owner.context.close();}
});
