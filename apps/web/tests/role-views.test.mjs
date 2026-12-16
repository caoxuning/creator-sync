import test from 'node:test';
import assert from 'node:assert/strict';
import * as workflow from '../src/lib/brand-workflow.ts';
import * as workbench from '../src/lib/brand-workbench.ts';

test('shrinking task lists return an out-of-range offset to an available page',()=>{
  assert.equal(workflow.clampPageOffset(24,24),0);
  assert.equal(workflow.clampPageOffset(24,25),24);
  assert.equal(workflow.clampPageOffset(48,25),24);
  assert.equal(workflow.clampPageOffset(24,0),0);
  assert.equal(workflow.clampPageOffset(0,100),0);
});
test('audit actions distinguish role changes, departures and revoked invitations',()=>{
  assert.equal(workbench.activityLabel('member.role'),'调整了成员权限');
  assert.equal(workbench.activityLabel('member.leave'),'退出了工作区');
  assert.equal(workbench.activityLabel('invitation.revoke'),'撤销了成员邀请');
  assert.equal(workbench.activityLabel('future.operation'),'未知操作（future.operation）');
});
