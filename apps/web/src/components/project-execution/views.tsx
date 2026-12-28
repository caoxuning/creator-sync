'use client';

import {usePathname,useRouter,useSearchParams} from 'next/navigation';
import {Flag,LayoutList,Columns3} from 'lucide-react';
import {useEffect,type ReactNode} from 'react';
import {useResource} from '@/lib/use-resource';
import {requestWorkspaceNavigation} from '@/lib/production-navigation';
import {tablistKeyDown} from '@/lib/tablist';
import {LoadError} from '../ui';
import {TaskBoard} from './task-board';
import {MilestonePanel} from './milestones';
import {executionQuery,phaseSummary,type ExecutionActor} from './domain';
import type {ExecutionTask,ExecutionDelivery,Milestone} from './types';
import './execution.css';

type Props={base:string;actor:ExecutionActor;projectVersion:number;dueDate:string;tasks:readonly ExecutionTask[];deliverables:readonly ExecutionDelivery[];loading:boolean;error?:string;onRetry:()=>void;onChanged:()=>void|Promise<void>;onOpen:(id:string)=>void;children:ReactNode};
export function ExecutionViews(props:Props) {
  const params=useSearchParams(),path=usePathname(),router=useRouter();
  const requested=params.get('view');
  const view=params.get('task')?'list':requested==='board'?'board':requested==='milestones'&&!props.actor.external?'milestones':'list';
  const phases=useResource<{items:Milestone[];total:number}>(!props.actor.external?`${props.base}/milestones`:null);
  useEffect(()=>{if(!props.actor.external)phases.reload();},[props.projectVersion,props.actor.external,phases.reload]);
  const rows=phases.data?.items??[];
  const summary=phaseSummary(rows);
  function change(next:string) {
    const query=executionQuery(params,next);query.delete('task');
    const href=`${path}${query.size?`?${query}`:''}${window.location.hash}`;
    requestWorkspaceNavigation(href,()=>router.push(href,{scroll:false}));
  }
  function updated(){phases.reload();return props.onChanged();}
  return <div className="execution-views">
    {rows.length>0&&view!=='milestones'&&<div className="execution-stage-summary"><span><Flag size={16}/>{summary.next?`当前阶段：${summary.next.title}`:'阶段记录已处理'}</span>{summary.next&&<time dateTime={summary.next.due_date}>目标日 {summary.next.due_date}</time>}{summary.overdue>0&&<strong>{summary.overdue} 个阶段逾期</strong>}{summary.recheck>0&&<strong>{summary.recheck} 个阶段待复核</strong>}</div>}
    <div className="execution-tabs" role="tablist" aria-label="项目任务视图" onKeyDown={tablistKeyDown}>{[{id:'list',label:'列表',icon:LayoutList},{id:'board',label:'看板',icon:Columns3},...(!props.actor.external?[{id:'milestones',label:'里程碑',icon:Flag}]:[])].map(tab=><button key={tab.id} type="button" role="tab" aria-selected={view===tab.id} onClick={()=>change(tab.id)}><tab.icon size={16}/>{tab.label}</button>)}</div>
    {view==='list'?props.children:view==='board'?<>{!props.actor.external&&phases.error&&<LoadError message={phases.error} retry={phases.reload}/>}<TaskBoard {...props} milestones={rows} onChanged={updated}/></>:<MilestonePanel base={props.base} projectVersion={props.projectVersion} dueDate={props.dueDate} locked={props.actor.locked} manager={['owner','admin'].includes(props.actor.role)} tasks={[...props.tasks]} deliverables={[...props.deliverables]} onChanged={updated}/>}
  </div>;
}
