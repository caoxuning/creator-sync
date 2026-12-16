import test from 'node:test';
import assert from 'node:assert/strict';
import {previewBriefs, assertSeedWorkspace, assertPreviewComplete} from '../../../scripts/seed-creator-preview.mjs';

test('creator preview seed rejects the original workspace and requires separate real owner identities', () => {
  const brand = {ready:true,workspace:{id:'845ea1f2-cf93-4a3b-88f1-bb7c49c58dd6'},accounts:{owner:{userId:'brand-owner'}}};
  const creator = {ready:true,workspace:{id:'creator-workspace'},accounts:{owner:{userId:'creator-owner'}}};
  assert.throws(() => assertSeedWorkspace(brand,creator));
  brand.workspace.id='e45c2e03-643a-4ed8-89df-fc7b7fa944a5';
  assert.doesNotThrow(() => assertSeedWorkspace(brand,creator));
  creator.accounts.owner.userId='brand-owner';
  assert.throws(() => assertSeedWorkspace(brand,creator));
});

test('preview scenarios are explicit demo fixtures, never formal project confirmations', () => {
  assert.deepEqual(previewBriefs.map(item=>item.stage),['pending','draft','submitted']);
  assert.equal(new Set(previewBriefs.map(item=>item.title)).size,3);
  assert.ok(previewBriefs.every(item=>item.title.includes('演示')));
});

test('interrupted preview seed cannot claim readiness while invitations or quotes are missing',()=>{
  const complete=previewBriefs.map(item=>({title:item.title,status:item.stage==='pending'?'pending':'accepted',
    quotes:item.stage==='pending'?[]:[{status:item.stage==='draft'?'draft':'submitted'}]}));
  assert.doesNotThrow(()=>assertPreviewComplete(complete));
  assert.throws(()=>assertPreviewComplete(complete.slice(1)));
  assert.throws(()=>assertPreviewComplete(complete.map((item,index)=>index===1?{...item,quotes:[]}:item)));
  assert.throws(()=>assertPreviewComplete(complete.map((item,index)=>index===2?{...item,quotes:[{status:'draft'}]}:item)));
  assert.doesNotThrow(()=>assertPreviewComplete(complete.map(item=>({...item,status:'revoked',quotes:[]}))));
});
