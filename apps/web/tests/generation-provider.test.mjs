import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {feedbackGraph} from './submission-feedback.test.mjs';

const file=fileURLToPath(new URL('../src/components/detail-page/generation-provider.ts',import.meta.url));
const load=()=>new Function(`return ${feedbackGraph(file)}`)().component;
const request=(overrides={})=>({request_id:'00000000-0000-4000-8000-000000000009',scope:'/workspaces/w/production/projects/p/tasks/t/page:user-1:owner',version:3,task_version:6,project_version:9,source_version:2,instruction:'请更简洁',block:{id:'00000000-0000-4000-8000-000000000001',type:'text',text:'旧正文'},...overrides});

test('provider posts only the contract fields to the block endpoint and returns the server proposal',async()=>{
  const {createBlockGenerationProvider}=load(),previous=globalThis.fetch,calls=[];
  globalThis.window=new EventTarget();
  const response={request_id:request().request_id,block:{...request().block,text:'新正文'}};
  globalThis.fetch=async(url,options)=>{calls.push([url,options]);return new Response(JSON.stringify(response),{status:200,headers:{'Content-Type':'application/json'}});};
  try{
    const provider=createBlockGenerationProvider('/workspaces/w/production/projects/p/tasks/t/page');
    const result=await provider(request(),new AbortController().signal);
    assert.deepEqual(result,response);
    assert.equal(calls.length,1);
    const [url,options]=calls[0];
    assert.equal(url,'/api/v1/workspaces/w/production/projects/p/tasks/t/page/blocks/00000000-0000-4000-8000-000000000001/generate');
    assert.equal(options.method,'POST');
    assert.equal(options.credentials,'same-origin');
    assert.equal(options.cache,'no-store');
    assert.equal(options.headers['Content-Type'],'application/json');
    assert.deepEqual(JSON.parse(options.body),{request_id:request().request_id,version:3,task_version:6,project_version:9,source_version:2,instruction:'请更简洁',block:request().block});
    assert.equal('scope' in JSON.parse(options.body),false);
  }finally{globalThis.fetch=previous;}
});

test('provider maps structured generation and fence errors to actionable messages without leaking payloads',async()=>{
  const {createBlockGenerationProvider}=load(),previous=globalThis.fetch,previousWindow=globalThis.window;
  globalThis.window=new EventTarget();
  try{
    const cases=[
      [503,'page_generation_unavailable','尚未配置'],[503,'page_generation_timeout','超时'],
      [503,'page_generation_model_unavailable','暂不可用'],[503,'page_generation_invalid_response','返回异常'],
      [503,'page_generation_invalid_output','不符合区块校验'],[429,'page_generation_limit','次数上限'],
      [409,'page_generation_in_progress','尚未结束'],[409,'page_generation_request_conflict','请求编号'],
      [409,'page_generation_block_mismatch','路径不一致'],[409,'page_version_conflict','版本已变化'],
      [409,'page_source_conflict','授权已变化'],[409,'page_reference_invalid','图片不在当前授权范围'],
      [409,'project_locked','只读'],[409,'task_locked','不可编辑'],[409,'cooperation_terminated','合作已终止'],
    ];
    for(const [status,code,expected] of cases){
      globalThis.fetch=async()=>new Response(JSON.stringify({error:{code,message:'PRIVATE SERVER DETAIL'}}),{status});
      await assert.rejects(createBlockGenerationProvider('/page')(request(),new AbortController().signal),error=>{
        assert.match(error.message,new RegExp(expected));assert.equal(error.message.includes('PRIVATE SERVER DETAIL'),false);return true;
      });
    }
    globalThis.fetch=async()=>new Response(JSON.stringify({error:{code:'forbidden',message:'x'}}),{status:403});
    await assert.rejects(createBlockGenerationProvider('/page')(request(),new AbortController().signal),/没有执行此操作的权限/);
    globalThis.fetch=async()=>{throw new TypeError('network down');};
    await assert.rejects(createBlockGenerationProvider('/page')(request(),new AbortController().signal),/无法连接服务/);
  }finally{globalThis.fetch=previous;globalThis.window=previousWindow;}
});

test('provider preserves abort so cancellation never becomes a success or a mapped failure',async()=>{
  const {createBlockGenerationProvider}=load(),previous=globalThis.fetch,previousWindow=globalThis.window;
  globalThis.window=new EventTarget();
  globalThis.fetch=(_url,{signal})=>new Promise((_resolve,reject)=>{if(signal.aborted)reject(new DOMException('aborted','AbortError'));else signal.addEventListener('abort',()=>reject(new DOMException('aborted','AbortError')),{once:true});});
  try{
    const controller=new AbortController(),pending=createBlockGenerationProvider('/page')(request(),controller.signal);
    controller.abort();
    await assert.rejects(pending,error=>error.name==='AbortError');
  }finally{globalThis.fetch=previous;globalThis.window=previousWindow;}
});

test('provider preserves timeout reason instead of reporting cancellation',async()=>{
  const {createBlockGenerationProvider}=load(),previous=globalThis.fetch,previousWindow=globalThis.window;
  globalThis.window=new EventTarget();
  globalThis.fetch=(_url,{signal})=>new Promise((_resolve,reject)=>{if(signal.aborted)reject(signal.reason);else signal.addEventListener('abort',()=>reject(signal.reason),{once:true});});
  try{
    const signal=AbortSignal.timeout(5);
    const pending=createBlockGenerationProvider('/page')(request(),signal);
    await assert.rejects(pending,error=>error.name==='TimeoutError');
    const expired=AbortSignal.timeout(1);await new Promise(resolve=>setTimeout(resolve,10));
    await assert.rejects(createBlockGenerationProvider('/page')(request(),expired),error=>error.name==='TimeoutError');
  }finally{globalThis.fetch=previous;globalThis.window=previousWindow;}
});
