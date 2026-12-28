import { expect, type Browser, type BrowserContext } from '@playwright/test';
import {mkdir} from 'node:fs/promises';

export const origin = process.env.WEB_BASE_URL ?? 'http://127.0.0.1:9001';
export const headers = {Origin: origin};
export const password = 'Role-acceptance-2026!';
export async function account(browser: Browser, name: string) {
  const context = await browser.newContext({baseURL: origin,reducedMotion:'reduce'});
  const email = `role-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  const response = await context.request.post('/api/v1/auth/register', {headers, data:{email,password,name}});
  expect(response.status()).toBe(200);
  return {context,email,user:await response.json()};
}
export async function fixture(browser: Browser, quantity = 2) {
  const owner = await account(browser,'验收所有者');
  async function post(path:string,data:unknown) {
    const response=await owner.context.request.post('/api/v1'+path,{headers,data});
    expect(response.ok(),`POST ${path}: ${response.status()}`).toBeTruthy(); return response.json();
  }
  const ws=await post('/workspaces',{name:'角色分工验收团队',kind:'client',description:''});
  const wp=`/workspaces/${ws.id}`;
  const base=wp+'/brand';
  const brand=await post(wp+'/catalog/brands',{name:'验收品牌',description:'',guidelines:''});
  const product=await post(wp+'/catalog/products',{brand_id:brand.id,name:'验收商品',description:''});
  const partner=await post(base+'/partners',{name:'验收工作室',kind:'team',specialty:'',contact:'',notes:''});
  let brief=await post(base+'/briefs',{brand_id:brand.id,title:'秋日商品图片合作',objective:'商品摄影',audience:'',requirements:'保留商品外观',channel:'website',content_type:'image',quantity,due_date:'2028-01-20',budget_minor:20000});
  const bp=base+'/briefs/'+brief.id;
  expect((await owner.context.request.patch('/api/v1'+bp,{headers,data:{version:brief.version,status:'ready'}})).ok()).toBeTruthy();
  const proposal=await post(bp+'/proposals',{partner_id:partner.id,amount_minor:10000,due_date:'2028-01-20',notes:''});
  brief=await (await owner.context.request.get('/api/v1'+bp)).json();
  const project=await post(bp+'/start-project',{version:brief.version,proposal_id:proposal.id,proposal_version:proposal.version});
  async function invite(role:'admin'|'member'|'viewer') {
    const invited=await account(browser,'验收'+role);
    const issued=await post(wp+'/invitations',{email:invited.email,role});
    const accepted=await invited.context.request.post('/api/v1/invitations/accept',{headers,data:{token:issued.token}});
    expect(accepted.status()).toBe(200);
    return {...invited,membership:await accepted.json()};
  }
  async function task(title:string, assignee_id?:string) {
    return post(base+`/projects/${project.id}/tasks`,{title,specification:'保留完整外观',due_date:'2028-01-19',assignee_id:assignee_id??null,deliverable_id:project.deliverables[0].id});
  }
  return {owner,ws,wp,base,brand,product,partner,brief,proposal,project,post,invite,task};
}
export async function login(context:BrowserContext,email:string) {
  await context.request.post('/api/v1/auth/logout',{headers});
  const page=await context.newPage();
  await page.goto('/login');
  await page.getByLabel('邮箱',{exact:true}).fill(email);
  await page.getByLabel(/^密码/).fill(password);
  await page.getByRole('button',{name:'登录',exact:true}).click();
  return page;
}
export async function fitViewport(page: import('@playwright/test').Page, width:number, height=900) {
  await page.setViewportSize({width,height});
  await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  await page.waitForTimeout(60);
}
export async function capture(page: import('@playwright/test').Page, name:string) {
  await mkdir('.runtime/roles',{recursive:true});
  for(const [width,height] of [[1920,1080],[1440,900],[1024,768],[390,844]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(()=>document.fonts.ready);
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),`${name} overflow at ${width}`).toBe(0);
    await page.screenshot({path:`.runtime/roles/${name}-${width}.png`,fullPage:true,animations:'disabled'});
  }
}
