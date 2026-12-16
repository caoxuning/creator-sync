import { test, expect, type BrowserContext } from '@playwright/test';
const origin = process.env.WEB_BASE_URL ?? 'http://127.0.0.1:3000';
const headers = {Origin:origin};
const password = 'Local-owner-test-382!';
async function register(context:BrowserContext) {
  const email = `owner-role-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  const response = await context.request.post('/api/v1/auth/register',{headers,data:{email,password,name:'所有者角色验收'}});
  expect(response.ok()).toBeTruthy();
  return {email,user:await response.json()};
}
async function createSpace(context:BrowserContext,name:string) {
  const response = await context.request.post('/api/v1/workspaces',{headers,data:{name,kind:'client',description:''}});
  expect(response.ok()).toBeTruthy(); return response.json();
}
async function login(page: import('@playwright/test').Page,email:string) {
  await page.getByLabel('邮箱',{exact:true}).fill(email);
  await page.getByLabel(/^密码/).fill(password);
  await page.getByRole('button',{name:'登录',exact:true}).click();
}
test('brand owner signs in directly to the management home and retains safe workspace preference',async({browser})=>{
  const context=await browser.newContext({baseURL:origin});
  try {
    const {email}=await register(context);
    const a=await createSpace(context,'所有者品牌甲');
    const page=await context.newPage();
    await context.request.post('/api/v1/auth/logout',{headers});
    await page.goto('/login'); await login(page,email);
    await expect(page).toHaveURL(new RegExp(`/app/${a.id}/overview$`));
    await expect(page.getByRole('heading',{name:'工作台',exact:true})).toBeVisible();
    await expect(page.locator('.brand-kicker')).toContainText('品牌所有者');
    await expect(page.getByRole('link',{name:'团队管理',exact:true})).toBeVisible();
    await expect(page.getByRole('navigation',{name:'主要导航'})).toContainText('合作管理');
    const b=await createSpace(context,'所有者品牌乙');
    await page.goto(`/app/${b.id}/members`);
    await expect(page.getByRole('heading',{name:'成员与邀请',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'退出登录',exact:true}).click();
    await expect(page).toHaveURL(/\/login$/); await login(page,email);
    await expect(page).toHaveURL(new RegExp(`/app/${b.id}/overview$`));
    await page.goto(`/app/${a.id}/projects`);
    await expect(page.getByRole('heading',{name:'合作项目',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'退出登录',exact:true}).click();
    await page.goto(`/app/${b.id}/members`);
    await expect(page).toHaveURL(/\/login\?next=/);
    await login(page,email);
    await expect(page).toHaveURL(new RegExp(`/app/${b.id}/members$`));
  } finally {await context.close();}
});

async function prepareBrief(context: BrowserContext) {
  await register(context);
  const ws = await createSpace(context,'所有者审批验收');
  async function post(path:string,data:unknown) {
    const response=await context.request.post(`/api/v1${path}`,{headers,data});
    expect(response.ok()).toBeTruthy(); return response.json();
  }
  const brand=await post(`/workspaces/${ws.id}/catalog/brands`,{name:'审批验收品牌',description:'',guidelines:''});
  const base=`/workspaces/${ws.id}/brand`;
  const partner=await post(`${base}/partners`,{name:'验收合作方',kind:'team',specialty:'',contact:'',notes:''});
  const brief=await post(`${base}/briefs`,{brand_id:brand.id,title:'审批版本一致性',objective:'制作图片',audience:'',requirements:'保留完整外观',channel:'website',content_type:'image',quantity:1,due_date:'2028-01-20',budget_minor:30000});
  const path=`${base}/briefs/${brief.id}`;
  expect((await context.request.patch(`/api/v1${path}`,{headers,data:{version:brief.version,status:'ready'}})).ok()).toBeTruthy();
  const proposal=await post(`${path}/proposals`,{partner_id:partner.id,amount_minor:10000,due_date:'2028-01-20',notes:''});
  return {ws,base,brief,path,proposal,post};
}
test('owner can retry login when the new session expires during workspace loading',async({browser})=>{
  const context=await browser.newContext({baseURL:origin});
  let release=()=>{};
  try {
    const {email}=await register(context);
    const ws=await createSpace(context,'会话失效验收');
    await context.request.post('/api/v1/auth/logout',{headers});
    const page=await context.newPage();
    await page.goto('/login');
    await expect(page.getByRole('button',{name:'登录',exact:true})).toBeEnabled();
    const gate=new Promise<void>(resolve=>{release=resolve;});
    let waiting!:()=>void;
    const arrived=new Promise<void>(resolve=>{waiting=resolve;});
    await page.route('**/api/v1/workspaces',async route=>{
      if(route.request().method()!=='GET') return route.continue();
      waiting(); await gate;
      const response=await route.fetch(); await route.fulfill({response});
    });
    await login(page,email); await arrived;
    await context.request.post('/api/v1/auth/logout',{headers});
    release();
    await expect(page.getByRole('button',{name:'登录',exact:true})).toBeEnabled();
    await login(page,email);
    await expect(page).toHaveURL(new RegExp(`/app/${ws.id}/overview$`));
  } finally {release();await context.close();}
});
test('owner must see the refreshed quote before confirming after a conflict',async({browser})=>{
  const context=await browser.newContext({baseURL:origin});
  let release=()=>{};
  try {
    const {ws,brief,path,proposal}=await prepareBrief(context);
    const page=await context.newPage();
    await page.goto(`/app/${ws.id}/briefs/${brief.id}`);
    await page.getByRole('button',{name:'内部确认并立项',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'内部确认并立项',exact:true});
    await expect(dialog).toContainText('¥100.00');
    expect((await context.request.patch(`/api/v1${path}/proposals/${proposal.id}`,{headers,data:{version:proposal.version,amount_minor:20000}})).ok()).toBeTruthy();
    const gate=new Promise<void>(resolve=>{release=resolve;});
    await page.route(`**/api/v1${path}/proposals?*`,async route=>{
      const response=await route.fetch(); await gate; await route.fulfill({response});
    });
    const conflict=page.waitForResponse(r=>r.url().endsWith('/start-project'));
    await dialog.getByRole('button',{name:'确认立项',exact:true}).click();
    expect((await conflict).status()).toBe(409);
    await expect(page.locator('.bw-summary-toolbar')).toContainText('修订 3');
    await dialog.getByRole('button',{name:'关闭并核对最新资料',exact:true}).click();
    await expect(page.getByRole('button',{name:'内部确认并立项',exact:true})).toBeDisabled();
    release();
    await expect(page.getByRole('button',{name:'内部确认并立项',exact:true})).toBeEnabled();
    await page.getByRole('button',{name:'内部确认并立项',exact:true}).click();
    await expect(dialog).toContainText('¥200.00');
    const accepted=page.waitForResponse(r=>r.url().endsWith('/start-project'));
    await dialog.getByRole('button',{name:'确认立项',exact:true}).click();
    const response=await accepted;
    expect(response.status()).toBe(200);
    expect((await response.json()).scope_snapshot.proposal.amount_minor).toBe(20000);
  } finally {
    release();
    for(const page of context.pages())await page.unrouteAll({behavior:'wait'});
    await context.close();
  }
});
test('owner stale change form cannot replace an already-approved scope',async({browser})=>{
  const context=await browser.newContext({baseURL:origin});
  try {
    const {ws,brief,path,proposal,base,post}=await prepareBrief(context);
    const fresh=await (await context.request.get(`/api/v1${path}`)).json();
    const project=await post(`${path}/start-project`,{version:fresh.version,proposal_id:proposal.id,proposal_version:proposal.version});
    const pp=`${base}/projects/${project.id}`;
    const page=await context.newPage();
    await page.goto(`/app/${ws.id}/projects/${project.id}`);
    await page.getByRole('button',{name:'发起范围变更',exact:true}).click();
    const editor=page.getByRole('dialog',{name:'发起范围变更',exact:true});
    await editor.getByLabel('变更标题',{exact:true}).fill('旧表单费用调整');
    await editor.getByLabel('变更原因',{exact:true}).fill('费用调整，保留原范围');
    const other=await post(`${pp}/changes`,{project_version:project.version,title:'其他负责人先批准新增要求',reason:'渠道新增',scope:'保留完整外观；增加方形裁切图',delta_amount_minor:0});
    await post(`${pp}/changes/${other.id}/review`,{version:other.version,decision:'approved'});
    const stale=page.waitForResponse(r=>new URL(r.url()).pathname===`/api/v1${pp}/changes` && r.request().method()==='POST');
    await editor.getByRole('button',{name:'提交变更',exact:true}).click();
    expect((await stale).status()).toBe(409);
    await expect(editor.getByRole('button',{name:'关闭并核对最新资料',exact:true})).toBeVisible();
    expect((await (await context.request.get(`/api/v1${pp}`)).json()).current_scope).toContain('方形裁切图');
    const rows=await (await context.request.get(`/api/v1${pp}/changes`)).json();
    expect(rows.total).toBe(1);
  } finally {await context.close();}
});
