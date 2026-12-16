import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {jkFiles,readJkGates} from '../src/app/dev/project/_server/jk-gates.ts';

test('J/K source-bound acceptance fails closed on missing evidence, mutations, unreviewed or oversized artifacts',async()=>{
 const root=await mkdtemp(join(tmpdir(),'bcp-jk-gate-'));
 try{
  assert.deepEqual(await readJkGates(root),{J:false,K:false});
  const packages={};
  for(const code of ['J','K']){
   const artifacts={};
   for(const file of jkFiles[code]){const path=join(root,file);await mkdir(dirname(path),{recursive:true});await writeFile(path,'verified');artifacts[file]=createHash('sha256').update('verified').digest('hex');}
   packages[code]={decision:'accepted',apiVerified:true,browserVerified:true,reviewed:true,artifacts};
  }
  const stamp={schema_version:1,verified_at:'2026-11-19T00:00:00Z',packages};
  const path=join(root,'docs/acceptance/JK-closure-gate.json');await mkdir(dirname(path),{recursive:true});await writeFile(path,JSON.stringify(stamp));
  assert.deepEqual(await readJkGates(root),{J:true,K:true});
  await writeFile(join(root,'apps/web/src/components/detail-page/block-generation.ts'),'changed');assert.deepEqual(await readJkGates(root),{J:false,K:true});
  packages.K.reviewed=false;await writeFile(path,JSON.stringify(stamp));assert.deepEqual(await readJkGates(root),{J:false,K:false});
  packages.K.reviewed=true;const data='x'.repeat(4*1024*1024+1),large='apps/api/app/services/formal_videos.py';await writeFile(join(root,large),data);packages.K.artifacts[large]=createHash('sha256').update(data).digest('hex');await writeFile(path,JSON.stringify(stamp));
  assert.equal((await readJkGates(root)).K,false,'unbounded artifact cannot certify acceptance');
 }finally{assert.ok(root.startsWith(join(tmpdir(),'bcp-jk-gate-')));await rm(root,{recursive:true,force:true});}
});
