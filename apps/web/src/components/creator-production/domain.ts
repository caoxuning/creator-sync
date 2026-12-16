type Task = {status:string;assignee_id:string|null};
type Project = {status:string;creator_completed_at:string|null;read_only?:boolean};
export const taskLabels:Record<string,string>={todo:'待开始',in_progress:'制作中',submitted:'待品牌审阅',changes_requested:'待修改',accepted:'已验收',cancelled:'已取消'};
export const decisionLabels:Record<string,string>={pending:'待品牌审阅',accepted:'已验收',changes_requested:'退回修改'};
export const blockerLabels:Record<string,string>={delivery_baseline_required:'待建立交付清单',deliveries_incomplete:'交付数量尚未验收齐全',tasks_incomplete:'仍有未结束任务',pending_changes:'仍有待处理变更',pending_disputes:'仍有未解决履约争议',handover_required:'任务负责人待交接',source_ack_required:'资料尚未核对',creator_completion_required:'待创作者确认收尾',creator_tasks_incomplete:'创作者内部任务尚未结束'};

export function productionPermissions(role:string,userId:string,project:Project,task?:Task) {
  const manager=role==='owner'||role==='admin';
  const active=project.status==='active'&&!project.creator_completed_at&&!project.read_only;
  const editable=!task||['todo','in_progress','changes_requested'].includes(task.status);
  return {arrange:manager&&active,work:active&&editable&&(manager||role==='member'&&task?.assignee_id===userId),submit:manager&&active&&editable,complete:manager&&active};
}
export function draftPayload(task:{version:number},form:{note:string;quantity:string;media:{id:string}[]}) {
  if (!/^\d{1,3}$/.test(form.quantity)||Number(form.quantity)<1||Number(form.quantity)>999||form.note.length>4000||form.media.length>10||new Set(form.media.map(item=>item.id)).size!==form.media.length) throw Error('请核对交付数量、图片和说明。');
  return {version:task.version,note:form.note,declared_quantity:Number(form.quantity),media_ids:form.media.map(item=>item.id)};
}
export function completionReady(project:Project&{tasks:{status:string}[];deliverables:{remaining_quantity:number}[];archive_blockers?:string[]}) {
  return project.status==='active'&&!project.creator_completed_at&&!project.read_only&&!project.archive_blockers?.some(code=>code!=='creator_completion_required')&&project.deliverables.length>0&&project.deliverables.every(item=>item.remaining_quantity===0)&&project.tasks.some(item=>item.status==='accepted')&&project.tasks.every(item=>['accepted','cancelled'].includes(item.status));
}
export function taskPriority(status:string) {return ({changes_requested:0,in_progress:1,todo:2,submitted:3,accepted:4,cancelled:5} as Record<string,number>)[status]??6;}
export function uploadHref(workspaceId:string,projectId:string,id:string) {
  return `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/production/projects/${encodeURIComponent(projectId)}/uploads/${encodeURIComponent(id)}`;
}
