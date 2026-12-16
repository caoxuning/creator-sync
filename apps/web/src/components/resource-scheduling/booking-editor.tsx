import {useEffect,useRef,useState} from 'react';
import {CalendarCheck,RotateCcw,Search} from 'lucide-react';
import {ConfirmDialog,Feedback,Modal} from '../ui';
import {ApiError} from '../../lib/api';
import {displayTime,interval,toShanghaiInput,kindLabels,lastOccupiedShanghaiDate} from './domain';
import {allPages,schedulingError,useSchedulingCommand} from './requests';
import type {Booking,Check,Request,Resource,TargetProject,TargetTask} from './types';

export function BookingEditor({base,request,resources,projects,booking,day,onClose,onChanged,loadError}:{base:string;request:Request;resources:Resource[];projects:TargetProject[];booking:Booking|null;day:string;onClose:()=>void;onChanged:()=>Promise<void>;loadError:string|null}) {
  const [title,setTitle]=useState(booking?.title??''),[start,setStart]=useState(booking?toShanghaiInput(booking.starts_at):`${day}T09:00`),[end,setEnd]=useState(booking?toShanghaiInput(booking.ends_at):`${day}T10:00`);
  const [selected,setSelected]=useState(booking?.resources.map(r=>r.id)??[]),[project,setProject]=useState(booking?.project?.id??''),[task,setTask]=useState(booking?.task?.id??''),[tasks,setTasks]=useState<TargetTask[]>([]),[tasksLoading,setTasksLoading]=useState(false),[taskError,setTaskError]=useState<string|null>(null);
  const [notes,setNotes]=useState(booking?.notes??''),[reason,setReason]=useState(''),[error,setError]=useState<string|null>(null),[check,setCheck]=useState<Check|null>(null),[checkedBody,setCheckedBody]=useState(''),[checking,setChecking]=useState(false),[discard,setDiscard]=useState(false);
  const [currentBooking,setCurrentBooking]=useState(booking),[historyRequired,setHistoryRequired]=useState(false),[historyRead,setHistoryRead]=useState(false),[historyLoading,setHistoryLoading]=useState(false);
  const command=useSchedulingCommand(request),live=useRef(true),checkingLatch=useRef(false),latest=useRef({resources,projects,tasks});latest.current={resources,projects,tasks};
  useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
  useEffect(()=>{
    let active=true;setTasks([]);setTaskError(null);setTasksLoading(!!project);
    if(project)void allPages<TargetTask>(request,`${base}/resource-targets/${encodeURIComponent(project)}/tasks`,100,()=>live.current&&active).then(value=>{if(active)setTasks(value);},e=>{if(active&&e.name!=='AbortError')setTaskError(schedulingError(e));}).finally(()=>{if(active)setTasksLoading(false);});
    return()=>{active=false;};
  },[base,project,request,projects]);
  const locked=command.busy||!!command.command||!!command.retry;
  function payload(){
    if(!title.trim()||title.trim().length>100)throw Error('预约名称须为 1 至 100 字。');
    if(!selected.length||selected.length>10||new Set(selected).size!==selected.length)throw Error('请选择 1 至 10 个不同资源。');
    if(notes.length>1000)throw Error('备注最多 1000 字。');
    const time=interval(start,end,7),refs=selected.map(id=>{const r=resources.find(r=>r.id===id);if(!r||r.archived||!r.eligible)throw Error('所选资源已不可预约，请刷新核对。');return {id:r.id,version:r.version};});
    const p=project?projects.find(p=>p.id===project):null,t=task?tasks.find(t=>t.id===task):null;
    if(project&&!p||task&&(!project||!t)||tasksLoading||taskError)throw Error('关联项目或任务不可用，请核对当前可执行目标。');
    const lastDay=lastOccupiedShanghaiDate(time.ends_at);
    if([p?.due_date,t?.due_date].some(d=>d&&lastDay>d))throw Error('预约不得超出关联项目或任务交期。');
    if(booking&&!reason.trim())throw Error('请填写改期说明。');
    if(currentBooking&&currentBooking.state!=='confirmed')throw Error('预约已取消，请核对最新历史。');
    if(currentBooking&&currentBooking.events.length>=99)throw Error('改期记录已达 99 次，保留最后一次记录用于取消预约。');
    return {title:title.trim(),...time,resources:refs,notes,project_version:p?.version??null,task_version:t?.version??null,...(booking?{version:currentBooking!.version,reason:reason.trim()}:{project_id:project||null,task_id:task||null})};
  }
  function invalidate(){setCheck(null);setCheckedBody('');setError(null);}
  async function readHistory(){
    if(!booking)return;setHistoryLoading(true);setHistoryRead(false);
    try{const row=await request<Booking>(`${base}/resource-bookings/${booking.id}`,{active:()=>live.current});if(live.current){setCurrentBooking(row);setHistoryRead(true);}}
    catch(e){if(live.current&&!(e instanceof Error&&e.name==='AbortError'))setError(schedulingError(e));}
    finally{if(live.current)setHistoryLoading(false);}
  }
  async function runCheck(){
    if(checkingLatch.current||locked||historyRequired)return;
    try{
      const body=payload();checkingLatch.current=true;setChecking(true);setError(null);setCheck(null);
      const result=await request<Check>(`${base}/resource-bookings/check`,{method:'POST',body:{resources:body.resources,starts_at:body.starts_at,ends_at:body.ends_at,exclude_booking_id:booking?.id??null},active:()=>live.current});
      if(live.current){setCheck(result);setCheckedBody(JSON.stringify(body));}
    }catch(e){if(live.current&&!(e instanceof Error&&e.name==='AbortError'))setError(schedulingError(e));}
    finally{if(live.current){checkingLatch.current=false;setChecking(false);}}
  }
  function review(){
    try{
      const body=payload();if(!check?.available||JSON.stringify(body)!==checkedBody)throw Error('输入已变化，请重新检查冲突。');
      const frozen=structuredClone({...body,...(!booking?{request_id:crypto.randomUUID()}:{})});
      command.propose({path:booking?`${base}/resource-bookings/${booking.id}/reschedule`:`${base}/resource-bookings`,body:frozen,label:booking?'改期':'创建预约',create:!booking,
        description:`${booking?'改期':'创建'}「${body.title}」：${displayTime(body.starts_at)} 至 ${displayTime(body.ends_at)}（Asia/Shanghai，+08:00）。资源：${selected.map(id=>resources.find(r=>r.id===id)?.name).join('、')}。关联：${projects.find(p=>p.id===project)?.title??'内部准备'}${task?' / '+tasks.find(t=>t.id===task)?.title:''}。${booking?`说明：${reason.trim()}。原时间 ${displayTime(booking.starts_at)} 至 ${displayTime(booking.ends_at)}；释放原占用，保留历史。`:''}仅记录本方登记排期，不改变任务状态、交付数量或商业约定。`,
        validate:()=>body.resources.every(ref=>latest.current.resources.some(r=>r.id===ref.id&&r.version===ref.version&&r.eligible&&!r.archived))&&(!project||latest.current.projects.some(p=>p.id===project&&p.version===body.project_version))&&(!task||latest.current.tasks.some(t=>t.id===task&&t.version===body.task_version)),
        after:()=>{onClose();void onChanged();},recover:async failure=>{invalidate();const unknown=failure!==undefined&&(!(failure instanceof ApiError)||failure.status===0||failure.status>=500);if(booking&&unknown){setHistoryRequired(true);setHistoryRead(false);}await onChanged();if(booking&&live.current)await readHistory();if(live.current){try{const result=await request<Check>(`${base}/resource-bookings/check`,{method:'POST',body:{resources:body.resources,starts_at:body.starts_at,ends_at:body.ends_at,exclude_booking_id:booking?.id??null},active:()=>live.current});setCheck(result);}catch{/* The confirmation remains blocked until explicit checking succeeds. */}}}
      });
    }catch(e){setError(schedulingError(e));}
  }
  const candidates=[...resources,...(booking?.resources.filter(r=>!resources.some(n=>n.id===r.id))??[])];
  return <>
    <Modal open title={booking?'改期预约':'新建预约'} description="时间统一为 Asia/Shanghai（+08:00）；可用仅指本团队登记时段，不代表外部日历空闲。" busy={command.busy} onOpenChange={v=>{if(!v)setDiscard(true);}}>
      <div className="rs-form">
        <Feedback error={error||taskError||loadError&&'后台刷新失败，草稿已保留。重新核对成功后再提交。'}/>
        {historyRequired&&<div className="rs-check"><p>上次改期结果未知，须先核对当前预约与历史。</p>{historyRead?<><p>当前记录：{currentBooking?.title} · {currentBooking?.state==='cancelled'?'已取消':'已确认'} · 版本 {currentBooking?.version}</p>{currentBooking?.events.map(e=><p key={e.id}>{e.actor_name} · {e.action==='cancelled'?'取消':'改期'} · {e.note} · {displayTime(e.created_at)}</p>)}</>:<p>尚未读到最新历史。</p>}<div className="rs-actions"><button className="button secondary" disabled={locked||!historyRead||historyLoading} onClick={()=>{setHistoryRequired(false);invalidate();}}>已核对历史，重新检查</button><button className="button secondary" disabled={locked||historyLoading} onClick={()=>void readHistory()}>刷新预约历史</button></div></div>}
        <fieldset disabled={locked||checking} className="rs-fields">
          <label>预约名称<input aria-label="预约名称" value={title} maxLength={100} onChange={e=>{setTitle(e.target.value);invalidate();}}/></label>
          <div className="rs-two"><label>开始时间（上海）<input aria-label="开始时间（上海）" type="datetime-local" value={start} onChange={e=>{setStart(e.target.value);invalidate();}}/></label><label>结束时间（上海）<input aria-label="结束时间（上海）" type="datetime-local" value={end} onChange={e=>{setEnd(e.target.value);invalidate();}}/></label></div>
          <fieldset className="rs-resource-picker"><legend>预约资源（{selected.length} / 10）</legend>{candidates.map(r=><label key={r.id}><input type="checkbox" aria-label={r.name} checked={selected.includes(r.id)} disabled={!selected.includes(r.id)&&(!r.eligible||r.archived||selected.length>=10)} onChange={e=>{setSelected(old=>e.target.checked?[...old,r.id]:old.filter(id=>id!==r.id));invalidate();}}/><span>{r.name}</span><small>{kindLabels[r.kind]}{!r.eligible?' · 资格失效':''}{r.archived?' · 已归档':''}</small></label>)}{!candidates.length&&<p className="muted">暂无可预约资源</p>}</fieldset>
          <div className="rs-two"><label>关联项目<select aria-label="关联项目" value={project} disabled={!!booking} onChange={e=>{setProject(e.target.value);setTask('');invalidate();}}><option value="">内部准备（不关联项目）</option>{projects.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}{booking?.project&&!projects.some(p=>p.id===booking.project!.id)&&<option value={booking.project.id}>{booking.project.title}（当前不可执行）</option>}</select></label><label>关联任务<select aria-label="关联任务" disabled={!!booking||!project||tasksLoading} value={task} onChange={e=>{setTask(e.target.value);invalidate();}}><option value="">不关联任务</option>{tasks.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}{booking?.task&&!tasks.some(t=>t.id===booking.task!.id)&&<option value={booking.task.id}>{booking.task.title}</option>}</select></label></div>
          <label>备注<textarea aria-label="备注" rows={2} maxLength={1000} value={notes} onChange={e=>{setNotes(e.target.value);invalidate();}}/></label>
          {booking&&<label>改期说明<textarea aria-label="改期说明" rows={2} maxLength={1000} value={reason} onChange={e=>{setReason(e.target.value);invalidate();}}/></label>}
        </fieldset>
        {check&&<div className="rs-check" role="status">{check.available?'检查通过，尚未预留资源。':<><strong>存在登记冲突，不能预约。</strong><ul>{check.conflicts.map(c=><li key={`${c.kind}:${c.id}:${c.resource_id}`}>{resources.find(r=>r.id===c.resource_id)?.name??'资源'} · {c.kind==='unavailability'?'登记不可用':'已确认预约'} · {c.title} · {displayTime(c.starts_at)} 至 {displayTime(c.ends_at)}</li>)}</ul></>}</div>}
        <div className="rs-actions">{command.retry?<button className="button secondary" onClick={command.replay}><RotateCcw size={16}/>重试原请求</button>:<><button className="button secondary" disabled={locked||checking||tasksLoading||!!loadError||historyRequired} onClick={()=>void runCheck()}><Search size={16}/>{checking?'正在检查':'检查冲突'}</button><button className="button primary" disabled={locked||checking||!check?.available||!checkedBody||!!loadError||historyRequired} onClick={review}><CalendarCheck size={16}/>核对预约</button></>}</div>
      </div>
    </Modal>
    {command.command&&<ConfirmDialog open title={command.command.label} description={command.command.description} confirmLabel={booking?'确认改期':'确认创建预约'} busy={command.busy} confirmDisabled={!!command.command.blocked||!!loadError&&!command.command.unknown} error={command.command.error} onOpenChange={v=>{if(!v)command.close();}} onConfirm={()=>void command.execute()}/>}
    {discard&&<ConfirmDialog open title="放弃预约草稿" description={command.retry?'创建结果尚不明确，离开将丢失原请求重放入口。请先核对日历和历史，避免重复预约。':'未提交的预约输入将被丢弃；不会保存任何预约。'} confirmLabel="确认放弃" busy={command.busy} onOpenChange={v=>{if(!v)setDiscard(false);}} onConfirm={onClose}/>}
  </>;
}
