"use client";

import Link from 'next/link';
import {usePathname, useSearchParams} from 'next/navigation';
import {ArrowUpRight, CheckCheck, ClipboardList, Clock3} from 'lucide-react';
import type {Project, ScopeChange, Task} from '@/lib/brand-workflow';
import {taskAssigneeLabel,taskLabels} from '@/lib/brand-workflow';
import {projectAttentionTasks} from '@/lib/project-work';
import {useSession} from '../session';
import {LoadError, Loading} from '../ui';
import {useAll} from './shared';

export function ProjectNextWork({project,tasks,changes,manager,writable,canClose,onArchive}: {
  project: Project; tasks: ReturnType<typeof useAll<Task>>; changes: ReturnType<typeof useAll<ScopeChange>>;
  manager: boolean; writable: boolean; canClose: boolean; onArchive: () => void;
}) {
  const {user} = useSession();
  const pathname = usePathname();
  const params = useSearchParams();
  const archived = project.status === 'archived';
  const externalProduction = Boolean(project.scope_snapshot?.external_quote);
  const attention = projectAttentionTasks(tasks.data?.items ?? [],manager,user?.id);
  const reviewCount = tasks.data?.items.filter(task=>task.status==='submitted').length ?? project.pending_review_count;
  const pendingChanges = changes.data?.items.filter(change=>change.status==='pending').length ?? 0;
  const accepted = tasks.data?.items.filter(task=>task.status==='accepted').length ?? project.accepted_count;
  const total = tasks.data?.items.length ?? project.task_count;
  const title = archived ? '合作已归档' : canClose ? '交付完成，待收尾核对' : reviewCount && manager ? '交付已提交，等待审阅' : externalProduction ? '等待创作者推进交付' : '继续推进当前交付';
  function taskHref(task: Task) {
    const next = new URLSearchParams(params.toString());
    next.set('task',task.id);
    return `${pathname}?${next}`;
  }
  return <section className="bw-next-work" aria-label="当前工作">
    <header>
      <div><p className="bw-work-stage">合作已确认 · {archived?'归档':canClose?'收尾核对':'制作与审阅'}</p><h2>{title}</h2></div>
      <span className="bw-work-count"><CheckCheck size={15}/>{accepted} / {total} 项已验收</span>
    </header>
    {archived ? <p className="cat-muted">交付版本、审阅意见与约定保留，可继续查看历史记录。</p> : tasks.error ? <LoadError message={tasks.error} retry={tasks.reload}/> : tasks.loading ? <Loading label="正在确认待处理任务"/> : attention.length ?
      <ul className="bw-next-task-list">{attention.map(task=>{
        const verb = task.status==='submitted' ? manager&&writable?'审阅交付':'查看交付' : writable&&!externalProduction ? task.status==='changes_requested'?'处理修改':'继续制作' : '查看任务';
        return <li key={task.id} data-status={task.status}>
          <span className="bw-next-task-icon">{task.status==='submitted'?<CheckCheck size={18}/>:<ClipboardList size={18}/>}</span>
          <div><strong>{task.title}</strong><span>{taskLabels[task.status]} · {taskAssigneeLabel(task,externalProduction)} · <time dateTime={task.due_date}>{task.due_date}</time></span></div>
          <Link className="cat-button primary" href={taskHref(task)} scroll={false} aria-label={`${verb} ${task.title}`}>{verb}<ArrowUpRight size={15}/></Link>
        </li>;
      })}</ul> : canClose ? <div className="bw-work-closeout"><p>约定交付数量已齐备，任务、变更、资料核对与人员交接已满足归档条件。</p>{manager&&writable ? <button className="cat-button primary" onClick={onArchive}><CheckCheck size={16}/>核对归档</button>:<span className="cat-muted">等待负责人完成收尾核对。</span>}</div> : <p className="cat-muted">{externalProduction?'制作任务由创作者团队安排，正式提交后可在此审阅；交付齐全后还需创作者确认收尾。':project.task_count===0?'合作已确认，接下来安排交付任务。':'当前没有需要推进的交付任务，请核对任务与范围。'}<a className="text-link" href="#bw-project-tasks">{writable&&!externalProduction?'安排交付任务':'查看任务清单'}</a></p>}
    {!archived && changes.error && <LoadError message={changes.error} retry={changes.reload}/>}
    {!archived && !changes.loading && !changes.error && pendingChanges>0 && <a className="bw-work-change" href="#bw-project-changes"><Clock3 size={16}/>{pendingChanges} 项范围变更{manager&&writable?'待你确认':'等待负责人确认'}<ArrowUpRight size={14}/></a>}
  </section>;
}
