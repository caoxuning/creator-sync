import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { resolve } from 'node:path';
import { loadConfig, slots } from '../apps/web/src/app/dev/c-accounts/_server/config.ts';
const origin='http://localhost:9051';
const config=await loadConfig(resolve('apps/web'));
const browser=await chromium.launch({channel:'msedge',headless:true});
let checks=0;
try{
 const context=await browser.newContext();const page=await context.newPage();
 await context.addCookies([{name:'bcp_session',value:'public-session-sentinel',domain:'127.0.0.1',path:'/'}]);
 for(const url of ['http://127.0.0.1:9001/dev/c-accounts','http://127.0.0.1:9001/dev/c-accounts/session','http://127.0.0.1:9051/dev/c-accounts/session']){
  assert.equal((await context.request.get(url)).status(),404);checks++;
 }
 for(const headers of [{Origin:'https://evil.test'},{Origin:origin,'Sec-Fetch-Site':'cross-site'}]){
  assert.equal((await context.request.post(`${origin}/dev/c-accounts/session`,{headers,data:{slot:'brand'}})).status(),404);checks++;
 }
 const meta=await(await context.request.get(`${origin}/dev/c-accounts/session`)).json();assert.deepEqual(meta,{slots});checks++;
 await page.goto(`${origin}/dev/c-accounts`);
 for(const width of [390,1024]){
  await page.setViewportSize({width,height:800});await page.screenshot({path:resolve(`.runtime/c-demo-selector-${width}.png`)});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),0);checks++;
 }
 const labels=['品牌所有者','创作者 A 所有者','创作者 B 所有者','独立测试平台管理员'];
 for(const [i,slot] of slots.entries()){
  await page.goto(`${origin}/dev/c-accounts`);
  await page.getByRole('button',{name:labels[i],exact:true}).click();
  const a=config.accounts[slot];const landing=slot==='platform'?'/platform/users':`/app/${a.workspaceId}/overview`;
  await page.waitForURL(`${origin}${landing}`,{timeout:60000});
  const user=await(await context.request.get(`${origin}/api/v1/auth/me`)).json();assert.equal(user.id,a.userId);assert.equal(user.email,a.email);
  const spaces=await(await context.request.get(`${origin}/api/v1/workspaces`)).json();
  const cap=await(await context.request.get(`${origin}/api/v1/auth/capabilities`)).json();assert.equal(cap.platform_admin,slot==='platform');
  if(slot==='platform')assert.deepEqual(spaces.items,[]);
  else{
   assert.equal(spaces.items.length,1);assert.equal(spaces.items[0].id,a.workspaceId);assert.equal(spaces.items[0].role,'owner');assert.equal(spaces.items[0].kind,slot==='brand'?'client':'creator');
   const other=config.accounts[slot==='brand'?'creatorA':'brand'].workspaceId;
   assert.ok([403,404].includes((await context.request.get(`${origin}/api/v1/workspaces/${other}`)).status()));
  }
  assert.equal((await context.cookies('http://127.0.0.1:9001')).find(c=>c.name==='bcp_session').value,'public-session-sentinel');
  await context.request.post(`${origin}/api/v1/auth/logout`,{headers:{Origin:origin},data:{}});
  checks++;
 }
 await context.close();console.log(`PASS: ${checks} live guards, metadata, responsive and four-party browser switch checks. No credentials printed.`);
}finally{await browser.close();}
