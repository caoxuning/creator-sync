// Production component with synthetic HTTP only; parent owns actual API acceptance.
import {test,expect} from '@playwright/test';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
let harness:{origin:string;close:()=>Promise<void>};
let fixture:()=>any;
test.beforeAll(async()=>{const load=new Function('url','return import(url)');const m=await load(pathToFileURL(path.resolve('apps/web/tests/task-evidence.test.mjs')).href);fixture=m.evidenceFixture;harness=await m.startEvidenceHarness();});
test.afterAll(async()=>{await harness?.close();});

test('keyboard expansion/search/collapse, safe text, metadata and zero writes at 390/1024',async({page})=>{
  const requests:string[]=[];const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/v1/**',route=>{requests.push(route.request().method());const data=fixture();data.items[0].text='<img src=x onerror=alert(1)> literal';data.items[1].title='产品参考图'.repeat(35)+'.png';return route.fulfill({json:data});});
  for(const width of [390,1024]){
    await page.setViewportSize({width,height:850});await page.goto(harness.origin);
    const toggle=page.getByRole('button',{name:'任务资料检索',exact:true});await toggle.focus();await page.keyboard.press('Enter');
    await expect(page.getByText('文字与文件名检索',{exact:true})).toBeVisible();await expect(page.getByText('<img src=x onerror=alert(1)> literal',{exact:true})).toBeVisible();
    await expect(page.locator('.te-provenance').first().getByText('入选原因：基线顺序',{exact:true})).toBeVisible();
    await expect(page.getByText('共享参考图',{exact:true})).toBeVisible();await expect(page.locator('.task-evidence img')).toHaveCount(0);
    const input=page.getByRole('searchbox',{name:'检索任务资料'});await input.fill('茶 &?/#=+');await input.press('Enter');
    await expect(page.getByRole('button',{name:'搜索资料',exact:true})).toBeEnabled();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
    await page.screenshot({path:`.runtime/task-evidence-${width}.png`,fullPage:true});
    await toggle.focus();await page.keyboard.press('Space');await expect(input).toHaveCount(0);await expect(page.getByText('<img src=x onerror=alert(1)> literal',{exact:true})).toHaveCount(0);
  }
  expect(requests.length).toBeGreaterThan(0);expect(requests.every(method=>method==='GET')).toBe(true);expect(errors).toEqual([]);
});

test('fallback notice explains source update and keeps lexical label at 390/1024',async({page})=>{
  await page.route('**/api/v1/**',route=>route.fulfill({json:{...fixture(),requested_mode:'hybrid',fallback_reason:'source_updated'}}));
  for(const width of [390,1024]){
    await page.setViewportSize({width,height:850});await page.goto(harness.origin);
    await page.getByRole('button',{name:'任务资料检索',exact:true}).click();
    await expect(page.getByText('文字与文件名检索',{exact:true})).toBeVisible();
    await expect(page.locator('.te-notice')).toContainText('来源已更新');
    await expect(page.locator('.te-notice')).toContainText('刷新详情页');
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
  }
});

test('mode caption appears only from an actual response and top-level merged count stays visible',async({page})=>{
  let mode='loading';let started:()=>void=()=>{};let release:()=>void=()=>{};
  await page.route('**/api/v1/**',async route=>{
    if(mode==='loading'){started();await new Promise<void>(resolve=>release=resolve);await route.fulfill({json:fixture()});return;}
    if(mode==='denied'){await route.fulfill({status:403,json:{error:{code:'denied'}}});return;}
    const data={...fixture(),mode:'hybrid',requested_mode:'hybrid',duplicates_merged:1,
      items:fixture().items.map((item:any)=>({...item,vector_score:0.8,merged_ids:[],duplicate_count:0}))};
    await route.fulfill({json:data});
  });
  await page.goto(harness.origin);
  const pending=new Promise<void>(resolve=>started=resolve);
  await page.getByRole('button',{name:'任务资料检索',exact:true}).click();
  await pending;
  await expect(page.getByText('正在检索资料…',{exact:true})).toBeVisible();
  await expect(page.locator('.te-caption')).toHaveCount(0);
  release();
  await expect(page.getByText('文字与文件名检索',{exact:true})).toBeVisible();
  mode='denied';
  await page.getByRole('button',{name:'搜索资料',exact:true}).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('.te-caption')).toHaveCount(0);
  mode='hybrid';
  await page.getByRole('button',{name:'搜索资料',exact:true}).click();
  await expect(page.getByText('混合检索：文字与图像语义向量',{exact:true})).toBeVisible();
  await expect(page.locator('.te-status')).toContainText('已合并 1 条近似重复');
});

test('version mismatch and denied reads clear sources; identity/version and collapsed late reads stay fenced',async({page})=>{
  let status=200,mismatch=false,held=false;let release:()=>void=()=>{};let started:()=>void=()=>{};
  await page.route('**/api/v1/**',async route=>{const data=fixture();if(mismatch)data.source_version=4;if(held){started();await new Promise<void>(resolve=>release=resolve);}await route.fulfill({status,json:status===200?data:{error:{code:'denied'}}}).catch(()=>{});});
  await page.goto(harness.origin);const toggle=page.getByRole('button',{name:'任务资料检索',exact:true});await toggle.click();await expect(page.getByText('仅使用已确认的产品说明。',{exact:true})).toBeVisible();
  mismatch=true;await page.getByRole('button',{name:'搜索资料',exact:true}).click();await expect(page.getByRole('alert')).toContainText('刷新');await expect(page.getByText('仅使用已确认的产品说明。',{exact:true})).toHaveCount(0);
  mismatch=false;
  for(const denied of [403,404,401]){status=denied;await page.getByRole('button',{name:'搜索资料',exact:true}).click();await expect(page.getByRole('alert')).toBeVisible();await expect(page.locator('.te-results li')).toHaveCount(0);}
  status=200;held=true;const pending=new Promise<void>(resolve=>started=resolve);await page.getByRole('button',{name:'搜索资料',exact:true}).click();await pending;await toggle.click();release();await expect(page.locator('.te-results li')).toHaveCount(0);
  held=false;await toggle.click();await expect(page.locator('.te-results li')).toHaveCount(2);
  await page.evaluate(()=>(window as any).fixtureVersion());await expect(toggle).toHaveAttribute('aria-expanded','false');await expect(page.locator('.te-results li')).toHaveCount(0);
  await page.evaluate(()=>(window as any).fixtureIdentity());await expect(toggle).toHaveAttribute('aria-expanded','false');
});

test('terminated cooperation closure replaces search and clears prior results',async({page})=>{
  await page.route('**/api/v1/**',route=>route.fulfill({json:fixture()}));
  await page.goto(harness.origin);
  const toggle=page.getByRole('button',{name:'任务资料检索',exact:true});await toggle.click();
  await expect(page.locator('.te-results li')).toHaveCount(2);
  await page.evaluate(()=>(window as any).fixtureClosed());
  await expect(page.getByText('合作已终止，相关检索与生成已关闭。',{exact:true})).toBeVisible();
  await expect(page.locator('.te-results li')).toHaveCount(0);
  await expect(page.getByRole('searchbox')).toHaveCount(0);
});
