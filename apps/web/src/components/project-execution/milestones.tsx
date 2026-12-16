'use client';

import {useEffect,useId,useRef,useState} from 'react';
import {Check,Flag,Play,Plus,Pencil,RefreshCw,RotateCcw,X} from 'lucide-react';
import {api,ApiError,errorMessage} from '../../lib/api';
import {ConfirmDialog,DateText,Feedback,IconAction,LoadError,Loading,Modal} from '../ui';
import {MilestoneEditor,serializeMilestone,type MilestoneDraft} from './milestone-editor';
import type {ExecutionDelivery,ExecutionTask,Milestone} from './types';
import './milestones.css';

type Props={base:string;projectVersion:number;dueDate:string;locked:boolean;manager:boolean;tasks:ExecutionTask[];deliverables:ExecutionDelivery[];onChanged:()=>void|Promise<void>};
type Command='start'|'complete'|'cancel'|'reopen';
type Review={type:'save';draft:MilestoneDraft;row:Milestone|null;projectVersion:number;requestId?:string}|{type:'command';row:Milestone;action:Command;note:string;projectVersion:number};
const statusLabel={planned:'待开始',active:'进行中',completed:'已完成',cancelled:'已取消'};
const commandLabel={start:'开始',complete:'完成',cancel:'取消阶段',reopen:'重新打开'};
const blockers:Record<string,string>={milestone_acceptance_incomplete:'关联交付项尚未足量验收',milestone_source_unverified:'来源资料待核对'};

export function milestoneCanComplete(row:Pick<Milestone,'status'|'kind'|'can_complete'|'blockers'|'deliverable_ids'>,deliverables:Pick<ExecutionDelivery,'id'|'required_quantity'|'accepted_quantity'>[]):boolean {
  if(row.status!=='active'||!row.can_complete||row.blockers.length)return false;
  return row.kind==='checkpoint'||row.deliverable_ids.length>0&&row.deliverable_ids.every(id=>deliverables.some(item=>item.id===id&&item.accepted_quantity>=item.required_quantity));
}
function milestoneError(error:unknown){
  if(error instanceof ApiError){
    const messages:Record<string,string>={
      milestone_not_found:'里程碑不存在或已无法访问。',
      milestone_dates_conflict:'目标日晚于本单有效交期，请调整日期。',
      milestone_limit:'本单本方里程碑已达到 100 条上限（含历史记录）。',
      milestone_incomplete:'阶段尚未满足完成条件，请核对实际验收数量及来源资料；填写说明不能代替验收。',
      milestone_state_conflict:'阶段当前状态不支持此操作，请核对最新状态。',
      milestone_version_conflict:'项目或里程碑版本已变化，请核对最新版本。',
      milestone_request_conflict:'本次新建请求编号已对应另一份内容，请先核对已创建的里程碑，不能覆盖原记录。',
    };
    const cause=messages[error.code]??errorMessage(error);
    if(error.status===409)return `${cause} 本次确认已停用，里程碑和项目将重新读取。输入和说明保留，请取消本次确认，修正后重新核对。`;
    if(messages[error.code])return cause;
  }
  return errorMessage(error);
}

// Only identity/authority changes reset drafts. A refreshed project version must not.
export function MilestonePanel(props:Props){return <MilestoneContent key={`${props.base}:${props.manager}:${props.locked}`} {...props}/>;}

function MilestoneContent({base,projectVersion,dueDate,locked,manager,tasks,deliverables,onChanged}:Props){
  const noteId=useId();
  const [rows,setRows]=useState<Milestone[]>([]),[epoch,setEpoch]=useState(0),[loading,setLoading]=useState(true),[loadError,setLoadError]=useState<string|null>(null);
  const [editor,setEditor]=useState<{row:Milestone|null}|null>(null),[noteCommand,setNoteCommand]=useState<{row:Milestone;action:Exclude<Command,'start'>}|null>(null),[note,setNote]=useState('');
  const [review,setReview]=useState<Review|null>(null),[error,setError]=useState<string|null>(null),[draftError,setDraftError]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null),[conflict,setConflict]=useState(false),[busy,setBusy]=useState(false);
  const mounted=useRef(false),latch=useRef(false),controllers=useRef(new Set<AbortController>()),latest=useRef({projectVersion,onChanged});
  latest.current={projectVersion,onChanged};
  const canWrite=manager&&!locked;
  useEffect(()=>{mounted.current=true;const requests=controllers.current;return ()=>{mounted.current=false;for(const controller of requests)controller.abort();requests.clear();};},[]);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setLoadError(null);
    api<{items:Milestone[];total:number}>(`${base}/milestones`,{signal:controller.signal}).then(page=>{if(mounted.current&&!controller.signal.aborted){setRows(page.items);setLoading(false);}},error=>{if(mounted.current&&!controller.signal.aborted){setLoadError(milestoneError(error));setLoading(false);}});
    return ()=>controller.abort();
  },[base,projectVersion,epoch]);
  function refresh(){if(mounted.current)setEpoch(value=>value+1);}
  async function refreshParent(){try{await latest.current.onChanged();}catch{if(mounted.current)setNotice('里程碑写入结果以服务端为准；父项目刷新失败，请重新读取项目。');}}
  function currentRow(id:string){return rows.find(row=>row.id===id);}
  function reviewDraft(draft:MilestoneDraft,requestId?:string){
    if(!editor||!canWrite||latch.current||loading||loadError)return;
    const row=editor?.row?currentRow(editor.row.id):null;
    if(editor?.row&&(!row||!['planned','active'].includes(row.status))){setDraftError('此阶段已变化，当前草稿仍保留；只有待开始或进行中可编辑。');return;}
    if(!row&&!requestId){setDraftError('新建请求编号不可用，请重新打开编辑器。');return;}
    try{const payload=serializeMilestone(draft,dueDate,tasks,deliverables,row?.kind);setDraftError(null);setError(null);setConflict(false);setReview({type:'save',draft:payload,row:row??null,projectVersion,requestId});}catch(error){setDraftError(error instanceof Error?error.message:'请重新核对阶段内容。');}
  }
  function begin(row:Milestone,action:Command){
    if(!canWrite||latch.current||loading||loadError)return;
    setError(null);setDraftError(null);setNotice(null);setConflict(false);setNote('');
    if(action==='start')setReview({type:'command',row,action,note:'',projectVersion});
    else setNoteCommand({row,action});
  }
  function reviewNote(){
    if(!noteCommand||!canWrite||latch.current||loading||loadError||!note.trim())return;
    const row=currentRow(noteCommand.row.id),action=noteCommand.action;
    if(!row||!commandAllowed(row,action)){setDraftError('阶段状态或完成条件已变化，说明保留，请核对最新阶段。');return;}
    setError(null);setConflict(false);setDraftError(null);setReview({type:'command',row,action,note:note.trim(),projectVersion});
  }
  function commandAllowed(row:Milestone,action:Command){return action==='complete'?milestoneCanComplete(row,deliverables):action==='start'?row.status==='planned':action==='cancel'?['planned','active'].includes(row.status):['completed','cancelled'].includes(row.status);}
  async function confirm(){
    if(!review||!canWrite||latch.current||conflict||loading||loadError)return;
    // Create replay keeps its original key/body; the server may already have committed it.
    const creating=review.type==='save'&&!review.row;
    if(!creating&&review.projectVersion!==latest.current.projectVersion){setError('项目版本已变化，本次确认已停用。请取消后重新核对，当前输入保留。');setConflict(true);refresh();await refreshParent();return;}
    if(review.type==='command'&&(!commandAllowed(review.row,review.action)||(review.action!=='start'&&!review.note.trim())))return;
    const controller=new AbortController();controllers.current.add(controller);const active=()=>mounted.current&&!controller.signal.aborted;
    latch.current=true;setBusy(true);setError(null);setNotice(null);
    try{
      const target=review.row?`/${encodeURIComponent(review.row.id)}`:'';
      const payload=review.type==='save'?(review.row?{...serializeMilestone(review.draft,dueDate,tasks,deliverables,review.row.kind),project_version:review.projectVersion,version:review.row.version}:{...review.draft,project_version:review.projectVersion,request_id:review.requestId}):{project_version:review.projectVersion,version:review.row.version,note:review.note};
      await api<Milestone>(`${base}/milestones${target}${review.type==='command'?`/${review.action}`:''}`,{method:review.type==='save'&&review.row?'PATCH':'POST',body:payload,signal:controller.signal});
      if(!active())return;
      setReview(null);setEditor(null);setNoteCommand(null);setNotice('里程碑已更新');refresh();await refreshParent();
    }catch(error){if(active()){setError(milestoneError(error));if(error instanceof ApiError&&error.status===409){setConflict(true);refresh();await refreshParent();}}}
    finally{controllers.current.delete(controller);if(active()){latch.current=false;setBusy(false);}}
  }
  const pending=rows.filter(row=>['planned','active'].includes(row.status));
  const next=[...pending].sort((a,b)=>Number(b.status==='active')-Number(a.status==='active')||a.due_date.localeCompare(b.due_date))[0];
  const nearest=[...pending].sort((a,b)=>a.due_date.localeCompare(b.due_date))[0];
  const reviewTitle=review?.type==='save'?(review.row?'保存里程碑':'创建里程碑'):review?`${commandLabel[review.action]}里程碑`:'';
  const reviewDescription=review?.type==='save'?`将${review.row?'更新':'创建'}本方阶段「${review.draft.title}」，目标日 ${review.draft.due_date}，关联 ${review.draft.task_ids.length} 个参考任务、${review.draft.deliverable_ids.length} 个交付项。仅本方可见，不改变商业交期。`:review?`「${review.row.title}」将${review.action==='reopen'?'重新打开为待开始':review.action==='cancel'?'标记为已取消':review.action==='start'?'开始执行':review.row.kind==='checkpoint'?'记录负责人已核对阶段目标；不改变任务或验收数量':'记录关联交付项已满足数量验收和来源核对条件'}。${review.note?`说明：${review.note}`:''}`:'';
  return <section className="milestones" aria-label="本方里程碑">
    <header className="milestone-heading"><div><h2>本方里程碑</h2><p className="muted">仅本方团队可见{locked?' · 项目已关闭，只读':!manager?' · 只读':''}</p></div><div className="milestone-actions"><IconAction label="刷新里程碑" disabled={busy||loading} onClick={refresh}><RefreshCw size={17}/></IconAction>{canWrite&&<button type="button" className="button primary" disabled={busy||loading||!!loadError||rows.length>=100} onClick={()=>{setEditor({row:null});setDraftError(null);setNotice(null);}}><Plus size={16} aria-hidden="true"/>新建里程碑</button>}</div></header>
    <Feedback success={notice}/>
    {loading?<Loading label="正在读取里程碑"/>:loadError?<LoadError message={loadError} retry={refresh}/>:<>
      <dl className="milestone-summary"><div><dt>下一阶段</dt><dd>{next?.title??'无待推进阶段'}</dd></div><div><dt>近期目标日</dt><dd>{nearest?<time dateTime={nearest.due_date}>{nearest.due_date}</time>:'未设定'}</dd></div><div><dt>逾期</dt><dd className={pending.some(row=>row.overdue)?'milestone-risk':''}>{pending.filter(row=>row.overdue).length}</dd></div></dl>
      {!rows.length?<div className="milestone-empty"><Flag size={24} aria-hidden="true"/><p>暂无里程碑</p></div>:<ol className="milestone-list">{rows.map((row,index)=><li className="milestone-row" key={row.id}>
        <span className="milestone-index" aria-hidden="true">{String(index+1).padStart(2,'0')}</span><div className="milestone-main">
          <div className="milestone-title"><h3>{row.title}</h3><span className={`milestone-status milestone-${row.status}`}>{statusLabel[row.status]}</span><span className="muted">{row.kind==='checkpoint'?'准备核对':'交付验收'}</span></div>
          {row.description&&<p className="milestone-description">{row.description}</p>}
          <p className="milestone-meta"><time dateTime={row.due_date}>目标日 {row.due_date}</time><span>参考任务 {row.task_ids.length}</span><span>v{row.version}</span>{row.overdue&&<strong className="milestone-risk">已逾期</strong>}{row.outside_project_deadline&&<strong className="milestone-risk">超出项目交期</strong>}{row.needs_recheck&&<strong className="milestone-risk">完成条件需重新核对</strong>}</p>
          {row.deliverable_ids.length>0&&<ul className="milestone-quantities">{row.deliverable_ids.map(id=>{const item=deliverables.find(item=>item.id===id);return <li key={id}>{item?`${item.title}：已验收 ${item.accepted_quantity} / ${item.required_quantity} ${item.unit}`:'关联交付项已无法访问'}</li>;})}</ul>}
          {row.blockers.length>0&&<ul className="milestone-blockers">{row.blockers.map((code,index)=><li key={`${code}:${index}`}>{blockers[code]??'完成条件尚待核对'}</li>)}</ul>}
          {row.completion_note&&<p className="milestone-completion">{row.status==='completed'?'完成核对':'上次完成核对'}：{row.completion_note}</p>}{row.completed_at&&<p className="milestone-meta">{row.status==='completed'?'完成于 ':'上次完成于 '}<DateText value={row.completed_at}/></p>}
        </div>{canWrite&&<div className="milestone-actions milestone-row-actions">
          {['planned','active'].includes(row.status)&&<IconAction label={`编辑${row.title}`} disabled={busy} onClick={()=>{setEditor({row});setDraftError(null);setNotice(null);}}><Pencil size={16}/></IconAction>}
          {row.status==='planned'&&<IconAction label={`开始${row.title}`} disabled={busy} onClick={()=>begin(row,'start')}><Play size={16}/></IconAction>}
          {row.status==='active'&&<IconAction label={`完成${row.title}`} disabled={busy||!milestoneCanComplete(row,deliverables)} onClick={()=>begin(row,'complete')}><Check size={17}/></IconAction>}
          {['planned','active'].includes(row.status)?<IconAction label={`取消阶段${row.title}`} disabled={busy} onClick={()=>begin(row,'cancel')}><X size={17}/></IconAction>:<IconAction label={`重新打开${row.title}`} disabled={busy} onClick={()=>begin(row,'reopen')}><RotateCcw size={16}/></IconAction>}
        </div>}
      </li>)}</ol>}
      {rows.length>=100&&<p className="muted">本单本方里程碑已达 100 条上限（含历史记录）</p>}
    </>}
    {editor&&canWrite&&<MilestoneEditor key={editor.row?.id??'new'} milestone={editor.row} dueDate={dueDate} tasks={tasks} deliverables={deliverables} busy={busy||!!review} error={draftError} onClose={()=>{if(!latch.current)setEditor(null);}} onReview={reviewDraft}/>}
    {noteCommand&&canWrite&&<Modal open title={noteCommand.action==='complete'?'完成里程碑':noteCommand.action==='cancel'?'取消里程碑':'重新打开里程碑'} description={`「${noteCommand.row.title}」${noteCommand.action==='complete'&&noteCommand.row.kind==='checkpoint'?'：由负责人明确确认阶段目标已核对；不改变任务或验收数量。':'：填写本次操作的原因或核对结果。'}`} busy={busy||!!review} onOpenChange={open=>{if(!open&&!latch.current)setNoteCommand(null);}}>
      <form className="milestone-form" onSubmit={event=>{event.preventDefault();reviewNote();}}><Feedback error={draftError}/><div className="milestone-field"><label htmlFor={noteId}>{noteCommand.action==='complete'?'核对说明':'操作原因'}</label><textarea id={noteId} value={note} rows={4} maxLength={4000} required disabled={busy} onChange={event=>setNote(event.target.value)}/></div><div className="dialog-actions"><button type="button" className="button secondary" disabled={busy} onClick={()=>setNoteCommand(null)}>取消</button><button type="submit" className="button primary" disabled={busy||loading||!!loadError||!note.trim()}>核对并继续</button></div></form>
    </Modal>}
    {review&&canWrite&&<ConfirmDialog open title={reviewTitle} description={reviewDescription} confirmLabel={review.type==='save'?(review.row?'确认保存':'确认创建'):`确认${commandLabel[review.action]}`} busy={busy} error={error} confirmDisabled={conflict||loading||!!loadError} onOpenChange={open=>{if(!open&&!latch.current){setReview(null);setError(null);}}} onConfirm={()=>void confirm()}/>}
  </section>;
}
