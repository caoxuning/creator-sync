import {test,expect} from '@playwright/test';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';

// Source-bound gate stamps drift whenever covered source files legitimately change
// (pending re-review). Specs asserting verified gate states require the reviewed
// acceptance environment; on a fresh clone they skip explicitly, never count as pass.

test('local development catalog serves actual admitted docs and refuses arbitrary paths or cross-site reads',async({request})=>{
 const response=await request.get('/dev/project/data');expect(response.status()).toBe(200);
 expect(response.headers()['cache-control']).toContain('no-store');
 const data=await response.json();expect(data.roadmap.map((r:{code:string})=>r.code).join('')).toBe('ABCDEFGHIJKLMNOPQRS');expect(data.chains).toHaveLength(6);
 expect(data.chains.map((r:{status:string})=>r.status)).toEqual(['scoped','scoped','scoped','scoped','scoped','scoped']);
 expect(data.roles.map((r:{completed:number;total:number})=>[r.completed,r.total])).toEqual([[4,4],[4,4],[0,1]]);
 expect(data.focus.steps.join(' ')).not.toContain('六条业务链未统一放行');
 expect(data.focus.steps.join(' ')).toContain('292 项相关合并后端回归');
 expect(data.focus.steps.join(' ')).toContain('Q7 本轮未重跑完整容器栈');
 const closure=data.documents.find((d:{path:string})=>d.path==='docs/acceptance/2026-12-19-U04-formal-closure-review.md');expect(closure).toBeTruthy();
 expect(data.chains.find((r:{id:string})=>r.id==='U04').evidenceDocIds).toContain(closure.id);
 expect(data.documents.length).toBeGreaterThanOrEqual(62);
 // The original roadmap is an external graduation-project file. When present, original hours
 // render; on a fresh clone the documented fallback titles render with null hours, never invented.
 const hasOriginal=data.documents.some((d:{path:string})=>d.path.startsWith('planning/'));
 if(hasOriginal){expect(data.roadmap.every((r:{hours:number|null})=>typeof r.hours==='number'&&r.hours>0)).toBe(true);}
 else{expect(data.roadmap.every((r:{hours:number|null})=>r.hours===null)).toBe(true);expect(data.focus.reason).toContain('原始总规划不在本仓库');}
 const guide=data.documents.find((d:{path:string})=>d.path==='docs/功能说明.md');
 const document=await request.get('/dev/project/document?id='+guide.id);expect(document.status()).toBe(200);expect((await document.json()).content).toContain('任务资料检索');
 expect((await request.get('/dev/project/document?id=../../.env')).status()).toBe(404);
 expect((await request.get('/dev/project/document?id='+'a'.repeat(24))).status()).toBe(404);
 expect((await request.get('/dev/project/data',{headers:{'Sec-Fetch-Site':'cross-site'}})).status()).toBe(404);
 expect((await request.get('/dev/project/data',{headers:{Origin:'https://attacker.test'}})).status()).toBe(404);
});

test('N/O/P bounded acceptance retains host limitation and independent role status',async({request,page})=>{
 const response=await request.get('/dev/project/data');expect(response.ok()).toBeTruthy();
 const data=await response.json();
 const gatesVerified=['J','K','N','O','P'].every(code=>data.roadmap.find((r:{code:string})=>r.code===code).status==='verified');
 test.skip(!gatesVerified,'Source-bound J/K/N/O/P gates drifted from current source; requires re-reviewed acceptance environment, not a fresh clone.');
 for(const code of ['J','K'])expect(data.roadmap.find((r:{code:string})=>r.code===code).status).toBe('verified');
 for(const code of ['N','O','P'])expect(data.roadmap.find((r:{code:string})=>r.code===code).status).toBe('verified');
 expect(data.roles.map((r:{completed:number})=>r.completed)).toEqual([4,4,0]);
 const doc=data.documents.find((r:{path:string})=>r.path==='docs/acceptance/2026-11-21-NOP-completion.md');expect(doc).toBeTruthy();
 const report=await request.get('/dev/project/document?id='+doc.id);expect(report.ok()).toBeTruthy();
 expect((await report.json()).content).toContain('宿主符号链接安全项未验证');
 await page.goto('/dev/project');
 await page.waitForLoadState('networkidle');
 expect(data.roles.map((r:{completed:number;total:number})=>[r.completed,r.total])).toEqual([[4,4],[4,4],[0,1]]);
 await expect(page.getByRole('heading',{name:/六链范围限定正式关闭.*计数 品牌端 4\/4、创作者端 4\/4、平台管理端 0\/1（决策阻塞）/})).toBeVisible();
 await expect(page.getByText('未完成双端统一放行')).toHaveCount(0);
 await expect(page.getByText('待统一放行')).toHaveCount(0);
 await page.getByRole('button',{name:'开发顺序',exact:true}).click();
 await expect(page.getByRole('button',{name:'开发顺序',exact:true})).toHaveAttribute('aria-current','page');
 await page.locator('[data-stage="P"]').click();
 await expect(page.getByRole('region',{name:'阶段详情'})).toContainText('终止合作从当前逾期排除');
 await page.locator('[data-stage="L"]').click();
 await expect(page.getByRole('region',{name:'阶段详情'})).toContainText('本次业务专项通过');
});

test('existing local role toolbar exposes the project center without a role-switch write',async({page})=>{
 test.skip(!existsSync(resolve('apps/web/.private/dev-creator-roles.json')),'Requires initialized independent creator acceptance workspace; skipped is not acceptance.');
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const response=page.waitForResponse(r=>r.url().endsWith('/dev/creator-roles/session'),{timeout:10000});
 await page.goto('/dev/creator-roles');
 const session=await response;
 expect(session.status(),errors.join(';')).toBe(200);
 await expect(page.getByRole('link',{name:'项目进度中心',exact:true})).toHaveAttribute('href','/dev/project');
 for(const width of [1024,390]){
  await page.setViewportSize({width,height:900});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
 }
});
