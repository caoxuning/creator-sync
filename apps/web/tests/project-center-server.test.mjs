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
test('roadmap keeps all A-S and marks six chains as scope-limited closure without role completion',async()=>{
 assert.equal(typeof d.projectData,'function');const data=await d.projectData();assert.equal(data.roadmap.length,19);assert.equal(data.roadmap.map(x=>x.code).join(''),'ABCDEFGHIJKLMNOPQRS');assert.equal(data.chains.length,6);assert.equal(data.roadmap.find(x=>x.code==='Q').status,'partial');assert.deepEqual(data.chains.map(x=>x.status),Array(6).fill('scoped'));assert.deepEqual(data.roles.map(r=>[r.completed,r.total]),[[4,4],[4,4],[0,1]]); // 2026-12-24 third independent review released all eight team roles
 assert.ok(data.focus.steps.length>=3);
 const hasOriginal=data.documents.some(x=>x.category==='原始总规划');
 if(hasOriginal){for(const item of data.roadmap){assert.ok(Number.isFinite(item.hours)&&item.hours>0,`${item.code} original hours`);assert.ok(item.title.trim().length>0);}}
 else{assert.ok(data.roadmap.every(x=>x.hours===null),`fallback must not invent hours`);assert.ok(data.roadmap.every(x=>x.title.trim().length>0));assert.match(data.focus.reason,/原始总规划不在本仓库/);}
 assert.ok(data.chains.every(x=>x.covered.join(' ').includes('范围限定')&&x.missing.join(' ').includes('不宣称')));
 const u04=data.chains.find(x=>x.id==='U04');assert.ok(u04);assert.match(u04.missing.join(' '),/合法来源修订/);assert.match(u04.missing.join(' '),/视频时间点/);assert.match(u04.missing.join(' '),/图片区域/);
 for(const [code,date] of [['U01','2026-12-19'],['U02','2026-12-18'],['U03','2026-12-19'],['U04','2026-12-19'],['U05','2026-12-19'],['U06','2026-12-19']]){const doc=data.documents.find(x=>x.path===`docs/acceptance/${date}-${code}-formal-closure-review.md`);assert.ok(doc,`${code} closure review in catalog`);assert.ok(data.chains.find(x=>x.id===code).evidenceDocIds.includes(doc.id),`${code} evidence links closure review`);}
 assert.match(data.focus.title,/六链范围限定正式关闭/);assert.match(data.focus.title,/4\/4.*4\/4.*0\/1/); // counts raised 2026-12-24 by third independent reviewassert.match(data.focus.reason,/九角色关键流程|八团队角色/);assert.ok(data.focus.steps.every(s=>!/六条业务链未统一放行/.test(s)));assert.ok(data.focus.steps.some(s=>/python:3\.12-slim-bookworm/.test(s)));assert.ok(data.focus.steps.some(s=>/GHI H/.test(s)));assert.ok(data.focus.steps.some(s=>/NOP|N\/O\/P|宿主符号链接/.test(s)));
 const r=data.roadmap.find(x=>x.code==='R');assert.ok(r);assert.ok(!r.remaining.join(' ').includes('U01—U06统一验收表'));assert.match(r.remaining.join(' '),/八团队角色已于 2026-12-24 经第三次独立复核放行/); // role matrix released; R gate itself still pendingassert.match(r.delivered.join(' '),/范围限定正式整链关闭/);
});

test('A-I have separate evidence gates; downstream chains and roles remain independent',async()=>{
 const data=await d.projectData();
 const {readArchitectureGate}=await import('../src/app/dev/project/_server/architecture-gate.ts');
 const {readFoundationGate}=await import('../src/app/dev/project/_server/foundation-gate.ts');
 const {readAccountGate}=await import('../src/app/dev/project/_server/account-gate.ts');
 const {readBusinessGates}=await import('../src/app/dev/project/_server/business-gates.ts');
 const {readExecutionGates}=await import('../src/app/dev/project/_server/execution-gates.ts');
 const accepted=await readArchitectureGate(d.projectRoot()),bAccepted=await readFoundationGate(d.projectRoot()),cAccepted=await readAccountGate(d.projectRoot());
 assert.match(data.focus.title,/六链范围限定正式关闭/);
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
 if(accepted&&bAccepted&&cAccepted&&Object.values({...business,...execution}).every(Boolean))assert.match(data.focus.title,/六链范围限定正式关闭/);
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
 assert.deepEqual(data.roles.map(r=>[r.completed,r.total]),[[4,4],[4,4],[0,1]]); // 2026-12-24 third independent review released all eight team roles
});

test('macro plan exposes stage bands, backlog batches and next-line decisions without inflating counts',async()=>{
 const data=await d.projectData();
 // Stage bands partition all 19 roadmap codes exactly once.
 assert.ok(Array.isArray(data.macro?.bands)&&data.macro.bands.length>=4,'macro bands present');
 const seen=data.macro.bands.flatMap(b=>b.codes);
 assert.deepEqual([...seen].sort().join(''),'ABCDEFGHIJKLMNOPQRS','bands cover A-S exactly once');
 for(const band of data.macro.bands){
  assert.ok(band.title.trim().length>0);assert.ok(['verified','partial','pending'].includes(band.status));
  assert.ok(band.codes.every(c=>data.roadmap.some(r=>r.code===c)),`${band.title} codes exist in roadmap`);
  assert.ok(band.note.trim().length>0);
  // A band with zero gate-verified stages must not claim implementation progress.
  const anyVerified=band.codes.some(c=>data.roadmap.find(r=>r.code===c).status==='verified');
  if(!anyVerified)assert.equal(band.status,'pending',`${band.title} without verified gates stays pending`);
 }
 // Backlog batches mirror docs/acceptance/2026-12-22-U01-U06-integration-backlog.md §9.
 const batches=data.macro.batches;assert.ok(Array.isArray(batches)&&batches.length>=5,'batches present');
 const byId=Object.fromEntries(batches.map(b=>[b.id,b]));
 for(const id of ['p0-batch1','p0-decisions','p1-batch2','p1-tail','p2-edges','x03-matrix','x03-review','x03-second-review','x03-naming','x03-third-review'])assert.equal(byId[id]?.status,'done',`${id} recorded done`);
 assert.ok(byId['x03-matrix'].date==='2026-12-23','X-03 execution date recorded');
 assert.match(byId['x03-matrix'].evidence,/10\/10/,'X-03 new-spec evidence recorded');
 assert.match(byId['x03-matrix'].evidence,/独立复核/,'X-03 count raise still requires independent review');
 assert.ok(byId['x03-review'].date==='2026-12-24','X-03 review-gap closure date recorded');
 assert.match(byId['x03-review'].evidence,/5\/5/,'X-03 gap-closure spec evidence recorded');
 assert.match(byId['x03-review'].evidence,/拒绝上调|第二次/,'first review rejection honestly recorded');
 assert.ok(byId['x03-second-review'].date==='2026-12-24','X-03 second-review date recorded');
 assert.match(byId['x03-second-review'].evidence,/CONFIRMED|确认关闭/,'second review confirms gap closures');
 assert.match(byId['x03-second-review'].evidence,/拒绝上调/,'second review still rejects the raise');
 assert.match(byId['x03-second-review'].evidence,/命名/,'naming decision recorded as the remaining blocker');
 assert.ok(byId['x03-naming'].date==='2026-12-24','X-03 naming-decision date recorded');
 assert.match(byId['x03-naming'].evidence,/认可现名/,'master naming ruling recorded');
 assert.match(byId['x03-naming'].evidence,/30\/30/,'post-amendment regression evidence recorded');
 assert.match(byId['x03-naming'].evidence,/第三次/,'third review still required before raise');
 assert.ok(byId['x03-third-review'].date==='2026-12-24','X-03 third-review date recorded');
 assert.match(byId['x03-third-review'].evidence,/放行/,'third review releases the eight team roles');
 assert.match(byId['x03-third-review'].evidence,/4\/4/,'raised counts recorded');
 assert.ok(byId['q2-pilot'],'Q2 embedding pilot batch present');assert.equal(byId['q2-pilot'].status,'done');assert.equal(byId['q2-pilot'].date,'2026-12-27');
 assert.match(byId['q2-pilot'].items.join(' '),/15 张/);assert.match(byId['q2-pilot'].items.join(' '),/改名/);
 assert.match(byId['q2-pilot'].evidence,/2026-12-24-Q2-embedding-pilot-ledger/);assert.match(byId['q2-pilot'].evidence,/pilot-run-20261227\.json/);
 assert.ok(byId['q3-q4-hybrid'],'Q3/Q4 hybrid batch present');assert.equal(byId['q3-q4-hybrid'].status,'done');assert.equal(byId['q3-q4-hybrid'].date,'2026-12-28');
 assert.match(byId['q3-q4-hybrid'].items.join(' '),/0036/);assert.match(byId['q3-q4-hybrid'].items.join(' '),/降级/);assert.match(byId['q3-q4-hybrid'].items.join(' '),/独立复核/);
 assert.match(byId['q3-q4-hybrid'].evidence,/2026-12-28-Q3-Q4-hybrid-retrieval-ledger/);assert.match(byId['q3-q4-hybrid'].evidence,/q3-q4-eval-test\.json/);
 const q2Doc=data.documents.find(doc=>doc.path==='docs/acceptance/2026-12-24-Q2-embedding-pilot-ledger.md');assert.ok(q2Doc,'Q2 ledger catalogued');
 const q3q4Doc=data.documents.find(doc=>doc.path==='docs/acceptance/2026-12-28-Q3-Q4-hybrid-retrieval-ledger.md');assert.ok(q3q4Doc,'Q3/Q4 ledger catalogued');
 const qRoadmap=data.roadmap.find(x=>x.code==='Q');assert.ok(qRoadmap);assert.match(qRoadmap.delivered.join(' '),/Q2/);assert.match(qRoadmap.delivered.join(' '),/离线图文嵌入先导/);assert.match(qRoadmap.delivered.join(' '),/Q3\/Q4/);assert.match(qRoadmap.delivered.join(' '),/向量索引/);assert.match(qRoadmap.remaining.join(' '),/Q5/);assert.ok(qRoadmap.evidenceDocIds.includes(q2Doc.id),'Q roadmap links Q2 ledger evidence');assert.ok(qRoadmap.evidenceDocIds.includes(q3q4Doc.id),'Q roadmap links Q3/Q4 ledger evidence');
 assert.match(data.focus.title,/Q3\/Q4/);assert.match(data.focus.reason,/Q3\/Q4/);assert.ok(data.focus.steps.some(s=>/Q3\/Q4/.test(s)));
 assert.ok(byId['p2-edges'].date==='2026-12-23','P2 execution date recorded');
 assert.ok(byId['p2-edges'].items.join(' ').includes('U02-01')&&byId['p2-edges'].items.join(' ').includes('U06-04'),'P2 executed items listed');
 assert.match(byId['p2-edges'].evidence,/16\/16/,'P2 regression evidence recorded');
 assert.ok(byId['p2-edges'].items.every(i=>!/U01-04|U04-05|U02-04|U01-01|U01-02/.test(i)),'items finished in earlier batches not re-listed under P2');
 // Next lines: X-03 is the only line that can move role counts; platform authorization stays a user decision.
 const lines=data.macro.lines;assert.ok(Array.isArray(lines)&&lines.length>=3);
 const x03=lines.find(l=>l.id==='x03');assert.ok(x03);assert.equal(x03.status,'done','X-03 released by third independent review 2026-12-24');assert.match(x03.summary,/4\/4/);assert.match(x03.summary,/独立复核|阻塞/,'X-03 line keeps review provenance and platform block');
 const qplan=lines.find(l=>l.id==='q-plan');assert.ok(qplan,'Q implementation plan line present');assert.equal(qplan.status,'next','Q3/Q4 completed; Q5 generation remains the next step');assert.match(qplan.summary,/Q2/);assert.match(qplan.summary,/Q3\/Q4/);assert.match(qplan.summary,/Q5/);assert.match(qplan.summary,/先导/);assert.doesNotMatch(qplan.summary,/当前仍暂停实施/);
 const x04=lines.find(l=>l.id==='x04');assert.ok(x04);assert.equal(x04.status,'blocked');assert.match(x04.summary,/授权|releaseReady/);
 const paused=data.macro.paused;assert.ok(paused.some(p=>/RAG|Q/.test(p)&&/Q3\/Q4/.test(p)&&/Q5/.test(p))&&paused.some(p=>/平台管理员/.test(p)),'paused decisions listed');
 // Macro must not invent completions: role counts and chain statuses stay authoritative.
 assert.deepEqual(data.roles.map(r=>[r.completed,r.total]),[[4,4],[4,4],[0,1]]); // 2026-12-24 third independent review released all eight team roles
 assert.deepEqual(data.chains.map(x=>x.status),Array(6).fill('scoped'));
 // Evidence links resolve to catalogued documents.
 for(const id of data.macro.evidenceDocIds)assert.ok(data.documents.some(doc=>doc.id===id),`macro evidence ${id} catalogued`);
 const backlog=data.documents.find(x=>x.path==='docs/acceptance/2026-12-22-U01-U06-integration-backlog.md');
 assert.ok(backlog&&data.macro.evidenceDocIds.includes(backlog.id),'backlog linked as macro evidence');
});
