import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {foundationFiles,readFoundationGate} from '../src/app/dev/project/_server/foundation-gate.ts';

test('B requires one cold complete run, empty volumes and unchanged runtime artifacts',async()=>{
  const root=await mkdtemp(join(tmpdir(),'bcp-foundation-gate-'));
  try{
    assert.equal(await readFoundationGate(root),false);
    const artifacts={};
    for(const path of foundationFiles){
      await mkdir(dirname(join(root,path)),{recursive:true});
      await writeFile(join(root,path),'fixture');
      artifacts[path]=createHash('sha256').update('fixture').digest('hex');
    }
    const stamp={schema_version:1,package:'B',scope:'runtime',decision:'accepted',verified_at:'2026-11-16T08:38:20Z',project:'bcp-full-stack-verify-0123456789ab',checks:{passed:true,coldBuild:true,apiWorkerVerified:true,browserVerified:true},empty:{beforeMigrations:true,databaseTables:0,redisKeys:0,mediaFiles:0},artifacts};
    const path=join(root,'docs/acceptance/B-runtime-gate.json');
    await mkdir(dirname(path),{recursive:true});
    const save=()=>writeFile(path,JSON.stringify(stamp));
    await save();assert.equal(await readFoundationGate(root),true);
    stamp.checks.browserVerified=false;await save();assert.equal(await readFoundationGate(root),false);
    stamp.checks.browserVerified=true;stamp.checks.coldBuild=false;await save();assert.equal(await readFoundationGate(root),false);
    stamp.checks.coldBuild=true;stamp.empty.redisKeys=1;await save();assert.equal(await readFoundationGate(root),false);
    stamp.empty.redisKeys=0;await save();
    await writeFile(join(root,foundationFiles[0]),'changed');
    assert.equal(await readFoundationGate(root),false);
  }finally{
    assert.ok(root.startsWith(join(tmpdir(),'bcp-foundation-gate-')));
    await rm(root,{recursive:true,force:true});
  }
});
