'use client';

import {useState,type FormEvent} from 'react';
import {Check} from 'lucide-react';
import {Modal,Feedback} from '../ui';
import type {ProductionProject,ProductionTask} from './types';

export function TaskArrangement({project,task,busy,error,onClose,onSave}:{project:ProductionProject;task:ProductionTask|'new';busy:boolean;error:string|null;onClose:()=>void;onSave:(body:Record<string,unknown>)=>void}) {
  const existing=task==='new'?null:task;
  const [form,setForm]=useState({title:existing?.title??'',specification:existing?.specification??'',assignee_id:existing?.assignee_id??'',due_date:existing?.due_date??project.due_date,deliverable_id:existing?.deliverable_id??project.deliverables.find(item=>item.remaining_quantity>0)?.id??''});
  const set=(key:keyof typeof form,value:string)=>setForm(current=>({...current,[key]:value}));
  function submit(event:FormEvent) {
    event.preventDefault();
    const common={title:form.title,specification:form.specification,assignee_id:form.assignee_id||null,due_date:form.due_date};
    onSave(existing?{version:existing.version,...common}:{project_version:project.version,...common,deliverable_id:form.deliverable_id});
  }
  return <Modal open onOpenChange={open=>{if(!open)onClose();}} title={existing?'安排制作任务':'新建制作任务'} description={project.title} busy={busy}>
    <form className="production-form" onSubmit={submit}>
      <div className="field"><label htmlFor="production-task-title">任务名称</label><input id="production-task-title" required maxLength={120} value={form.title} onChange={e=>set('title',e.target.value)} disabled={busy}/></div>
      <div className="field"><label htmlFor="production-task-delivery">对应交付项</label><select id="production-task-delivery" required value={form.deliverable_id} onChange={e=>set('deliverable_id',e.target.value)} disabled={busy||!!existing}>{project.deliverables.map(item=><option key={item.id} value={item.id}>{item.title} · 尚需 {item.remaining_quantity} {item.unit}</option>)}</select></div>
      <div className="production-form-grid"><div className="field"><label htmlFor="production-task-assignee">制作负责人</label><select id="production-task-assignee" value={form.assignee_id} onChange={e=>set('assignee_id',e.target.value)} disabled={busy}><option value="">未分配</option>{project.members.filter(member=>member.role!=='viewer').map(member=><option key={member.user_id} value={member.user_id}>{member.name}</option>)}</select></div>
        <div className="field"><label htmlFor="production-task-date">任务截止日期</label><input id="production-task-date" type="date" required max={project.due_date} value={form.due_date} onChange={e=>set('due_date',e.target.value)} disabled={busy}/></div></div>
      <div className="field"><label htmlFor="production-task-spec">制作要求</label><textarea id="production-task-spec" rows={4} maxLength={4000} value={form.specification} onChange={e=>set('specification',e.target.value)} disabled={busy}/></div>
      <Feedback error={error}/><div className="production-actions production-form-actions"><button className="button secondary" type="button" onClick={onClose} disabled={busy}>取消</button><button className="button primary" disabled={busy}><Check size={16}/>{busy?'保存中…':existing?'确认保存安排':'确认创建任务'}</button></div>
    </form>
  </Modal>;
}
