// Real React components, synthetic HTTP fixtures only. Not database integration.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const root=fileURLToPath(new URL('../',import.meta.url));
const entry=path.join(root,'src/components/project-execution/milestones.tsx');
const editorPath=path.join(root,'src/components/project-execution/milestone-editor.tsx');
const require=createRequire(import.meta.url);

function componentGraph(){
  const modules=[],ids=new Map();
  function visit(filename){
    if(ids.has(filename))return ids.get(filename);
    const id=modules.length;ids.set(filename,id);modules.push(null);
    let source=filename.endsWith('.css')?'':readFileSync(filename,'utf8');
    if(/\.tsx?$/.test(filename))source=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
    source=source.replace(/require\(["']([^"']+)["']\)/g,(_,specifier)=>{
      const base=path.resolve(path.dirname(filename),specifier);
      const target=specifier.startsWith('.')?['','.ts','.tsx','.js','/index.js'].map(ext=>base+ext).find(existsSync):createRequire(filename).resolve(specifier);
      if(!target)throw Error(`Cannot resolve ${specifier} from ${filename}`);
      return `require(${visit(target)})`;
    });
    modules[id]=source;return id;
  }
  const component=visit(entry),editor=visit(editorPath),react=visit(require.resolve('react')),dom=visit(require.resolve('react-dom/client'));
  return `(function(){const process={env:{NODE_ENV:'production'}};const modules=[${modules.map(source=>`function(require,module,exports){${source}\n}`).join(',')}];const cache={};function require(id){if(cache[id])return cache[id].exports;const module=cache[id]={exports:{}};modules[id](require,module,module.exports);return module.exports;}return {component:require(${component}),editor:require(${editor}),React:require(${react}),DOM:require(${dom})};})()`;
}
function loadComponents(){return existsSync(entry)&&existsSync(editorPath)?new Function(`return ${componentGraph()}`)():{component:{},editor:{}};}

export async function startMilestonesHarness(){
  const {createServer}=await import('node:http');
  const bundle=componentGraph();
  const css=['src/app/globals.css','src/components/catalog/catalog.css','src/components/brand/brand.css','src/components/project-execution/milestones.css'].map(name=>readFileSync(path.join(root,name),'utf8')).join('\n');
  const server=createServer((req,res)=>{
    if(req.url==='/bundle.js'){
      res.setHeader('Content-Type','text/javascript');
      res.end(`const h=${bundle};const p=new URLSearchParams(location.search);const root=h.DOM.createRoot(document.getElementById('root'));let projectVersion=7,manager=!['member','viewer'].includes(p.get('role')),locked=p.has('locked'),base='/workspaces/fixture/'+(p.get('side')==='brand'?'brand':'production')+'/projects/project-1';const tasks=[{id:'task-1',title:'拍摄清单',assignee_name:'小林',assignee_id:'user-1',due_date:'2028-01-10',status:'accepted',version:3,deliverable_id:'delivery-1'}];const deliverables=[{id:'delivery-1',title:'商品主图',unit:'张',required_quantity:4,accepted_quantity:2,remaining_quantity:2},{id:'delivery-2',title:'详情页',unit:'套',required_quantity:1,accepted_quantity:1,remaining_quantity:0}];const render=()=>root.render(h.React.createElement(h.component.MilestonePanel,{base,projectVersion,dueDate:'2028-01-31',locked,manager,tasks,deliverables,onChanged:()=>{window.dispatchEvent(new Event('milestone-fixture-changed'));projectVersion++;render();}}));window.addEventListener('milestone-fixture-refresh',()=>{projectVersion++;render();});window.addEventListener('milestone-fixture-readonly',()=>{manager=false;render();});window.addEventListener('milestone-fixture-switch',()=>{base='/workspaces/other/production/projects/project-2';render();});window.addEventListener('milestone-fixture-unmount',()=>root.render(null));render();`);return;
    }
    res.setHeader('Content-Type','text/html; charset=utf-8');
    res.end(`<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Milestone React contract fixture</title><style>${css}</style><body><main id="root" style="max-width:1280px;margin:auto;padding:24px;min-width:0"></main><script src="/bundle.js"></script></body></html>`);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {origin:`http://127.0.0.1:${server.address().port}`,close:()=>new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()))};
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const draft={title:' 阶段一 ',description:'核对清单',kind:'checkpoint',due_date:'2028-01-10',task_ids:['t1'],deliverable_ids:[]};
  const tasks=[{id:'t1'}],deliveries=[{id:'d1'}];
  test('draft serialization keeps exact references, validates date, caps and immutable kind',()=>{
    const {editor}=loadComponents();assert.equal(typeof editor.serializeMilestone,'function','milestone draft serialization is not implemented');
    assert.deepEqual(editor.serializeMilestone(draft,'2028-01-31',tasks,deliveries),{...draft,title:'阶段一'});
    for(const change of [{title:' '},{due_date:'2028-02-01'},{due_date:'2028-02-30'},{due_date:''},{task_ids:['foreign']},{task_ids:['t1','t1']},{deliverable_ids:['foreign']},{kind:'acceptance'}])assert.throws(()=>editor.serializeMilestone({...draft,...change},'2028-01-31',tasks,deliveries));
    assert.throws(()=>editor.serializeMilestone({...draft,kind:'acceptance',deliverable_ids:['d1']},'2028-01-31',tasks,deliveries,'checkpoint'));
    assert.deepEqual(editor.serializeMilestone({...draft,kind:'acceptance',deliverable_ids:['d1']},'2028-01-31',tasks,deliveries).deliverable_ids,['d1']);
    const many=Array.from({length:201},(_,i)=>({id:`t${i}`}));assert.throws(()=>editor.serializeMilestone({...draft,task_ids:many.map(t=>t.id)},'2028-01-31',many,deliveries));
    const ds=Array.from({length:51},(_,i)=>({id:`d${i}`}));assert.throws(()=>editor.serializeMilestone({...draft,deliverable_ids:ds.map(d=>d.id)},'2028-01-31',tasks,ds));
  });
  test('acceptance cannot be manufactured from tasks or a manual toggle; server blockers remain authoritative',()=>{
    const {component}=loadComponents();assert.equal(typeof component.milestoneCanComplete,'function','milestone completion gating is not implemented');
    const item={status:'active',kind:'acceptance',can_complete:true,blockers:[],deliverable_ids:['d1']};
    const full=[{id:'d1',required_quantity:4,accepted_quantity:4}];
    assert.equal(component.milestoneCanComplete(item,full),true);
    assert.equal(component.milestoneCanComplete(item,[{id:'d1',required_quantity:4,accepted_quantity:3}]),false);
    assert.equal(component.milestoneCanComplete({...item,can_complete:false},full),false);
    assert.equal(component.milestoneCanComplete({...item,blockers:['milestone_source_unverified']},full),false);
    assert.equal(component.milestoneCanComplete({...item,deliverable_ids:[]},full),false);
    assert.equal(component.milestoneCanComplete(item,[]),false);
    assert.equal(component.milestoneCanComplete({...item,status:'completed'},full),false);
    assert.equal(component.milestoneCanComplete({...item,kind:'checkpoint',deliverable_ids:[]},[]),true);
  });
}
