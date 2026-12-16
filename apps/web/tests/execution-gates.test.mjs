import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
const modulePath=new URL('../src/app/dev/project/_server/execution-gates.ts',import.meta.url);
const gates=existsSync(modulePath)?await import(modulePath):{};

test('G/H/I require scoped evidence and drift only invalidates affected packages',async()=>{
 assert.equal(typeof gates.readExecutionGates,'function');
 const root=await mkdtemp(join(tmpdir(),'bcp-execution-gates-'));
 try{
  assert.deepEqual(await gates.readExecutionGates(root),{G:false,H:false,I:false});
  const stamp={schema_version:1,verified_at:new Date().toISOString(),packages:{}};
  for(const [code,files]of Object.entries(gates.executionFiles)){
   const artifacts={};
   for(const path of files){await mkdir(dirname(join(root,path)),{recursive:true});await writeFile(join(root,path),'fixture');artifacts[path]=createHash('sha256').update('fixture').digest('hex');}
   stamp.packages[code]={decision:'accepted',apiVerified:true,browserVerified:true,reviewed:true,artifacts};
  }
  const path=join(root,'docs/acceptance/GHI-execution-gate.json');
  await mkdir(dirname(path),{recursive:true});
  const save=()=>writeFile(path,JSON.stringify(stamp));
  await save();assert.deepEqual(await gates.readExecutionGates(root),{G:true,H:true,I:true});
  assert.equal(typeof gates.readExecutionReleaseWarning,'function');
  assert.equal(await gates.readExecutionReleaseWarning(root),null);
  stamp.releaseReady=false;
  stamp.engineeringRisk={advisory:'GHSA-mfr8-8qww-v76h',patchAuthorization:'pending'};
  await save();assert.match(await gates.readExecutionReleaseWarning(root),/依赖安全补丁.*生产构建/);
  stamp.releaseReady=true;await save();assert.equal(await gates.readExecutionReleaseWarning(root),null);
  stamp.packages.I.reviewed=false;await save();
  assert.deepEqual(await gates.readExecutionGates(root),{G:true,H:true,I:false});
  stamp.packages.I.reviewed=true;await save();
  await writeFile(join(root,'apps/api/app/services/cooperations.py'),'changed');
  assert.deepEqual(await gates.readExecutionGates(root),{G:false,H:true,I:true});
  await rm(join(root,'apps/api/app/services/creative_planning.py'));
  assert.deepEqual(await gates.readExecutionGates(root),{G:false,H:true,I:false});
 }finally{
  assert.ok(root.startsWith(join(tmpdir(),'bcp-execution-gates-')));
  await rm(root,{recursive:true,force:true});
 }
});
