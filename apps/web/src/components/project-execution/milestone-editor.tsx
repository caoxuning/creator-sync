'use client';

import {useId,useState,type FormEvent} from 'react';
import {Save} from 'lucide-react';
import {Feedback,Modal} from '../ui';
import type {ExecutionDelivery,ExecutionTask,Milestone} from './types';

export type MilestoneDraft=Pick<Milestone,'title'|'description'|'kind'|'due_date'|'task_ids'|'deliverable_ids'>;

export function serializeMilestone(draft:MilestoneDraft,dueDate:string,tasks:Pick<ExecutionTask,'id'>[],deliverables:Pick<ExecutionDelivery,'id'>[],originalKind?:Milestone['kind']):MilestoneDraft {
  if(!draft.title.trim()||draft.title.trim().length>120)throw Error('请填写不超过 120 字的阶段名称。');
  if(draft.description.length>4000)throw Error('阶段目标不能超过 4000 字。');
  if(!['checkpoint','acceptance'].includes(draft.kind)||originalKind&&draft.kind!==originalKind)throw Error('阶段类型创建后不能改变。');
  const date=new Date(`${draft.due_date}T00:00:00Z`);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(draft.due_date)||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==draft.due_date)throw Error('请填写有效的目标日。');
  if(dueDate&&draft.due_date>dueDate)throw Error('目标日不能晚于本单有效交期。');
  for(const [ids,available,cap,label] of [[draft.task_ids,tasks,200,'任务'],[draft.deliverable_ids,deliverables,50,'交付项']] as const){
    if(ids.length>cap||new Set(ids).size!==ids.length)throw Error(`最多关联 ${cap} 个不重复的${label}。`);
    if(ids.some(id=>!available.some(item=>item.id===id)))throw Error(`关联${label}已无法访问，请重新核对。`);
  }
  if(draft.kind==='acceptance'&&!draft.deliverable_ids.length)throw Error('验收阶段至少关联一个本单交付项。');
  return {...draft,title:draft.title.trim(),task_ids:[...draft.task_ids],deliverable_ids:[...draft.deliverable_ids]};
}

export function MilestoneEditor({milestone,dueDate,tasks,deliverables,busy,error,onClose,onReview}: {
  milestone:Milestone|null;dueDate:string;tasks:ExecutionTask[];deliverables:ExecutionDelivery[];busy:boolean;error:string|null;
  onClose:()=>void;onReview:(draft:MilestoneDraft,requestId?:string)=>void;
}) {
  const id=useId();
  const [requestId]=useState(()=>milestone?undefined:crypto.randomUUID());
  const [draft,setDraft]=useState<MilestoneDraft>(()=>milestone?{title:milestone.title,description:milestone.description,kind:milestone.kind,due_date:milestone.due_date,task_ids:[...milestone.task_ids],deliverable_ids:[...milestone.deliverable_ids]}:{title:'',description:'',kind:'checkpoint',due_date:'',task_ids:[],deliverable_ids:[]});
  const [validation,setValidation]=useState<string|null>(null);
  function submit(event:FormEvent){event.preventDefault();if(busy)return;try{const payload=serializeMilestone(draft,dueDate,tasks,deliverables,milestone?.kind);setValidation(null);onReview(payload,requestId);}catch(error){setValidation(error instanceof Error?error.message:'请核对阶段内容。');}}
  function toggle(field:'task_ids'|'deliverable_ids',value:string){setDraft(current=>({...current,[field]:current[field].includes(value)?current[field].filter(id=>id!==value):[...current[field],value]}));}
  return <Modal open title={milestone?'编辑里程碑':'新建里程碑'} description="仅本方团队可见" busy={busy} onOpenChange={open=>{if(!open)onClose();}}>
    <form className="milestone-form" onSubmit={submit}>
      <Feedback error={validation||error}/>
      <label htmlFor={`${id}-title`}>阶段名称<input id={`${id}-title`} value={draft.title} maxLength={120} required disabled={busy} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
      <div className="milestone-field"><label htmlFor={`${id}-description`}>阶段目标</label><textarea id={`${id}-description`} rows={3} value={draft.description} maxLength={4000} disabled={busy} onChange={e=>setDraft({...draft,description:e.target.value})}/></div>
      <div className="milestone-form-pair">
        <div className="milestone-field"><label htmlFor={`${id}-kind`}>阶段类型</label><select id={`${id}-kind`} value={draft.kind} disabled={busy||!!milestone} onChange={e=>setDraft({...draft,kind:e.target.value as Milestone['kind']})}><option value="checkpoint">准备核对</option><option value="acceptance">交付验收</option></select></div>
        <label htmlFor={`${id}-date`}>目标日<input id={`${id}-date`} type="date" value={draft.due_date} max={dueDate||undefined} required disabled={busy} onChange={e=>setDraft({...draft,due_date:e.target.value})}/></label>
      </div>
      <fieldset disabled={busy}><legend>参考任务 · {draft.task_ids.length}/200</legend><div className="milestone-options">
        {tasks.length?tasks.map(task=><label key={task.id}><input type="checkbox" checked={draft.task_ids.includes(task.id)} disabled={!draft.task_ids.includes(task.id)&&draft.task_ids.length>=200} onChange={()=>toggle('task_ids',task.id)}/><span>{task.title}</span></label>):<p className="muted">暂无可关联任务</p>}
        {draft.task_ids.filter(id=>!tasks.some(task=>task.id===id)).map(id=><label key={id}><input type="checkbox" checked onChange={()=>toggle('task_ids',id)}/><span>任务已无法访问（取消关联）</span></label>)}
      </div></fieldset>
      <fieldset disabled={busy}><legend>关联交付项 · {draft.deliverable_ids.length}/50</legend><div className="milestone-options">
        {deliverables.length?deliverables.map(item=><label key={item.id}><input type="checkbox" checked={draft.deliverable_ids.includes(item.id)} disabled={!draft.deliverable_ids.includes(item.id)&&draft.deliverable_ids.length>=50} onChange={()=>toggle('deliverable_ids',item.id)}/><span>{item.title} <small>已验收 {item.accepted_quantity} / {item.required_quantity} {item.unit}</small></span></label>):<p className="muted">暂无可关联交付项</p>}
        {draft.deliverable_ids.filter(id=>!deliverables.some(item=>item.id===id)).map(id=><label key={id}><input type="checkbox" checked onChange={()=>toggle('deliverable_ids',id)}/><span>交付项已无法访问（取消关联）</span></label>)}
      </div></fieldset>
      <div className="dialog-actions"><button type="button" className="button secondary" disabled={busy} onClick={onClose}>取消</button><button type="submit" className="button primary" disabled={busy}><Save size={16} aria-hidden="true"/>核对并保存</button></div>
    </form>
  </Modal>;
}
