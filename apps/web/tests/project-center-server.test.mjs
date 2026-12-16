import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {existsSync} from 'node:fs';
const file=new URL('../src/app/dev/project/_server/catalog.ts',import.meta.url);
const d=existsSync(file)?await import(file):{};
test('development and local host are mandatory; cross-site requests and forged forwarding are not authority',()=>{
 assert.equal(typeof d.allowProjectCenter,'function');
 assert.equal(d.allowProjectCenter(new Headers({host:'127.0.0.1:9001'}),'development'),true);
 for(const [headers,env] of [[{host:'127.0.0.1:9001'},'production'],[{host:'attacker.test'},'development'],[{host:'attacker.test','x-forwarded-host':'127.0.0.1:9001'},'development'],[{host:'localhost:9001','sec-fetch-site':'cross-site'},'development'],[{host:'localhost:9001',origin:'https://attacker.test'},'development']]) assert.equal(d.allowProjectCenter(new Headers(headers),env),false);
});
test('catalog lists all admitted markdown, excludes runtime/secrets and serves only known opaque ids',async()=>{
 assert.equal(typeof d.readCatalog,'function');const root=await mkdtemp(join(tmpdir(),'bcp-center-'));
 try{
  await mkdir(join(root,'docs','superpowers','plans'),{recursive:true});await mkdir(join(root,'.runtime'));
  await mkdir(join(root,'private'));await writeFile(join(root,'private','hidden.md'),'# PRIVATE');
  await symlink(join(root,'private'),join(root,'docs','escape'),process.platform==='win32'?'junction':'dir');
  await writeFile(join(root,'README.md'),'# Project\nText');await writeFile(join(root,'docs','guide.md'),'# Guide\nBody');await writeFile(join(root,'docs','superpowers','plans','plan.md'),'# Plan');await writeFile(join(root,'.runtime','secret.md'),'SECRET');await writeFile(join(root,'.env'),'KEY=SECRET');
  const catalog=await d.readCatalog(root,false);assert.equal(catalog.length,3);assert.ok(catalog.every(x=>!x.path.includes('.runtime')&&!x.path.includes('.env')));
  const guide=catalog.find(x=>x.title==='Guide');assert.ok(guide);assert.equal((await d.readDocument(root,guide.id,false)).content,'# Guide\nBody');assert.equal(await d.readDocument(root,'../../.env',false),null);assert.equal(await d.readDocument(root,'a'.repeat(24),false),null);
  await writeFile(join(root,'docs','guide.md'),'# Guide\nUpdated');assert.match((await d.readDocument(root,guide.id,false)).content,/Updated/);
 }finally{assert.ok(root.startsWith(join(tmpdir(),'bcp-center-')));await rm(root,{recursive:true,force:true});}
});
test('roadmap keeps all A-S and six chains without inventing full completion or role completion',async()=>{
 assert.equal(typeof d.projectData,'function');const data=await d.projectData();assert.equal(data.roadmap.length,19);assert.equal(data.chains.length,6);assert.equal(data.roadmap.find(x=>x.code==='Q').status,'partial');assert.ok(data.chains.every(x=>x.status!=='verified'));assert.deepEqual(data.roles.map(r=>[r.completed,r.total]),[[0,4],[0,4],[0,1]]);assert.ok(data.focus.steps.length>=3);assert.ok(data.documents.some(x=>x.category==='原始总规划'));assert.match(data.chains.find(x=>x.id==='U04').missing.join(' '),/模型分支.*不阻塞.*人工路径/);
});

test('A-I have separate evidence gates; downstream chains and roles remain independent',async()=>{
 const data=await d.projectData();
 const {readArchitectureGate}=await import('../src/app/dev/project/_server/architecture-gate.ts');
 const {readFoundationGate}=await import('../src/app/dev/project/_server/foundation-gate.ts');
 const {readAccountGate}=await import('../src/app/dev/project/_server/account-gate.ts');
 const {readBusinessGates}=await import('../src/app/dev/project/_server/business-gates.ts');
 const {readExecutionGates}=await import('../src/app/dev/project/_server/execution-gates.ts');
 const accepted=await readArchitectureGate(d.projectRoot()),bAccepted=await readFoundationGate(d.projectRoot()),cAccepted=await readAccountGate(d.projectRoot());
 assert.match(data.focus.title,/A设计包/);
 assert.equal(data.roadmap.find(x=>x.code==='A').status,accepted?'verified':'partial');
 assert.equal(data.roadmap.find(x=>x.code==='B').status,bAccepted?'verified':'partial');
 if(!bAccepted){assert.match(data.roadmap.find(x=>x.code==='B').remaining.join(' '),/Worker/);assert.match(data.roadmap.find(x=>x.code==='B').remaining.join(' '),/干净环境/);}else assert.deepEqual(data.roadmap.find(x=>x.code==='B').remaining,[]);
 assert.equal(data.roadmap.find(x=>x.code==='C').status,cAccepted?'verified':'partial');
 if(!cAccepted)assert.match(data.roadmap.find(x=>x.code==='C').remaining.join(' '),/拒绝/);else assert.deepEqual(data.roadmap.find(x=>x.code==='C').remaining,[]);
 const business=await readBusinessGates(d.projectRoot());
 for(const code of ['D','E','F']){
   assert.equal(data.roadmap.find(x=>x.code===code).status,business[code]?'verified':'partial');
   if(business[code])assert.deepEqual(data.roadmap.find(x=>x.code===code).remaining,[]);
 }
 assert.match(data.roadmap.find(x=>x.code==='D').delivered.join(' '),/有效/);
 assert.match(data.roadmap.find(x=>x.code==='E').delivered.join(' '),/终止/);
 assert.match(data.roadmap.find(x=>x.code==='F').delivered.join(' '),/公开.*分类/);
 const execution=await readExecutionGates(d.projectRoot());
 for(const code of ['G','H','I']){
   assert.equal(data.roadmap.find(x=>x.code===code).status,execution[code]?'verified':'partial');
   if(execution[code])assert.deepEqual(data.roadmap.find(x=>x.code===code).remaining,[]);
 }
 assert.match(data.roadmap.find(x=>x.code==='G').delivered.join(' '),/有效期/);
 assert.match(data.roadmap.find(x=>x.code==='H').delivered.join(' '),/交付项/);
 assert.match(data.roadmap.find(x=>x.code==='I').delivered.join(' '),/确认/);
 if(accepted&&bAccepted&&cAccepted&&Object.values({...business,...execution}).every(Boolean))assert.match(data.focus.title,/A设计包/);
 for(const code of ['Q','R'])assert.equal(data.roadmap.find(x=>x.code===code).status,'partial');
 assert.ok(data.documents.some(x=>x.category==='架构与范围'));
});

test('J-P outcomes retain independent source-bound gates without certifying roles',async()=>{
 const data=await d.projectData();
 const {readCollaborationGates}=await import('../src/app/dev/project/_server/collaboration-gates.ts');
 const accepted=await readCollaborationGates(d.projectRoot());
 for(const code of ['L','M'])assert.equal(data.roadmap.find(x=>x.code===code).status,accepted[code]?'verified':'partial');
 const {readJkGates}=await import('../src/app/dev/project/_server/jk-gates.ts');
 const jk=await readJkGates(d.projectRoot());
 for(const code of ['J','K'])assert.equal(data.roadmap.find(x=>x.code===code).status,jk[code]?'verified':'partial');
 const {readRemainingGates}=await import('../src/app/dev/project/_server/remaining-gates.ts');
 const remaining=await readRemainingGates(d.projectRoot());
 for(const code of ['N','O','P'])assert.equal(data.roadmap.find(x=>x.code===code).status,remaining[code]?'verified':'partial');
 assert.match(data.roadmap.find(x=>x.code==='K').delivered.join(' '),/毫秒批注/);
 assert.match(data.roadmap.find(x=>x.code==='P').delivered.join(' '),/终止.*逾期/);
 assert.match(data.roadmap.find(x=>x.code==='N').delivered.join(' '),/历史0021/);
 assert.match(data.roadmap.find(x=>x.code==='O').delivered.join(' '),/1项宿主符号链接跳过/);
 const report=data.documents.find(x=>x.path==='docs/acceptance/2026-11-17-J-P.md');assert.ok(report);
 for(const code of ['L','M'])assert.ok(data.roadmap.find(x=>x.code===code).evidenceDocIds.includes(report.id));
 const current=data.documents.find(x=>x.path==='docs/acceptance/2026-11-21-NOP-completion.md');assert.ok(current);
 for(const code of ['N','O','P'])assert.ok(data.roadmap.find(x=>x.code===code).evidenceDocIds.includes(current.id));
 assert.deepEqual(data.roles.map(r=>[r.completed,r.total]),[[0,4],[0,4],[0,1]]);
});
