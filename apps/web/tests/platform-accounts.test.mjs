import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import path from 'node:path';
import ts from 'typescript';
const url=new URL('../src/components/platform-accounts/domain.ts',import.meta.url);
const d=existsSync(url)?await import(url):{};
export const uid='11111111-1111-4111-8111-111111111111', actor='22222222-2222-4222-8222-222222222222';
export const user={id:uid,name:'测试账户',email:'account@example.test',created_at:'2026-11-04T00:00:00Z',suspended:false,status_version:0,is_platform_admin:false};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status});
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const action={id:actor,actor_id:actor,target_user_id:uid,request_id:actor,previous_suspended:false,suspended:true,reason:'核查原因',created_at:user.created_at};
if(process.argv[1]===fileURLToPath(import.meta.url)){
 test('strict DTO rejects null, arrays, extra private data and coercion',()=>{
  assert.equal(typeof d.parseUser,'function');assert.deepEqual(d.parseUser(user),user);
  for(const value of [null,[],{...user,suspended:0},{...user,status_version:true},{...user,id:'x'},{...user,created_at:'yesterday'},{...user,password_hash:'secret'}])assert.throws(()=>d.parseUser(value));
  assert.throws(()=>d.parseUserPage({items:[user],total:0}));assert.throws(()=>d.parseCapabilities(null));assert.throws(()=>d.parseCapabilities({platform_admin:'true'}));
  assert.deepEqual(d.parseAction(action),action);assert.throws(()=>d.parseAction({...action,request_payload:{}}));
 });
 test('capability gate precedes all users reads and false grant sends none',async()=>{
  assert.equal(typeof d.PlatformAccountsStore,'function');const calls=[];const gate=defer();
  const store=new d.PlatformAccountsStore(async p=>{calls.push(p);return p.includes('capabilities')?gate.promise:json({items:[user],total:1});});
  const pending=store.start(actor);assert.deepEqual(calls,['/api/v1/auth/capabilities']);gate.resolve(json({platform_admin:false}));await pending;assert.equal(calls.length,1);assert.equal(store.state.phase,'denied');
 });
 test('old identity errors never deny replacement identity',async()=>{
  for(const status of [200,401,403,404]){const gate=defer();let first=true;const s=new d.PlatformAccountsStore(async p=>p.includes('capabilities')?(first?(first=false,gate.promise):json({platform_admin:true})):json({items:[user],total:1}));const old=s.start(actor);await s.start(uid);gate.resolve(json(status===200?{platform_admin:false}:{},status));await old;assert.equal(s.state.phase,'ready');assert.equal(s.state.list.items[0].id,uid);}
 });
 test('unknown write holds exact JSON and request ID; historical operation never overrides current state',async()=>{
  let posts=[];const s=new d.PlatformAccountsStore(async(p,o)=>{if(o?.method==='POST'){posts.push(o.body);if(posts.length===1)throw Error('lost');return json({user:{...user,status_version:2},operation:{...action,request_id:JSON.parse(o.body).request_id}});}if(p.includes('capabilities'))return json({platform_admin:true});if(p.includes('/actions'))return json({items:[],total:0});if(p.endsWith(uid))return json(user);return json({items:[user],total:1});});
  await s.start(actor);await s.select(uid);s.setReason('核查原因');s.prepare();assert.equal(posts.length,0);s.cancel();assert.equal(posts.length,0);s.prepare();await s.submit();assert.equal(s.state.command.phase,'unknown');const held=s.state.command.body;await s.history(24);assert.equal(s.state.command.body,held);await s.select(actor);assert.equal(s.state.selected.id,uid);await s.submit();assert.equal(posts[0],posts[1]);assert.equal(s.state.selected.suspended,false);assert.equal(s.state.receipt.suspended,true);
 });
 test('409 disables editing until fresh target snapshot is reconciled',async()=>{
  let conflict=false;const fresh=defer();const s=new d.PlatformAccountsStore(async(p,o)=>{if(o?.method==='POST'){conflict=true;return json({error:{code:'platform_account_version_conflict'}},409);}if(p.includes('capabilities'))return json({platform_admin:true});if(p.includes('/actions'))return json({items:[],total:0});if(p.endsWith(uid))return conflict?fresh.promise:json(user);return json({items:[user],total:1});});
  await s.start(actor);await s.select(uid);s.setReason('核查原因');s.prepare();const pending=s.submit();await new Promise(r=>setTimeout(r,0));assert.equal(s.state.reconciling,true);assert.equal(s.prepare(),false);fresh.resolve(json({...user,status_version:2,suspended:true}));await pending;assert.equal(s.state.selected.status_version,2);assert.equal(s.state.command,null);
 });
 test('current denial clears every private field and releases busy',async()=>{
  for(const status of [401,403,404]){let fail=false;const s=new d.PlatformAccountsStore(async p=>fail?json({},status):p.includes('capabilities')?json({platform_admin:true}):p.includes('/actions')?json({items:[action],total:1}):p.endsWith(uid)?json(user):json({items:[user],total:1}));await s.start(actor);await s.select(uid);s.setReason('private');fail=true;await s.history(24);assert.equal(s.state.phase,'denied');for(const key of ['list','selected','history','command','receipt'])assert.equal(s.state[key],null);assert.equal(s.state.reason,'');assert.equal(s.state.busy,false);}
 });
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
 test('query/page and history generations ignore late success and denial',async()=>{
  for(const status of [200,401,403,404]){let gate=null;const s=new d.PlatformAccountsStore(async p=>{if(p.includes('capabilities'))return json({platform_admin:true});if(gate){const g=gate;gate=null;return g.promise;}if(p.includes('/actions'))return json({items:[],total:0});if(p.endsWith(uid))return json(user);return json({items:[user],total:1});});await s.start(actor);gate=defer();const delayed=gate;const old=s.list('old','',24);await s.list('new','false',0);delayed.resolve(json(status===200?{items:[],total:0}:{},status));await old;assert.equal(s.state.phase,'ready');assert.equal(s.state.q,'new');assert.equal(s.state.list.items[0].id,uid);await s.select(uid);gate=defer();const histGate=gate;const oldHist=s.history(24);await s.history(0);histGate.resolve(json(status===200?{items:[action],total:25}:{},status));await oldHist;assert.equal(s.state.phase,'ready');assert.equal(s.state.historyOffset,0);assert.equal(s.state.history.total,0);}
 });
 test('duplicate click sends one pending write; denied writes clear unknown/busy',async()=>{
  for(const status of [401,403,404]){const gate=defer();let posts=0;const s=new d.PlatformAccountsStore(async(p,o)=>{if(o?.method==='POST'){posts++;return gate.promise;}if(p.includes('capabilities'))return json({platform_admin:true});if(p.includes('/actions'))return json({items:[],total:0});if(p.endsWith(uid))return json(user);return json({items:[user],total:1});});await s.start(actor);await s.select(uid);s.setReason('核查');s.prepare();const first=s.submit();await s.submit();assert.equal(posts,1);assert.equal(s.state.busy,true);gate.resolve(json({},status));await first;assert.equal(s.state.command,null);assert.equal(s.state.busy,false);assert.equal(s.state.selected,null);}
 });
 test('strict null contracts fail closed, including malformed successful write receipts',async()=>{
  assert.throws(()=>d.parseActionPage(null));assert.throws(()=>d.parseUserPage(null));assert.throws(()=>d.parseAction(null));
  const s=new d.PlatformAccountsStore(async p=>p.includes('capabilities')?json({platform_admin:true}):json(null));await s.start(actor);assert.equal(s.state.list,null);assert.ok(s.state.listError);
  const write=new d.PlatformAccountsStore(async(p,o)=>o?.method==='POST'?json(null):p.includes('capabilities')?json({platform_admin:true}):p.includes('/actions')?json({items:[],total:0}):p.endsWith(uid)?json(user):json({items:[user],total:1}));await write.start(actor);await write.select(uid);write.setReason('核查');write.prepare();await write.submit();assert.equal(write.state.command.phase,'unknown');assert.equal(write.state.selected.suspended,false);assert.equal(write.state.receipt,null);
 });
 test('close detail releases private selection only when clean and idle',async()=>{
  assert.equal(typeof d.PlatformAccountsStore.prototype.closeDetail,'function');const s=new d.PlatformAccountsStore(async p=>p.includes('capabilities')?json({platform_admin:true}):p.includes('/actions')?json({items:[action],total:1}):p.endsWith(uid)?json(user):json({items:[user],total:1}));await s.start(actor);await s.select(uid);s.setReason('dirty');assert.equal(s.closeDetail(),false);s.discard();assert.equal(s.closeDetail(),true);assert.equal(s.state.selected,null);assert.equal(s.state.history,null);
 });
 test('late selected-target responses cannot replace another detail or deny it',async()=>{
  for(const status of [200,401,403,404]){const gate=defer();let delayed=true;const other={...user,id:actor,name:'另一账户'};const s=new d.PlatformAccountsStore(async p=>p.includes('capabilities')?json({platform_admin:true}):p.includes('/actions')?json({items:[],total:0}):p.endsWith(uid)&&delayed?(delayed=false,gate.promise):p.endsWith(actor)?json(other):json({items:[user,other],total:2}));await s.start(actor);const pending=s.select(uid);await s.select(actor);gate.resolve(json(status===200?user:{},status));await pending;assert.equal(s.state.selected.id,actor);assert.equal(s.state.phase,'ready');}
 });
 test('strict TypeScript against exact staged spec DTOs (in-memory only; not generated-schema acceptance)',()=>{
  const root=fileURLToPath(new URL('../',import.meta.url)),configPath=path.join(root,'tsconfig.json');const config=ts.readConfigFile(configPath,ts.sys.readFile);const parsed=ts.parseJsonConfigFileContent(config.config,ts.sys,root);const options={...parsed.options,incremental:false};
  const generated=path.join(root,'src/lib/generated-api.d.ts');const host=ts.createCompilerHost(options),read=host.readFile.bind(host);
  const userShape='{id:string;name:string;email:string;created_at:string;suspended:boolean;status_version:number;is_platform_admin:boolean}';
  const actionShape='{id:string;actor_id:string;target_user_id:string;request_id:string;previous_suspended:boolean;suspended:boolean;reason:string;created_at:string}';
  const declarations=`PlatformCapabilities:{platform_admin:boolean};PlatformUserOut:${userShape};PlatformUserPage:{items:${userShape}[];total:number};PlatformAccountActionOut:${actionShape};PlatformAccountActionPage:{items:${actionShape}[];total:number};PlatformAccountStatusInput:{request_id:string;version:number;suspended:boolean;reason:string};PlatformAccountResult:{user:${userShape};operation:${actionShape}};`;
  host.readFile=file=>{const source=read(file);return path.resolve(file)===path.resolve(generated)&&!source.includes('PlatformCapabilities:')?source.replace('schemas: {',`schemas: {${declarations}`):source;};
  const roots=['domain.ts','page.tsx','types.ts','index.ts'].map(p=>path.join(root,'src/components/platform-accounts',p));const program=ts.createProgram(roots,options,host);const diagnostics=ts.getPreEmitDiagnostics(program);assert.equal(diagnostics.length,0,ts.formatDiagnosticsWithColorAndContext(diagnostics,{getCurrentDirectory:()=>root,getCanonicalFileName:f=>f,getNewLine:()=> '\n'}));
 });
}

// Actual React rendering + browser HTTP, not database or parent route acceptance.
export async function startPlatformAccountsHarness(){
 const root=fileURLToPath(new URL('../',import.meta.url)),require=createRequire(import.meta.url),modules=[],ids=new Map();
 function visit(filename){const resolveHelper=x=>createRequire(filename).resolve(x.startsWith('@swc/helpers/_/')?'@swc/helpers/cjs/'+x.slice('@swc/helpers/_/'.length)+'.cjs':x);if(ids.has(filename))return ids.get(filename);const id=modules.length;ids.set(filename,id);modules.push('');let source=filename.endsWith('.css')?'':readFileSync(filename,'utf8');if(/\.tsx?$/.test(filename))source=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;source=source.replace(/require\(["']([^"']+)["']\)/g,(_,s)=>{if((s==='./session'||s==='../session'))return '({useSession:()=>window.fixtureSession})';const base=s.startsWith('@/')?path.join(root,'src',s.slice(2)):path.resolve(path.dirname(filename),s);const target=s.startsWith('.')||s.startsWith('@/')?['','.ts','.tsx','.js','/index.js'].map(ext=>base+ext).find(p=>{try{return statSync(p).isFile()}catch{return false}}):resolveHelper(s);if(!target)throw Error(`Cannot resolve ${s}`);return `require(${visit(target)})`;});modules[id]=source;return id;}
 const entry=visit(path.join(root,'src/components/platform-accounts/page.tsx')),react=visit(require.resolve('react')),dom=visit(require.resolve('react-dom/client'));
 const bundle=`(()=>{const process={env:{NODE_ENV:'production'}},modules=[${modules.map(s=>`function(require,module,exports){${s}\n}`).join(',')}],cache={};function require(id){if(cache[id])return cache[id].exports;const m=cache[id]={exports:{}};modules[id](require,m,m.exports);return m.exports;}return {page:require(${entry}),React:require(${react}),DOM:require(${dom})};})()`;
 const css=['src/app/globals.css','src/components/platform-accounts/platform-accounts.css'].map(p=>readFileSync(path.join(root,p),'utf8')).join('\n');
 const {createServer}=await import('node:http');const server=createServer((req,res)=>{if(req.url==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(`const h=${bundle};window.fixtureSession={user:{id:'${actor}',name:'当前管理员',email:'admin@example.test'},loading:false,error:null,setUser:u=>{window.fixtureSession.user=u;render();},refresh:()=>render()};const root=h.DOM.createRoot(document.getElementById('root'));const render=()=>root.render(h.React.createElement(h.page.PlatformAccountsPage));window.addEventListener('fixture-context',e=>{window.fixtureSession.user=e.detail.user;render();});render();`);return;}res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><body><div id="root"></div><script src="/bundle.js"></script></body></html>`);});await new Promise(r=>server.listen(0,'127.0.0.1',r));return {origin:`http://127.0.0.1:${server.address().port}`,close:()=>new Promise(r=>{server.closeAllConnections();server.close(r);})};
}
