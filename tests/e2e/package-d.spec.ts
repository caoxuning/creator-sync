import {test, expect} from '@playwright/test';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';
import {mkdir, readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';

test('D effective media confirmation, cancellation, persistence and responsive relations', async ({browser}) => {
  test.setTimeout(120000);
  const f = await platformFixture(browser);
  console.log('D isolated API ready');
  try {
    const owner = await f.account('D isolated owner'), ctx = owner.context;
    const ws = await f.json(ctx, '/workspaces', 'POST', {name:'D lifecycle',kind:'client'});
    const base = `/workspaces/${ws.id}/catalog`;
    const brand = await f.json(ctx, base+'/brands', 'POST', {name:'D Brand'});
    const product = await f.json(ctx, base+'/products', 'POST', {brand_id:brand.id,name:'D Product'});
    const uploaded = await ctx.request.post(f.apiBase+'/api/v1'+base+'/media', {headers, multipart:{brand_id:brand.id,product_id:product.id,file:{name:'D-photo.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/camp.jpg')}}});
    expect(uploaded.status()).toBe(201);
    const image = await uploaded.json();
    const plan = await f.json(ctx, `/workspaces/${ws.id}/content-plans`, 'POST', {name:'D linked plan',brand_id:brand.id,start_date:'2028-02-01',end_date:'2028-03-31'});
    await f.json(ctx, `/workspaces/${ws.id}/content-plans/${plan.id}/items`, 'POST', {title:'D planned image',product_id:product.id,channel:'website',content_type:'image',quantity:1,due_date:'2028-02-29'});
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    console.log('D navigating catalog');
    await page.goto(`/app/${ws.id}/catalog`, {waitUntil:'domcontentloaded',timeout:30000});
    console.log('D catalog loaded');
    await page.getByRole('button',{name:'查看 D Product',exact:true}).click();
    await page.getByRole('tab',{name:'图片资料',exact:true}).click();
    await page.getByRole('button',{name:'停用资料 D-photo.jpg',exact:true}).click();
    await page.getByRole('button',{name:'取消',exact:true}).last().click();
    expect((await f.json(ctx,base+`/media/${image.id}/effectivity`)).version).toBe(1);
    await page.getByRole('button',{name:'停用资料 D-photo.jpg',exact:true}).click();
    await page.getByRole('button',{name:'确认停用',exact:true}).click();
    await expect(page.getByText('已停用 · 修订 2',{exact:true})).toBeVisible();
    expect((await f.json(ctx,base+`/products/${product.id}/current-sources`)).media).toEqual([]);
    await page.reload();
    await page.getByRole('button',{name:'查看 D Product',exact:true}).click();
    await page.getByRole('tab',{name:'图片资料',exact:true}).click();
    await expect(page.getByText('已停用 · 修订 2',{exact:true})).toBeVisible();
    await mkdir('.runtime/package-d-screenshots',{recursive:true});
    for (const width of [1440,1024,390]) {
      await page.setViewportSize({width,height:900});
      await expect(page.locator('.cat-image-frame img')).toBeVisible();
      expect(await page.locator('.cat-image-frame img').evaluate((img:HTMLImageElement)=>img.complete && img.naturalWidth>0)).toBeTruthy();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      await page.screenshot({path:`.runtime/package-d-screenshots/media-${width}.png`});
      await page.getByRole('tab',{name:'关联记录',exact:true}).click();
      await expect(page.getByRole('heading',{name:'内容计划',exact:true})).toBeVisible();
      await expect(page.getByRole('link',{name:'D linked plan'})).toHaveAttribute('href',`/app/${ws.id}/plans?plan=${plan.id}`);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      await page.screenshot({path:`.runtime/package-d-screenshots/relations-${width}.png`});
      await page.getByRole('tab',{name:'图片资料',exact:true}).click();
    }
    await page.getByRole('button',{name:'启用资料 D-photo.jpg',exact:true}).click();
    await page.getByRole('button',{name:'确认启用',exact:true}).click();
    await expect(page.getByText('当前有效 · 修订 3',{exact:true})).toBeVisible();
    expect((await f.json(ctx,base+`/products/${product.id}/current-sources`)).media).toHaveLength(1);
    await page.getByRole('button',{name:'归档商品',exact:true}).click();
    await page.getByRole('button',{name:'确认归档',exact:true}).click();
    await page.getByRole('tab',{name:'已归档',exact:true}).click();
    await page.getByRole('button',{name:'查看 D Product',exact:true}).click();
    await page.getByRole('button',{name:'恢复商品',exact:true}).click();
    await expect(page.getByRole('button',{name:'确认恢复',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'取消',exact:true}).last().click();
    expect((await f.json(ctx,base+`/products/${product.id}`)).archived).toBe(true);
    await page.getByRole('button',{name:'恢复商品',exact:true}).click();
    await page.getByRole('button',{name:'确认恢复',exact:true}).click();
    await page.getByRole('tab',{name:'商品资料',exact:true}).click();
    await page.getByRole('button',{name:'查看 D Product',exact:true}).click();
    await page.getByRole('tab',{name:'关联记录',exact:true}).click();
    await page.getByRole('link',{name:'D linked plan'}).click();
    await expect(page).toHaveURL(new RegExp(`/plans\\?plan=${plan.id}$`));
    await expect(page.getByRole('heading',{name:'D linked plan',exact:true})).toBeVisible();
  } finally {await f.close();}
});

test('D product accepted result opens actual asset detail and closing clears deep link', async ({browser})=>{
  test.setTimeout(120000);
  const f=await platformFixture(browser);
  try {
    const owner=await f.account('D result owner'),ctx=owner.context;
    const ws=await f.json(ctx,'/workspaces','POST',{name:'D accepted result',kind:'client'}),root=`/workspaces/${ws.id}`,base=root+'/catalog',brand=await f.json(ctx,base+'/brands','POST',{name:'D asset brand'});
    const product=await f.json(ctx,base+'/products','POST',{brand_id:brand.id,name:'D result product'});
    const upload=await ctx.request.post(f.apiBase+'/api/v1'+base+'/media',{headers,multipart:{brand_id:brand.id,product_id:product.id,file:{name:'result.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/camp.jpg')}}});
    expect(upload.status()).toBe(201);const image=await upload.json();
    const partner=await f.json(ctx,root+'/brand/partners','POST',{name:'D internal partner',kind:'team'});
    let brief=await f.json(ctx,root+'/brand/briefs','POST',{brand_id:brand.id,product_id:product.id,reference_media_ids:[image.id],title:'D asset brief',objective:'Image',audience:'Customers',requirements:'One image',channel:'website',content_type:'image',quantity:1,due_date:'2028-03-31',budget_minor:100});
    const bp=root+'/brand/briefs/'+brief.id;
    brief=await f.json(ctx,bp,'PATCH',{version:brief.version,status:'ready'});
    const proposal=await f.json(ctx,bp+'/proposals','POST',{partner_id:partner.id,amount_minor:100,due_date:'2028-03-31'});
    const project=await f.json(ctx,bp+'/start-project','POST',{version:brief.version,proposal_id:proposal.id,proposal_version:proposal.version});
    const pp=root+'/brand/projects/'+project.id;
    const task=await f.json(ctx,pp+'/tasks','POST',{title:'D result task',due_date:'2028-03-31',deliverable_id:project.deliverables[0].id});
    const tp=pp+'/tasks/'+task.id,submission=await f.json(ctx,tp+'/submissions','POST',{version:task.version,media_ids:[image.id],declared_quantity:1});
    await f.json(ctx,tp+'/submissions/'+submission.id+'/review','POST',{version:task.version+1,decision:'accepted'});
    const asset=await f.json(ctx,root+'/library/assets','POST',{request_id:randomUUID(),submission_id:submission.id,title:'D accepted asset',category:'photography',tags:[],usage_scope:'D website only',allowed_channels:['website'],rights_confirmed:true});
    const page=await ctx.newPage();page.setDefaultTimeout(15000);
    await page.goto(`/app/${ws.id}/catalog`,{waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:'查看 D result product',exact:true}).click();
    await page.getByRole('tab',{name:'关联记录',exact:true}).click();
    await page.getByRole('link',{name:'D accepted asset',exact:true}).click();
    const detail=page.getByRole('region',{name:'成果完整详情',exact:true});
    await expect(detail).toBeVisible();
    await expect(detail).toContainText(submission.id);
    await expect(detail).toContainText('D website only');
    for(const width of [1440,1024,390]) {
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      await page.screenshot({path:`.runtime/package-d-screenshots/asset-${width}.png`,fullPage:true});
    }
    await page.getByRole('button',{name:'关闭成果详情',exact:true}).click();
    await expect(detail).toHaveCount(0);
    expect(new URL(page.url()).searchParams.has('asset')).toBe(false);
    await page.reload();await expect(detail).toHaveCount(0);
    await page.goto(`/app/${ws.id}/library?asset=${asset.id}`,{waitUntil:'domcontentloaded'});
    await expect(detail).toContainText(submission.id);
  } finally {await f.close();}
});
