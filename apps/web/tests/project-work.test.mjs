import test from 'node:test';
import assert from 'node:assert/strict';
import {projectAttentionTasks} from '../src/lib/project-work.ts';

const tasks = [
  {id:'done',status:'accepted',due_date:'2026-11-01',assignee_id:'me'},
  {id:'team-review',status:'submitted',due_date:'2026-11-04',assignee_id:'other'},
  {id:'my-revision',status:'changes_requested',due_date:'2026-11-08',assignee_id:'me'},
  {id:'team-production',status:'in_progress',due_date:'2026-11-02',assignee_id:'other'},
  {id:'my-production',status:'in_progress',due_date:'2026-11-05',assignee_id:'me'},
  {id:'cancelled',status:'cancelled',due_date:'2026-11-01',assignee_id:'me'},
];
test('managers see review first while completed work does not compete with next actions',()=>{
  assert.deepEqual(projectAttentionTasks(tasks,true,'me').map(item=>item.id),['team-review','my-revision','team-production']);
  assert.equal(tasks[0].id,'done');
});
test('members see their own revision and execution before team work without changing visibility permissions',()=>{
  assert.deepEqual(projectAttentionTasks(tasks,false,'me').map(item=>item.id),['my-revision','my-production','team-production']);
  assert.deepEqual(projectAttentionTasks([],false,'me'),[]);
});
