import {test,expect} from '@playwright/test';
import {creativeFixture,creativeJson} from './helpers/creative';
import {headers} from './helpers/roles';
import {mkdir} from 'node:fs/promises';

test('both parties keep independent ledgers, partial settlements and voids preserve exact balances',async({browser})=>{
  const f=await creativeFixture(browser);
  try{
    const base=`${f.wp}/finance`,project=`${base}/projects/${f.coop.project_id}`;
    let data=await creativeJson(f.owner.context,project);
    expect(data.budget.version).toBe(0);expect(data.entries).toHaveLength(0);
    data=await creativeJson(f.owner.context,`${project}/budget`,'PUT',{version:0,categories:{outsourcing:10000,production:5000,licensing:0,other:0},notes:'独立构造预算'});
    expect(data.summary.budget_minor).toBe(15000);
    const body={request_id:crypto.randomUUID(),kind:'receivable',category:'production',title:'商品拍摄尾款 · 构造',amount_minor:15000,due_date:'2028-01-20',counterparty:'构造品牌',notes:'人工登记而非真实交易'};
    data=await creativeJson(f.owner.context,`${project}/entries`,'POST',body);
    let entry=data.entries[0];expect(entry.remaining_minor).toBe(15000);
    expect((await creativeJson(f.owner.context,`${project}/entries`,'POST',body)).entries).toHaveLength(1);
    for(const amount_minor of [6000,4000]){
      data=await creativeJson(f.owner.context,`${base}/entries/${entry.id}/settlements`,'POST',{request_id:crypto.randomUUID(),entry_version:entry.version,amount_minor,paid_on:'2028-01-18',reference:'凭据说明-构造',notes:'非银行流水'});
      entry=data.entries[0];
    }
    expect(entry.settled_minor).toBe(10000);expect(entry.remaining_minor).toBe(5000);expect(data.summary.received_minor).toBe(10000);
    const blocked=await f.owner.context.request.post(`/api/v1${base}/entries/${entry.id}/void`,{headers,data:{entry_version:entry.version,reason:'不能忽略有效收款'}});expect(blocked.status()).toBe(409);
    const installment=entry.settlements.find((row:{amount_minor:number})=>row.amount_minor===4000);
    data=await creativeJson(f.owner.context,`${base}/entries/${entry.id}/settlements/${installment.id}/void`,'POST',{entry_version:entry.version,reason:'重复登记的款项作废'});
    entry=data.entries[0];expect(entry.settled_minor).toBe(6000);expect(entry.remaining_minor).toBe(9000);expect(data.summary.received_minor).toBe(6000);
    const brand=await creativeJson(f.brand.owner.context,`${f.brand.wp}/finance/projects/${f.coop.project_id}`);expect(brand.entries).toHaveLength(0);expect(brand.summary.received_minor).toBe(0);
    for(const actor of [f.member,f.viewer])expect((await actor.context.request.get(`/api/v1${project}`)).status()).toBe(403);
    expect((await f.brand.owner.context.request.get(`/api/v1${project}`)).status()).toBe(404);
    expect((await creativeJson(f.owner.context,f.pp)).deliverables[0].accepted_quantity).toBe(0);
  }finally{await f.close();}
});

test('concurrent settlement cannot overpay and authenticated CSV escapes spreadsheet formula text',async({browser})=>{
  const f=await creativeFixture(browser);
  try{
    const base=`${f.wp}/finance`,project=`${base}/projects/${f.coop.project_id}`;
    let data=await creativeJson(f.owner.context,`${project}/entries`,'POST',{request_id:crypto.randomUUID(),kind:'payable',category:'outsourcing',title:'=1+1',amount_minor:10001,due_date:'2028-01-20',counterparty:'@构造协作者',notes:'构造而非真实支出'});
    const entry=data.entries[0],endpoint=`/api/v1${base}/entries/${entry.id}/settlements`;
    const payload={entry_version:entry.version,amount_minor:7000,paid_on:'2028-01-18',reference:'+说明',notes:''};
    const results=await Promise.all([f.owner.context.request.post(endpoint,{headers,data:{...payload,request_id:crypto.randomUUID()}}),f.owner.context.request.post(endpoint,{headers,data:{...payload,request_id:crypto.randomUUID()}})]);
    expect(results.map(row=>row.status()).sort()).toEqual([201,409]);
    data=await creativeJson(f.owner.context,project);expect(data.entries[0].settled_minor).toBe(7000);expect(data.entries[0].remaining_minor).toBe(3001);expect(data.summary.paid_minor).toBe(7000);
    const exported=await f.owner.context.request.get(`/api/v1${project}/export`);expect(exported.status()).toBe(200);expect(exported.headers()['content-disposition']).toContain('attachment');
    const csv=await exported.text();expect(csv).toContain("'=1+1");expect(csv).toContain("'@构造协作者");expect(csv).toContain("'+说明");
    expect((await f.viewer.context.request.get(`/api/v1${project}/export`)).status()).toBe(403);
  }finally{await f.close();}
});

test('real manager UI confirms budget, entry and partial payment while member sees no costs',async({browser})=>{
  test.setTimeout(120000);const f=await creativeFixture(browser);
  try{
    const endpoint=`${f.wp}/finance/projects/${f.coop.project_id}`,page=await f.owner.context.newPage();
    await page.goto(`/app/${f.cw.id}/finance?project_id=${f.coop.project_id}`);
    await expect(page.getByRole('heading',{name:'财务台账',exact:true})).toBeVisible();
    await page.getByRole('tab',{name:'预算',exact:true}).click();await page.getByLabel('外包（元）',{exact:true}).fill('1200.50');await page.getByLabel('制作（元）',{exact:true}).fill('300');
    await page.getByRole('button',{name:'核对预算',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
    expect((await creativeJson(f.owner.context,endpoint)).budget.version).toBe(0);
    await page.getByRole('button',{name:'核对预算',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认登记',exact:true}).click();await expect(page.getByRole('alertdialog')).toHaveCount(0);
    expect((await creativeJson(f.owner.context,endpoint)).summary.budget_minor).toBe(150050);
    await page.getByRole('tab',{name:'收支',exact:true}).click();await page.getByRole('button',{name:'新建事项',exact:true}).click();
    const editor=page.getByRole('dialog',{name:'新建事项',exact:true});await editor.getByLabel('事项名称',{exact:true}).fill('摄影外包 · 界面验收');await editor.getByLabel('往来方',{exact:true}).fill('独立构造影像团队');await editor.getByLabel('金额（元）',{exact:true}).fill('900.25');await editor.getByLabel('截止日期',{exact:true}).fill('2028-01-20');await editor.getByLabel('说明',{exact:true}).fill('独立测试事项，不是真实交易');
    await editor.getByRole('button',{name:'核对',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();expect((await creativeJson(f.owner.context,endpoint)).entries).toHaveLength(0);
    await editor.getByRole('button',{name:'核对',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认登记',exact:true}).click();await expect(editor).toHaveCount(0);
    await page.getByRole('button',{name:'展开 摄影外包 · 界面验收',exact:true}).click();await page.getByRole('button',{name:'登记付款',exact:true}).click();
    const payment=page.getByRole('dialog',{name:'登记分次收付',exact:true});await payment.getByLabel('金额（元）',{exact:true}).fill('300.10');await payment.getByLabel('收付日期',{exact:true}).fill('2028-01-18');await payment.getByLabel('凭据编号',{exact:true}).fill('内部构造编号');await payment.getByRole('button',{name:'核对',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认登记',exact:true}).click();await expect(payment).toHaveCount(0);
    const result=await creativeJson(f.owner.context,endpoint);expect(result.entries[0].settled_minor).toBe(30010);expect(result.entries[0].remaining_minor).toBe(60015);
    await mkdir('.runtime/roles',{recursive:true});
    for(const [width,height] of [[1920,1080],[1440,900],[1024,768],[390,844]]){
      await page.setViewportSize({width,height});await page.evaluate(async()=>{await document.fonts.ready;window.scrollTo(0,0);});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
      await page.screenshot({path:`.runtime/roles/finance-real-${width}.png`,fullPage:true,animations:'disabled'});
    }
    const download=page.waitForEvent('download');await page.getByRole('button',{name:'导出 CSV',exact:true}).click();expect((await download).suggestedFilename()).toBe('finance-ledger.csv');
    const member=await f.member.context.newPage();await member.goto(`/app/${f.cw.id}/finance?project_id=${f.coop.project_id}`);await expect(member.getByText('仅本方管理者（所有者、管理员）可访问内部财务台账。',{exact:true})).toBeVisible();await expect(member.getByRole('button',{name:'新建事项',exact:true})).toHaveCount(0);
  }finally{await f.close();}
});
