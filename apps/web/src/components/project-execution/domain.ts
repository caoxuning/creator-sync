import type {ExecutionTask} from './types';

export const boardColumns=[
  {status:'todo',label:'待开始'},
  {status:'in_progress',label:'进行中'},
  {status:'submitted',label:'待审核'},
  {status:'changes_requested',label:'待修改'},
  {status:'accepted',label:'已验收'},
] as const;

export type ExecutionActor={side:'brand'|'creator';role:string;userId:string;locked:boolean;external:boolean};
export function canMoveTask(actor:ExecutionActor,task:ExecutionTask,target:string):boolean {
  if(actor.locked||actor.external||actor.role==='viewer'||task.handover_required||target===task.status)return false;
  if(!['todo','in_progress'].includes(target)||!['todo','in_progress','changes_requested'].includes(task.status))return false;
  if(task.status==='changes_requested'&&target!=='in_progress')return false;
  if(actor.side==='brand')return ['owner','admin','member'].includes(actor.role);
  if(['owner','admin'].includes(actor.role))return true;
  return actor.role==='member'&&task.assignee_id===actor.userId&&target==='in_progress';
}

export function filterTasks<T extends ExecutionTask>(tasks:readonly T[],filter:{q:string;assignee:string;milestone:string;cancelled:boolean},milestones:readonly {id:string;title?:string;task_ids:string[]}[]):T[] {
  const query=filter.q.trim().toLocaleLowerCase();
  const phase=filter.milestone?milestones.find(item=>item.id===filter.milestone):null;
  return tasks.filter(task=>
    (filter.cancelled?task.status==='cancelled':task.status!=='cancelled')&&
    (!query||[task.title,task.assignee_name??'',...milestones.filter(m=>m.task_ids.includes(task.id)).map(m=>m.title??'')].some(text=>text.toLocaleLowerCase().includes(query)))&&
    (!filter.assignee||(filter.assignee==='unassigned'?task.assignee_id===null:task.assignee_id===filter.assignee))&&
    (!filter.milestone||!!phase?.task_ids.includes(task.id))
  );
}

export function executionQuery(params:Pick<URLSearchParams,'toString'>,view:string) {
  const next=new URLSearchParams(params.toString());
  if(['board','milestones'].includes(view))next.set('view',view);else next.delete('view');
  return next;
}

type Phase={status:string;due_date:string;needs_recheck:boolean;overdue:boolean};
export function phaseSummary<T extends Phase>(phases:readonly T[]) {
  const pending=phases.filter(p=>['planned','active'].includes(p.status)).sort((a,b)=>Number(b.status==='active')-Number(a.status==='active')||a.due_date.localeCompare(b.due_date));
  return {next:pending[0]??null,overdue:phases.filter(p=>p.overdue).length,recheck:phases.filter(p=>p.needs_recheck).length};
}

export function businessToday() {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
}

export function createExecutionReadGuard(){
  let sequence=0,floor=0;
  return {
    begin(version:number){floor=Math.max(floor,version);return ++sequence;},
    isCurrent(ticket:number){return ticket===sequence;},
    accept(ticket:number,version:number,currentVersion:number){if(ticket!==sequence||version<Math.max(floor,currentVersion))return false;floor=version;return true;},
    invalidate(){sequence++;},
  };
}

export function executionTaskHref(path:string,params:Pick<URLSearchParams,'toString'>,id:string|null,hash:string){
  const next=new URLSearchParams(params.toString());if(id)next.set('task',id);else next.delete('task');
  return `${path}${next.size?`?${next}`:''}${hash}`;
}
