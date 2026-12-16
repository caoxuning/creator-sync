import {test,expect} from '@playwright/test';
import {platformFixture} from './helpers/platform-api';

test('P termination removes executable overdue count but retains historical work in actual UI',async({browser})=>{
 const f=await platformFixture(browser);
 try{
  const b=await f.account('P品牌'),c=await f.account('P创作者');
  const bw=await f.json(b.context,'/workspaces','POST',{name:'P隔离品牌',kind:'client'}),cw=await f.json(c.context,'/workspaces','POST',{name:'P隔离制作组',kind:'creator'});
  const wp=`/workspaces/${bw.id}`,base=wp+'/brand';
  const brand=await f.json(b.context,wp+'/catalog/brands','POST',{name:'P统计验证',description:'',guidelines:''});
  const partner=await f.json(b.context,base+'/partners','POST',{name:'P制作组',kind:'team',specialty:'',contact:'',notes:''});
  let brief=await f.json(b.context,base+'/briefs','POST',{brand_id:brand.id,title:'P历史与执行统计',objective:'摄影',audience:'',requirements:'图片',channel:'website',content_type:'image',quantity:1,due_date:'2028-01-20',budget_minor:20000});
  brief=await f.json(b.context,base+'/briefs/'+brief.id,'PATCH',{version:brief.version,status:'ready'});
  let coop=await f.json(b.context,wp+'/cooperations','POST',{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[]});
  const cp=`/workspaces/${cw.id}/cooperations/${coop.id}`,bp=wp+'/cooperations/'+coop.id;
  coop=await f.json(c.context,cp+'/respond','POST',{version:coop.version,decision:'accepted'});
  coop=await f.json(c.context,cp+'/quotes','POST',{version:coop.version,amount_minor:10000,due_date:'2028-01-20',scope:'一张图片',revision_limit:1,notes:''});
  coop=await f.json(c.context,cp+'/quotes/'+coop.quotes[0].id+'/submit','POST',{version:coop.version});
  coop=await f.json(b.context,bp+'/quotes/'+coop.quotes[0].id+'/confirm','POST',{version:coop.version,brief_version:brief.version,quote_version:coop.quotes[0].version});
  const pp=`/workspaces/${cw.id}/production/projects/${coop.project_id}`;
  let project=await f.json(c.context,pp);
  await f.json(c.context,pp+'/tasks','POST',{project_version:project.version,title:'保留的逾期任务',specification:'历史不删除',due_date:'2020-01-01',assignee_id:c.user.id,deliverable_id:project.deliverables[0].id});
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
  const query=`?start_date=${day}&end_date=${day}`,report=`/workspaces/${cw.id}/reports/overview`;
  expect((await f.json(c.context,report+query)).workload.overdue_current).toBe(1);
  const terms=await f.json(b.context,base+'/projects/'+coop.project_id);
  let term=await f.json(b.context,bp+'/termination','POST',{base_terms_version:terms.terms_version,reason:'双方停止未履行工作'});
  term=await f.json(b.context,bp+'/termination/confirm','POST',{version:term.version});
  expect((await f.json(c.context,report+query)).workload.overdue_current).toBe(1);
  await f.json(c.context,cp+'/termination/confirm','POST',{version:term.version});
  const summary=await f.json(c.context,report+query);expect(summary.workload.overdue_current).toBe(0);expect(summary.workload.created_tasks).toBe(1);
  const page=await c.context.newPage();await page.goto(`/app/${cw.id}/reports`);
  await page.getByRole('tab',{name:'工作量',exact:true}).click();
  await expect(page.getByRole('tabpanel')).toContainText('保留的逾期任务');
  await expect(page.getByLabel('统计摘要')).toContainText('当前逾期未结');
  await expect(page.getByLabel('统计摘要').locator('div').filter({hasText:'当前逾期未结'}).locator('dd')).toHaveText('0');
  for(const width of [1024,390]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);await page.screenshot({path:`.runtime/20261121-P-overdue-${width}.png`,fullPage:true});}
 }finally{await f.close();}
});
