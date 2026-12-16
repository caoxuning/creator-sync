import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {businessFiles,readBusinessGates} from '../src/app/dev/project/_server/business-gates.ts';
test('D/E/F require separate verified evidence and exact artifact snapshots',async()=>{
 const root=await mkdtemp(join(tmpdir(),'bcp-business-gates-'));
 try{
  assert.deepEqual(await readBusinessGates(root),{D:false,E:false,F:false});
  const stamp={schema_version:1,verified_at:new Date().toISOString(),packages:{}};
  for(const [code,files]of Object.entries(businessFiles)){
   const artifacts={};
   for(const path of files){await mkdir(dirname(join(root,path)),{recursive:true});await writeFile(join(root,path),'fixture');artifacts[path]=createHash('sha256').update('fixture').digest('hex');}
   stamp.packages[code]={decision:'accepted',apiVerified:true,browserVerified:true,reviewed:true,artifacts};
  }
  const path=join(root,'docs/acceptance/DEF-business-gate.json');await mkdir(dirname(path),{recursive:true});
  const save=()=>writeFile(path,JSON.stringify(stamp));
  await save();assert.deepEqual(await readBusinessGates(root),{D:true,E:true,F:true});
  stamp.packages.E.reviewed=false;await save();assert.deepEqual(await readBusinessGates(root),{D:true,E:false,F:true});
  stamp.packages.E.reviewed=true;await save();
  await writeFile(join(root,'apps/web/src/components/catalog/media-effectivity.tsx'),'changed');
  assert.deepEqual(await readBusinessGates(root),{D:false,E:true,F:true});
 }finally{assert.ok(root.startsWith(join(tmpdir(),'bcp-business-gates-')));await rm(root,{recursive:true,force:true});}
});
