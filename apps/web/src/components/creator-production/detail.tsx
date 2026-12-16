'use client';

import Link from 'next/link';
import {useRouter,useSearchParams} from 'next/navigation';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowUpRight,CheckCheck,ClipboardList,Plus,RefreshCw} from 'lucide-react';
import {useWorkspace} from '../shell';
import {useSession} from '../session';
import {ConfirmDialog,Feedback,IconAction,Loading,LoadError} from '../ui';
import {useResource} from '@/lib/use-resource';
import {pageRequest} from '../detail-page/request';
import {money} from '@/lib/brand-workflow';
import {productionNavigationTarget} from '@/lib/production-navigation';
import {productionDraftKey,readProductionDrafts,writeProductionDrafts} from '@/lib/production-draft-cache';
import {useCooperationWrite} from '../cooperations/use-write';
import {blockerLabels,completionReady,productionPermissions,taskLabels,taskPriority} from './domain';
import {TaskArrangement} from './task-arrangement';
import {TaskWorkspace,type DirtyDraft} from './task-workspace';
import type {ProductionProject,ProductionTask} from './types';
import './production.css';
import {ExecutionViews} from '../project-execution/views';
import {CooperationTermination} from '../cooperations/termination';
import {createExecutionReadGuard,executionTaskHref} from '../project-execution/domain';

export function CreatorProjectDetail({id}:{id:string}) {
  const {workspace}=useWorkspace();
  const {user}=useSession();
  return <Detail key={`${user?.id??''}:${workspace.id}:${workspace.role}:${id}`} id={id}/>;
}

function Detail({id}:{id:string}) {
  const {workspace}=useWorkspace();
  const {user}=useSession();
  const params=useSearchParams();
  const router=useRouter();
  const base=`/workspaces/${workspace.id}/production/projects/${encodeURIComponent(id)}`;
  const href=`/app/${workspace.id}/projects/${encodeURIComponent(id)}`;
  const resource=useResource<ProductionProject>(base,true);
  const writer=useCooperationWrite();
  const [drafts,setDrafts]=useState<Record<string,DirtyDraft>>({});
  const [arranging,setArranging]=useState<ProductionTask|'new'|null>(null);
  const [completing,setCompleting]=useState(false);
  const [leaving,setLeaving]=useState<string|null>(null);
  const leaveAction=useRef<(()=>void)|null>(null);
  const executionReads=useRef(new Set<AbortController>());
  const readGuard=useRef(createExecutionReadGuard());
  const latestProject=useRef<ProductionProject|undefined>(undefined);latestProject.current=resource.data??latestProject.current;
  useEffect(()=>{const requests=executionReads.current;const guard=readGuard.current;return()=>{guard.invalidate();for(const request of requests)request.abort();requests.clear();};},[]);
  const [notice,setNotice]=useState<string|null>(null);
  const [feedbackRefreshError,setFeedbackRefreshError]=useState<string|null>(null);
  const [cacheLoaded,setCacheLoaded]=useState<string|null>(null);
  const [cacheWarning,setCacheWarning]=useState(false);
  const cacheKey=user?.id?productionDraftKey(user.id,workspace.id,id):null;
  const value=resource.data;
  const taskId=params.get('task');
  const dirty=Object.keys(drafts).length>0;
  useEffect(()=>{
    if(!cacheKey)return;
    try{setDrafts(readProductionDrafts(window.sessionStorage,cacheKey));}catch{}
    setCacheLoaded(cacheKey);
  },[cacheKey]);
  useEffect(()=>{
    if(cacheKey&&cacheLoaded===cacheKey) {
      try{setCacheWarning(!writeProductionDrafts(window.sessionStorage,cacheKey,drafts));}catch{setCacheWarning(true);}
    }
  },[cacheKey,cacheLoaded,drafts]);
  useEffect(()=>{
    if(!dirty)return;
    const beforeUnload=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
    const click=(event:MouseEvent)=>{
      if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      const anchor=event.target instanceof Element?event.target.closest('a'):null;
      if(!anchor||anchor.hasAttribute('download'))return;
      const target=productionNavigationTarget(window.location.href,anchor.href,anchor.target);
      if(!target)return;
      event.preventDefault();event.stopImmediatePropagation();leaveAction.current=null;setLeaving(target);
    };
    const navigate=(event:Event)=>{
      const next=event as CustomEvent<{href:string;proceed:()=>void}>;
      if(!productionNavigationTarget(window.location.href,next.detail.href))return;
      event.preventDefault();leaveAction.current=next.detail.proceed;setLeaving(next.detail.href);
    };
    window.addEventListener('beforeunload',beforeUnload);
    document.addEventListener('click',click,true);
    window.addEventListener('bcp:before-navigation',navigate);
    return()=>{window.removeEventListener('beforeunload',beforeUnload);document.removeEventListener('click',click,true);window.removeEventListener('bcp:before-navigation',navigate);};
  },[dirty]);
  function refresh(){writer.setError(null);setNotice(null);resource.reload();}
  async function refreshExecution(){
    const controller=new AbortController();executionReads.current.add(controller);
    const ticket=readGuard.current.begin(latestProject.current?.version??0);
    try {const next=await pageRequest<ProductionProject>(base,{signal:controller.signal,active:()=>!controller.signal.aborted&&readGuard.current.isCurrent(ticket)});if(!controller.signal.aborted&&readGuard.current.accept(ticket,next.version,latestProject.current?.version??0)){latestProject.current=next;resource.replace(next);}}
    catch(error){if(!controller.signal.aborted&&readGuard.current.isCurrent(ticket))throw error;}
    finally {executionReads.current.delete(controller);}
  }
  useEffect(()=>{
    let active=true;
    const changed=(event:Event)=>{
      const changedBase=(event as CustomEvent<{base?:string}>).detail?.base;
      if(typeof changedBase!=='string'||!changedBase.startsWith(`${base}/tasks/`)||!changedBase.includes('/submissions/'))return;
      setFeedbackRefreshError(null);
      void refreshExecution().catch(()=>{if(active)setFeedbackRefreshError('批注已保存，项目摘要刷新失败，请刷新项目后继续。');});
    };
    window.addEventListener('bcp:submission-feedback-changed',changed);
    return()=>{active=false;window.removeEventListener('bcp:submission-feedback-changed',changed);};
  },[base,resource.replace]);
  function clearDraft(task:string){setDrafts(current=>{const next={...current};delete next[task];return next;});}
  function selectTask(next:string|null) {
    const target=executionTaskHref(href,params,next,window.location.hash);
    if(taskId&&drafts[taskId]){leaveAction.current=null;setLeaving(target);return;}
    router.push(target,{scroll:false});
  }
  const leaveDialog=<ConfirmDialog open={!!leaving} title="离开未保存的制作草稿" description="离开将放弃当前项目未保存的文字和图片选择。已保存草稿及正式交付版本不受影响。" confirmLabel="放弃修改并离开" busy={writer.busy} onOpenChange={open=>{if(!open){setLeaving(null);leaveAction.current=null;}}} onConfirm={()=>{if(leaving){if(cacheKey){try{writeProductionDrafts(window.sessionStorage,cacheKey,{});}catch{}}setDrafts({});const proceed=leaveAction.current;leaveAction.current=null;if(proceed)proceed();else router.push(leaving,{scroll:false});setLeaving(null);}}}/>;
  const cacheFeedback=dirty&&cacheWarning?<Feedback error="本地临时保留不可用，请先保存草稿再离开页面。"/>:null;
  if(resource.loading||resource.error||!value)return <section className="production-page"><Link className="production-back" href={`/app/${workspace.id}/projects`}><ArrowLeft size={16}/>返回我的项目</Link>{resource.loading?<Loading label="正在加载制作项目"/>:<LoadError message={resource.error??'项目暂不可用。'} retry={refresh}/>} {dirty&&<div className="production-notice"><strong>未保存的制作草稿仍保留</strong><p>重新加载项目成功后可继续核对，不会自动覆盖。</p></div>}{cacheFeedback}{leaveDialog}</section>;
  const permissions=productionPermissions(workspace.role,user?.id??'',value);
  const selected=value.tasks.find(task=>task.id===taskId);
  const sorted=[...value.tasks].sort((a,b)=>taskPriority(a.status)-taskPriority(b.status)||a.due_date.localeCompare(b.due_date));
  const mine=sorted.filter(task=>task.assignee_id===user?.id&&!['accepted','cancelled'].includes(task.status));
  function taskUpdated(_next:ProductionTask){setNotice('任务记录已保存。');resource.reload();}
  function saveArrangement(body:Record<string,unknown>) {
    if(!arranging||!permissions.arrange)return;
    const isNew=arranging==='new';
    writer.write<ProductionTask>(isNew?`${base}/tasks`:`${base}/tasks/${arranging.id}`,body,next=>{
      setArranging(null);setNotice(isNew?'制作任务已创建。':'任务安排已保存。');resource.reload();
      if(isNew)router.push(executionTaskHref(href,params,next.id,window.location.hash),{scroll:false});
    },isNew?'POST':'PATCH');
  }
  return <section className="production-page">
    <Link className="production-back" href={`/app/${workspace.id}/projects`}><ArrowLeft size={16}/>返回我的项目</Link>
    <header className="production-heading"><div><span className="production-eyebrow">{value.brand_name} · 内容合作</span><h1>{value.title}</h1><div className="production-project-meta"><span className={`production-status production-status-${value.termination_status==='terminated'||value.status==='archived'?'cancelled':value.creator_completed_at?'accepted':'in_progress'}`}>{value.termination_status==='terminated'?'合作已终止':value.status==='archived'?'合作已归档':value.creator_completed_at?'本方已收尾':'制作进行中'}</span><span>约定交付日 {value.due_date}</span><span>{money(value.amount_minor)}</span></div></div><div className="production-actions"><Link className="button secondary" href={`/app/${workspace.id}/cooperations/${value.cooperation_id}`}>合作约定<ArrowUpRight size={16}/></Link><IconAction label="刷新制作项目详情" disabled={writer.busy||Boolean(arranging)} onClick={refresh}><RefreshCw size={18}/></IconAction></div></header>
    <Feedback error={!arranging&&!completing?writer.error??feedbackRefreshError:null} success={!writer.error?notice:null}/>
    {cacheFeedback}
    {value.termination_status==='terminated'&&<div className="production-notice" role="status"><strong>合作已终止，制作区只读</strong></div>}
    <CooperationTermination key={value.cooperation_id} base={`/workspaces/${workspace.id}/cooperations/${value.cooperation_id}`} role={workspace.role} kind={workspace.kind} title={value.title} onChanged={resource.reload}/>
    <nav className="production-section-nav" aria-label="制作项目章节"><a href="#production-deliveries">交付清单</a><Link href={`${href}/creative`}>策划与分镜</Link><a href="#production-tasks">制作任务 <span>{value.tasks.length}</span></a><a href="#production-sources">共享资料</a><Link href={`/app/${workspace.id}/library?target_kind=project&target_id=${value.id}`}>成果复用</Link><Link href={`/app/${workspace.id}/cooperations/${value.cooperation_id}/changes`}>合作变更</Link><a href="#production-closeout">收尾核对</a></nav>
    <section className="production-section" id="production-deliveries"><header className="production-section-heading"><h2>交付清单</h2><span className="production-row-meta">以品牌验收结果计数</span></header><div className="production-deliveries">{value.deliverables.map(item=><div className="production-delivery" key={item.id}><div><strong>{item.title}</strong><span>{item.accepted_quantity} / {item.required_quantity} {item.unit}已验收</span></div><progress aria-label={`${item.title} 验收进度`} max={item.required_quantity} value={item.accepted_quantity}/><span className={item.remaining_quantity?'production-remaining':'production-done'}>{item.remaining_quantity?`尚需 ${item.remaining_quantity} ${item.unit}`:'已验收齐全'}</span></div>)}</div></section>
    {workspace.role==='member'&&mine.length>0&&!selected&&<section className="production-section production-my-work"><header className="production-section-heading"><h2>分配给我的工作</h2></header>{mine.map(task=><button className="production-personal-task" key={task.id} onClick={()=>selectTask(task.id)}><span><strong>{task.title}</strong><small>{taskLabels[task.status]} · {task.due_date}</small></span><ArrowUpRight size={17}/></button>)}</section>}
    <section className="production-section" id="production-tasks"><header className="production-section-heading"><h2>制作任务</h2>{permissions.arrange&&<button className="button primary" disabled={writer.busy||!!(taskId&&drafts[taskId])} onClick={()=>{writer.setError(null);setArranging('new');}}><Plus size={16}/>新建制作任务</button>}</header>
      <ExecutionViews base={base} actor={{side:'creator',role:workspace.role,userId:user?.id??'',locked:!!value.read_only||value.status!=='active'||!!value.creator_completed_at,external:false}}
        projectVersion={value.version} dueDate={value.due_date} tasks={value.tasks} deliverables={value.deliverables} loading={resource.loading} error={resource.error}
        onRetry={refresh} onChanged={refreshExecution} onOpen={selectTask}>
      {selected?<><button className="production-back" type="button" disabled={writer.busy} onClick={()=>selectTask(null)}><ArrowLeft size={16}/>返回任务清单</button><TaskWorkspace project={value} task={selected} workspaceId={workspace.id} role={workspace.role} userId={user?.id??''} base={base} writer={writer} local={drafts[selected.id]} onEdit={draft=>setDrafts(current=>({...current,[selected.id]:draft}))} onClear={()=>clearDraft(selected.id)} onUpdated={taskUpdated} onArrange={()=>{writer.setError(null);setArranging(selected);}}/></>:<>
        {taskId&&!selected&&<Feedback error="当前任务不属于此项目，或已无法访问。"/>}
        {!sorted.length?<div className="production-empty"><ClipboardList size={26}/><p>{permissions.arrange?'尚未安排制作任务':'等待团队负责人安排制作任务'}</p></div>:<div className="production-task-list"><div className="production-task-head" aria-hidden="true"><span>任务 / 交付项</span><span>负责人</span><span>截止日期</span><span>状态</span><span/></div>{sorted.map(task=><button className="production-task-row" key={task.id} onClick={()=>selectTask(task.id)}><span><strong>{task.title}</strong><small>{value.deliverables.find(item=>item.id===task.deliverable_id)?.title} · {task.submissions.length} 个正式版本</small></span><span>{task.assignee_name??'未分配'}</span><time dateTime={task.due_date}>{task.due_date}</time><span><span className={`production-status production-status-${task.status}`}>{taskLabels[task.status]}</span></span><ArrowUpRight size={16}/></button>)}</div>}
      </>}
      </ExecutionViews>
    </section>
    <div className="production-bottom-grid">
      <section className="production-section" id="production-sources"><header className="production-section-heading"><h2>共享资料与约定</h2><span className="production-row-meta">资料版本 {value.source_version}</span></header><dl className="production-facts"><div><dt>确认范围</dt><dd>{value.scope}</dd></div>{value.shared_brief&&<><div><dt>交付要求</dt><dd>{value.shared_brief.requirements}</dd></div>{value.shared_brief.product_facts&&<div><dt>共享商品事实</dt><dd>{value.shared_brief.product_facts.name}<p>{value.shared_brief.product_facts.description}</p></dd></div>}</>}<div><dt>报价包含修改次数</dt><dd>{value.revision_limit} 次</dd></div></dl>{value.shared_media.length>0&&<div className="production-shared-media">{value.shared_media.map(image=><figure key={image.id}><a href={`/api/v1/workspaces/${workspace.id}/cooperations/${value.cooperation_id}/media/${image.id}`} target="_blank" rel="noreferrer"><img alt={image.filename} src={`/api/v1/workspaces/${workspace.id}/cooperations/${value.cooperation_id}/media/${image.id}`} width={image.width} height={image.height} loading="lazy"/></a><figcaption>{image.filename}</figcaption></figure>)}</div>}</section>
      <section className="production-section" id="production-closeout"><header className="production-section-heading"><h2>收尾核对</h2><CheckCheck size={18}/></header>{value.creator_completed_at?<div className="production-notice"><strong>本方已确认收尾</strong><p>{value.status==='archived'?'品牌已完成归档，交付历史保留。':'等待品牌核对并归档。'}</p></div>:<><ul className="production-closeout-list">{value.archive_blockers.filter(code=>code!=='creator_completion_required').map(code=><li key={code}>{blockerLabels[code]??'仍有未满足的归档条件'}</li>)}{!completionReady(value)&&!value.archive_blockers.length&&<li>等待全部制作任务与约定数量完成验收。</li>}</ul>{permissions.complete&&<button className="button primary" disabled={writer.busy||!completionReady(value)||Object.keys(drafts).length>0} onClick={()=>{writer.setError(null);setCompleting(true);}}><CheckCheck size={16}/>确认本方收尾</button>}</>}</section>
    </div>
    {arranging&&<TaskArrangement key={arranging==='new'?'new':arranging.id} project={value} task={arranging} busy={writer.busy} error={writer.error} onClose={()=>setArranging(null)} onSave={saveArrangement}/>}
    <ConfirmDialog open={completing} title="确认创作者方收尾" description={`「${value.title}」：确认本方任务及约定交付数量已全部验收。确认后本方制作区只读，品牌仍需完成最终归档。`} confirmLabel="确认本方已完成" busy={writer.busy} error={writer.error} onOpenChange={setCompleting} onConfirm={()=>{if(completionReady(value))writer.write<ProductionProject>(`${base}/complete`,{version:value.version},next=>{resource.replace(next);setCompleting(false);setNotice('本方已确认收尾，等待品牌归档。');});}}/>
    {leaveDialog}
  </section>;
}
