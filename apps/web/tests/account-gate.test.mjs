import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {accountFiles,readAccountGate} from '../src/app/dev/project/_server/account-gate.ts';

test('C requires account tests, four-party demo, approved policy and unchanged artifacts',async()=>{
  const root=await mkdtemp(join(tmpdir(),'bcp-account-gate-'));
  try{
    assert.equal(await readAccountGate(root),false);
    const artifacts={};
    for(const path of accountFiles){await mkdir(dirname(join(root,path)),{recursive:true});await writeFile(join(root,path),'fixture');artifacts[path]=createHash('sha256').update('fixture').digest('hex');}
    const stamp={schema_version:1,package:'C',scope:'accounts',decision:'accepted',verified_at:'2026-11-16T09:49:27Z',core:{passed:true,apiVerified:true,browserVerified:true,nodeVerified:true,apiTests:157,apiSkipped:0},demoVerified:true,policy:'team-shared-2026-10-28',artifacts};
    const path=join(root,'docs/acceptance/C-account-gate.json');await mkdir(dirname(path),{recursive:true});
    const save=()=>writeFile(path,JSON.stringify(stamp));
    await save();assert.equal(await readAccountGate(root),true);
    stamp.demoVerified=false;await save();assert.equal(await readAccountGate(root),false);
    stamp.demoVerified=true;stamp.core.apiSkipped=1;await save();assert.equal(await readAccountGate(root),false);
    stamp.core.apiSkipped=0;stamp.policy='changed';await save();assert.equal(await readAccountGate(root),false);
    stamp.policy='team-shared-2026-10-28';await save();await writeFile(join(root,accountFiles[0]),'changed');assert.equal(await readAccountGate(root),false);
  }finally{assert.ok(root.startsWith(join(tmpdir(),'bcp-account-gate-')));await rm(root,{recursive:true,force:true});}
});
