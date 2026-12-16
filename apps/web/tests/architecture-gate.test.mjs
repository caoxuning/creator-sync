import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
const file=new URL('../src/app/dev/project/_server/architecture-gate.ts',import.meta.url);
const d=existsSync(file)?await import(file):{};
test('A design gate requires the recorded exact artifact hashes and fails closed on drift',async()=>{
  assert.equal(typeof d.readArchitectureGate,'function');
  const root=await mkdtemp(join(tmpdir(),'bcp-a-gate-'));
  try{
    const manifest=join(root,'docs/acceptance/A-design-gate.json');
    assert.equal(await d.readArchitectureGate(root),false);
    const hashes={};
    for(const path of d.architectureFiles){await mkdir(dirname(join(root,path)),{recursive:true});await writeFile(join(root,path),'design');hashes[path]=createHash('sha256').update('design').digest('hex');}
    const stamp={schema_version:1,package:'A',scope:'design',decision:'accepted',verified_at:'2026-11-11T12:00:00Z',artifacts:hashes};
    await writeFile(manifest,JSON.stringify(stamp));assert.equal(await d.readArchitectureGate(root),true);
    await writeFile(join(root,d.architectureFiles[0]),'changed');assert.equal(await d.readArchitectureGate(root),false);
    await writeFile(manifest,'{broken');assert.equal(await d.readArchitectureGate(root),false);
    await writeFile(manifest,JSON.stringify({...stamp,package:'B'}));assert.equal(await d.readArchitectureGate(root),false);
  }finally{assert.ok(root.startsWith(join(tmpdir(),'bcp-a-gate-')));await rm(root,{recursive:true,force:true});}
});
