'use client';

import {useEffect,useState} from 'react';
import {ArrowUpRight,CalendarDays,GripVertical,Search,UserRound} from 'lucide-react';
import {ApiError} from '@/lib/api';
import {taskAssigneeLabel} from '@/lib/brand-workflow';
import {useCooperationWrite} from '../cooperations/use-write';
import {ConfirmDialog,Feedback,Loading,LoadError} from '../ui';
import {boardColumns,businessToday,canMoveTask,filterTasks,type ExecutionActor} from './domain';
import type {ExecutionTask,ExecutionDelivery,Milestone} from './types';
import './execution.css';

type Props={base:string;actor:ExecutionActor;tasks:readonly ExecutionTask[];deliverables:readonly ExecutionDelivery[];milestones:readonly Milestone[];loading:boolean;error?:string;onRetry:()=>void;onChanged:()=>void|Promise<void>;onOpen:(id:string)=>void};

export function TaskBoard({base,actor,tasks,deliverables,milestones,loading,error,onRetry,onChanged,onOpen}:Props) {
  const [query,setQuery]=useState('');const [assignee,setAssignee]=useState('');const [phase,setPhase]=useState('');
  const [cancelled,setCancelled]=useState(false);const [today,setToday]=useState(businessToday);
  const [move,setMove]=useState<{task:ExecutionTask;target:'todo'|'in_progress'}|null>(null);
  const [conflicted,setConflicted]=useState(false);const [fence,setFence]=useState<readonly ExecutionTask[]|null>(null);
  const write=useCooperationWrite({onError:reason=>{if(reason instanceof ApiError&&reason.status===409)setConflicted(true);}});
  const rechecking=fence===tasks;
  function refreshTasks(){void Promise.resolve(onChanged()).catch(reason=>{if(!(reason instanceof DOMException&&reason.name==='AbortError'))write.setError('操作结果请以服务端为准，任务刷新失败，请重试读取项目。');});}
  useEffect(()=>{const timer=setInterval(()=>setToday(businessToday()),60000);return()=>clearInterval(timer);},[]);
  const rows=filterTasks(tasks,{q:query,assignee,milestone:phase,cancelled},milestones);
  const people=new Map(tasks.filter(t=>t.assignee_id).map(t=>[t.assignee_id!,t.assignee_name??'未记录姓名']));
  function propose(task:ExecutionTask,target:string) {
    if(write.busy||loading||error||rechecking||!canMoveTask(actor,task,target))return;
    if(target!=='todo'&&target!=='in_progress')return;
    write.setError(null);setConflicted(false);setMove({task,target});
  }
  function close(open:boolean) {
    if(open)return;
    setMove(null);
    if(conflicted){setFence(tasks);refreshTasks();}
  }
  function column(status:string,label:string) {
    const items=rows.filter(t=>t.status===status);
    return <section className="execution-column" data-board-column={status} key={status} aria-label={label}
      onDragOver={event=>{if(!write.busy&&!rechecking){event.preventDefault();event.dataTransfer.dropEffect='move';}}}
      onDrop={event=>{event.preventDefault();const task=tasks.find(t=>t.id===event.dataTransfer.getData('text/plain'));if(task)propose(task,status);}}>
      <header><h3>{label}</h3><span>{items.length}</span></header>
      <div className="execution-cards">{!items.length?<p className="execution-empty-column">暂无任务</p>:items.map(task=>{
        const choices=boardColumns.filter(c=>canMoveTask(actor,task,c.status));
        const overdue=task.due_date<today&&!['accepted','cancelled'].includes(task.status);
        const linked=milestones.filter(m=>m.status!=='cancelled'&&m.task_ids.includes(task.id));
        return <article className="execution-card" key={task.id} data-task-id={task.id} data-overdue={overdue}
          draggable={choices.length>0&&!write.busy&&!rechecking}
          onDragStart={event=>{if(!choices.length||event.target instanceof Element&&event.target.closest('button,select,input,a')){event.preventDefault();return;}event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',task.id);}}>
          <div className="execution-card-title">{choices.length>0&&<GripVertical size={15} aria-hidden="true"/>}<button type="button" aria-label={`打开任务 ${task.title}`} onClick={()=>onOpen(task.id)}>{task.title}<ArrowUpRight size={14}/></button></div>
          <p className="execution-card-delivery">{deliverables.find(d=>d.id===task.deliverable_id)?.title??'未关联交付项'} · {task.submission_count??task.submissions?.length??0} 个交付版本</p>
          {!!linked.length&&<p className="execution-card-phase">{linked.map(m=>m.title).join(' · ')}</p>}
          {task.handover_required&&<p className="execution-card-risk">待交接负责人</p>}
          {task.source_ack_required&&<p className="execution-card-risk">待核对资料版本</p>}
          <div className="execution-card-meta"><span><UserRound size={14}/>{taskAssigneeLabel(task,actor.side==='brand'&&actor.external)}</span><time dateTime={task.due_date}><CalendarDays size={14}/>{task.due_date}{overdue?' · 逾期':''}</time></div>
          {!!choices.length&&<select aria-label={`移动任务 ${task.title}`} value="" disabled={write.busy||rechecking||loading||!!error} onChange={event=>propose(task,event.target.value)}><option value="">移动至…</option>{choices.map(c=><option key={c.status} value={c.status}>{c.label}</option>)}</select>}
        </article>;
      })}</div>
    </section>;
  }
  return <section className="execution-board" aria-label="任务看板" aria-busy={loading}>
    <div className="execution-filters"><label className="execution-search"><Search size={17}/><input aria-label="搜索看板任务" placeholder="搜索任务" value={query} onChange={e=>setQuery(e.target.value)} maxLength={120}/></label>{!(actor.side==='brand'&&actor.external)&&<select aria-label="筛选看板负责人" value={assignee} onChange={e=>setAssignee(e.target.value)}><option value="">全部负责人</option><option value="unassigned">未分配</option>{[...people].map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>}{!actor.external&&milestones.length>0&&<select aria-label="筛选看板里程碑" value={phase} onChange={e=>setPhase(e.target.value)}><option value="">全部里程碑</option>{milestones.map(m=><option key={m.id} value={m.id}>{m.title}</option>)}</select>}<label className="execution-cancelled-filter"><input type="checkbox" checked={cancelled} onChange={e=>setCancelled(e.target.checked)}/>已取消</label></div>
    <Feedback error={move?null:write.error}/>
    {loading?<Loading label="正在读取任务看板"/>:error?<LoadError message={error} retry={onRetry}/>:<div className="execution-board-scroll" tabIndex={0} aria-label="任务状态列">{cancelled?column('cancelled','已取消'):boardColumns.map(c=>column(c.status,c.label))}</div>}
    <ConfirmDialog open={!!move} onOpenChange={close} title="移动任务" description={`将“${move?.task.title??''}”从${boardColumns.find(c=>c.status===move?.task.status)?.label??'待修改'}移至${move?.target==='todo'?'待开始':'进行中'}。本次仅更新制作进度，交付和验收记录保持不变。${conflicted?'记录已变化，请取消后核对刷新内容。':''}`} confirmLabel="确认移动任务" busy={write.busy} confirmDisabled={conflicted||rechecking||loading||!!error} error={write.error} onConfirm={()=>{
      if(!move||conflicted||rechecking||!canMoveTask(actor,move.task,move.target))return;
      void write.write<ExecutionTask>(`${base}/tasks/${encodeURIComponent(move.task.id)}`,{version:move.task.version,status:move.target},()=>{setMove(null);refreshTasks();},'PATCH');
    }}/>
  </section>;
}
