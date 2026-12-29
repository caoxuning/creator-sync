import {test,expect,type Browser} from '@playwright/test';
import {platformFixture} from './helpers/platform-api';
import {headers} from './helpers/roles';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';

const fingerprint='b'.repeat(64);
const originalText='原始正文，待人工核对。';
const generatedText='本机建议：依据已核对资料改写后的正文。';

function decodeBlock(prompt:string){
  const marker='原始区块 JSON：\n';
  const start=prompt.indexOf(marker);
  if(start<0)throw Error('prompt marker missing');
  const begin=start+marker.length;
  let depth=0,inString=false,escape=false;
  for(let i=begin;i<prompt.length;i++){
    const ch=prompt[i];
    if(inString){
      if(escape)escape=false;
      else if(ch==='\\')escape=true;
      else if(ch==='"')inString=false;
    }else if(ch==='"')inString=true;
    else if(ch==='{')depth++;
    else if(ch==='}'){
      depth--;
      if(depth===0)return JSON.parse(prompt.slice(begin,i+1));
    }
  }
  throw Error('block JSON not found');
}

async function startGenerationService(mode:'ok'|'fail'|'slow'='ok'){
  const calls:Array<{messages:Array<{role:string;content:string}>;max_new_tokens:number}>=[];
  const server=createServer((req,res)=>{
    let raw='';
    req.on('data',chunk=>{raw+=chunk;});
    req.on('end',async()=>{
      try{
        res.setHeader('Content-Type','application/json');
        if(req.method==='GET'&&req.url==='/health'){
          res.end(JSON.stringify({status:'ok',model_fingerprint:fingerprint,model_family:'Qwen2.5-1.5B-Instruct',context_length:32768,device:'cpu',dtype:'float32'}));
          return;
        }
        if(req.method==='POST'&&req.url==='/generate'){
          const payload=JSON.parse(raw);
          calls.push(payload);
          if(mode==='fail'){
            res.statusCode=503;
            res.end(JSON.stringify({error:'generation_failed'}));
            return;
          }
          if(mode==='slow')await new Promise(resolve=>setTimeout(resolve,800));
          const block=decodeBlock(payload.messages.at(-1).content);
          const replacement={...block};
          if(block.type==='heading')replacement.text=('本机建议 '+block.text).slice(0,120);
          else if(block.type==='text')replacement.text=generatedText;
          else if(block.type==='image'){
            replacement.alt=('本机建议 '+block.alt).slice(0,200);
            replacement.caption=('本机建议：'+block.caption).slice(0,500);
          }else if(block.type==='parameters'&&block.rows.length){
            replacement.rows=block.rows.map((row:{key:string;value:string;unit:string},index:number)=>index===0?{...row,value:row.value+'（已核对）'}:row);
          }
          res.end(JSON.stringify({model_fingerprint:fingerprint,text:JSON.stringify(replacement),prompt_tokens:36,completion_tokens:18,latency_ms:4,finish_reason:'stop'}));
          return;
        }
        res.statusCode=404;
        res.end(JSON.stringify({error:'not_found'}));
      }catch{
        if(!res.writableEnded){res.statusCode=503;res.end(JSON.stringify({error:'generation_failed'}));}
      }
    });
  });
  await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>resolve());});
  const address=server.address();
  if(!address||typeof address==='string')throw Error('generation service has no port');
  return {url:`http://127.0.0.1:${address.port}`,calls,close:()=>new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()))};
}

async function prepare(browser:Browser,generationUrl:string,extra:Record<string,unknown>={}){
  const f=await platformFixture(browser,{generationUrl,generationFingerprint:fingerprint,generationEvidenceMode:'lexical_baseline',...extra});
  try{
    const brand=await f.account('生成验收品牌'),creator=await f.account('生成验收创作者'),viewer=await f.account('生成验收访客'),member=await f.account('生成验收成员');
    const bw=await f.json(brand.context,'/workspaces','POST',{name:'隔离生成品牌',kind:'client'}),cw=await f.json(creator.context,'/workspaces','POST',{name:'隔离生成团队',kind:'creator'});
    const wp=`/workspaces/${bw.id}`,cp=`/workspaces/${cw.id}`;
    const b=await f.json(brand.context,wp+'/catalog/brands','POST',{name:'生成测试品牌',description:'',guidelines:''});
    const p=await f.json(brand.context,wp+'/catalog/products','POST',{brand_id:b.id,name:'露营灯',description:'UNSHARED-GENERATION-SECRET'});
    const partner=await f.json(brand.context,wp+'/brand/partners','POST',{name:'生成测试工作室',kind:'team',specialty:'',contact:'',notes:''});
    const upload=await brand.context.request.post(f.apiBase+'/api/v1'+wp+'/catalog/media',{headers,multipart:{brand_id:b.id,product_id:p.id,file:{name:'generation-reference.jpg',mimeType:'image/jpeg',buffer:await readFile('apps/web/public/design-lab/mountain.jpg')}}});
    expect(upload.status()).toBe(201);
    const image=await upload.json();
    let brief=await f.json(brand.context,wp+'/brand/briefs','POST',{brand_id:b.id,product_id:p.id,reference_media_ids:[image.id],title:'露营灯详情页',objective:'制作露营场景内容',requirements:'保留商品外观',audience:'',channel:'website',content_type:'detail_page',quantity:1,due_date:'2028-01-20',budget_minor:20000});
    brief=await f.json(brand.context,`${wp}/brand/briefs/${brief.id}`,'PATCH',{version:brief.version,status:'ready'});
    let coop=await f.json(brand.context,wp+'/cooperations','POST',{brief_id:brief.id,partner_id:partner.id,creator_workspace_id:cw.id,brief_version:brief.version,share_product_facts:false,shared_media_ids:[image.id]});
    const cc=`${cp}/cooperations/${coop.id}`;
    coop=await f.json(creator.context,cc+'/respond','POST',{version:coop.version,decision:'accepted'});
    coop=await f.json(creator.context,cc+'/quotes','POST',{version:coop.version,quantity:1,amount_minor:15000,due_date:'2028-01-19',scope:'详情页编排',revision_limit:2,notes:''});
    coop=await f.json(creator.context,`${cc}/quotes/${coop.quotes[0].id}/submit`,'POST',{version:coop.version});
    const quote=coop.quotes[0];
    coop=await f.json(brand.context,`${wp}/cooperations/${coop.id}/quotes/${quote.id}/confirm`,'POST',{version:coop.version,brief_version:brief.version,quote_version:quote.version});
    const base=`${cp}/production/projects/${coop.project_id}`,project=await f.json(creator.context,base);
    const task=await f.json(creator.context,base+'/tasks','POST',{project_version:project.version,title:'露营灯内容编排',specification:'保留暖光照明的描述，不得编造事实',assignee_id:creator.user.id,due_date:'2028-01-18',deliverable_id:project.deliverables[0].id});
    const invitation=await f.json(creator.context,cp+'/invitations','POST',{email:viewer.email,role:'viewer'});
    await f.json(viewer.context,'/invitations/accept','POST',{token:invitation.token});
    const memberInvitation=await f.json(creator.context,cp+'/invitations','POST',{email:member.email,role:'member'});
    await f.json(member.context,'/invitations/accept','POST',{token:memberInvitation.token});
    const ep=base+`/tasks/${task.id}/page`;
    const textId=crypto.randomUUID();
    const content={title:'生成测试详情页',blocks:[
      {id:crypto.randomUUID(),type:'heading',level:2,text:'露营灯产品信息'},
      {id:textId,type:'text',text:originalText},
      {id:crypto.randomUUID(),type:'image',kind:'shared',media_id:image.id,alt:'露营灯参考图',caption:'原始图片说明'},
      {id:crypto.randomUUID(),type:'parameters',rows:[{key:'材质',value:'按资料',unit:''}]},
    ]};
    const current=await f.json(creator.context,ep);
    await f.json(creator.context,ep+'/draft','POST',{version:current.version,task_version:current.task_version,project_version:current.project_version,source_version:current.source_version,content});
    return {...f,brand,creator,viewer,member,bw,cw,wp,cp,coop,task,ep,textId,pagePath:`/app/${cw.id}/projects/${coop.project_id}/pages/${task.id}`,
      async close(){await f.close();}};
  }catch(error){
    await f.close();
    throw error;
  }
}

test('real API and page: generate preview cancel, adopt, confirmed draft/version/formal submit, viewer and brand lack entry',async({browser})=>{
  test.setTimeout(180000);
  const service=await startGenerationService('ok');
  let f:Awaited<ReturnType<typeof prepare>>|undefined;
  try{
    f=await prepare(browser,service.url);
    const before=await f.json(f.creator.context,f.ep);
    const editor=await f.creator.context.newPage();
    await editor.goto(f.pagePath);
    await expect(editor.getByRole('heading',{name:'详情页编辑',exact:true})).toBeVisible();
    await expect(editor.getByRole('region',{name:'局部内容修改',exact:true})).toBeVisible();
    async function generate(){
      await editor.getByLabel('生成目标区块',{exact:true}).selectOption(f!.textId);
      await editor.getByLabel('局部修改要求',{exact:true}).fill('请依据证据改写正文并保留事实');
      await editor.getByRole('button',{name:'生成修改建议',exact:true}).click();
    }
    const dialog=editor.getByRole('dialog',{name:'采用区块修改建议',exact:true});
    await generate();
    await expect(dialog).toBeVisible();
    const previews=(await dialog.locator('pre').allTextContents()).map(text=>JSON.parse(text));
    expect(previews[0].text).toBe(originalText);
    expect(previews[1].text).toBe(generatedText);
    expect(service.calls).toHaveLength(1);
    const prompt=service.calls[0].messages.map(message=>message.content).join('\n');
    expect(prompt).toContain('保留暖光照明的描述');
    expect(prompt).toContain(originalText);
    expect(prompt).not.toContain('UNSHARED-GENERATION-SECRET');
    expect(await f.json(f.creator.context,f.ep)).toEqual(before);
    await dialog.getByRole('button',{name:'取消建议',exact:true}).click();
    await expect(dialog).toHaveCount(0);
    await expect(editor.getByLabel('区块 2 正文',{exact:true})).toHaveValue(originalText);
    expect(await f.json(f.creator.context,f.ep)).toEqual(before);

    await generate();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button',{name:'采用到本地草稿',exact:true}).click();
    await expect(dialog).toHaveCount(0);
    await expect(editor.getByLabel('区块 2 正文',{exact:true})).toHaveValue(generatedText);
    await expect(editor.getByText('有未保存修改',{exact:true})).toBeVisible();
    expect(await f.json(f.creator.context,f.ep)).toEqual(before);
    expect(service.calls).toHaveLength(2);

    await editor.getByRole('button',{name:'保存草稿',exact:true}).click();
    await editor.getByRole('alertdialog').getByRole('button',{name:'确认保存',exact:true}).click();
    await expect(editor.getByRole('alertdialog')).toHaveCount(0);
    const saved=await f.json(f.creator.context,f.ep);
    expect(saved.draft.blocks.find((block:{id:string})=>block.id===f!.textId).text).toBe(generatedText);
    expect(saved.versions).toHaveLength(0);
    const projectAfterDraft=await f.json(f.creator.context,`${f.cp}/production/projects/${f.coop.project_id}`);
    expect(projectAfterDraft.tasks.find((item:{id:string})=>item.id===f!.task.id).status).not.toBe('submitted');
    expect(projectAfterDraft.deliverables[0].accepted_quantity).toBe(0);

    await editor.getByRole('button',{name:'保存版本',exact:true}).click();
    await editor.getByRole('alertdialog').getByRole('button',{name:'确认保存版本',exact:true}).click();
    await expect(editor.getByRole('alertdialog')).toHaveCount(0);
    const versioned=await f.json(f.creator.context,f.ep);
    expect(versioned.versions).toHaveLength(1);
    const version=versioned.versions[0];
    expect(version.content.blocks.find((block:{id:string})=>block.id===f!.textId).text).toBe(generatedText);
    await editor.getByLabel('查看版本',{exact:true}).selectOption(version.id);
    await editor.getByRole('button',{name:'正式提交详情页',exact:true}).click();
    await editor.getByRole('alertdialog').getByRole('button',{name:'确认正式提交',exact:true}).click();
    await expect(editor.getByRole('alertdialog')).toHaveCount(0);
    await expect.poll(async()=>{
      const project=await f!.json(f!.creator.context,`${f!.cp}/production/projects/${f!.coop.project_id}`);
      return project.tasks.find((item:{id:string})=>item.id===f!.task.id).status;
    }).toBe('submitted');
    const submitted=await f.json(f.creator.context,`${f.cp}/production/projects/${f.coop.project_id}`);
    const submittedTask=submitted.tasks.find((item:{id:string})=>item.id===f!.task.id);
    expect(submittedTask.submissions).toHaveLength(1);
    expect(submitted.deliverables[0].accepted_quantity).toBe(0);
    expect(submittedTask.submissions[0].artifact.content.blocks.find((block:{id:string})=>block.id===f!.textId).text).toBe(generatedText);

    await editor.reload();
    await expect(editor.getByRole('heading',{name:'详情页编辑',exact:true})).toBeVisible();
    await expect(editor.getByRole('region',{name:'局部内容修改',exact:true})).toHaveCount(0);

    const memberPage=await f.member.context.newPage();
    await memberPage.goto(f.pagePath);
    await expect(memberPage.getByRole('heading',{name:'详情页编辑',exact:true})).toBeVisible();
    await expect(memberPage.getByRole('region',{name:'局部内容修改',exact:true})).toHaveCount(0);
    await expect(memberPage.getByRole('button',{name:'生成修改建议',exact:true})).toHaveCount(0);

    const viewerPage=await f.viewer.context.newPage();
    await viewerPage.goto(f.pagePath);
    await expect(viewerPage.getByRole('heading',{name:'详情页编辑',exact:true})).toBeVisible();
    await expect(viewerPage.getByRole('region',{name:'局部内容修改',exact:true})).toHaveCount(0);
    await expect(viewerPage.getByRole('button',{name:'生成修改建议',exact:true})).toHaveCount(0);

    const brandPage=await f.brand.context.newPage();
    await brandPage.goto(`/app/${f.bw.id}/projects/${f.coop.project_id}/pages/${f.task.id}`);
    await expect(brandPage.getByText('详情页制作仅在创作者工作区内提供。',{exact:true})).toBeVisible();
    await expect(brandPage.getByRole('region',{name:'局部内容修改',exact:true})).toHaveCount(0);
    const brandGenerate=await f.brand.context.request.post(`${f.apiBase}/api/v1${f.ep}/blocks/${f.textId}/generate`,{headers,data:{request_id:crypto.randomUUID(),version:1,task_version:1,project_version:1,source_version:1,instruction:'越权',block:before.draft.blocks[1]}});
    expect(brandGenerate.status()).toBe(404);
  }finally{
    await Promise.allSettled([f?.close()??Promise.resolve(),service.close()]);
  }
});

test('real API and page: model failure is structured, keeps the manual draft and still allows confirmed save',async({browser})=>{
  test.setTimeout(120000);
  const service=await startGenerationService('fail');
  let f:Awaited<ReturnType<typeof prepare>>|undefined;
  try{
    f=await prepare(browser,service.url);
    const before=await f.json(f.creator.context,f.ep);
    const editor=await f.creator.context.newPage();
    await editor.goto(f.pagePath);
    await expect(editor.getByRole('region',{name:'局部内容修改',exact:true})).toBeVisible();
    await editor.getByLabel('生成目标区块',{exact:true}).selectOption(f.textId);
    await editor.getByLabel('局部修改要求',{exact:true}).fill('请改写正文');
    await editor.getByRole('button',{name:'生成修改建议',exact:true}).click();
    await expect(editor.getByRole('region',{name:'局部内容修改',exact:true}).getByRole('alert')).toContainText('本机生成服务暂不可用');
    await expect(editor.getByRole('dialog',{name:'采用区块修改建议',exact:true})).toHaveCount(0);
    await expect(editor.getByLabel('区块 2 正文',{exact:true})).toHaveValue(originalText);
    expect(await f.json(f.creator.context,f.ep)).toEqual(before);
    expect(service.calls).toHaveLength(1);

    await editor.getByLabel('区块 2 正文',{exact:true}).fill('失败后人工继续编辑的正文');
    await editor.getByRole('button',{name:'保存草稿',exact:true}).click();
    await editor.getByRole('alertdialog').getByRole('button',{name:'确认保存',exact:true}).click();
    await expect(editor.getByRole('alertdialog')).toHaveCount(0);
    const saved=await f.json(f.creator.context,f.ep);
    expect(saved.draft.blocks.find((block:{id:string})=>block.id===f!.textId).text).toBe('失败后人工继续编辑的正文');
  }finally{
    await Promise.allSettled([f?.close()??Promise.resolve(),service.close()]);
  }
});

test('real API and page: generation timeout is reported as timeout without changing the draft',async({browser})=>{
  test.setTimeout(120000);
  const service=await startGenerationService('slow');
  let f:Awaited<ReturnType<typeof prepare>>|undefined;
  try{
    f=await prepare(browser,service.url,{generationTimeoutSeconds:0.2});
    const before=await f.json(f.creator.context,f.ep);
    const editor=await f.creator.context.newPage();
    await editor.goto(f.pagePath);
    const region=editor.getByRole('region',{name:'局部内容修改',exact:true});
    await expect(region).toBeVisible();
    await editor.getByLabel('生成目标区块',{exact:true}).selectOption(f.textId);
    await editor.getByLabel('局部修改要求',{exact:true}).fill('请改写正文');
    await editor.getByRole('button',{name:'生成修改建议',exact:true}).click();
    await expect(region.getByRole('alert')).toContainText('生成超时');
    await expect(editor.getByRole('dialog',{name:'采用区块修改建议',exact:true})).toHaveCount(0);
    await expect(editor.getByLabel('区块 2 正文',{exact:true})).toHaveValue(originalText);
    expect(await f.json(f.creator.context,f.ep)).toEqual(before);
    expect(service.calls).toHaveLength(1);
  }finally{
    await Promise.allSettled([f?.close()??Promise.resolve(),service.close()]);
  }
});

test('real API and page: version drift during generation returns a conflict without mutating the draft',async({browser})=>{
  test.setTimeout(120000);
  const service=await startGenerationService('ok');
  let f:Awaited<ReturnType<typeof prepare>>|undefined;
  try{
    f=await prepare(browser,service.url);
    const before=await f.json(f.creator.context,f.ep);
    const editor=await f.creator.context.newPage();
    await editor.goto(f.pagePath);
    const region=editor.getByRole('region',{name:'局部内容修改',exact:true});
    await expect(region).toBeVisible();
    const changed=structuredClone(before.draft);
    changed.title='并发保存的新标题';
    await f.json(f.creator.context,f.ep+'/draft','POST',{version:before.version,task_version:before.task_version,project_version:before.project_version,source_version:before.source_version,content:changed});
    const afterConcurrent=await f.json(f.creator.context,f.ep);
    await editor.getByLabel('生成目标区块',{exact:true}).selectOption(f.textId);
    await editor.getByLabel('局部修改要求',{exact:true}).fill('请改写正文');
    await editor.getByRole('button',{name:'生成修改建议',exact:true}).click();
    await expect(region.getByRole('alert')).toContainText('版本已变化');
    await expect(editor.getByRole('dialog',{name:'采用区块修改建议',exact:true})).toHaveCount(0);
    await expect(editor.getByLabel('区块 2 正文',{exact:true})).toHaveValue(originalText);
    expect(await f.json(f.creator.context,f.ep)).toEqual(afterConcurrent);
    expect(service.calls).toHaveLength(0);
  }finally{
    await Promise.allSettled([f?.close()??Promise.resolve(),service.close()]);
  }
});
