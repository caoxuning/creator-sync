import test from 'node:test';
import assert from 'node:assert/strict';
import {assertProductionDemoTarget,productionDemoState} from '../../../scripts/seed-creator-production.mjs';

test('production demo can only confirm the named synthetic cooperation between pinned acceptance workspaces',()=>{
  const coop={brand_workspace_id:'e45c2e03-643a-4ed8-89df-fc7b7fa944a5',creator_workspace_id:'9531e47c-a274-415d-8cec-8d835c8252bb',title:'新品主视觉制作 · 创作者验收演示'};
  assert.doesNotThrow(()=>assertProductionDemoTarget(coop));
  assert.throws(()=>assertProductionDemoTarget({...coop,brand_workspace_id:'845ea1f2-cf93-4a3b-88f1-bb7c49c58dd6'}));
  assert.throws(()=>assertProductionDemoTarget({...coop,creator_workspace_id:'other'}));
  assert.throws(()=>assertProductionDemoTarget({...coop,title:'真实客户的商业报价'}));
});

test('interrupted production demo cannot claim ready from task names alone, and user advancement is preserved',()=>{
  const assignees=['member','owner'];
  const project={status:'active',creator_completed_at:null,deliverables:[{id:'delivery'}],tasks:['主视觉构图与成片 · 演示','细节图与交付核对 · 演示'].map((title,index)=>({title,assignee_id:assignees[index],deliverable_id:'delivery',status:'in_progress',draft:{declared_quantity:1,media:[{id:`image-${index}`}],note:'【演示草稿】此图为视觉占位，非实际商品交付；尚未正式提交给品牌。'},submissions:[]}))};
  assert.equal(productionDemoState(project,assignees),'prepared');
  assert.throws(()=>productionDemoState({...project,tasks:project.tasks.slice(1)},assignees));
  assert.throws(()=>productionDemoState({...project,tasks:project.tasks.map((task,index)=>index===0?{...task,draft:{...task.draft,media:[]}}:task)},assignees));
  assert.throws(()=>productionDemoState({...project,tasks:project.tasks.map((task,index)=>index===0?{...task,status:'todo'}:task)},assignees));
  assert.equal(productionDemoState({...project,tasks:project.tasks.map(task=>({...task,status:'submitted',submissions:[{}]}))},assignees),'in_use');
  assert.equal(productionDemoState({...project,tasks:project.tasks.map(task=>({...task,assignee_id:'new-person'}))},assignees),'in_use');
});
