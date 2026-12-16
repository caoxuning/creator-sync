import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {fixture,capture,headers} from './helpers/roles';

test('manager and read-only role homes keep real imagery and fit four viewport widths',async({browser})=>{
  for(const role of ['owner','admin','viewer'] as const) {
    const f=await fixture(browser);
    const actor=role==='owner'?f.owner:await f.invite(role);
    try {
      await f.task('商品图片待办',f.owner.user.id);
      const upload=await f.owner.context.request.post(`/api/v1${f.wp}/catalog/media`,{headers,multipart:{brand_id:f.brand.id,file:{name:'layout-reference.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/mountain.jpg')}}});
      expect(upload.status()).toBe(201);
      const page=await actor.context.newPage();
      const errors:string[]=[];
      page.on('pageerror',error=>errors.push(error.message));
      await page.goto(`/app/${f.ws.id}/overview`);
      await expect(page.getByRole('heading',{name:role==='viewer'?'品牌概览':'工作台',exact:true})).toBeVisible();
      await expect(page.locator('.home-project-photo img')).toBeVisible();
      await expect.poll(()=>page.locator('.home-project-photo img').evaluateAll(nodes=>nodes.every(n=>(n as HTMLImageElement).complete&&(n as HTMLImageElement).naturalWidth>0))).toBe(true);
      await capture(page,role+'-home');
      expect(errors).toEqual([]);
    } finally {if(actor!==f.owner)await actor.context.close();await f.owner.context.close();}
  }
});
