import {test, expect, type BrowserContext} from '@playwright/test';
import {account, fixture, headers} from './helpers/roles';
import type {Page} from '@playwright/test';

async function post(context:BrowserContext,path:string,data:unknown) {
  const response=await context.request.post(`/api/v1${path}`,{headers,data});
  expect(response.ok(),`${path}: ${response.status()}`).toBeTruthy();
  return response.json();
}

async function capture(page:Page,name:string) {
  for(const [width,height] of [[1440,900],[1024,768],[390,844]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(async()=>{await document.fonts.ready;if(document.activeElement instanceof HTMLElement)document.activeElement.blur();window.scrollTo(0,0);});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    await page.screenshot({path:`.runtime/roles/${name}-${width}.png`,fullPage:true,animations:'disabled'});
  }
}

test('brand invites a real creator, receives two quote revisions and confirms one shared cooperation',async({browser})=>{
  const f=await fixture(browser);
  const creator=await account(browser,'创作者验收负责人');
  try {
    const cw=await post(creator.context,'/workspaces',{name:'光合创作工作室 · 验收',kind:'creator',description:'独立协作测试工作区'});
    const brief=await post(f.owner.context,`${f.base}/briefs`,{brand_id:f.brand.id,title:'桌面灯新品详情页 · 双边验收',objective:'突出真实材质与桌面使用场景',audience:'居家办公人群',requirements:'交付两张横版图片，不添加未经确认的参数',channel:'website',content_type:'image',quantity:2,due_date:'2028-01-20',budget_minor:50000});
    const ready=await f.owner.context.request.patch(`/api/v1${f.base}/briefs/${brief.id}`,{headers,data:{version:brief.version,status:'ready'}});
    expect(ready.ok()).toBeTruthy();
    const bp=await f.owner.context.newPage();
    const cp=await creator.context.newPage();
    await bp.goto(`/app/${f.ws.id}/briefs/${brief.id}`);
    await expect(bp.getByRole('heading',{name:'创作者合作',exact:true})).toBeVisible();
    await bp.getByRole('button',{name:'邀请创作者',exact:true}).click();
    const modal=bp.getByRole('dialog',{name:'邀请创作者',exact:true});
    await modal.getByLabel('合作方名录').selectOption(f.partner.id);
    await modal.getByLabel('创作者工作区编号').fill(cw.id);
    await modal.getByRole('button',{name:'核对并发送邀请',exact:true}).click();
    const confirm=bp.getByRole('alertdialog');
    await expect(confirm).toContainText('共享');
    await confirm.getByRole('button',{name:'确认发送邀请',exact:true}).click();
    await expect(confirm).toHaveCount(0);
    const list=await (await f.owner.context.request.get(`/api/v1/workspaces/${f.ws.id}/cooperations`)).json();
    const request=list.items.find((item:{brief_id:string})=>item.brief_id===brief.id);
    expect(request).toBeTruthy();
    await cp.goto(`/app/${cw.id}/cooperations/${request.id}`);
    await expect(cp.getByRole('heading',{name:brief.title,exact:true})).toBeVisible();
    await expect(cp.getByText('交付两张横版图片，不添加未经确认的参数',{exact:true})).toBeVisible();
    await cp.getByRole('button',{name:'接受邀请',exact:true}).click();
    await cp.getByRole('alertdialog').getByRole('button',{name:'确认接受',exact:true}).click();
    await cp.getByLabel('报价金额（元）',{exact:true}).fill('320.00');
    await cp.getByLabel('交付日期',{exact:true}).fill('2028-01-18');
    await cp.getByLabel('方案说明',{exact:true}).fill('两张横版图：材质特写与居家办公场景');
    await cp.getByLabel('包含修改次数',{exact:true}).fill('2');
    await cp.getByRole('button',{name:'保存方案草稿',exact:true}).click();
    await expect(cp.getByRole('button',{name:'正式提交报价',exact:true})).toBeEnabled();
    expect((await (await f.owner.context.request.get(`/api/v1/workspaces/${f.ws.id}/cooperations/${request.id}`)).json()).quotes).toEqual([]);
    await cp.getByRole('button',{name:'正式提交报价',exact:true}).click();
    await cp.getByRole('alertdialog').getByRole('button',{name:'确认提交',exact:true}).click();
    await expect(cp.getByRole('alertdialog')).toHaveCount(0);
    await bp.goto(`/app/${f.ws.id}/cooperations/${request.id}`);
    await bp.getByLabel('修改意见',{exact:true}).fill('费用可以，交付日期请调整为1月19日');
    await bp.getByRole('button',{name:'要求修改报价',exact:true}).click();
    await bp.getByRole('alertdialog').getByRole('button',{name:'确认退改',exact:true}).click();
    await expect(bp.getByRole('alertdialog')).toHaveCount(0);
    await cp.reload();
    await expect(cp.locator('.coop-comment').filter({hasText:'费用可以，交付日期请调整为1月19日'}).first()).toBeVisible();
    await cp.getByLabel('交付日期',{exact:true}).fill('2028-01-19');
    await cp.getByRole('button',{name:'保存方案草稿',exact:true}).click();
    await cp.getByRole('button',{name:'正式提交报价',exact:true}).click();
    await cp.getByRole('alertdialog').getByRole('button',{name:'确认提交',exact:true}).click();
    await expect(cp.getByRole('alertdialog')).toHaveCount(0);
    await capture(cp,'creator-cooperation-quote');
    await bp.reload();
    await bp.getByRole('button',{name:'确认报价并立项',exact:true}).click();
    await bp.getByRole('alertdialog').getByRole('button',{name:'确认立项',exact:true}).click();
    await expect(bp.getByText('已确认合作',{exact:true}).first()).toBeVisible();
    const final=await (await f.owner.context.request.get(`/api/v1/workspaces/${f.ws.id}/cooperations/${request.id}`)).json();
    expect(final.project_id).toBeTruthy();
    expect(final.quotes).toHaveLength(2);
    expect(final.quotes[0].due_date).not.toBe(final.quotes[1].due_date);
    await cp.reload();
    await expect(cp.getByText('已确认合作',{exact:true}).first()).toBeVisible();
    expect((await creator.context.request.get(`/api/v1${f.base}/briefs/${brief.id}`)).status()).toBe(404);
    await capture(bp,'brand-cooperation-confirmed');
    await bp.getByRole('link',{name:'查看合作项目',exact:true}).click();
    await expect(bp.getByRole('heading',{name:brief.title,exact:true})).toBeVisible();
    await expect(bp.getByRole('button',{name:'新建任务',exact:true})).toHaveCount(0);
    await expect(bp.getByRole('button',{name:'发起范围变更',exact:true})).toHaveCount(0);
  } finally {await creator.context.close();await f.owner.context.close();}
});

test('creator profile, read-only access and explicitly shared images respect invitation revocation',async({browser})=>{
  const f=await fixture(browser);
  const creator=await account(browser,'档案验收负责人');
  const viewer=await account(browser,'创作者只读验收');
  try {
    const cw=await post(creator.context,'/workspaces',{name:'影像协作 · 验收',kind:'creator',description:''});
    const cp=await creator.context.newPage();
    await cp.goto(`/app/${cw.id}/profile`);
    await cp.getByLabel('专长',{exact:true}).fill('商品摄影与详情页');
    await cp.getByLabel('简介',{exact:true}).fill('独立验收资料，不代表真实创作者');
    await cp.getByLabel('联系邮箱（自填）',{exact:true}).fill('studio@example.com');
    await cp.getByRole('button',{name:'保存档案',exact:true}).click();
    await expect(cp.getByRole('status').filter({hasText:'档案已保存'})).toBeVisible();
    await capture(cp,'creator-profile');
    const invitation=await post(creator.context,`/workspaces/${cw.id}/invitations`,{email:viewer.email,role:'viewer'});
    await post(viewer.context,'/invitations/accept',{token:invitation.token});
    const uploaded=await f.owner.context.request.post(`/api/v1${f.wp}/catalog/media`,{headers,multipart:{brand_id:f.brand.id,product_id:f.product.id,file:{name:'shared-reference.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAYCAIAAAAUMWhjAAAAM0lEQVR4nO3RwQ0AMAjDQMr+O6cjmE9+vgGCZF6Sadrq+njgwB8gEyETIRMhEyEToXqiDwu6Ay07tmdtAAAAAElFTkSuQmCC','base64')}}});
    expect(uploaded.status()).toBe(201);
    const media=await uploaded.json();
    let brief=await post(f.owner.context,`${f.base}/briefs`,{brand_id:f.brand.id,product_id:f.product.id,title:'共享参考图 · 验收',objective:'摄影',requirements:'仅共享这一张参考图',audience:'',channel:'website',content_type:'image',quantity:1,due_date:'2028-01-20',budget_minor:1000,reference_media_ids:[media.id]});
    brief=await (await f.owner.context.request.patch(`/api/v1${f.base}/briefs/${brief.id}`,{headers,data:{version:brief.version,status:'ready'}})).json();
    const bp=await f.owner.context.newPage();
    await bp.goto(`/app/${f.ws.id}/briefs/${brief.id}`);
    await bp.getByRole('button',{name:'邀请创作者',exact:true}).click();
    const modal=bp.getByRole('dialog',{name:'邀请创作者',exact:true});
    await modal.getByLabel('合作方名录').selectOption(f.partner.id);
    await modal.getByLabel('创作者工作区编号').fill(cw.id);
    await modal.getByRole('checkbox',{name:'共享 shared-reference.png',exact:true}).check();
    await modal.getByRole('button',{name:'核对并发送邀请',exact:true}).click();
    await bp.getByRole('alertdialog').getByRole('button',{name:'确认发送邀请',exact:true}).click();
    await expect(bp.getByRole('alertdialog')).toHaveCount(0);
    const requests=await (await f.owner.context.request.get(`/api/v1/workspaces/${f.ws.id}/cooperations?brief_id=${brief.id}`)).json();
    const request=requests.items[0];
    const vp=await viewer.context.newPage();
    await vp.goto(`/app/${cw.id}/cooperations/${request.id}`);
    await expect(vp.getByRole('heading',{name:brief.title,exact:true})).toBeVisible();
    await expect(vp.getByRole('button',{name:'接受邀请',exact:true})).toHaveCount(0);
    await expect(vp.getByRole('button',{name:'保存方案草稿',exact:true})).toHaveCount(0);
    await expect(vp.getByRole('img',{name:'shared-reference.png',exact:true})).toBeVisible();
    await expect.poll(()=>vp.getByRole('img',{name:'shared-reference.png',exact:true}).evaluate(image=>(image as HTMLImageElement).naturalWidth)).toBe(32);
    await vp.goto(`/app/${cw.id}/profile`);
    await expect(vp.getByText('商品摄影与详情页',{exact:true})).toBeVisible();
    await expect(vp.getByRole('button',{name:'保存档案',exact:true})).toHaveCount(0);
    const forbidden=await viewer.context.request.post(`/api/v1/workspaces/${cw.id}/cooperations/${request.id}/respond`,{headers,data:{version:request.version,decision:'accepted'}});
    expect(forbidden.status()).toBe(403);
    await bp.goto(`/app/${f.ws.id}/cooperations/${request.id}`);
    await expect(bp.getByText('studio@example.com',{exact:true})).toBeVisible();
    await bp.getByRole('button',{name:'撤销邀请',exact:true}).click();
    await bp.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await (await f.owner.context.request.get(`/api/v1/workspaces/${f.ws.id}/cooperations/${request.id}`)).json()).status).toBe('pending');
    await bp.getByRole('button',{name:'撤销邀请',exact:true}).click();
    await bp.getByRole('alertdialog').getByRole('button',{name:'确认撤销',exact:true}).click();
    await expect(bp.getByRole('alertdialog')).toHaveCount(0);
    await cp.goto(`/app/${cw.id}/cooperations/${request.id}`);
    await expect(cp.getByText('共享已停止',{exact:true})).toBeVisible();
    await expect(cp.getByRole('img',{name:'shared-reference.png',exact:true})).toHaveCount(0);
    expect((await viewer.context.request.get(`/api/v1/workspaces/${cw.id}/cooperations/${request.id}/media/${media.id}`)).status()).toBe(404);
    await capture(cp,'creator-cooperation-revoked');
  } finally {await viewer.context.close();await creator.context.close();await f.owner.context.close();}
});
