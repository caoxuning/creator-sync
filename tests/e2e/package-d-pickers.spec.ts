import {test,expect} from '@playwright/test';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';
import {mkdir,readFile} from 'node:fs/promises';

for(const kind of ['brief','plan'] as const)test(`D ${kind} picker admits only effective new media and retains original references`,async({browser})=>{
 test.setTimeout(120000);const f=await platformFixture(browser);
 try {
  const owner=await f.account('D picker owner'),ctx=owner.context;
  const ws=await f.json(ctx,'/workspaces','POST',{name:'D source picker',kind:'client'}),root=`/workspaces/${ws.id}`,base=root+'/catalog';
  const brand=await f.json(ctx,base+'/brands','POST',{name:'D picker brand'}),product=await f.json(ctx,base+'/products','POST',{brand_id:brand.id,name:'D picker product'});
  const buffer=await readFile('apps/web/public/design-lab/camp.jpg');
  async function upload(name:string){const response=await ctx.request.post(f.apiBase+'/api/v1'+base+'/media',{headers,multipart:{brand_id:brand.id,product_id:product.id,file:{name,mimeType:'image/jpeg',buffer}}});expect(response.status()).toBe(201);return response.json();}
  const retired=await upload('retired.jpg');await upload('effective.jpg');
  const plan=await f.json(ctx,root+'/content-plans','POST',{name:'D picker plan',brand_id:brand.id,start_date:'2028-02-01',end_date:'2028-03-31'});
  const item=await f.json(ctx,root+`/content-plans/${plan.id}/items`,'POST',{title:'Original references',product_id:product.id,reference_media_ids:[retired.id],channel:'website',content_type:'image',quantity:1,due_date:'2028-03-01'});
  const brief=await f.json(ctx,root+'/brand/briefs','POST',{brand_id:brand.id,product_id:product.id,reference_media_ids:[retired.id],title:'D original brief',objective:'Image',audience:'Customers',requirements:'One image',channel:'website',content_type:'image',quantity:1,due_date:'2028-03-31',budget_minor:100});
  await f.json(ctx,base+`/media/${retired.id}/effectivity`,'PATCH',{version:1,effective:false});
  const page=await ctx.newPage(),queries:string[]=[];page.setDefaultTimeout(15000);
  page.on('request',request=>{const url=new URL(request.url());if(url.pathname.endsWith('/catalog/media'))queries.push(url.search);});
  if(kind==='brief')await page.goto(`/app/${ws.id}/briefs?new=1&brand_id=${brand.id}&product_id=${product.id}`,{waitUntil:'domcontentloaded'});
  else {await page.goto(`/app/${ws.id}/plans?plan=${plan.id}`,{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:'添加内容项',exact:true}).click();await page.getByLabel('关联商品',{exact:true}).selectOption(product.id);}
  await expect(page.getByRole('checkbox',{name:kind==='brief'?'effective.jpg':'选择参考图 effective.jpg',exact:true})).toBeVisible();
  await expect(page.getByRole('checkbox',{name:kind==='brief'?'retired.jpg':'选择参考图 retired.jpg',exact:true})).toHaveCount(0);
  await page.getByRole('checkbox',{name:kind==='brief'?'effective.jpg':'选择参考图 effective.jpg',exact:true}).check();
  expect(queries.length).toBeGreaterThan(0);expect(queries.every(query=>new URLSearchParams(query).get('effective_only')==='true')).toBe(true);
  await mkdir('.runtime/package-d-review-screenshots',{recursive:true});
  for(const width of [1024,390]){await page.setViewportSize({width,height:900});await page.getByRole('checkbox',{name:kind==='brief'?'effective.jpg':'选择参考图 effective.jpg',exact:true}).scrollIntoViewIfNeeded();expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/package-d-review-screenshots/${kind}-new-${width}.png`});}
  await page.getByRole('button',{name:'取消',exact:true}).last().click();
  if(kind==='brief'){await page.goto(`/app/${ws.id}/briefs/${brief.id}`,{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:'编辑关联资料',exact:true}).click();}
  else await page.getByRole('button',{name:'编辑内容项 Original references',exact:true}).click();
  await expect(page.getByText(new RegExp('历史引用.*'+retired.id))).toBeVisible();
  for(const width of [1024,390]){await page.setViewportSize({width,height:900});await page.getByText(new RegExp('历史引用.*'+retired.id)).scrollIntoViewIfNeeded();expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/package-d-review-screenshots/${kind}-retained-${width}.png`});}
  if(kind==='plan'){
   await page.getByLabel('内容标题',{exact:true}).fill('Original references text edit');
   await page.getByRole('button',{name:'保存内容项',exact:true}).click();
   await expect(page.getByRole('dialog',{name:'编辑内容项',exact:true})).toHaveCount(0);
   expect((await f.json(ctx,root+`/content-plans/${plan.id}/items`)).items.find((row:{id:string})=>row.id===item.id).reference_media_ids).toEqual([retired.id]);
   await f.json(ctx,base+`/products/${product.id}`,'PATCH',{version:product.version,archived:true});
   await page.getByRole('button',{name:'编辑内容项 Original references text edit',exact:true}).click();
   await page.getByLabel('内容标题',{exact:true}).fill('Archived product text edit');
   await page.getByRole('button',{name:'保存内容项',exact:true}).click();
   await expect(page.getByRole('dialog',{name:'编辑内容项',exact:true})).toHaveCount(0);
   expect((await f.json(ctx,root+`/content-plans/${plan.id}/items`)).items.find((row:{id:string})=>row.id===item.id).reference_media_ids).toEqual([retired.id]);
  } else {
   await page.getByRole('button',{name:'取消',exact:true}).last().click();
   await page.getByRole('button',{name:'编辑简报',exact:true}).click();
   await page.getByLabel('简报标题',{exact:true}).fill('Brief text edit preserves sources');
   await page.getByRole('button',{name:'保存简报',exact:true}).click();
   await expect(page.getByRole('dialog',{name:'编辑简报',exact:true})).toHaveCount(0);
   const saved=await f.json(ctx,root+`/brand/briefs/${brief.id}`);expect(saved.reference_media_ids).toEqual([retired.id]);expect(saved.source_snapshot).toEqual(brief.source_snapshot);
  }
 } finally {await f.close();}
});
