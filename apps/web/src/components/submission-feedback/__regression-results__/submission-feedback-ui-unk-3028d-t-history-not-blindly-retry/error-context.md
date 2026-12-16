# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: submission-feedback-ui.spec.ts >> unknown status write blocks old confirmation, refreshes and asks to inspect history, not blindly retry
- Location: tests\e2e\submission-feedback-ui.spec.ts:135:5

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByRole('alertdialog').getByRole('alert')
Expected substring: "核对处理记录"
Received string:    "服务或图片存储暂时不可用，请稍后重试。 结果尚不明确，请重试原请求。"
Timeout: 10000ms

Call log:
  - Expect "toContainText" getByRole('alertdialog').getByRole('alert') with timeout 10000ms
  - waiting for getByRole('alertdialog').getByRole('alert')
    24 × locator resolved to <div role="alert" class="feedback error">…</div>
       - unexpected value "服务或图片存储暂时不可用，请稍后重试。 结果尚不明确，请重试原请求。"

```

```yaml
- alert: 服务或图片存储暂时不可用，请稍后重试。 结果尚不明确，请重试原请求。
```

# Test source

```ts
  36  | test('frozen block selector renders HTML-looking text literally and creates exact block ID',async({page})=>{
  37  |   const f=await fixture(page);await open(page);await page.getByLabel('批注目标',{exact:true}).selectOption('block');await page.getByLabel('批注区块',{exact:true}).selectOption(block);await expect(page.getByText(state().blocks[0].summary,{exact:true})).toBeVisible();expect(await page.locator('img[onerror]').count()).toBe(0);await page.getByLabel('批注意见',{exact:true}).fill('核对文字');await page.getByRole('button',{name:'添加批注',exact:true}).click();await dialog(page).getByRole('button',{name:'确认添加批注',exact:true}).click();await expect(dialog(page)).toHaveCount(0);expect(f.writes[0].body.target).toEqual({kind:'block',block_id:block});
  38  | });
  39  | test('409 refresh preserves input and blocks the old confirmation',async({page})=>{
  40  |   const f=await fixture(page);await open(page);await imageDraft(page);f.status(409);await page.getByRole('button',{name:'添加批注',exact:true}).click();await dialog(page).getByRole('button',{name:'确认添加批注',exact:true}).click();await expect(dialog(page).getByRole('button',{name:'确认添加批注',exact:true})).toBeDisabled();await expect.poll(()=>f.gets).toBe(2);await dialog(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('批注意见',{exact:true})).toHaveValue('请放大产品标识');expect(f.writes).toHaveLength(1);
  41  | });
  42  | test('unknown creation survives cancel, collapse, refresh and read-only counters; replays exact key/body',async({page})=>{
  43  |   const f=await fixture(page);await open(page);await imageDraft(page);f.status(503);
  44  |   await page.getByRole('button',{name:'添加批注',exact:true}).click();await dialog(page).getByRole('button',{name:'确认添加批注',exact:true}).click();await expect(dialog(page).getByRole('alert')).toContainText('结果尚不明确');
  45  |   await dialog(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('批注意见',{exact:true})).toBeDisabled();await page.getByRole('button',{name:'批注与处理',exact:true}).click();
  46  |   f.set({...state(),task_version:7,project_version:10,can_write:false});await page.getByRole('button',{name:'批注与处理',exact:true}).click();await expect(page.getByText('此版本只读',{exact:true})).toBeVisible();f.status(200);
  47  |   await page.getByRole('button',{name:'重试原批注请求',exact:true}).click();await dialog(page).getByRole('button',{name:'确认添加批注',exact:true}).click();await expect(dialog(page)).toHaveCount(0);expect(f.writes).toHaveLength(2);expect(f.writes[1]).toEqual(f.writes[0]);
  48  | });
  49  | for(const side of ['brand','creator'])test(`${side} opposing member addresses only with note and explicit confirmation`,async({page})=>{
  50  |   const f=await fixture(page);f.set({...state(),side,items:[row(side==='brand'?'creator':'brand')]});await open(page,`side=${side}`);
  51  |   await expect(page.getByRole('button',{name:'解决批注',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'重新打开',exact:true})).toHaveCount(0);
  52  |   await page.getByRole('button',{name:'标记已处理',exact:true}).click();await expect(page.getByRole('alert')).toContainText('必须填写');expect(f.writes).toHaveLength(0);
  53  |   await page.getByLabel('处理说明',{exact:true}).fill('已调整构图');await page.getByRole('button',{name:'标记已处理',exact:true}).click();await dialog(page).getByRole('button',{name:'取消',exact:true}).click();expect(f.writes).toHaveLength(0);
  54  |   await page.getByRole('button',{name:'标记已处理',exact:true}).click();await dialog(page).getByRole('button',{name:'确认标记已处理',exact:true}).click();await expect(dialog(page)).toHaveCount(0);expect(f.writes[0].body).toEqual({task_version:6,project_version:9,version:1,status:'addressed',note:'已调整构图'});await page.getByText('处理记录（1）',{exact:true}).click();await expect(page.getByText('已调整构图',{exact:true})).toBeVisible();
  55  | });
  56  | test('author resolves and reopens, history and unresolved filter remain independent of acceptance',async({page})=>{
  57  |   const f=await fixture(page);f.set({...state(),items:[row('brand','addressed')]});await open(page);await expect(page.getByRole('button',{name:'标记已处理',exact:true})).toHaveCount(0);
  58  |   for(const [action,status] of [['解决批注','resolved'],['重新打开','open']]){await page.getByRole('button',{name:action,exact:true}).click();await dialog(page).getByRole('button',{name:`确认${action}`,exact:true}).click();await expect(dialog(page)).toHaveCount(0);expect(f.writes.at(-1)?.body.status).toBe(status);if(status==='resolved'){await page.getByLabel('批注筛选',{exact:true}).selectOption('unresolved');await expect(page.getByText('暂无未解决批注',{exact:true})).toBeVisible();await page.getByLabel('批注筛选',{exact:true}).selectOption('all');}}
  59  |   expect(f.writes.every(w=>w.path.endsWith('/status'))).toBe(true);
  60  | });
  61  | for(const mode of ['viewer','unknown-role','locked','missing-capability','wrong-side','accepted'])test(`${mode} cannot write despite stale server capabilities`,async({page})=>{
  62  |   const f=await fixture(page);let d={...state(),items:[row()]};if(mode==='locked')d.can_write=false;if(mode==='wrong-side')d.side='creator';if(mode==='accepted')d.decision='accepted';if(mode==='missing-capability')Reflect.deleteProperty(d,'can_write');f.set(d);
  63  |   await open(page,mode==='viewer'?'role=viewer':mode==='unknown-role'?'role=unknown':'');await expect(page.getByRole('button',{name:'添加批注',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'标记已处理',exact:true})).toHaveCount(0);expect(f.writes).toHaveLength(0);
  64  | });
  65  | test('read-only frozen blocks remain selectable and image allows vertical touch scrolling',async({page})=>{
  66  |   const f=await fixture(page);f.set({...state(),can_write:false});await open(page);await page.getByLabel('批注目标',{exact:true}).selectOption('block');await page.getByLabel('批注区块',{exact:true}).selectOption(block);await expect(page.getByText(state().blocks[0].summary,{exact:true})).toBeVisible();await page.getByLabel('批注目标',{exact:true}).selectOption('image');await page.getByLabel('批注图片',{exact:true}).selectOption(image);await expect(page.getByAltText('正式产品图.png')).toHaveJSProperty('naturalWidth',1);await expect(page.getByTestId('feedback-image-frame')).toHaveCSS('touch-action','pan-y');
  67  | });
  68  | for(const counter of ['task_version','project_version'])test(`new ${counter} blocks stale confirmation without silently rebasing`,async({page})=>{
  69  |   const f=await fixture(page);await open(page);await imageDraft(page);await page.getByRole('button',{name:'添加批注',exact:true}).click();const next=state();next[counter as 'task_version'|'project_version']++;f.set(next);await page.evaluate(()=>window.dispatchEvent(new Event('bcp:submission-feedback-refresh')));await expect.poll(()=>f.gets).toBe(2);await expect(dialog(page).getByRole('button',{name:'确认添加批注',exact:true})).toBeDisabled();expect(f.writes).toHaveLength(0);
  70  | });
  71  | for(const counter of ['task_version','project_version'])test(`regressing ${counter} cannot lower latest counters or unlock stale data`,async({page})=>{
  72  |   const f=await fixture(page);await open(page);const stale=state();stale[counter as 'task_version'|'project_version']--;stale.can_write=false;f.set(stale);await page.getByRole('button',{name:'刷新批注',exact:true}).click();await expect(page.getByRole('alert')).toContainText('过期反馈');await expect(page.getByText('此版本只读',{exact:true})).toHaveCount(0);f.set(state());await page.getByRole('button',{name:'刷新批注',exact:true}).click();await imageDraft(page);await page.getByRole('button',{name:'添加批注',exact:true}).click();await dialog(page).getByRole('button',{name:'确认添加批注',exact:true}).click();await expect(dialog(page)).toHaveCount(0);expect(f.writes[0].body[counter]).toBe(counter==='task_version'?6:9);
  73  | });
  74  | test('pending write latch prevents duplicate and cancel while HTTP is held',async({page})=>{
  75  |   const f=await fixture(page);await open(page);await imageDraft(page);let release=()=>{};const held=new Promise<void>(r=>{release=r;});let writes=0;
  76  |   await page.route('**/feedback',async route=>{if(route.request().method()==='GET')return route.fallback();writes++;await held;await route.fulfill({json:{...state(),task_version:7,project_version:10}});});
  77  |   try{await page.getByRole('button',{name:'添加批注',exact:true}).click();const sent=page.waitForRequest(r=>r.method()==='POST');await dialog(page).getByRole('button',{name:'确认添加批注',exact:true}).dblclick();await sent;await expect(dialog(page).getByRole('button',{name:'取消',exact:true})).toBeDisabled();await expect(dialog(page).getByRole('button',{name:'处理中...',exact:true})).toBeDisabled();expect(writes).toBe(1);release();await expect(dialog(page)).toHaveCount(0);}finally{release();}expect(f.writes).toHaveLength(0);
  78  | });
  79  | for(const status of [404,409,503])test(`image ${status} never enables pointer, keyboard or whole-image creation`,async({page})=>{
  80  |   const f=await fixture(page);await page.route('**/feedback/images/*',r=>r.fulfill({status,json:{error:{code:'page_reference_invalid'}}}));await open(page);await page.getByLabel('批注图片',{exact:true}).selectOption(image);await expect(page.getByRole('alert')).toBeVisible();await page.getByLabel('批注意见',{exact:true}).fill('图片缺失');await expect(page.getByRole('button',{name:'整图',exact:true})).toBeDisabled();await expect(page.getByLabel('区域 X (%)',{exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'添加批注',exact:true})).toBeDisabled();expect(f.writes).toHaveLength(0);
  81  | });
  82  | test('undecodable protected bytes cannot create even though HTTP succeeded',async({page})=>{
  83  |   await fixture(page);await page.route('**/feedback/images/*',r=>r.fulfill({contentType:'image/png',body:'invalid PNG'}));await open(page);await page.getByLabel('批注图片',{exact:true}).selectOption(image);await expect(page.getByRole('alert')).toContainText('无法解码');await expect(page.getByRole('button',{name:'整图',exact:true})).toBeDisabled();
  84  | });
  85  | test('actual natural image rect excludes letterboxing; reverse drag and keyboard edit align overlay',async({page})=>{
  86  |   await fixture(page);await open(page);await imageDraft(page);const frame=await page.getByTestId('feedback-image-frame').boundingBox();if(!frame)throw Error('No image frame');const size=frame.height,left=frame.x+(frame.width-size)/2,top=frame.y;
  87  |   await page.mouse.move(left+size*.75,top+size*.75);await page.mouse.down();await page.mouse.move(left+size*.25,top+size*.25);await page.mouse.up();for(const [label,value] of [['区域 X (%)',25],['区域 Y (%)',25],['区域宽度 (%)',50],['区域高度 (%)',50]])expect(Number(await page.getByLabel(label,{exact:true}).inputValue())).toBeCloseTo(value,1);
  88  |   const selected=await page.getByTestId('feedback-selected-region').boundingBox();expect(selected?.x).toBeCloseTo(left+size*.25,0);expect(selected?.width).toBeCloseTo(size*.5,0);
  89  |   await page.getByLabel('区域宽度 (%)',{exact:true}).focus();await page.keyboard.press('ControlOrMeta+A');await page.keyboard.type('25');await page.keyboard.press('Tab');const resized=await page.getByTestId('feedback-selected-region').boundingBox();expect(resized?.width).toBeCloseTo(size*.25,0);
  90  |   const before=await page.getByLabel('区域 X (%)',{exact:true}).inputValue();await page.mouse.move(frame.x+1,top+10);await page.mouse.down();await page.mouse.move(left+size*.5,top+size*.5);await page.mouse.up();expect(await page.getByLabel('区域 X (%)',{exact:true}).inputValue()).toBe(before);
  91  | });
  92  | declare global {interface Window {expired?:number;feedbackTrace:{path:string;aborted:boolean}[];}}
  93  | async function ignoreAbort(page:Page){
  94  |   await page.addInitScript(()=>{const original=window.fetch.bind(window);window.feedbackTrace=[];window.fetch=async(input,init)=>{const response=await original(input,{...init,signal:undefined});window.feedbackTrace.push({path:String(input),aborted:!!init?.signal?.aborted});return response;};});
  95  | }
  96  | for(const status of [200,401])for(const action of ['account','base','role','workspace','kind','logout','unmount'])test(`late read ${status} after ${action} cannot paint or broadcast session expiry`,async({page})=>{
  97  |   await ignoreAbort(page);await fixture(page);let release=()=>{};const held=new Promise<void>(r=>{release=r;});await page.route('**/feedback',async route=>{await held;await route.fulfill({status,json:status===200?{...state(),items:[row()]}:{error:{code:'unauthenticated'}}});});
  98  |   try{await page.goto(harness.origin);const sent=page.waitForRequest(r=>r.url().endsWith('/feedback'));await page.getByRole('button',{name:'批注与处理',exact:true}).click();await sent;await page.evaluate(a=>window.dispatchEvent(new Event(`fixture-${a}`)),action);release();await expect.poll(()=>page.evaluate(()=>window.feedbackTrace.some(t=>t.path.endsWith('/feedback')&&t.aborted))).toBe(true);await expect(page.getByText('调整产品标识',{exact:true})).toHaveCount(0);expect(await page.evaluate(()=>window.expired??0)).toBe(0);}finally{release();}
  99  | });
  100 | for(const status of [200,401])for(const action of ['account','base','role','workspace','kind','logout','unmount'])test(`late write ${status} after ${action} cannot confirm in new lifetime or broadcast expiry`,async({page})=>{
  101 |   await ignoreAbort(page);await fixture(page);await open(page);await imageDraft(page);let release=()=>{};const held=new Promise<void>(r=>{release=r;});await page.route('**/feedback',async route=>{if(route.request().method()==='GET')return route.fallback();await held;await route.fulfill({status,json:status===200?{...state(),task_version:7,project_version:10,items:[row()]}:{error:{code:'unauthenticated'}}});});
  102 |   try{await page.getByRole('button',{name:'添加批注',exact:true}).click();const sent=page.waitForRequest(r=>r.method()==='POST');await dialog(page).getByRole('button',{name:'确认添加批注',exact:true}).click();await sent;await page.evaluate(a=>window.dispatchEvent(new Event(`fixture-${a}`)),action);await expect(dialog(page)).toHaveCount(0);release();await expect.poll(()=>page.evaluate(()=>window.feedbackTrace.some(t=>t.path.endsWith('/feedback')&&t.aborted))).toBe(true);expect(await page.evaluate(()=>window.expired??0)).toBe(0);await expect(page.getByText('批注记录已更新，验收数量不变。',{exact:true})).toHaveCount(0);}finally{release();}
  103 | });
  104 | for(const operation of ['read','write','image'])test(`current ${operation} 401 clears private content and prevents writes`,async({page})=>{
  105 |   await fixture(page);if(operation!=='read')await open(page);if(operation==='write')await imageDraft(page);
  106 |   await page.route(operation==='image'?'**/feedback/images/*':'**/feedback',r=>r.fulfill({status:401,json:{error:{code:'unauthenticated'}}}));
  107 |   if(operation==='read'){await page.goto(harness.origin);await page.getByRole('button',{name:'批注与处理',exact:true}).click();}else if(operation==='image')await page.getByLabel('批注图片',{exact:true}).selectOption(image);else{await page.getByRole('button',{name:'添加批注',exact:true}).click();await dialog(page).getByRole('button',{name:'确认添加批注',exact:true}).click();}
  108 |   await expect(page.getByRole('alert')).toContainText('登录已失效');await expect(page.getByLabel('批注意见',{exact:true})).toHaveCount(0);await expect(dialog(page)).toHaveCount(0);expect(await page.evaluate(()=>window.expired)).toBe(1);
  109 | });
  110 | for(const status of [200,401])for(const action of ['account','base','role','workspace','kind','logout','unmount'])test(`late image ${status} after ${action} cannot load or expire a new scope`,async({page})=>{
  111 |   await ignoreAbort(page);await fixture(page);await open(page);let release=()=>{};const held=new Promise<void>(r=>{release=r;});await page.route('**/feedback/images/*',async route=>{await held;await route.fulfill({status,contentType:status===200?'image/png':'application/json',body:status===200?Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j6xkAAAAASUVORK5CYII=','base64'):'{"error":{"code":"unauthenticated"}}'});});
  112 |   try{const sent=page.waitForRequest(r=>r.url().includes('/feedback/images/'));await page.getByLabel('批注图片',{exact:true}).selectOption(image);await sent;await page.evaluate(a=>window.dispatchEvent(new Event(`fixture-${a}`)),action);release();await expect.poll(()=>page.evaluate(()=>window.feedbackTrace.some(t=>t.path.includes('/feedback/images/')&&t.aborted))).toBe(true);expect(await page.evaluate(()=>window.expired??0)).toBe(0);await expect(page.getByAltText('正式产品图.png')).toHaveCount(0);}finally{release();}
  113 | });
  114 | test('in-flight image stays unselectable until actual browser decode',async({page})=>{
  115 |   await fixture(page);await open(page);let release=()=>{};const held=new Promise<void>(r=>{release=r;});await page.route('**/feedback/images/*',async route=>{await held;await route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j6xkAAAAASUVORK5CYII=','base64')});});
  116 |   try{const sent=page.waitForRequest(r=>r.url().includes('/feedback/images/'));await page.getByLabel('批注图片',{exact:true}).selectOption(image);await sent;await page.getByLabel('批注意见',{exact:true}).fill('等待图片');await expect(page.getByRole('button',{name:'整图',exact:true})).toBeDisabled();await expect(page.getByLabel('区域 X (%)',{exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'添加批注',exact:true})).toBeDisabled();release();await expect(page.getByRole('button',{name:'整图',exact:true})).toBeEnabled();}finally{release();}
  117 | });
  118 | test('invalid percent region and removed frozen targets never produce a write',async({page})=>{
  119 |   const f=await fixture(page);await open(page);await imageDraft(page);await page.getByLabel('区域 X (%)',{exact:true}).fill('80');await page.getByLabel('区域宽度 (%)',{exact:true}).fill('50');await expect(page.getByRole('button',{name:'添加批注',exact:true})).toBeDisabled();f.set({...state(),task_version:7,images:[]});await page.getByRole('button',{name:'刷新批注',exact:true}).click();await expect(page.getByAltText('正式产品图.png')).toHaveCount(0);await expect(page.getByRole('button',{name:'添加批注',exact:true})).toBeDisabled();expect(f.writes).toHaveLength(0);
  120 | });
  121 | test('missing item capability and 50-event limit block state commands; 500-item limit blocks create',async({page})=>{
  122 |   const f=await fixture(page);const missing=row();Reflect.deleteProperty(missing,'can_address');f.set({...state(),items:[missing]});await open(page);await expect(page.getByRole('button',{name:'标记已处理',exact:true})).toHaveCount(0);
  123 |   const capped={...row(),version:2,events:Array.from({length:50},(_,n)=>({id:id(n+100),actor_name:'测试成员',side:'brand',from_status:'open',to_status:'addressed',note:'历史',created_at:'2026-11-01T10:00:00Z'}))};f.set({...state(),task_version:7,project_version:10,items:[capped]});await page.getByRole('button',{name:'刷新批注',exact:true}).click();await expect(page.getByText('处理记录（50）',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'标记已处理',exact:true})).toHaveCount(0);
  124 |   f.set({...state(),task_version:8,project_version:11,items:Array.from({length:500},(_,n)=>({...row(),id:n===0?item:id(n+1000),version:2,can_address:false}))});await page.getByRole('button',{name:'刷新批注',exact:true}).click();await expect(page.getByText('正式版本 1 · 500 条批注',{exact:true})).toBeVisible();await imageDraft(page);await expect(page.getByRole('button',{name:'添加批注',exact:true})).toBeDisabled();expect(f.writes).toHaveLength(0);
  125 | });
  126 | test('regressing item versions never replace the newer history even with higher task/project counters',async({page})=>{
  127 |   const f=await fixture(page);f.set({...state(),items:[{...row('brand','resolved'),version:3}]});await open(page);f.set({...state(),task_version:7,project_version:10,items:[row('brand','open')]});await page.getByRole('button',{name:'刷新批注',exact:true}).click();await expect(page.getByRole('alert')).toContainText('过期反馈');await expect(page.getByText('#1 · 已解决',{exact:true})).toBeVisible();expect(f.writes).toHaveLength(0);
  128 | });
  129 | test('dirty opinion intercepts workspace navigation, cancellation preserves it and sends zero writes',async({page})=>{
  130 |   const f=await fixture(page);await open(page);await imageDraft(page);await page.evaluate(()=>{window.dispatchEvent(new CustomEvent('bcp:before-navigation',{cancelable:true,detail:{href:'/another-page',proceed:()=>{document.title='navigated';}}}));});await expect(dialog(page)).toContainText('未提交意见');await dialog(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('批注意见',{exact:true})).toHaveValue('请放大产品标识');expect(await page.title()).not.toBe('navigated');expect(f.writes).toHaveLength(0);
  131 | });
  132 | test('image overlay numbers match the complete feedback list, not the per-image subset',async({page})=>{
  133 |   const f=await fixture(page);f.set({...state(),items:[{...row(),id:id(8),target:{kind:'block',block_id:block},comment:'第一条区块意见'},row()]});await open(page);await page.getByLabel('批注图片',{exact:true}).selectOption(image);await expect(page.getByAltText('正式产品图.png')).toHaveJSProperty('naturalWidth',1);await expect(page.getByLabel('批注区域 2',{exact:true})).toBeVisible();await expect(page.getByText('#2 · 待处理',{exact:true})).toBeVisible();
  134 | });
  135 | test('unknown status write blocks old confirmation, refreshes and asks to inspect history, not blindly retry',async({page})=>{
> 136 |   const f=await fixture(page);f.set({...state(),items:[row()]});await open(page);await page.getByLabel('处理说明',{exact:true}).fill('已更新图稿');f.status(503);await page.getByRole('button',{name:'标记已处理',exact:true}).click();await dialog(page).getByRole('button',{name:'确认标记已处理',exact:true}).click();await expect(dialog(page).getByRole('button',{name:'确认标记已处理',exact:true})).toBeDisabled();await expect(dialog(page).getByRole('alert')).toContainText('核对处理记录');await expect.poll(()=>f.gets).toBe(2);await dialog(page).getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('处理说明',{exact:true})).toHaveValue('已更新图稿');expect(f.writes).toHaveLength(1);
      |                                                                                                                                                                                                                                                                                                                                                                                                                                             ^ Error: expect(locator).toContainText(expected) failed
  137 | });
  138 | test('four responsive widths: decoded raster, region alignment, keyboard fields, confirmation and zero overflow',async({page},info)=>{
  139 |   await fixture(page);const bytes=await readFile('apps/web/public/design-lab/forest.jpg');await page.route('**/feedback/images/*',r=>r.fulfill({contentType:'image/jpeg',body:bytes}));
  140 |   for(const width of [390,768,1024,1440]){
  141 |     await page.setViewportSize({width,height:960});await open(page);await imageDraft(page);await page.getByLabel('区域 X (%)',{exact:true}).fill('10');await page.getByLabel('区域 Y (%)',{exact:true}).fill('20');await page.getByLabel('区域宽度 (%)',{exact:true}).fill('50');await page.getByLabel('区域高度 (%)',{exact:true}).fill('40');
  142 |     const dimensions=await page.getByAltText('正式产品图.png').evaluate((img:HTMLImageElement)=>({width:img.naturalWidth,height:img.naturalHeight}));expect(dimensions.width).toBeGreaterThan(100);expect(dimensions.height).toBeGreaterThan(100);
  143 |     expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);const overlay=await page.getByTestId('feedback-selected-region').boundingBox();expect(overlay?.width).toBeGreaterThan(30);expect(overlay?.height).toBeGreaterThan(20);
  144 |     await page.screenshot({path:info.outputPath(`feedback-${width}.png`),fullPage:true,animations:'disabled'});await page.getByRole('button',{name:'添加批注',exact:true}).click();await expect(dialog(page)).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);expect(await dialog(page).evaluate(e=>e.scrollWidth-e.clientWidth)).toBe(0);await page.screenshot({path:info.outputPath(`confirmation-${width}.png`),fullPage:true,animations:'disabled'});await dialog(page).getByRole('button',{name:'取消',exact:true}).click();
  145 |   }
  146 | });
  147 | 
```