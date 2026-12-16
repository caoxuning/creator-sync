import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {collaborationFiles,readCollaborationGates} from '../src/app/dev/project/_server/collaboration-gates.ts';

test('L/M require separate reviewed, source-bound API and browser evidence; missing or changed artifacts fail closed',async()=>{
 const root=await mkdtemp(join(tmpdir(),'bcp-jp-gate-'));
 try{
  assert.deepEqual(await readCollaborationGates(root),{L:false,M:false});
  const packages={};
  for(const code of ['L','M']){
   const artifacts={};
   for(const file of collaborationFiles[code]){
    const path=join(root,file);await mkdir(dirname(path),{recursive:true});await writeFile(path,'verified');
    artifacts[file]=createHash('sha256').update('verified').digest('hex');
   }
   packages[code]={decision:'accepted',apiVerified:true,browserVerified:true,reviewed:true,artifacts};
  }
  const stamp={schema_version:1,verified_at:'2026-11-17T00:00:00Z',packages};
  const path=join(root,'docs/acceptance/LM-collaboration-gate.json');await mkdir(dirname(path),{recursive:true});
  await writeFile(path,JSON.stringify(stamp));
  assert.deepEqual(await readCollaborationGates(root),{L:true,M:true});
  for(const [code,file] of [['L','apps/api/tests/test_resource_scheduling.py'],['L','apps/api/app/resource_models.py'],['M','apps/api/tests/test_finance.py'],['M','apps/api/tests/test_finance_evidence.py']]){
   await writeFile(join(root,file),'changed');
   assert.equal((await readCollaborationGates(root))[code],false,`${file} change must invalidate ${code}`);
   await writeFile(join(root,file),'verified');
  }
  await writeFile(join(root,'apps/api/app/services/resource_scheduling.py'),'changed');
  assert.deepEqual(await readCollaborationGates(root),{L:false,M:true});
  packages.M.browserVerified=false;await writeFile(path,JSON.stringify(stamp));
  assert.deepEqual(await readCollaborationGates(root),{L:false,M:false});
 }finally{
  assert.ok(root.startsWith(join(tmpdir(),'bcp-jp-gate-')));await rm(root,{recursive:true,force:true});
 }
});
