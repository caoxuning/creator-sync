import {test,expect} from '@playwright/test';
import {mkdir,readFile} from 'node:fs/promises';
import {platformFixture} from './helpers/platform-api';

test('M isolated real UI: exact partial ledger, private receipt, export, change and void',async({browser})=>{
  test.setTimeout(150000);const f=await platformFixture(browser);
  try{
    const a=await f.account('M acceptance'),ctx=a.context;
    const j=(p:string,m='GET',d?:unknown)=>f.json(ctx,p,m,d);
    const ws=await j('/workspaces','POST',{name:'M isolated acceptance',kind:'client'}),wp=`/workspaces/${ws.id}`;
    const brand=await j(wp+'/catalog/brands','POST',{name:'M test brand',description:'',guidelines:''});
    const partner=await j(wp+'/brand/partners','POST',{name:'M studio',kind:'team',specialty:'',contact:'',notes:''});
    let brief=await j(wp+'/brand/briefs','POST',{brand_id:brand.id,title:'M acceptance project',objective:'Photo',audience:'',requirements:'Photo',channel:'website',content_type:'image',quantity:1,due_date:'2028-03-31',budget_minor:10001});
    const bp=wp+'/brand/briefs/'+brief.id;brief=await j(bp,'PATCH',{version:brief.version,status:'ready'});
    const quote=await j(bp+'/proposals','POST',{partner_id:partner.id,amount_minor:10001,due_date:'2028-03-31',notes:''});
    const project=await j(bp+'/start-project','POST',{version:brief.version,proposal_id:quote.id,proposal_version:quote.version});
    const base=wp+'/finance',p=base+'/projects/'+project.id;
    await j(p+'/budget','PUT',{version:0,categories:{outsourcing:10001,production:20002,licensing:0,other:0},notes:'Isolated budget'});
    const body={request_id:crypto.randomUUID(),kind:'receivable',category:'outsourcing',title:'M exact 100.01',amount_minor:10001,due_date:'2028-03-01',counterparty:'M isolated studio',notes:'Manual registration, not bank funds'};
    let ledger=await j(p+'/entries','POST',body);expect((await j(p+'/entries','POST',body)).entries).toHaveLength(1);
    let e=ledger.entries[0];const ep=base+'/entries/'+e.id;
    for(const amount of [3333,1111]){const payload={request_id:crypto.randomUUID(),entry_version:e.version,amount_minor:amount,paid_on:'2028-03-01',reference:'Manual test',notes:''};ledger=await j(ep+'/settlements','POST',payload);expect(await j(ep+'/settlements','POST',payload)).toEqual(ledger);e=ledger.entries[0];}
    expect(e.settled_minor).toBe(4444);expect(e.remaining_minor).toBe(5557);expect(ledger.summary.received_minor).toBe(4444);
    const page=await ctx.newPage();await page.goto(`/app/${ws.id}/finance?project_id=${project.id}`);
    await page.getByRole('button',{name:`展开 ${body.title}`,exact:true}).click();
    await page.getByRole('button',{name:'凭据图片',exact:true}).first().click();
    await page.getByLabel('凭据文件',{exact:true}).setInputFiles({name:'M-proof.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/forest.jpg')});
    await page.getByLabel('凭据备注',{exact:true}).fill('Synthetic receipt, not verified bank funds');
    await page.getByRole('button',{name:'核对上传',exact:true}).click();
    await mkdir('.runtime/jp-M-screens',{recursive:true});
    for(const width of [390,1024]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);expect(await page.getByRole('alertdialog').evaluate(e=>e.scrollWidth-e.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/jp-M-screens/receipt-confirm-${width}.png`,fullPage:true});}
    await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    await page.getByRole('button',{name:'核对上传',exact:true}).click();
    const response=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/receipts'));
    await page.getByRole('alertdialog').getByRole('button',{name:'确认上传凭据',exact:true}).click();
    const uploaded=await response;expect(uploaded.status()).toBe(201);const receipt=(await uploaded.json()).receipt;
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    const image=page.getByRole('img',{name:'M-proof.jpg',exact:true});await expect(image).toBeVisible();expect(await image.evaluate((e:HTMLImageElement)=>e.naturalWidth)).toBeGreaterThan(0);
    const outsider=await f.account('M outsider');expect((await outsider.context.request.get(f.apiBase+receipt.content_url)).status()).toBe(404);
    for(const width of [390,1024]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/jp-M-screens/ledger-${width}.png`,fullPage:true});}
    const download=page.waitForEvent('download');await page.getByRole('button',{name:'导出 CSV',exact:true}).click();const file=await download;expect(file.suggestedFilename()).toBe('finance-ledger.csv');
    const csv=await readFile((await file.path())!,'utf8');expect(csv).toContain('10001');expect(csv).toContain('3333');expect(csv).toContain('1111');
    const pp=wp+'/brand/projects/'+project.id,current=await j(pp);
    let change=await j(pp+'/changes','POST',{project_version:current.version,title:'M approved adjustment',reason:'Acceptance',scope:'New angle',delta_amount_minor:123,new_due_date:'2028-04-01'});
    change=await j(pp+'/changes/'+change.id+'/review','POST',{version:change.version,decision:'approved'});
    await page.getByRole('tab',{name:'商业变更',exact:true}).click();await page.getByRole('button',{name:'选择 M approved adjustment',exact:true}).click();
    const draft=page.getByRole('form',{name:'变更记账草稿',exact:true});await draft.getByLabel('往来方',{exact:true}).fill('M isolated studio');await draft.getByLabel('截止日期',{exact:true}).fill('2028-04-01');await draft.getByRole('button',{name:'核对记账',exact:true}).click();
    await page.getByRole('alertdialog').getByRole('button',{name:'确认变更记账',exact:true}).click();await expect(draft).toHaveCount(0);
    ledger=await j(p);expect(ledger.entries.find((r:any)=>r.title==='M approved adjustment').amount_minor).toBe(123);
    e=ledger.entries.find((r:any)=>r.id===e.id);
    for(const s of e.settlements){ledger=await j(ep+'/settlements/'+s.id+'/void','POST',{entry_version:e.version,reason:'Acceptance reversal'});e=ledger.entries.find((r:any)=>r.id===e.id);}
    ledger=await j(ep+'/void','POST',{entry_version:e.version,reason:'Acceptance reversal'});expect(ledger.summary.received_minor).toBe(0);expect(ledger.summary.receivable_minor).toBe(0);
    expect((await ctx.request.get(f.apiBase+receipt.content_url)).status()).toBe(200);
  }finally{await f.close();}
});
