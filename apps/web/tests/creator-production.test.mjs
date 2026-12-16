import test from 'node:test';
import assert from 'node:assert/strict';
import {productionPermissions,draftPayload,completionReady,taskPriority,uploadHref} from '../src/components/creator-production/domain.ts';

const project={status:'active',creator_completed_at:null,deliverables:[{remaining_quantity:0}],tasks:[]};
const task={status:'in_progress',assignee_id:'me'};
test('creator managers alone arrange and formally submit while members only work on own assigned draft',()=>{
  for(const role of ['owner','admin']) assert.deepEqual(productionPermissions(role,'someone',project,task),{arrange:true,work:true,submit:true,complete:true});
  assert.deepEqual(productionPermissions('member','me',project,task),{arrange:false,work:true,submit:false,complete:false});
  assert.equal(productionPermissions('member','other',project,task).work,false);
  assert.equal(productionPermissions('viewer','me',project,task).work,false);
  for(const role of ['owner','admin','member','viewer']) {
    assert.equal(productionPermissions(role,'me',{...project,status:'archived'},task).work,false);
    assert.equal(productionPermissions(role,'me',{...project,creator_completed_at:'2026-10-31'},task).submit,false);
    assert.equal(productionPermissions(role,'me',project,{...task,status:'submitted'}).work,false);
  }
});
test('draft serialization preserves version and exact integer quantity without treating upload as delivery',()=>{
  const form={note:'Notes',quantity:'2',media:[{id:'a'},{id:'b'}]};
  assert.deepEqual(draftPayload({version:3},form),{version:3,note:'Notes',declared_quantity:2,media_ids:['a','b']});
  for(const quantity of ['','0','1.5','-1','1000','Infinity']) assert.throws(()=>draftPayload({version:3},{...form,quantity}));
  assert.throws(()=>draftPayload({version:3},{...form,media:[{id:'a'},{id:'a'}]}));
});
test('closeout requires actual acceptance and no open internal tasks or remaining quantities',()=>{
  assert.equal(completionReady({...project,tasks:[{status:'accepted'}]}),true);
  for(const status of ['todo','in_progress','submitted','changes_requested']) assert.equal(completionReady({...project,tasks:[{status}]}),false);
  assert.equal(completionReady({...project,tasks:[{status:'cancelled'}]}),false);
  assert.equal(completionReady({...project,tasks:[{status:'accepted'}],deliverables:[{remaining_quantity:1}]}),false);
  assert.equal(completionReady({...project,tasks:[{status:'accepted'}],archive_blockers:['creator_completion_required','pending_changes']}),false);
  assert.equal(completionReady({...project,tasks:[{status:'accepted'}],archive_blockers:['creator_completion_required']}),true);
});
test('production priority favors changes before draft work and builds only same-origin scoped image paths',()=>{
  assert.ok(taskPriority('changes_requested')<taskPriority('in_progress'));
  assert.equal(uploadHref('ws','p','a'),'/api/v1/workspaces/ws/production/projects/p/uploads/a');
  assert.equal(uploadHref('w/s','p','../a'),'/api/v1/workspaces/w%2Fs/production/projects/p/uploads/..%2Fa');
});
