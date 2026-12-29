import {test,expect} from '@playwright/test';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';
import {readFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';

test('real current task evidence is authorized, searchable and does not change the draft',async({browser})=>{
 test.setTimeout(120000);
 const f=await platformFixture(browser);
 try{
  const brand=await f.account('资料品牌'),creator=await f.account('资料创作者');
  const bw=await f.json(brand.context,'/workspaces','POST',{name:'隔离资料品牌',kind:'client'}),cw=await f.json(creator.context,'/workspaces','POST',{name:'隔离资料创作者',kind:'creator'});
  const wp=`/workspaces/${bw.id}`,cp=`/workspaces/${cw.id}`;
  const b=await f.json(brand.context,wp+'/catalog/brands','POST',{name:'资料品牌',description:'',guidelines:''});
  const p=await f.json(brand.context,wp+'/catalog/products','POST',{brand_id:b.id,name:'露营灯',description:'UNSHARED-PRIVATE-PRODUCT'});
  const partner=await f.json(brand.context,wp+'/brand/partners','POST',{name:'资料创作团队',kind:'team',specialty:'',contact:'',notes:''});
  const upload=await brand.context.request.post(f.apiBase+'/api/v1'+wp+'/catalog/media',{headers,multipart:{brand_id:b.id,product_id:p.id,file:{name:'camp-reference.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/mountain.jpg')}}});
  expect(upload.status()).toBe(201);const image=await upload.json();
  let brief=await f.json(brand.context,wp+'/brand/briefs','POST',{brand_id:b.id,product_id:p.id,reference_media_ids:[image.id],title:'露营灯详情页',objective:'制作露营场景内容',requirements:'保留商品外观',audience:'',channel:'website',content_type:'detail_page',quantity:1,due_date:'2028-01-20',budget_minor:20000});
  brief=await f.json(brand.context,`${wp}/brand/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
  let coop=await f.json(brand.context,wp+'/cooperations','POST',{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[image.id]});
  const cc=`${cp}/cooperations/${coop.id}`;
  coop=await f.json(creator.context,cc+'/respond','POST',{version:coop.version,decision:'accepted'});
  coop=await f.json(creator.context,cc+'/quotes','POST',{version:coop.version,quantity:1,amount_minor:15000,due_date:'2028-01-19',scope:'详情页编排',revision_limit:2,notes:''});
  coop=await f.json(creator.context,`${cc}/quotes/${coop.quotes[0].id}/submit`,'POST',{version:coop.version});
  const quote=coop.quotes[0];coop=await f.json(brand.context,`${wp}/cooperations/${coop.id}/quotes/${quote.id}/confirm`,'POST',{version:coop.version,brief_version:brief.version,quote_version:quote.version});
  const base=`${cp}/production/projects/${coop.project_id}`,project=await f.json(creator.context,base);
  const task=await f.json(creator.context,base+'/tasks','POST',{project_version:project.version,title:'露营灯内容编排',specification:'保留暖光照明的描述',assignee_id:creator.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
  const ep=base+`/tasks/${task.id}/page`,before=await f.json(creator.context,ep);
  const evidence=await f.json(creator.context,ep+'/evidence');
  expect(evidence.mode).toBe('lexical_baseline');expect(evidence.source_version).toBe(before.source_version);
  const imageEvidence=await f.json(creator.context,ep+'/evidence?q=camp-reference');
  expect(imageEvidence.items.some((r:{media_id:string})=>r.media_id===image.id)).toBe(true);expect(JSON.stringify(evidence)).not.toContain('UNSHARED-PRIVATE-PRODUCT');
  expect((await brand.context.request.get(f.apiBase+'/api/v1'+ep+'/evidence')).status()).not.toBe(200);
  const page=await creator.context.newPage();await page.goto(`/app/${cw.id}/projects/${coop.project_id}/pages/${task.id}`);
  await page.getByRole('button',{name:'任务资料检索',exact:true}).click();
  await expect(page.getByText('文字与文件名检索',{exact:true})).toBeVisible();
  // Search labels are part of the new panel contract, not the existing editor.
  await page.getByRole('searchbox',{name:'检索任务资料',exact:true}).fill('暖光');
  await page.getByRole('button',{name:'搜索资料',exact:true}).click();
  await expect(page.getByText('保留暖光照明的描述',{exact:false})).toBeVisible();
  await mkdir('.runtime/roles',{recursive:true});
  for(const width of [1440,1024,390]){
   await page.setViewportSize({width,height:900});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
   await page.screenshot({path:`.runtime/roles/task-evidence-real-${width}.png`,fullPage:true});
  }
  expect(await f.json(creator.context,ep)).toEqual(before);
 }finally{await f.close();}
});

test('real hybrid evidence path indexes through the loopback service and renders hybrid provenance',async({browser})=>{
 test.setTimeout(180000);
 const external=process.env.E2E_EVIDENCE_EMBEDDING_URL;
 const fingerprint=process.env.E2E_EVIDENCE_EMBEDDING_FINGERPRINT??(external?'368addcb833b29db7c58aa787c300033dfb5627fcbd972a21941091b8ce255d5':'c'.repeat(64));
 const vector=(entry:{kind?:string;text?:string})=>{const index=entry.kind==='image'?9:/暖光|露营/.test(entry.text??'')?3:/商品|外观|资料/.test(entry.text??'')?4:5;const out=Array(2048).fill(0);out[index]=1;return out;};
 const service=external?null:createServer((req,res)=>{let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{res.setHeader('Content-Type','application/json');if(req.method==='GET'&&req.url==='/health'){res.end(JSON.stringify({status:'ok',model_fingerprint:fingerprint,dimension:2048}));return;}if(req.method==='POST'&&req.url==='/embed'){try{const payload=JSON.parse(body) as {inputs:Array<{kind?:string;text?:string}>};res.end(JSON.stringify({model_fingerprint:fingerprint,dimension:2048,vectors:payload.inputs.map(vector)}));return;}catch{res.statusCode=400;res.end(JSON.stringify({error:'invalid_input'}));return;}}res.statusCode=404;res.end(JSON.stringify({error:'not_found'}));});});
 let serviceUrl=external,listening=false,closeFixture:(()=>Promise<void>)|undefined;
 try{
  if(service){
   await new Promise<void>((done,fail)=>{const onError=(reason:Error)=>{service.off('listening',onListening);fail(reason);};const onListening=()=>{service.off('error',onError);listening=true;done();};service.once('error',onError);service.once('listening',onListening);service.listen(0,'127.0.0.1');});
   const address=service.address();if(!address||typeof address==='string')throw Error('fake embedding service has no port');
   serviceUrl=`http://127.0.0.1:${address.port}`;
  }
  const f=await platformFixture(browser,{evidenceEmbeddingUrl:serviceUrl,evidenceEmbeddingFingerprint:fingerprint});
  closeFixture=()=>f.close();
  const brand=await f.account('混合资料品牌'),creator=await f.account('混合资料创作者');
  const bw=await f.json(brand.context,'/workspaces','POST',{name:'隔离混合资料品牌',kind:'client'}),cw=await f.json(creator.context,'/workspaces','POST',{name:'隔离混合资料创作者',kind:'creator'});
  const wp=`/workspaces/${bw.id}`,cp=`/workspaces/${cw.id}`;
  const b=await f.json(brand.context,wp+'/catalog/brands','POST',{name:'混合资料品牌',description:'',guidelines:''});
  const p=await f.json(brand.context,wp+'/catalog/products','POST',{brand_id:b.id,name:'露营灯',description:'PRIVATE-HYBRID-PRODUCT'});
  const partner=await f.json(brand.context,wp+'/brand/partners','POST',{name:'混合资料团队',kind:'team',specialty:'',contact:'',notes:''});
  const upload=await brand.context.request.post(f.apiBase+'/api/v1'+wp+'/catalog/media',{headers,multipart:{brand_id:b.id,product_id:p.id,file:{name:'hybrid-camp-reference.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/mountain.jpg')}}});
  expect(upload.status()).toBe(201);const image=await upload.json();
  let brief=await f.json(brand.context,wp+'/brand/briefs','POST',{brand_id:b.id,product_id:p.id,reference_media_ids:[image.id],title:'露营灯详情页',objective:'制作露营场景内容',requirements:'保留商品外观',audience:'',channel:'website',content_type:'detail_page',quantity:1,due_date:'2028-01-20',budget_minor:20000});
  brief=await f.json(brand.context,`${wp}/brand/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
  let coop=await f.json(brand.context,wp+'/cooperations','POST',{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[image.id]});
  const cc=`${cp}/cooperations/${coop.id}`;
  coop=await f.json(creator.context,cc+'/respond','POST',{version:coop.version,decision:'accepted'});
  coop=await f.json(creator.context,cc+'/quotes','POST',{version:coop.version,quantity:1,amount_minor:15000,due_date:'2028-01-19',scope:'详情页编排',revision_limit:2,notes:''});
  coop=await f.json(creator.context,`${cc}/quotes/${coop.quotes[0].id}/submit`,'POST',{version:coop.version});
  const quote=coop.quotes[0];coop=await f.json(brand.context,`${wp}/cooperations/${coop.id}/quotes/${quote.id}/confirm`,'POST',{version:coop.version,brief_version:brief.version,quote_version:quote.version});
  const base=`${cp}/production/projects/${coop.project_id}`,project=await f.json(creator.context,base);
  const task=await f.json(creator.context,base+'/tasks','POST',{project_version:project.version,title:'露营灯内容编排',specification:'保留暖光照明的描述',assignee_id:creator.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
  const ep=base+`/tasks/${task.id}/page`,before=await f.json(creator.context,ep);
  const fallback=await f.json(creator.context,ep+'/evidence?q=暖光');
  expect(fallback.mode).toBe('lexical_baseline');expect(fallback.requested_mode).toBe('hybrid');expect(fallback.fallback_reason).toBe('index_unavailable');
  const built=await f.buildEvidenceIndex(cw.id,coop.project_id,task.id);
  expect(built.inserted).toBeGreaterThanOrEqual(2);expect(built.model_fingerprint).toBe(fingerprint);
  const hybrid=await f.json(creator.context,ep+'/evidence?q=暖光');
  expect(hybrid.mode).toBe('hybrid');expect(hybrid.requested_mode).toBe('hybrid');expect(hybrid.fallback_reason).toBeNull();
  expect(hybrid.used_tokens).toBeGreaterThan(0);expect(hybrid.used_tokens).toBeLessThanOrEqual(hybrid.token_budget);
  expect(hybrid.items.every((item:{selection_reason:string})=>['requirement_coverage','relevance','baseline'].includes(item.selection_reason))).toBe(true);
  expect(JSON.stringify(hybrid)).not.toContain('PRIVATE-HYBRID-PRODUCT');
  const page=await creator.context.newPage();await page.goto(`/app/${cw.id}/projects/${coop.project_id}/pages/${task.id}`);
  await page.getByRole('button',{name:'任务资料检索',exact:true}).click();
  await page.getByRole('searchbox',{name:'检索任务资料',exact:true}).fill('暖光');
  await page.getByRole('button',{name:'搜索资料',exact:true}).click();
  await expect(page.getByText('混合检索：文字与图像语义向量',{exact:true})).toBeVisible();
  await expect(page.getByText('保留暖光照明的描述',{exact:false})).toBeVisible();
  await mkdir('.runtime/roles',{recursive:true});
  for(const width of [1440,390]){
   await page.setViewportSize({width,height:900});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
   await page.screenshot({path:`.runtime/roles/task-evidence-real-hybrid-${width}.png`,fullPage:true});
  }
  expect(await f.json(creator.context,ep)).toEqual(before);
 }finally{
  await Promise.allSettled([closeFixture?.()??Promise.resolve(),service&&listening?new Promise<void>((done,fail)=>service.close(error=>error?fail(error):done())):Promise.resolve()]);
 }
});
