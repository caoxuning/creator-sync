import test from 'node:test';
import assert from 'node:assert/strict';
import * as domain from '../src/lib/brand-workflow.ts';

test('external production is a team responsibility, not an unassigned brand task', () => {
  assert.equal(domain.taskAssigneeLabel({assignee_name:null}, true), '外部创作者负责');
  assert.equal(domain.taskAssigneeLabel({assignee_name:'内部镜像姓名'}, true), '外部创作者负责');
});

test('internal and creator tasks retain their actual assignee or unassigned state', () => {
  assert.equal(domain.taskAssigneeLabel({assignee_name:'小林'}), '小林');
  assert.equal(domain.taskAssigneeLabel({assignee_name:null}), '未分配');
  assert.equal(domain.taskAssigneeLabel({assignee_name:''}, false), '未分配');
});
