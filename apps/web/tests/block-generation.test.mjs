import test from 'node:test';
import assert from 'node:assert/strict';
import {generateBlock,adoptGeneratedBlock} from '../src/components/detail-page/block-generation.ts';

const id='00000000-0000-4000-8000-000000000001';
const context=()=>({scope:'/workspaces/w/production/projects/p/tasks/t/page:user:owner',canEdit:true,version:1,task_version:2,project_version:3,source_version:4,content:{title:'Product',blocks:[{id,type:'text',text:'original'},{id:'00000000-0000-4000-8000-000000000002',type:'text',text:'untouched'}]}});
const provider=async request=>({request_id:request.request_id,block:{...request.block,text:'proposed'}});

test('provider output is staged; explicit adoption replaces one block without mutating draft/history',async()=>{
 const c=context(),p=await generateBlock(provider,()=>c,id,'Revise',new AbortController().signal);
 assert.equal(c.content.blocks[0].text,'original');
 const next=adoptGeneratedBlock(p,c);assert.equal(next.blocks[0].text,'proposed');
 assert.deepEqual(next.blocks[1],c.content.blocks[1]);assert.equal(c.content.blocks[0].text,'original');
});
test('provider exceptions and aborted providers leave manual draft intact',async()=>{
 const c=context();await assert.rejects(generateBlock(async()=>{throw Error('offline');},()=>c,id,'Revise',new AbortController().signal),/offline/);
 const controller=new AbortController();const pending=generateBlock(()=>new Promise(()=>{}),()=>c,id,'Revise',controller.signal);controller.abort();
 await assert.rejects(pending);assert.deepEqual(c,context());
});
test('stale identity, authority, any revision, local edits or removed target reject adoption',async()=>{
 const c=context(),p=await generateBlock(provider,()=>c,id,'Revise',new AbortController().signal);
 for(const key of ['version','task_version','project_version','source_version'])assert.throws(()=>adoptGeneratedBlock(p,{...c,[key]:c[key]+1}));
 assert.throws(()=>adoptGeneratedBlock(p,{...c,scope:'other'}));assert.throws(()=>adoptGeneratedBlock(p,{...c,canEdit:false}));
 const edited=structuredClone(c);edited.content.blocks[1].text='user edited';assert.throws(()=>adoptGeneratedBlock(p,edited));
});
test('provider cannot mutate captured request, replace other id/type or return malformed/oversized content',async()=>{
 for(const change of [r=>({...r.block,id:'00000000-0000-4000-8000-000000000099'}),r=>({id,type:'heading',text:'x',level:2}),r=>({...r.block,text:'x'.repeat(4001)}),r=>({...r.block,html:'<script>x</script>'})]){
  const c=context();await assert.rejects(generateBlock(async r=>({request_id:r.request_id,block:change(r)}),()=>c,id,'Revise',new AbortController().signal));assert.deepEqual(c,context());
 }
 const c=context();const p=await generateBlock(async r=>{r.block.text='mutated request';return {request_id:r.request_id,block:{...r.block,text:'safe'}};},()=>c,id,'Revise',new AbortController().signal);
 assert.equal(c.content.blocks[0].text,'original');assert.equal(adoptGeneratedBlock(p,c).blocks[0].text,'safe');
});
test('identity mismatch and stale response are rejected before offering result',async()=>{
 const c=context();await assert.rejects(generateBlock(async r=>({request_id:'wrong',block:r.block}),()=>c,id,'Revise',new AbortController().signal));
 await assert.rejects(generateBlock(async r=>{c.version++;return {request_id:r.request_id,block:r.block};},()=>c,id,'Revise',new AbortController().signal));
});
test('no new image reference may be introduced by generation',async()=>{
 const c=context();c.content.blocks[0]={id,type:'image',kind:'upload',media_id:id,alt:'original',caption:''};
 await assert.rejects(generateBlock(async r=>({request_id:r.request_id,block:{...r.block,media_id:'00000000-0000-4000-8000-000000000099'}}),()=>c,id,'Revise',new AbortController().signal));
});
test('NUL text is rejected before staging, and proposals are one-use with tamper-resistant adoption',async()=>{
 const c=context();await assert.rejects(generateBlock(async r=>({request_id:r.request_id,block:{...r.block,text:'invalid\0text'}}),()=>c,id,'Revise',new AbortController().signal));
 const p=await generateBlock(provider,()=>c,id,'Revise',new AbortController().signal);p.replacement.text='tampered';
 assert.equal(adoptGeneratedBlock(p,c).blocks[0].text,'proposed');assert.throws(()=>adoptGeneratedBlock(p,c));
});
test('timeout signal propagates TimeoutError so the panel can show timeout rather than user cancellation',async()=>{
 const c=context();
 const pending=generateBlock(()=>new Promise(()=>{}),()=>c,id,'Revise',AbortSignal.timeout(5));
 await assert.rejects(pending,error=>error.name==='TimeoutError');
 assert.deepEqual(c,context());
});
