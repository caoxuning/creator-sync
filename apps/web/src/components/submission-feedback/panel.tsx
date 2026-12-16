'use client';

import {useCallback,useEffect,useId,useRef,useState} from 'react';
import {ChevronDown,ChevronRight,Check,MessageSquare,Plus,RefreshCw,RotateCcw} from 'lucide-react';
import {ApiError,errorMessage} from '../../lib/api';
import {productionNavigationTarget} from '../../lib/production-navigation';
import {useSession} from '../session';
import {useWorkspace} from '../shell';
import {ConfirmDialog,DateText,Feedback,IconAction,Loading} from '../ui';
import {pageRequest} from '../detail-page/request';
import {ImageRegion} from './image-region';
import {VideoReview} from '../formal-video/review';
import {percentRegion,type Region} from './geometry';
import type {FeedbackWorkspace,FeedbackOut,FeedbackTarget,FeedbackStatus} from './types';
import './feedback.css';

const statusLabels={open:'待处理',addressed:'已处理',resolved:'已解决'};
const actionLabels={addressed:'标记已处理',resolved:'解决批注',open:'重新打开'};
type Command={kind:'create'|'status';body:Record<string,unknown>;itemId?:string;label:string;description:string;blocked:boolean;unknown:boolean;error:string|null};
function feedbackError(reason:unknown){
  if(!(reason instanceof ApiError))return errorMessage(reason);
  const codes:Record<string,string>={feedback_locked:'此正式版本已只读。',feedback_version_conflict:'任务、项目或批注版本已变化。',feedback_request_conflict:'原请求编号已对应另一份内容。',feedback_limit:'本版本批注或状态历史已达上限。',feedback_state_invalid:'当前侧或状态不允许此处理。',page_reference_invalid:'正式图片已失效。'};
  return codes[reason.code]??errorMessage(reason);
}
export function FeedbackPanel({base}:{base:string}){
  const {user,loading}=useSession(),{workspace}=useWorkspace();
  return <FeedbackContent key={`${base}:${user?.id??''}:${workspace.id}:${workspace.kind}:${workspace.role}:${!!loading}`} base={base} role={workspace.role} side={workspace.kind==='client'?'brand':workspace.kind==='creator'?'creator':null} signedIn={!!user&&!loading}/>;
}
function FeedbackContent({base,role,side,signedIn}:{base:string;role:string;side:'brand'|'creator'|null;signedIn:boolean}){
  const uid=useId(),[expanded,setExpanded]=useState(false),[data,setData]=useState<FeedbackWorkspace|null>(null),[loading,setLoading]=useState(false),[loadError,setLoadError]=useState<string|null>(null);
  const [kind,setKind]=useState<'image'|'block'>('image'),[resourceId,setResourceId]=useState(''),[blockId,setBlockId]=useState(''),[comment,setComment]=useState(''),[note,setNote]=useState(''),[filter,setFilter]=useState('all');
  const [fields,setFields]=useState({x:'0',y:'0',width:'100',height:'100'}),[imageReady,setImageReady]=useState(false),[imageEpoch,setImageEpoch]=useState(0);
  const [command,setCommand]=useState<Command|null>(null),[retry,setRetry]=useState<Command|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null),[expired,setExpired]=useState(!signedIn);
  const [leaving,setLeaving]=useState<{href:string;proceed:(()=>void)|null}|null>(null);
  const mounted=useRef(false),blocked=useRef(!signedIn),latch=useRef(false),latest=useRef<FeedbackWorkspace|null>(null),reader=useRef<AbortController|null>(null),readId=useRef(0),writers=useRef(new Set<AbortController>());
  const authority=!!side&&['owner','admin','member'].includes(role)&&!blocked.current;
  const canWrite=authority&&data?.side===side&&data?.can_write===true&&data.decision!=='accepted';
  const disabled=busy||loading||!!loadError||!!command||!!retry||!canWrite;
  const region=percentRegion(fields);
  function accept(next:FeedbackWorkspace){
    const old=latest.current;
    // Compare every counter before replacing capabilities, history or local state.
    if(old&&(next.submission_id!==old.submission_id||next.submission_sequence!==old.submission_sequence||next.task_version<old.task_version||next.project_version<old.project_version||old.items.some(item=>!next.items.some(candidate=>candidate.id===item.id&&candidate.version>=item.version))))return false;
    latest.current=next;setData(next);
    setCommand(current=>current&&!(current.kind==='create'&&current.unknown)&&(current.body.task_version!==next.task_version||current.body.project_version!==next.project_version||next.can_write!==true||next.side!==side)?{...current,blocked:true,error:current.error??'版本或操作权限已变化，本次确认已停用。输入保留，请取消后重新核对。'}:current);
    return true;
  }
  const refresh=useCallback(async()=>{
    if(!mounted.current||blocked.current)return;
    reader.current?.abort();const controller=new AbortController(),ticket=++readId.current;reader.current=controller;setLoading(true);setLoadError(null);
    const active=()=>mounted.current&&!blocked.current&&ticket===readId.current&&!controller.signal.aborted;
    try{const next=await pageRequest<FeedbackWorkspace>(`${base}/feedback`,{signal:controller.signal,active});if(!active())return;if(!accept(next))setLoadError('收到过期反馈版本，已保留较新内容，请重新刷新。');}
    catch(reason){if(active()){setLoadError(feedbackError(reason));if(reason instanceof ApiError&&[403,404].includes(reason.status)){latest.current=null;setData(null);setCommand(c=>c?{...c,blocked:true,error:feedbackError(reason)}:null);}}}
    finally{if(active())setLoading(false);}
  },[base]);
  useEffect(()=>{
    mounted.current=true;
    const expire=()=>{blocked.current=true;reader.current?.abort();for(const c of writers.current)c.abort();setExpired(true);setData(null);latest.current=null;setCommand(null);setRetry(null);setComment('');setNote('');setResourceId('');setBlockId('');setBusy(false);setLoading(false);setLeaving(null);};
    window.addEventListener('bcp:unauthenticated',expire);
    const pending=writers.current;
    return()=>{mounted.current=false;reader.current?.abort();for(const c of pending)c.abort();window.removeEventListener('bcp:unauthenticated',expire);};
  },[]);
  useEffect(()=>{if(expanded)void refresh();},[expanded,refresh]);
  useEffect(()=>{if(!expanded)return;const reload=()=>{void refresh();};window.addEventListener('bcp:submission-feedback-refresh',reload);return()=>window.removeEventListener('bcp:submission-feedback-refresh',reload);},[expanded,refresh]);
  const dirty=!!comment||!!note||!!retry;
  useEffect(()=>{
    if(!dirty&&!busy)return;
    const unload=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
    const click=(e:MouseEvent)=>{if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;const a=e.target instanceof Element?e.target.closest('a'):null;if(!a||a.hasAttribute('download'))return;const href=productionNavigationTarget(location.href,a.href,a.target);if(!href)return;e.preventDefault();e.stopImmediatePropagation();if(!latch.current)setLeaving({href,proceed:null});};
    const navigate=(e:Event)=>{const event=e as CustomEvent<{href:string;proceed:()=>void}>;if(!productionNavigationTarget(location.href,event.detail.href))return;e.preventDefault();if(!latch.current)setLeaving(event.detail);};
    window.addEventListener('beforeunload',unload);document.addEventListener('click',click,true);window.addEventListener('bcp:before-navigation',navigate);
    return()=>{window.removeEventListener('beforeunload',unload);document.removeEventListener('click',click,true);window.removeEventListener('bcp:before-navigation',navigate);};
  },[dirty,busy]);
  function chooseRegion(r:Region){setFields({x:String(r.x*100),y:String(r.y*100),width:String(r.width*100),height:String(r.height*100)});}
  function allowed(item:FeedbackOut,status:FeedbackStatus){
    if(!canWrite||item.events.length>=50)return false;
    if(status==='addressed')return item.author_side!==side&&item.status==='open'&&item.can_address===true;
    if(status==='resolved')return item.author_side===side&&item.status!=='resolved'&&item.can_resolve===true;
    return item.author_side===side&&item.status!=='open'&&item.can_reopen===true;
  }
  function propose(){
    if(disabled||!data||latch.current||data.items.length>=500)return;
    let target:FeedbackTarget;
    if(kind==='image'){if(!imageReady||!region||!data.images.some(i=>i.id===resourceId))return;target={kind:'image',resource_id:resourceId,...region};}
    else{if(!data.blocks.some(b=>b.id===blockId))return;target={kind:'block',block_id:blockId};}
    if(!comment.trim()||comment.trim().length>2000)return;
    setError(null);setNotice(null);setCommand({kind:'create',body:{task_version:data.task_version,project_version:data.project_version,request_id:crypto.randomUUID(),target,comment:comment.trim()},label:'添加批注',description:`向正式版本 ${data.submission_sequence} 的${kind==='image'?`图片「${data.images.find(i=>i.id===resourceId)?.name}」区域`:`区块「${data.blocks.find(b=>b.id===blockId)?.summary}」`}添加意见：「${comment.trim()}」。仅记录批注，不改变验收数量或审阅结论。`,blocked:false,unknown:false,error:null});
  }
  function proposeStatus(item:FeedbackOut,status:FeedbackStatus){
    if(disabled||latch.current||!data||!allowed(item,status))return;
    if(status==='addressed'&&!note.trim()){setError('标记已处理必须填写处理说明。');return;}
    setError(null);setNotice(null);setCommand({kind:'status',itemId:item.id,body:{task_version:data.task_version,project_version:data.project_version,version:item.version,status,note:note.trim()},label:actionLabels[status],description:`将正式版本 ${data.submission_sequence} 的批注「${item.comment}」改为${statusLabels[status]}。处理说明：「${note.trim()||'无'}」。仅追加处理记录，不改变验收数量或审阅结论。`,blocked:false,unknown:false,error:null});
  }
  async function execute(){
    const c=command,current=latest.current;
    if(!c||c.blocked||latch.current||loading||loadError||!current||!authority||current.side!==side||!mounted.current||blocked.current)return;
    const replay=c.kind==='create'&&c.unknown;
    if(!replay&&(current.task_version!==c.body.task_version||current.project_version!==c.body.project_version||!canWrite||c.kind==='status'&&!current.items.some(i=>i.id===c.itemId&&i.version===c.body.version&&allowed(i,c.body.status as FeedbackStatus)))){
      setCommand({...c,blocked:true,error:'版本或操作权限已变化，本次确认已停用。输入保留，请取消后重新核对。'});void refresh();return;
    }
    const controller=new AbortController();writers.current.add(controller);reader.current?.abort();readId.current++;setLoading(false);latch.current=true;setBusy(true);
    const active=()=>mounted.current&&!blocked.current&&!controller.signal.aborted;
    try{
      const next=await pageRequest<FeedbackWorkspace>(`${base}/feedback${c.kind==='status'?`/${encodeURIComponent(c.itemId!)}/status`:''}`,{method:'POST',body:c.body,signal:controller.signal,active});if(!active())return;
      const accepted=accept(next);setCommand(null);setRetry(null);setComment('');setNote('');setNotice(accepted?'批注记录已更新，验收数量不变。':'写入已返回，已保留更新版本，请刷新核对。');
      window.dispatchEvent(new CustomEvent('bcp:submission-feedback-changed',{detail:{base,submissionId:next.submission_id,taskVersion:next.task_version,projectVersion:next.project_version}}));
    }catch(reason){
      if(!active())return;
      const conflict=reason instanceof ApiError&&reason.status===409,denied=reason instanceof ApiError&&[403,404].includes(reason.status),unknown=!(reason instanceof ApiError)||reason.status===0||reason.status>=500;
      const recovery=conflict?' 本次确认已停用，输入保留，正在刷新。':unknown?(c.kind==='create'?' 结果尚不明确，请重试原请求。':' 结果尚不明确，正在刷新，请取消后核对处理记录。'):'';
      const next={...c,blocked:conflict||denied||unknown&&c.kind==='status',unknown:c.unknown||unknown,error:`${feedbackError(reason)}${recovery}`};
      setCommand(next);if(c.kind==='create')setRetry(unknown&&!conflict&&!denied?next:null);
      if(conflict||denied||unknown&&c.kind==='status')void refresh();
    }finally{writers.current.delete(controller);if(active()){latch.current=false;setBusy(false);}}
  }
  const selectedImage=data?.images.find(i=>i.id===resourceId),selectedBlock=data?.blocks.find(b=>b.id===blockId),visibleItems=data?.items.filter(item=>filter==='all'||item.status!=='resolved')??[];
  const canCreate=canWrite&&!disabled&&!!comment.trim()&&comment.trim().length<=2000&&data.items.length<500&&(kind==='image'?imageReady&&!!selectedImage&&!!region:!!selectedBlock);
  return <section className="submission-feedback" aria-label="交付版本批注">
    <div className="sf-heading"><button type="button" className="sf-expand" aria-expanded={expanded} aria-controls={`${uid}-content`} disabled={busy} onClick={()=>setExpanded(v=>!v)}>{expanded?<ChevronDown size={17} aria-hidden="true"/>:<ChevronRight size={17} aria-hidden="true"/>}<MessageSquare size={17} aria-hidden="true"/>批注与处理</button>{expanded&&!expired&&<IconAction label="刷新批注" disabled={loading||busy} onClick={()=>{setImageEpoch(n=>n+1);setImageReady(false);void refresh();}}><RefreshCw size={16} aria-hidden="true"/></IconAction>}</div>
    <div id={`${uid}-content`} hidden={!expanded} className="sf-body">
      {expired?<Feedback error="登录已失效，请重新登录。"/>:<>
        {loading&&<Loading label="正在加载批注"/>}<Feedback error={loadError||error} success={notice}/>
        {data&&<>
          <header className="sf-toolbar"><span>正式版本 {data.submission_sequence} · {data.items.length} 条批注</span>{!canWrite&&<span className="badge neutral">此版本只读</span>}<label className="sf-field">批注筛选<select aria-label="批注筛选" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">全部</option><option value="unresolved">未解决</option></select></label></header>
          {!!data.videos?.length&&<VideoReview key={base} base={base} videos={data.videos} disabled={disabled||data.items.length>=500} canWrite={canWrite} comment={comment} onComment={setComment} onPropose={(id,time)=>{if(disabled||latch.current||!comment.trim())return;setCommand({kind:'create',body:{task_version:data.task_version,project_version:data.project_version,request_id:crypto.randomUUID(),target:{kind:'video',resource_id:id,timestamp_ms:time},comment:comment.trim()},label:'添加时间点批注',description:`向正式版本 ${data.submission_sequence} 的 ${(time/1000).toFixed(3)} 秒添加意见：「${comment.trim()}」。不改变审阅结论或验收数量。`,blocked:false,unknown:false,error:null});}}/>}
          {!data.videos?.length&&<>
          <div className="sf-targets">
            <label className="sf-field">批注目标<select aria-label="批注目标" value={kind} disabled={busy||!!command||!!retry} onChange={e=>{setKind(e.target.value as 'image'|'block');setImageReady(false);setError(null);}}><option value="image">图片区域</option><option value="block">详情页区块</option></select></label>
            {kind==='image'?<label className="sf-field">批注图片<select aria-label="批注图片" value={resourceId} disabled={busy||!!command||!!retry} onChange={e=>{setResourceId(e.target.value);setImageReady(false);chooseRegion({x:0,y:0,width:1,height:1});}}><option value="">请选择正式图片</option>{data.images.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}</select></label>:<label className="sf-field">批注区块<select aria-label="批注区块" value={blockId} disabled={busy||!!command||!!retry} onChange={e=>setBlockId(e.target.value)}><option value="">请选择冻结区块</option>{data.blocks.map((b,index)=><option key={b.id} value={b.id}>{index+1} · {b.type} · {b.summary}</option>)}</select></label>}
          </div>
          {kind==='block'&&selectedBlock&&<p className="sf-summary">{selectedBlock.summary}</p>}
          {kind==='image'&&selectedImage&&<ImageRegion key={`${resourceId}:${imageEpoch}`} base={base} resourceId={resourceId} name={selectedImage.name} region={canWrite?region:null} items={data.items} disabled={disabled} onReady={setImageReady} onChange={chooseRegion}/>}
          {canWrite&&<div className="sf-composer">
            {kind==='image'&&<fieldset className="sf-percent" disabled={disabled||!imageReady}><legend>图片区域</legend>{([['x','区域 X (%)'],['y','区域 Y (%)'],['width','区域宽度 (%)'],['height','区域高度 (%)']] as const).map(([key,label])=><label key={key} className="sf-field">{label}<input type="number" min="0" max="100" step="any" value={fields[key]} onChange={e=>setFields(old=>({...old,[key]:e.target.value}))}/></label>)}</fieldset>}
            <label className="sf-field">批注意见<textarea aria-label="批注意见" rows={3} maxLength={2000} value={comment} disabled={disabled} onChange={e=>{setComment(e.target.value);setNotice(null);}}/></label>
            <div className="sf-actions"><button type="button" className="button primary" disabled={!canCreate} onClick={propose}><Plus size={16} aria-hidden="true"/>添加批注</button><span className="muted">{comment.length} / 2000</span></div>
          </div>}
          </>}
          {retry&&authority&&data.side===side&&<button type="button" className="button secondary" disabled={busy||loading||!!loadError} onClick={()=>setCommand(retry)}><RotateCcw size={16} aria-hidden="true"/>重试原批注请求</button>}
          {canWrite&&data.items.length>0&&<label className="sf-field">处理说明<textarea aria-label="处理说明" rows={2} value={note} maxLength={2000} disabled={disabled} onChange={e=>{setNote(e.target.value);setError(null);}}/></label>}
          <ol className="sf-items">{visibleItems.map(item=><li key={item.id} className="sf-item">
            <header className="sf-toolbar"><strong>#{data.items.indexOf(item)+1} · {statusLabels[item.status]}</strong><span>{item.author_name} · {item.author_side==='brand'?'品牌方':'创作者'}</span><DateText value={item.created_at}/></header>
            <p className="sf-comment">{item.comment}</p>
            <button type="button" className="text-link sf-location" disabled={busy||!!command||!!retry} onClick={()=>{
              if(item.target.kind==='image'){setKind('image');if(resourceId!==item.target.resource_id)setImageReady(false);setResourceId(item.target.resource_id);}
              else if(item.target.kind==='video'){window.dispatchEvent(new CustomEvent('bcp:video-seek',{detail:{base,id:item.target.resource_id,time:item.target.timestamp_ms}}));}
              else{setKind('block');setBlockId(item.target.block_id);}
            }}>{item.target.kind==='video'?`视频时间点 · ${(item.target.timestamp_ms/1000).toFixed(3)} 秒`:item.target.kind==='image'?`图片区域 · ${data.images.find(i=>i.id===(item.target.kind==='image'?item.target.resource_id:''))?.name??'正式图片'}`:`冻结区块 · ${data.blocks.find(b=>b.id===(item.target.kind==='block'?item.target.block_id:''))?.summary??'区块不可用'}`}</button>
            <div className="sf-actions">{(['addressed','resolved','open'] as const).filter(status=>allowed(item,status)).map(status=><button type="button" key={status} className="button secondary" disabled={disabled} onClick={()=>proposeStatus(item,status)}>{status==='open'?<RotateCcw size={16} aria-hidden="true"/>:<Check size={16} aria-hidden="true"/>}{actionLabels[status]}</button>)}</div>
            {item.events.length>0&&<details><summary>处理记录（{item.events.length}）</summary><ol className="sf-events">{item.events.map(event=><li key={event.id}><span>{event.actor_name} · {event.side==='brand'?'品牌方':'创作者'} · {statusLabels[event.from_status]} → {statusLabels[event.to_status]}</span><p>{event.note}</p><DateText value={event.created_at}/></li>)}</ol></details>}
          </li>)}</ol>
          {visibleItems.length===0&&<p className="muted">{filter==='all'?'暂无批注':'暂无未解决批注'}</p>}
        </>}
      </>}
    </div>
    {command&&<ConfirmDialog open title={command.label} description={command.description} confirmLabel={`确认${command.label}`} busy={busy} confirmDisabled={command.blocked||loading||!!loadError} error={command.error} onOpenChange={value=>{if(!value&&!latch.current)setCommand(null);}} onConfirm={()=>void execute()}/>}
    {leaving&&<ConfirmDialog open title="离开批注" description="未提交意见或结果未明确的原批注请求将被丢弃。是否离开当前版本？" confirmLabel="确认离开" busy={busy} onOpenChange={value=>{if(!value)setLeaving(null);}} onConfirm={()=>{if(leaving.proceed)leaving.proceed();else window.location.assign(leaving.href);}}/>}
  </section>;
}
