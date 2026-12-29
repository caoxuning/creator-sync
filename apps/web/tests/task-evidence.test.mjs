import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:http';
import {feedbackGraph} from './submission-feedback.test.mjs';

const component=fileURLToPath(new URL('../src/components/task-evidence/panel.tsx',import.meta.url));
const reader=fileURLToPath(new URL('../src/components/task-evidence/reader.ts',import.meta.url));
const load=()=>new Function(`return ${feedbackGraph(reader)}`)().component;
export const evidenceFixture=()=>({project_id:'project-1',task_id:'task-1',source_version:3,source_fingerprint:'fixture-fingerprint',mode:'lexical_baseline',requested_mode:'lexical_baseline',fallback_reason:null,items:[{id:'requirement',kind:'text',title:'任务要求',text:'仅使用已确认的产品说明。',source_version:3,media_id:null,media_kind:null},{id:'shared:1',kind:'image',title:'参考产品图.png',text:'参考产品图.png · image/png',source_version:3,media_id:'1',media_kind:'shared'}].map(item=>({...item,score:1,lexical_score:1,vector_score:null,estimated_tokens:1,selection_reason:'baseline',merged_ids:[],duplicate_count:0})),total:2,duplicates_merged:0,token_budget:64000,used_tokens:2});

export async function startEvidenceHarness(){
  const bundle=feedbackGraph(component);
  const root=new URL('../',import.meta.url);
  const css=['src/app/globals.css','src/components/task-evidence/evidence.css'].map(f=>readFileSync(new URL(f,root),'utf8')).join('\n');
  const server=createServer((req,res)=>{
    if(req.url==='/bundle.js'){
      res.setHeader('Content-Type','text/javascript');res.end(`const h=${bundle},root=h.DOM.createRoot(document.getElementById('root'));let endpoint='/projects/project-1/tasks/task-1/page',sourceVersion=3,closed=false;const render=()=>root.render(h.React.createElement(h.component.TaskEvidencePanel,{endpoint,sourceVersion,closed}));window.fixtureVersion=()=>{sourceVersion++;render();};window.fixtureIdentity=()=>{endpoint='/projects/project-2/tasks/task-2/page';render();};window.fixtureClosed=()=>{closed=true;render();};window.fixtureUnmount=()=>root.render(null);render();`);return;
    }
    res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Task evidence synthetic UI</title><style>${css}</style><body><main style="max-width:1100px;margin:auto;padding:24px;min-width:0"><div id="root"></div></main><script src="/bundle.js"></script></body></html>`);
  });await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {origin:`http://127.0.0.1:${server.address().port}`,close:()=>new Promise(resolve=>server.close(resolve))};
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  test('readonly reader exists before testing its behaviors',()=>assert.ok(existsSync(reader),'task evidence reader has not been implemented'));
  test('parse accepts only the hybrid/lexical contract, verifies summaries and strips unknown private fields',()=>{
    const {parseEvidence}=load(),value=evidenceFixture();value.private_note='secret';
    const parsed=parseEvidence(value,3);assert.equal(parsed.items.length,2);assert.equal(parsed.private_note,undefined);
    const hybrid={...evidenceFixture(),mode:'hybrid',requested_mode:'hybrid',items:evidenceFixture().items.map((item,index)=>({...item,score:0.8,lexical_score:0.6,vector_score:index?0.9:0.85,selection_reason:'requirement_coverage',merged_ids:index?['other-id']:[],duplicate_count:index?1:0}))};
    hybrid.duplicates_merged=1;
    const parsedHybrid=parseEvidence(hybrid,3);assert.equal(parsedHybrid.mode,'hybrid');assert.equal(parsedHybrid.items[1].duplicate_count,1);
    const fallback={...evidenceFixture(),requested_mode:'hybrid',fallback_reason:'source_updated'};
    assert.equal(parseEvidence(fallback,3).fallback_reason,'source_updated');
    // Empty hybrid queries return the lexical listing baseline without a fallback reason.
    assert.equal(parseEvidence({...value,requested_mode:'hybrid'},3).mode,'lexical_baseline');
    for(const invalid of [null,{...value,mode:'multimodal'},{...value,mode:['lexical_baseline']},{...value,requested_mode:['lexical_baseline']},{...value,fallback_reason:'embedding_unavailable'},{...value,mode:'hybrid',requested_mode:'hybrid',fallback_reason:'embedding_unavailable'},{...value,used_tokens:99},{...value,token_budget:499},{...value,total:-1},{...value,total:129},{...value,duplicates_merged:129},{...value,total:128,duplicates_merged:1},{...value,mode:'hybrid',requested_mode:'lexical_baseline'},{...hybrid,items:[{...hybrid.items[0],vector_score:null},hybrid.items[1]]},{...value,items:[{...value.items[0],kind:'video'}]},{...value,items:[{...value.items[0],kind:['text']},value.items[1]]},{...value,items:[value.items[0],{...value.items[1],media_kind:['shared']}]},{...value,items:[{...value.items[0],vector_score:0.5},value.items[1]]},{...value,items:[{...value.items[0],score:Infinity}]},{...value,items:[{...value.items[0],merged_ids:['x'],duplicate_count:2}]},{...value,items:[{...value.items[0],selection_reason:'unknown'}]},{...value,items:[{...value.items[0],vector_score:NaN}]}])assert.throws(()=>parseEvidence(invalid,3));
  });
  test('sourceMismatch rejects both response and individual stale source versions',()=>{
    const {parseEvidence}=load();assert.throws(()=>parseEvidence(evidenceFixture(),4),/刷新/);
    const value=evidenceFixture();value.items[1].source_version=2;assert.throws(()=>parseEvidence(value,3),/刷新/);
  });
  test('queryescape encodes reserved characters, sets limit 12 and bounds q to 200',()=>{
    const {evidencePath}=load();assert.equal(evidencePath('/page','茶 &?/#=+'),'/page/evidence?q=%E8%8C%B6+%26%3F%2F%23%3D%2B&limit=12');
    const query=new URL(evidencePath('/page','字'.repeat(201)),'http://local').searchParams;assert.equal(query.get('q').length,200);assert.equal(query.get('limit'),'12');
  });
  test('stale responses cannot restore results after newer search, clear or dispose; zeroWrites',async()=>{
    const {createEvidenceReader}=load(),pending=[],states=[],calls=[];const previous=globalThis.fetch;
    globalThis.fetch=(url,options)=>{calls.push([url,options]);return new Promise(resolve=>pending.push(value=>resolve(new Response(JSON.stringify(value)))));};
    try{
      const r=createEvidenceReader('/page',3,s=>states.push(s));const first=r.search('first'),second=r.search('second');
      pending[1]({...evidenceFixture(),total:0,items:[],used_tokens:0});await second;pending[0](evidenceFixture());await first;assert.equal(states.at(-1).data.total,0);
      const third=r.search('third');r.clear();assert.equal(calls.at(-1)[1].signal.aborted,true);pending[2](evidenceFixture());await third;assert.equal(states.at(-1).data,null);
      const fourth=r.search('fourth');r.dispose();const count=states.length;pending[3](evidenceFixture());await fourth;assert.equal(states.length,count);
      assert.ok(calls.every(([,o])=>o.method==='GET'&&o.body===undefined));
    }finally{globalThis.fetch=previous;}
  });
  test('late denied responses cannot expire the active session after clear or dispose',async()=>{
    const {createEvidenceReader}=load(),previous=globalThis.fetch,previousWindow=globalThis.window;
    globalThis.window=new EventTarget();let expired=0;globalThis.window.addEventListener('bcp:unauthenticated',()=>expired++);
    try{for(const action of ['clear','dispose']){
      let release;globalThis.fetch=()=>new Promise(resolve=>release=()=>resolve(new Response('{"error":{"code":"expired"}}',{status:401})));
      const states=[],r=createEvidenceReader('/page',3,s=>states.push(s)),pending=r.search('');r[action]();const count=states.length;release();await pending;
      assert.equal(expired,0);assert.equal(states.length,count);
    }}finally{globalThis.fetch=previous;globalThis.window=previousWindow;}
  });
  test('terminated cooperation evidence closure explains closure and clears prior data',async()=>{
    const {createEvidenceReader}=load(),previous=globalThis.fetch;let state;const r=createEvidenceReader('/page',3,s=>state=s);
    try{globalThis.fetch=async()=>new Response(JSON.stringify(evidenceFixture()));await r.search('');assert.equal(state.data.total,2);
      globalThis.fetch=async()=>new Response(JSON.stringify({error:{code:'cooperation_terminated'}}),{status:403});await r.search('');assert.equal(state.data,null);assert.equal(state.error,'合作已终止，相关检索与生成已关闭。');r.dispose();
    }finally{globalThis.fetch=previous;}
  });
  test('current denied 401/403/404 and sourceMismatch clear previously displayed sources',async()=>{
    const {createEvidenceReader}=load(),previous=globalThis.fetch;const previousWindow=globalThis.window;
    globalThis.window=new EventTarget();
    try{for(const status of [401,403,404,200]){
      let state;const r=createEvidenceReader('/page',3,s=>state=s);
      globalThis.fetch=async()=>new Response(JSON.stringify(evidenceFixture()));await r.search('');assert.equal(state.data.total,2);
      globalThis.fetch=async()=>new Response(JSON.stringify(status===200?{...evidenceFixture(),source_version:4}:{error:{code:'denied'}}),{status});await r.search('');assert.equal(state.data,null);assert.ok(state.error);assert.equal(state.loading,false);r.dispose();
    }}finally{globalThis.fetch=previous;globalThis.window=previousWindow;}
  });
}
