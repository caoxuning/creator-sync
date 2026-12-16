import {test,expect} from '@playwright/test';
import {readFile,mkdir} from 'node:fs/promises';
import {creativeFixture,creativeJson} from './helpers/creative';
import {headers,account} from './helpers/roles';

test('a real private receipt stays bound to one settlement and remains readable after void',async({browser})=>{
  const f=await creativeFixture(browser);
  try{
    const base=`${f.wp}/finance`,project=`${base}/projects/${f.coop.project_id}`;
    let ledger=await creativeJson(f.owner.context,`${project}/entries`,'POST',{request_id:crypto.randomUUID(),kind:'payable',category:'production',title:'凭据验收款 · 构造',amount_minor:10000,due_date:'2028-01-20',counterparty:'内部构造摄影师',notes:''});
    let entry=ledger.entries[0];ledger=await creativeJson(f.owner.context,`${base}/entries/${entry.id}/settlements`,'POST',{request_id:crypto.randomUUID(),entry_version:entry.version,amount_minor:4000,paid_on:'2028-01-18',reference:'构造凭据',notes:''});entry=ledger.entries[0];
    const settlement=entry.settlements[0],path=`${base}/entries/${entry.id}/settlements/${settlement.id}/receipts`,file=await readFile('apps/web/public/design-lab/forest.jpg'),key=crypto.randomUUID();
    const multipart={request_id:key,entry_version:String(entry.version),notes:'独立构造，图片不是真实银行回单',file:{name:'凭据构造.jpg',mimeType:'image/jpeg',buffer:file}};
    const uploaded=await f.owner.context.request.post(`/api/v1${path}`,{headers,multipart});expect(uploaded.status()).toBe(201);const receipt=await uploaded.json();
    expect(receipt.receipt.filename).toBe('凭据构造.jpg');expect(receipt.entry_version).toBe(entry.version+1);
    const repeated=await f.owner.context.request.post(`/api/v1${path}`,{headers,multipart});expect(repeated.status()).toBe(201);expect((await repeated.json()).receipt.id).toBe(receipt.receipt.id);
    const bytes=await f.owner.context.request.get(receipt.receipt.content_url);expect(bytes.status()).toBe(200);expect((await bytes.body()).length).toBeGreaterThan(1000);
    expect((await f.member.context.request.get(`/api/v1${path}`)).status()).toBe(403);expect((await f.viewer.context.request.get(receipt.receipt.content_url)).status()).toBe(403);expect((await f.brand.owner.context.request.get(receipt.receipt.content_url)).status()).toBe(404);
    ledger=await creativeJson(f.owner.context,project);entry=ledger.entries[0];ledger=await creativeJson(f.owner.context,`${base}/entries/${entry.id}/settlements/${settlement.id}/void`,'POST',{entry_version:entry.version,reason:'构造收付作废保留凭据历史'});
    expect(ledger.entries[0].settled_minor).toBe(0);expect((await f.owner.context.request.get(receipt.receipt.content_url)).status()).toBe(200);
    expect((await creativeJson(f.owner.context,path)).items).toHaveLength(1);
  }finally{await f.close();}
});

test('one effective bilateral change becomes independent brand payable and creator receivable, never two entries on replay',async({browser})=>{
  const f=await creativeFixture(browser);
  try{
    const brand=`${f.brand.wp}/cooperations/${f.coop.id}`,creator=`${f.wp}/cooperations/${f.coop.id}`,pid=f.coop.project_id;
    const current=await creativeJson(f.brand.owner.context,`${brand}/changes`);
    let change=await creativeJson(f.brand.owner.context,`${brand}/changes`,'POST',{base_terms_version:current.terms_version,title:'新增详情近景 · 构造',reason:'新角度要求',scope:'原两张商品图并增加近景',delta_amount_minor:2500,new_due_date:'2028-01-22',deliverables:[{title:'近景图片',content_type:'image',required_quantity:1}]});
    change=await creativeJson(f.brand.owner.context,`${brand}/changes/${change.id}/confirm`,'POST',{version:change.version});
    change=await creativeJson(f.owner.context,`${creator}/changes/${change.id}/confirm`,'POST',{version:change.version});expect(change.status).toBe('applied');
    const entries=[];
    for(const [actor,wp,kind] of [[f.brand.owner,f.brand.wp,'payable'],[f.owner,f.wp,'receivable']] as const){
      const base=`${wp}/finance/projects/${pid}`,page=await creativeJson(actor.context,`${base}/change-candidates?limit=24&offset=0`),candidate=page.items.find((row:{source_id:string})=>row.source_id===change.id);
      expect(candidate.kind).toBe(kind);expect(candidate.amount_minor).toBe(2500);
      let body:Record<string,unknown>={request_id:crypto.randomUUID(),source_kind:'bilateral',source_id:change.id,source_version:candidate.source_version,category:'production',due_date:'2028-01-22',counterparty:'独立构造合作方',notes:'只记录本方调整事项'};
      let ledger;
      if(kind==='payable'){
        const page=await actor.context.newPage();await page.goto(`/app/${f.brand.ws.id}/finance?project_id=${pid}`);await page.getByRole('tab',{name:'商业变更',exact:true}).click();await page.getByRole('button',{name:`选择 ${change.title}`,exact:true}).click();
        const draft=page.getByRole('form',{name:'变更记账草稿',exact:true});await draft.getByLabel('往来方',{exact:true}).fill('独立构造合作方');await draft.getByLabel('截止日期',{exact:true}).fill('2028-01-22');await draft.getByLabel('变更记账说明',{exact:true}).fill('只记录本方调整事项');await draft.getByRole('button',{name:'核对记账',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();expect((await creativeJson(actor.context,base)).entries).toHaveLength(0);
        await draft.getByRole('button',{name:'核对记账',exact:true}).click();const completed=page.waitForResponse(response=>response.request().method()==='POST'&&response.url().endsWith('/change-entries'));await page.getByRole('alertdialog').getByRole('button',{name:'确认变更记账',exact:true}).click();const response=await completed;expect(response.status()).toBe(201);body=response.request().postDataJSON();await expect(page.getByRole('alertdialog')).toHaveCount(0);await expect(draft).toHaveCount(0);ledger=await creativeJson(actor.context,base);
        await mkdir('.runtime/roles',{recursive:true});for(const [width,height] of [[1920,1080],[1440,900],[1024,768],[390,844]]){await page.setViewportSize({width,height});expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/roles/finance-change-real-${width}.png`,fullPage:true,animations:'disabled'});}
      }else ledger=await creativeJson(actor.context,`${base}/change-entries`,'POST',body);
      expect(ledger.entries).toHaveLength(1);expect(ledger.entries[0].kind).toBe(kind);expect(ledger.entries[0].amount_minor).toBe(2500);entries.push(ledger.entries[0].id);
      ledger=await creativeJson(actor.context,`${base}/change-entries`,'POST',body);expect(ledger.entries).toHaveLength(1);
      expect((await actor.context.request.post(`/api/v1${base}/change-entries`,{headers,data:{...body,request_id:crypto.randomUUID()}})).status()).toBe(409);
    }
    expect(entries[0]).not.toBe(entries[1]);expect((await creativeJson(f.owner.context,f.pp)).deliverables[0].accepted_quantity).toBe(0);
  }finally{await f.close();}
});

test('the financial page exposes an effective-change tab instead of auto-booking obligations',async({browser})=>{
  const f=await creativeFixture(browser);
  try{
    const page=await f.owner.context.newPage();await page.goto(`/app/${f.cw.id}/finance?project_id=${f.coop.project_id}`);
    await expect(page.getByRole('tab',{name:'商业变更',exact:true})).toBeVisible();await page.getByRole('tab',{name:'商业变更',exact:true}).click();
    await expect(page.getByRole('tabpanel',{name:'商业变更',exact:true})).toBeVisible();
    expect((await creativeJson(f.owner.context,`${f.wp}/finance/projects/${f.coop.project_id}`)).entries).toHaveLength(0);
    await mkdir('.runtime/roles',{recursive:true});
    for(const [width,height] of [[1920,1080],[1440,900],[1024,768],[390,844]]){
      await page.setViewportSize({width,height});expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      await page.screenshot({path:`.runtime/roles/finance-change-empty-${width}.png`,fullPage:true,animations:'disabled'});
    }
  }finally{await f.close();}
});

test('real receipt UI retains its file through cancelled navigation and retries a committed upload without duplication',async({browser})=>{
  test.setTimeout(120000);const f=await creativeFixture(browser);
  try{
    const base=`${f.wp}/finance`,project=`${base}/projects/${f.coop.project_id}`,title='真实图片上传界面 · 构造';
    let ledger=await creativeJson(f.owner.context,`${project}/entries`,'POST',{request_id:crypto.randomUUID(),kind:'payable',category:'production',title,amount_minor:10000,due_date:'2028-01-20',counterparty:'内部构造摄影师',notes:''});
    let entry=ledger.entries[0];ledger=await creativeJson(f.owner.context,`${base}/entries/${entry.id}/settlements`,'POST',{request_id:crypto.randomUUID(),entry_version:entry.version,amount_minor:4000,paid_on:'2028-01-18',reference:'构造凭据',notes:''});entry=ledger.entries[0];
    const sid=entry.settlements[0].id,path=`${base}/entries/${entry.id}/settlements/${sid}/receipts`,page=await f.owner.context.newPage();
    await page.goto(`/app/${f.cw.id}/finance?project_id=${f.coop.project_id}`);await page.getByRole('button',{name:`展开 ${title}`,exact:true}).click();await page.getByRole('button',{name:'凭据图片',exact:true}).click();
    await page.getByLabel('凭据文件',{exact:true}).setInputFiles({name:'界面凭据.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')});await page.getByLabel('凭据备注',{exact:true}).fill('独立构造凭据图片');
    await page.getByRole('tab',{name:'预算',exact:true}).click();await expect(page.getByRole('alertdialog')).toBeVisible();await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('凭据备注',{exact:true})).toHaveValue('独立构造凭据图片');
    await page.getByRole('button',{name:'核对上传',exact:true}).click();
    await mkdir('.runtime/roles',{recursive:true});for(const [width,height] of [[1920,1080],[1440,900],[1024,768],[390,844]]){await page.setViewportSize({width,height});expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/roles/finance-receipt-confirm-real-${width}.png`,fullPage:false,animations:'disabled',style:'.skip-link:not(:focus){visibility:hidden}'});}await page.setViewportSize({width:1440,height:900});
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();expect((await creativeJson(f.owner.context,path)).items).toHaveLength(0);
    let posts=0;
    await page.route(`**/api/v1${path}`,async route=>{if(route.request().method()!=='POST')return route.continue();posts++;if(posts===1){const actual=await route.fetch();expect(actual.status()).toBe(201);return route.fulfill({status:503,json:{error:{code:'database_unavailable'}}});}return route.continue();});
    await page.getByRole('button',{name:'核对上传',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认上传凭据',exact:true}).click();await expect(page.getByRole('alertdialog').getByRole('alert')).toContainText('结果未知');
    expect((await creativeJson(f.owner.context,path)).items).toHaveLength(1);
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByLabel('凭据文件',{exact:true})).toBeDisabled();await page.getByRole('button',{name:'重试原上传',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认上传凭据',exact:true}).click();await expect(page.getByRole('alertdialog')).toHaveCount(0);
    expect(posts).toBe(2);expect((await creativeJson(f.owner.context,path)).items).toHaveLength(1);
    const image=page.getByRole('img',{name:'界面凭据.jpg',exact:true});await expect(image).toBeVisible();await expect.poll(()=>image.evaluate((element:HTMLImageElement)=>element.complete&&element.naturalWidth>0)).toBe(true);
    await mkdir('.runtime/roles',{recursive:true});for(const [width,height] of [[1920,1080],[1440,900],[1024,768],[390,844]]){await page.setViewportSize({width,height});expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/roles/finance-receipt-real-${width}.png`,fullPage:true,animations:'disabled'});}
  }finally{await f.close();}
});

test('actual manager demotion during an upload draft clears private costs on rejection without trapping navigation',async({browser})=>{
  const f=await creativeFixture(browser),admin=await account(browser,'凭据权限验收管理员');
  try{
    const invite=await creativeJson(f.owner.context,`${f.wp}/invitations`,'POST',{email:admin.email,role:'admin'});await creativeJson(admin.context,'/invitations/accept','POST',{token:invite.token});
    const base=`${f.wp}/finance`,project=`${base}/projects/${f.coop.project_id}`,title='降权凭据事项 · 构造';
    let ledger=await creativeJson(f.owner.context,`${project}/entries`,'POST',{request_id:crypto.randomUUID(),kind:'payable',category:'production',title,amount_minor:10000,due_date:'2028-01-20',counterparty:'内部测试方',notes:''});let entry=ledger.entries[0];
    ledger=await creativeJson(f.owner.context,`${base}/entries/${entry.id}/settlements`,'POST',{request_id:crypto.randomUUID(),entry_version:entry.version,amount_minor:4000,paid_on:'2028-01-18',reference:'独立构造',notes:''});entry=ledger.entries[0];
    const page=await admin.context.newPage();await page.goto(`/app/${f.cw.id}/finance?project_id=${f.coop.project_id}`);await page.getByRole('button',{name:`展开 ${title}`,exact:true}).click();await page.getByRole('button',{name:'凭据图片',exact:true}).click();await page.getByLabel('凭据文件',{exact:true}).setInputFiles({name:'拒绝上传.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')});
    const members=await creativeJson(f.owner.context,`${f.wp}/members`),member=members.items.find((row:{user_id:string})=>row.user_id===admin.user.id);expect(member).toBeDefined();expect((await creativeJson(f.owner.context,`${f.wp}/members/${member.id}`,'PATCH',{role:'viewer'})).role).toBe('viewer');
    await page.getByRole('button',{name:'核对上传',exact:true}).click();const denied=page.waitForResponse(response=>response.request().method()==='POST'&&response.url().endsWith('/receipts'));await page.getByRole('alertdialog').getByRole('button',{name:'确认上传凭据',exact:true}).click();expect((await denied).status()).toBe(403);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);await expect(page.getByRole('definition')).toHaveCount(0);await expect(page.getByLabel('凭据文件',{exact:true})).toHaveCount(0);
    expect((await creativeJson(f.owner.context,`${base}/entries/${entry.id}/settlements/${entry.settlements[0].id}/receipts`)).items).toHaveLength(0);
    const home=page.getByRole('link',{name:'工作台',exact:true});await home.click();await expect(page).toHaveURL(new RegExp(`/app/${f.cw.id}/overview$`));await expect(page.getByRole('alertdialog')).toHaveCount(0);
  }finally{await admin.context.close();await f.close();}
});
