import test from 'node:test';
import assert from 'node:assert/strict';
import {boardColumns,filterTasks,canMoveTask,executionQuery,phaseSummary,createExecutionReadGuard,executionTaskHref} from '../src/components/project-execution/domain.ts';

const task={id:'a',title:'商品主图',assignee_id:'u',assignee_name:'小林',due_date:'2028-01-10',status:'todo',version:1,deliverable_id:'d'};
const actor={side:'creator',role:'member',userId:'u',locked:false,external:false};
test('board retains five actual workflow columns and treats cancelled tasks as a separate filter',()=>{
  assert.deepEqual(boardColumns.map(c=>c.status),['todo','in_progress','submitted','changes_requested','accepted']);
  const tasks=[task,{...task,id:'b',status:'cancelled'}];
  assert.deepEqual(filterTasks(tasks,{q:'主图',assignee:'u',milestone:'',cancelled:false},[]).map(t=>t.id),['a']);
  assert.deepEqual(filterTasks(tasks,{q:'',assignee:'',milestone:'',cancelled:true},[]).map(t=>t.id),['b']);
  assert.deepEqual(filterTasks(tasks,{q:'',assignee:'',milestone:'m',cancelled:false},[{id:'m',task_ids:['a']}]).map(t=>t.id),['a']);
  assert.deepEqual(filterTasks(tasks,{q:'',assignee:'',milestone:'foreign',cancelled:false},[]),[]);
});
test('ordinary movements reuse role boundaries and cannot manufacture a submission or acceptance',()=>{
  assert.equal(canMoveTask(actor,task,'in_progress'),true);
  assert.equal(canMoveTask(actor,{...task,status:'in_progress'},'todo'),false);
  for(const role of ['owner','admin'])assert.equal(canMoveTask({...actor,role},{...task,status:'in_progress'},'todo'),true);
  assert.equal(canMoveTask({...actor,side:'brand'},task,'in_progress'),true);
  assert.equal(canMoveTask({...actor,side:'brand',external:true,role:'owner'},task,'in_progress'),false);
  assert.equal(canMoveTask({...actor,userId:'other'},task,'in_progress'),false);
  for(const target of ['accepted','submitted','changes_requested','cancelled'])assert.equal(canMoveTask({...actor,role:'owner'},task,target),false);
  for(const role of ['viewer'])assert.equal(canMoveTask({...actor,role},task,'in_progress'),false);
  assert.equal(canMoveTask({...actor,locked:true},task,'in_progress'),false);
  assert.equal(canMoveTask(actor,{...task,handover_required:true},'in_progress'),false);
  assert.equal(canMoveTask(actor,{...task,status:'accepted'},'in_progress'),false);
});
test('execution view changes keep task, filters and other query context and use an allowlisted view',()=>{
  const q=new URLSearchParams('task=a&q=商品&view=list');
  const next=executionQuery(q,'board');
  assert.equal(next.get('task'),'a');assert.equal(next.get('q'),'商品');assert.equal(next.get('view'),'board');
  assert.equal(executionQuery(q,'unknown').get('view'),null);
});
test('phase summary prioritizes active work and does not claim manually completed stages as accepted deliveries',()=>{
  const p={id:'planned',status:'planned',due_date:'2028-01-10',needs_recheck:false,overdue:true};
  const a={...p,id:'active',status:'active',due_date:'2028-01-11'};
  const done={...p,id:'done',status:'completed',overdue:false,needs_recheck:true};
  assert.equal(phaseSummary([p,a,done]).next.id,'active');
  assert.equal(phaseSummary([p,a,done]).overdue,2);
  assert.equal(phaseSummary([p,a,done]).recheck,1);
  assert.equal(phaseSummary([done]).next,null);
});
test('board search includes human assignee and related stage names',()=>{
  assert.deepEqual(filterTasks([task],{q:'小林',assignee:'',milestone:'',cancelled:false},[]).map(t=>t.id),['a']);
  assert.deepEqual(filterTasks([task],{q:'拍摄准备',assignee:'',milestone:'',cancelled:false},[{id:'m',title:'拍摄准备',task_ids:['a']}]).map(t=>t.id),['a']);
});
test('execution refresh guards reject older and out-of-order responses including after disposal',()=>{
  const guard=createExecutionReadGuard();const a=guard.begin(10),b=guard.begin(10);
  assert.equal(guard.accept(b,11,10),true);assert.equal(guard.accept(a,10,10),false);
  const c=guard.begin(11);assert.equal(guard.accept(c,10,11),false);
  const d=guard.begin(11);guard.invalidate();assert.equal(guard.accept(d,12,11),false);
});
test('execution errors are relevant only for the current live read',()=>{
  const guard=createExecutionReadGuard(),a=guard.begin(10),b=guard.begin(10);
  assert.equal(guard.isCurrent(a),false);assert.equal(guard.isCurrent(b),true);
  guard.invalidate();assert.equal(guard.isCurrent(b),false);
});
test('opening and closing creator tasks preserve the selected execution view and hash',()=>{
  const params=new URLSearchParams('view=board&q=图片');
  assert.equal(executionTaskHref('/app/w/projects/p',params,'a','#production-tasks'),'/app/w/projects/p?view=board&q=%E5%9B%BE%E7%89%87&task=a#production-tasks');
  params.set('task','a');
  assert.equal(executionTaskHref('/app/w/projects/p',params,null,'#production-tasks'),'/app/w/projects/p?view=board&q=%E5%9B%BE%E7%89%87#production-tasks');
});
