import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {fixture,headers,capture} from './helpers/roles';

test('project places the actual next review above management metrics and preserves the task route',async({browser})=>{
  const f=await fixture(browser);
  try {
    const task=await f.task('优先审阅的商品主图',f.owner.user.id);
    const upload=await f.owner.context.request.post(`/api/v1${f.wp}/catalog/media`,{headers,multipart:{brand_id:f.brand.id,file:{name:'mainline.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/mountain.jpg')}}});
    expect(upload.status()).toBe(201);
    const media=await upload.json();
    await f.post(`${f.base}/projects/${f.project.id}/tasks/${task.id}/submissions`,{version:task.version,note:'真实测试提交',media_ids:[media.id]});
    const page=await f.owner.context.newPage();
    await page.goto(`/app/${f.ws.id}/overview`);
    await expect(page.getByRole('region',{name:'待你处理',exact:true})).toContainText('优先审阅的商品主图');
    expect(await page.locator('#home-pending').evaluate(el=>Boolean(el.compareDocumentPosition(document.getElementById('home-projects')!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
    await page.goto(`/app/${f.ws.id}/projects/${f.project.id}`);
    const next=page.getByRole('region',{name:'当前工作',exact:true});
    await expect(next).toContainText('优先审阅的商品主图');
    await expect(next.getByRole('link',{name:'审阅交付 优先审阅的商品主图',exact:true})).toBeVisible();
    expect(await next.evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector('[aria-label="项目概况"]')!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
    await capture(page,'mainline-project');
    await page.setViewportSize({width:1440,height:900});
    await next.getByRole('link',{name:'审阅交付 优先审阅的商品主图',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`task=${task.id}`));
    await expect(page.getByRole('button',{name:'验收通过',exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'退回修改',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'关闭任务详情',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/projects/${f.project.id}$`));
    const viewer=await f.invite('viewer');
    try {
      const readonly=await viewer.context.newPage();
      await readonly.goto(`/app/${f.ws.id}/projects/${f.project.id}`);
      const summary=readonly.getByRole('region',{name:'当前工作',exact:true});
      await expect(summary.getByRole('link',{name:'查看交付 优先审阅的商品主图',exact:true})).toBeVisible();
      await expect(summary.getByRole('link',{name:/审阅交付/})).toHaveCount(0);
    } finally {await viewer.context.close();}
  } finally {await f.owner.context.close();}
});

test('a confirmed cooperation retains the product, SKU and reference facts shown in its brief',async({browser})=>{
  const f=await fixture(browser);
  try {
    const sku=await f.post(`${f.wp}/catalog/products/${f.product.id}/skus`,{code:'GREEN',name:'绿色款',parameters:[{key:'尺寸',value:'20',unit:'cm'}]});
    const upload=await f.owner.context.request.post(`/api/v1${f.wp}/catalog/media`,{headers,multipart:{brand_id:f.brand.id,product_id:f.product.id,sku_id:sku.id,file:{name:'selected-reference.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/mountain.jpg')}}});
    expect(upload.status()).toBe(201);
    const media=await upload.json();
    let brief=await f.post(f.base+'/briefs',{brand_id:f.brand.id,product_id:f.product.id,sku_id:sku.id,reference_media_ids:[media.id],title:'同一件商品内容合作',objective:'商品上新',requirements:'交付三张商品主图',audience:'',channel:'taobao',content_type:'image',quantity:3,due_date:'2028-01-20',budget_minor:20000});
    expect((await f.owner.context.request.patch(`/api/v1${f.base}/briefs/${brief.id}`,{headers,data:{version:brief.version,status:'ready'}})).ok()).toBeTruthy();
    const proposal=await f.post(`${f.base}/briefs/${brief.id}/proposals`,{partner_id:f.partner.id,amount_minor:10000,due_date:'2028-01-20',notes:''});
    brief=await (await f.owner.context.request.get(`/api/v1${f.base}/briefs/${brief.id}`)).json();
    const project=await f.post(`${f.base}/briefs/${brief.id}/start-project`,{version:brief.version,proposal_id:proposal.id,proposal_version:proposal.version});
    const page=await f.owner.context.newPage();
    await page.goto(`/app/${f.ws.id}/briefs/${brief.id}`);
    await expect(page.getByRole('region',{name:'需求关联资料',exact:true})).toContainText(f.product.name);
    await page.getByRole('link',{name:'查看合作项目',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/projects/${project.id}$`));
    const facts=page.getByRole('region',{name:'立项资料快照',exact:true});
    await expect(facts).toContainText(f.product.name);
    await expect(facts).toContainText('GREEN');
    await expect(facts.getByRole('img')).toHaveCount(1);
    await expect(page.getByRole('region',{name:'当前工作',exact:true})).toContainText('安排交付任务');
    expect((await f.owner.context.request.patch(`/api/v1${f.wp}/catalog/products/${f.product.id}`,{headers,data:{version:f.product.version,name:'后来更改的商品名称'}})).ok()).toBeTruthy();
    await page.reload();
    await expect(facts).toContainText(f.product.name);
    await expect(facts).not.toContainText('后来更改的商品名称');
    await capture(page,'mainline-source-project');
  } finally {await f.owner.context.close();}
});
