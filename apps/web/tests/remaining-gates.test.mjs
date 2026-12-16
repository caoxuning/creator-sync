import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
const file=new URL('../src/app/dev/project/_server/remaining-gates.ts',import.meta.url);
test('N/O/P closure remains source-bound and independent from full-role acceptance',async()=>{
 assert.ok(existsSync(file),'Remaining package gate missing');
 const {readRemainingGates}=await import(file);assert.equal(typeof readRemainingGates,'function');
 assert.deepEqual(await readRemainingGates('/nonexistent-bcp-root'),{N:false,O:false,P:false});
});

test('N/O/P gates invalidate each changed package and reject incomplete evidence',async()=>{
 const {remainingFiles,readRemainingGates}=await import(file);
 const root=await mkdtemp(join(tmpdir(),'bcp-nop-gate-'));
 try{
  const packages={};
  for(const code of ['N','O','P']){
   const artifacts={};
   for(const source of remainingFiles[code]){const path=join(root,source);await mkdir(dirname(path),{recursive:true});await writeFile(path,'verified');artifacts[source]=createHash('sha256').update('verified').digest('hex');}
   packages[code]={decision:'accepted',apiVerified:true,browserVerified:true,reviewed:true,artifacts};
  }
  const stamp={schema_version:1,verified_at:'2026-11-21T00:00:00Z',packages};
  const path=join(root,'docs/acceptance/NOP-closure-gate.json');await mkdir(dirname(path),{recursive:true});
  const save=()=>writeFile(path,JSON.stringify(stamp));await save();
  assert.deepEqual(await readRemainingGates(root),{N:true,O:true,P:true});
  await writeFile(join(root,'apps/api/app/services/reporting.py'),'changed');
  assert.deepEqual(await readRemainingGates(root),{N:true,O:true,P:false});
  packages.O.reviewed=false;await save();
  assert.deepEqual(await readRemainingGates(root),{N:true,O:false,P:false});
  const source='apps/api/app/services/accepted_library.py',large='x'.repeat(4*1024*1024+1);
  await writeFile(join(root,source),large);packages.N.artifacts[source]=createHash('sha256').update(large).digest('hex');await save();
  assert.equal((await readRemainingGates(root)).N,false);
  stamp.verified_at='invalid';await save();assert.deepEqual(await readRemainingGates(root),{N:false,O:false,P:false});
 }finally{assert.ok(root.startsWith(join(tmpdir(),'bcp-nop-gate-')));await rm(root,{recursive:true,force:true});}
});
