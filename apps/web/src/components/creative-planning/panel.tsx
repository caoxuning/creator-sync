'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {Check,Eye,FileText,Link2,RefreshCw,Save,Send,Unlink} from 'lucide-react';
import {api,ApiError,errorMessage} from '../../lib/api';
import {productionNavigationTarget} from '../../lib/production-navigation';
import {useSession} from '../session';
import {useWorkspace} from '../shell';
import {ConfirmDialog,DateText,Feedback,IconAction,LoadError,Loading,Modal} from '../ui';
import {CreativeEditor,CreativePreview} from './content';
import {emptyContent,projectHref,revisionLabels,validateCreativeContent} from './domain';
import type {CreativeContent,CreativeRevision,CreativeWorkspace,TaskLink} from './types';
import './creative.css';

type Command={kind:'draft'|'submit'|'review'|'link'|'unlink';path:string;body:Record<string,unknown>;title:string;description:string;label:string;blocked:boolean;error:string|null};
const authority=(data:CreativeWorkspace)=>[data.can_edit,data.can_submit,data.can_review,data.can_link,data.locked].join(':');
function creativeError(reason:unknown){
  if(reason instanceof ApiError){
    const messages:Record<string,string>={creative_not_found:'此项目不提供策划与分镜，或当前已无法访问。',creative_version_conflict:'策划或项目版本已变化。',creative_source_conflict:'合作来源资料已变化，请核对当前来源。',creative_state_conflict:'当前方案状态不支持此操作。',creative_request_conflict:'此请求编号已对应另一份提交，不能用新内容覆盖。',creative_limit:'策划提交或关联记录已达到上限。',creative_empty:'正式提交至少需要一个脚本段或分镜。',creative_reference_invalid:'参考图已不在本合作共享范围，请重新选择。'};
    const message=messages[reason.code]??errorMessage(reason);
    return reason.status===409?`${message} 本次确认已停用，正在刷新。输入保留，请取消后重新核对。`:reason.status===0?`${message} 结果尚不明确，请在本次确认中重试。`:message;
  }
  return reason instanceof Error?reason.message:'操作未完成，请重试。';
}

export function CreativePanel({base}:{base:string}){
  const {user}=useSession(),{workspace}=useWorkspace();
  return <CreativePanelContent key={`${base}:${user?.id??''}:${workspace.id}:${workspace.role}:${workspace.kind}`} base={base} side={workspace.kind==='creator'?'creator':'brand'} role={workspace.role} signedIn={!!user}/>;
}

function CreativePanelContent({base,side,role,signedIn}:{base:string;side:'creator'|'brand';role:string;signedIn:boolean}){
  const creator=side==='creator',manager=role==='owner'||role==='admin';
  const [data,setData]=useState<CreativeWorkspace|null>(null),[loading,setLoading]=useState(true),[loadError,setLoadError]=useState<string|null>(null);
  const [draft,setDraft]=useState<CreativeContent>(emptyContent),[dirty,setDirty]=useState(false),[selected,setSelected]=useState(creator?'draft':'');
  const [command,setCommand]=useState<Command|null>(null),[busy,setBusy]=useState(false),[inputError,setInputError]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null);
  const [preview,setPreview]=useState(false),[notes,setNotes]=useState<Record<string,string>>({}),[itemId,setItemId]=useState(''),[taskId,setTaskId]=useState('');
  const [leaving,setLeaving]=useState<{href:string;proceed:(()=>void)|null}|null>(null);
  const mounted=useRef(false),lifetime=useRef(0),latch=useRef(false),reads=useRef(0),reader=useRef<AbortController|null>(null),writers=useRef(new Set<AbortController>());
  const latest=useRef<CreativeWorkspace|null>(null),localDraft=useRef(draft),baseline=useRef(JSON.stringify(emptyContent())),dirtyRef=useRef(false),blockedIdentity=useRef(!signedIn);

  function cancelRequests(){lifetime.current++;for(const request of writers.current)request.abort();writers.current.clear();latch.current=false;setBusy(false);setCommand(null);setLeaving(null);setPreview(false);}
  function accept(next:CreativeWorkspace,saved=false){
    const old=latest.current;
    // Both counters must be monotonic before updating authority, data or draft baseline.
    if(old&&(next.project_version<old.project_version||next.version<old.version))return;
    if(old&&authority(old)!==authority(next))cancelRequests();
    latest.current=next;setData(next);
    if(creator){
      const nextDraft=next.draft??emptyContent();baseline.current=JSON.stringify(nextDraft);
      if(saved||!dirtyRef.current){localDraft.current=structuredClone(nextDraft);setDraft(localDraft.current);}
      dirtyRef.current=JSON.stringify(localDraft.current)!==baseline.current;setDirty(dirtyRef.current);
    }
    setSelected(current=>current==='draft'&&creator&&(next.draft||next.can_edit&&role!=='viewer'&&!next.locked)?current:next.revisions.some(r=>r.id===current)?current:next.revisions[0]?.id??(creator?'draft':''));
  }
  const acceptRef=useRef(accept);acceptRef.current=accept;
  const refresh=useCallback(async()=>{
    if(!mounted.current||blockedIdentity.current)return;
    const sequence=++reads.current;reader.current?.abort();const controller=new AbortController();reader.current=controller;setLoading(true);setLoadError(null);
    try{
      const next=await api<CreativeWorkspace>(`${base}/creative`,{signal:controller.signal});
      if(!mounted.current||controller.signal.aborted||sequence!==reads.current||blockedIdentity.current)return;
      acceptRef.current(next);setLoading(false);
    }catch(reason){
      if(!mounted.current||controller.signal.aborted||sequence!==reads.current||blockedIdentity.current)return;
      setLoadError(creativeError(reason));setLoading(false);
      if(reason instanceof ApiError&&[401,403,404].includes(reason.status)){cancelRequests();latest.current=null;setData(null);}
    }
  },[base]);
  useEffect(()=>{
    mounted.current=true;void refresh();
    const reload=()=>{void refresh();};
    const expire=()=>{blockedIdentity.current=true;reader.current?.abort();reads.current++;cancelRequests();latest.current=null;setData(null);setLoadError('登录已失效，请重新登录。');setLoading(false);};
    window.addEventListener('bcp:creative-refresh',reload);window.addEventListener('bcp:unauthenticated',expire);
    const requests=writers.current;
    return()=>{mounted.current=false;lifetime.current++;reader.current?.abort();for(const request of requests)request.abort();requests.clear();window.removeEventListener('bcp:creative-refresh',reload);window.removeEventListener('bcp:unauthenticated',expire);};
  },[refresh]);

  const reviewNoteDirty=Object.values(notes).some(value=>value.length>0);
  useEffect(()=>{
    if(!dirty&&!busy&&!reviewNoteDirty)return;
    const unload=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
    const click=(event:MouseEvent)=>{
      if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      const anchor=event.target instanceof Element?event.target.closest('a'):null;
      if(!anchor||anchor.hasAttribute('download'))return;
      const target=productionNavigationTarget(window.location.href,anchor.href,anchor.target);
      if(!target)return;event.preventDefault();event.stopImmediatePropagation();if(!latch.current)setLeaving({href:target,proceed:null});
    };
    const navigate=(event:Event)=>{
      const next=event as CustomEvent<{href:string;proceed:()=>void}>;
      if(!productionNavigationTarget(window.location.href,next.detail.href))return;
      event.preventDefault();if(!latch.current)setLeaving({href:next.detail.href,proceed:next.detail.proceed});
    };
    window.addEventListener('beforeunload',unload);document.addEventListener('click',click,true);window.addEventListener('bcp:before-navigation',navigate);
    return()=>{window.removeEventListener('beforeunload',unload);document.removeEventListener('click',click,true);window.removeEventListener('bcp:before-navigation',navigate);};
  },[dirty,busy,reviewNoteDirty]);

  const edit=creator&&data?.can_edit&&!data.locked&&role!=='viewer';
  const submit=creator&&manager&&data?.can_submit&&!data.locked;
  const review=!creator&&manager&&data?.can_review&&!data.locked;
  const link=creator&&manager&&data?.can_link&&!data.locked;
  const unavailable=loading||!!loadError||busy;
  const revision=data?.revisions.find(r=>r.id===selected);
  const note=revision?notes[revision.id]??'':'';
  const hasDraft=creator&&(!!data?.draft||!!edit);
  const currentConfirmed=revision&&revision.id===data?.confirmed_revision_id&&revision.status==='confirmed'&&revision.source_version===data.source_version;
  let submittable=false;
  if(data?.draft&&!dirty&&data.draft_source_version===data.source_version&&data.revisions.length<50){try{validateCreativeContent(data.draft,data.references,true);submittable=true;}catch{}}
  function changeDraft(next:CreativeContent){if(!edit||latch.current||command)return;localDraft.current=next;setDraft(next);dirtyRef.current=JSON.stringify(next)!==baseline.current;setDirty(dirtyRef.current);setInputError(null);setNotice(null);}
  function propose(kind:Command['kind'],path:string,body:Record<string,unknown>,title:string,description:string,label:string){
    if(unavailable||latch.current||!latest.current||blockedIdentity.current)return;
    setInputError(null);setNotice(null);setCommand({kind,path,body:structuredClone(body),title,description,label,blocked:false,error:null});
  }
  function save(){
    if(!data||!edit)return;
    try{const content=validateCreativeContent(draft,data.references);propose('draft','/draft',{version:data.version,project_version:data.project_version,source_version:data.source_version,content},'保存策划草稿',`将保存本方私有草稿「${content.title}」：${content.sections.length} 个脚本段、${content.shots.length} 个分镜。品牌不会看到未提交的修改；已提交版本不变。`,'确认保存');}catch(reason){setInputError(creativeError(reason));}
  }
  function submitDraft(){
    if(!data?.draft||!submit||!submittable)return;
    propose('submit','/submit',{version:data.version,project_version:data.project_version,source_version:data.source_version,request_id:crypto.randomUUID()},'提交品牌审核',`将正式提交已保存的「${data.draft.title}」：${data.draft.sections.length} 个脚本段、${data.draft.shots.length} 个分镜（来源 v${data.source_version}）。品牌将看到此不可变快照，旧待审版本会被取代。方案确认不代替成果验收，也不改变费用、交期或交付数量。`,'确认提交');
  }
  function reviewRevision(decision:'confirmed'|'changes_requested'){
    if(!data||!review||!revision||revision.status!=='pending'||decision==='confirmed'&&revision.source_version!==data.source_version||decision==='changes_requested'&&!note.trim())return;
    propose('review',`/revisions/${encodeURIComponent(revision.id)}/review`,{version:data.version,project_version:data.project_version,decision,note:note.trim()},decision==='confirmed'?'确认方案':'要求修改方案',`版本 ${revision.sequence}「${revision.content.title}」将${decision==='confirmed'?'被确认为当前方案；不代表成果验收通过，不自动创建任务':'退回创作者修改，历史内容保留'}。${note.trim()?`审核说明：${note.trim()}`:''}`,decision==='confirmed'?'确认方案':'确认要求修改');
  }
  function linkTask(remove?:TaskLink){
    if(!data||!link||!revision||!currentConfirmed)return;
    const item=[...revision.content.sections,...revision.content.shots].find(item=>item.id===(remove?.item_id??itemId)),task=data.tasks.find(task=>task.id===(remove?.task_id??taskId));
    if(!item||!task||!remove&&data.task_links.length>=200)return;
    propose(remove?'unlink':'link',remove?'/links/remove':'/links',{version:data.version,project_version:data.project_version,revision_id:revision.id,item_id:item.id,task_id:task.id},remove?'解除任务关联':'关联制作任务',`将${remove?'解除':'建立'}已确认版本 ${revision.sequence} 的「${item.title}」与本方任务「${task.title}」的关联。${remove?'不会删除任务或修改确认内容':'不会新建任务、标记完成或改变验收数量'}。`,remove?'确认解除':'确认关联');
  }
  async function execute(){
    const current=latest.current;
    if(!command||command.blocked||latch.current||unavailable||!current||blockedIdentity.current)return;
    const allowed=!current.locked&&(command.kind==='draft'?creator&&current.can_edit&&role!=='viewer':command.kind==='submit'?creator&&manager&&current.can_submit:command.kind==='review'?!creator&&manager&&current.can_review:creator&&manager&&current.can_link);
    if(!allowed)return;
    // Submit may already be committed: replay its original key AND exact body, never rebase.
    if(command.kind!=='submit'&&(current.version!==command.body.version||current.project_version!==command.body.project_version)){
      setCommand({...command,blocked:true,error:'策划或项目版本已变化，本次确认已停用。输入保留，请取消后重新核对。'});void refresh();return;
    }
    const controller=new AbortController(),generation=lifetime.current;writers.current.add(controller);
    const active=()=>mounted.current&&!controller.signal.aborted&&generation===lifetime.current&&!blockedIdentity.current;
    latch.current=true;setBusy(true);setCommand({...command,error:null});
    try{
      const next=await api<CreativeWorkspace>(`${base}/creative${command.path}`,{method:'POST',body:command.body,signal:controller.signal});
      if(!active())return;
      reads.current++;reader.current?.abort();setLoading(false);setLoadError(null);acceptRef.current(next,command.kind==='draft');
      setCommand(null);setNotice(command.kind==='submit'?'已提交品牌审核。':command.kind==='draft'?'私有草稿已保存。':'策划记录已更新。');
      if(command.kind==='review')setNotes(previous=>({...previous,[revision?.id??'']:''}));
      window.dispatchEvent(new CustomEvent('bcp:creative-changed',{detail:{base}}));
    }catch(reason){
      if(!active())return;
      const conflict=reason instanceof ApiError&&reason.status===409;
      setCommand({...command,error:creativeError(reason),blocked:conflict});
      if(conflict)void refresh();
      if(reason instanceof ApiError&&[403,404].includes(reason.status)){setCommand({...command,error:creativeError(reason),blocked:true});void refresh();}
    }finally{writers.current.delete(controller);if(active()){latch.current=false;setBusy(false);}}
  }

  return <section className="creative-planning" aria-label="策划与分镜">
    <header className="creative-heading"><div><h1>策划与分镜</h1><p className="creative-label">{data?.locked?'项目已关闭，只读':creator?'本方创作草稿与对外版本':'已提交方案与审核'}</p></div><IconAction label="刷新策划" disabled={busy||loading||blockedIdentity.current} onClick={()=>void refresh()}><RefreshCw size={18}/></IconAction></header>
    <Feedback success={notice}/><Feedback error={inputError}/>
    {loadError?<LoadError message={loadError} retry={()=>void refresh()}/>:loading&&!data?<Loading label="正在读取策划与分镜"/>:null}
    {data&&<>
      <div className="creative-toolbar"><label className="creative-version-label">查看版本<select aria-label="查看版本" value={selected} disabled={busy||!!command} onChange={e=>{setSelected(e.target.value);setItemId('');setTaskId('');setInputError(null);}}>{hasDraft&&<option value="draft">本方草稿{dirty?' · 未保存':''}</option>}{!hasDraft&&!data.revisions.length&&<option value="">暂无提交版本</option>}{data.revisions.map(r=><option key={r.id} value={r.id}>版本 {r.sequence} · {revisionLabels[r.status]}{r.id===data.confirmed_revision_id?' · 当前确认':''}</option>)}</select></label><div className="creative-meta"><span>来源 v{data.source_version}</span>{data.confirmed_revision_id?<span className="creative-status creative-confirmed">已确认版本 {data.revisions.find(r=>r.id===data.confirmed_revision_id)?.sequence??'历史版本'}</span>:<span className="creative-status">尚无已确认版本</span>}{creator&&selected==='draft'&&<span role="status">{dirty?'有未保存修改':data.draft?'已保存草稿':'尚无草稿'}</span>}</div></div>
      {loading&&<p role="status" className="creative-label">正在刷新策划…</p>}
      {!data.revisions.length&&<p className="creative-empty-inline"><FileText size={18} aria-hidden="true"/>暂无提交版本</p>}
      {selected==='draft'&&hasDraft?<>
        {data.draft_source_version!==null&&data.draft_source_version!==data.source_version&&<p className="notice">草稿来源资料已变化，请重新核对内容与参考图，再保存当前草稿。</p>}
        {edit?<CreativeEditor value={draft} onChange={changeDraft} disabled={unavailable||!!command} base={base} cooperation={data.cooperation_id} references={data.references}/>:data.draft?<CreativePreview value={data.draft} base={base} cooperation={data.cooperation_id} references={data.references}/>:null}
        <footer className="creative-footer"><div className="creative-actions"><button className="button secondary" disabled={busy} onClick={()=>setPreview(true)}><Eye size={16} aria-hidden="true"/>预览草稿</button>{edit&&<button className="button primary" disabled={unavailable||!!command} onClick={save}><Save size={16} aria-hidden="true"/>保存草稿</button>}{submit&&<button className="button secondary" disabled={unavailable||!!command||!submittable} onClick={submitDraft}><Send size={16} aria-hidden="true"/>提交品牌审核</button>}</div>{submit&&<span className="creative-label">提交历史 {data.revisions.length} / 50</span>}</footer>
      </>:revision?<>
        <div className="creative-revision-meta"><span className={`creative-status creative-${revision.status}`}>版本 {revision.sequence} · {revisionLabels[revision.status]}</span><span>提交于 <DateText value={revision.created_at}/></span><span>来源 v{revision.source_version}</span>{revision.reviewed_at&&<span>审核于 <DateText value={revision.reviewed_at}/></span>}</div>
        {revision.source_version!==data.source_version&&<p className="notice">此版本依据旧来源资料，不能确认或新增任务关联。</p>}
        {revision.review_note&&<div className="creative-review-note"><span className="creative-label">审核说明</span><p className="creative-prose">{revision.review_note}</p></div>}
        <CreativePreview value={revision.content} base={base} cooperation={data.cooperation_id} references={data.references}/>
        {review&&revision.status==='pending'&&<section className="creative-review creative-band"><h2>品牌审核</h2><label className="creative-field">审核说明<textarea aria-label="审核说明" maxLength={4000} value={note} disabled={unavailable||!!command} onChange={e=>setNotes({...notes,[revision.id]:e.target.value})}/></label><div className="creative-actions"><button className="button secondary" disabled={unavailable||!!command||!note.trim()||Array.from(note.trim()).length>2000} onClick={()=>reviewRevision('changes_requested')}>要求修改</button><button className="button primary" disabled={unavailable||!!command||revision.source_version!==data.source_version||Array.from(note.trim()).length>2000} onClick={()=>reviewRevision('confirmed')}><Check size={16} aria-hidden="true"/>确认方案</button></div></section>}
        {creator&&<section className="creative-band creative-links"><h2>本方制作任务关联</h2>{link&&<><div className="creative-pair"><label>关联条目<select aria-label="关联条目" value={itemId} disabled={unavailable||!!command||!currentConfirmed} onChange={e=>setItemId(e.target.value)}><option value="">选择已确认条目</option>{revision.content.sections.map(s=><option key={s.id} value={s.id}>脚本段 · {s.title}</option>)}{revision.content.shots.map(s=><option key={s.id} value={s.id}>分镜 · {s.title}</option>)}</select></label><label>制作任务<select aria-label="制作任务" value={taskId} disabled={unavailable||!!command||!currentConfirmed} onChange={e=>setTaskId(e.target.value)}><option value="">选择本方已有任务</option>{data.tasks.map(task=><option key={task.id} value={task.id}>{task.title}</option>)}</select></label></div><button className="button secondary" disabled={unavailable||!!command||!currentConfirmed||!itemId||!taskId||data.task_links.length>=200||data.task_links.some(l=>l.revision_id===revision.id&&l.item_id===itemId&&l.task_id===taskId)} onClick={()=>linkTask()}><Link2 size={16} aria-hidden="true"/>关联任务</button></>}
          {!data.tasks.length&&<p className="creative-empty-inline">暂无本方制作任务</p>}{!data.task_links.some(l=>l.revision_id===revision.id)&&<p className="creative-empty-inline">此版本暂无任务关联</p>}
          <ul className="creative-link-list">{data.task_links.filter(l=>l.revision_id===revision.id).map(l=>{const item=[...revision.content.sections,...revision.content.shots].find(i=>i.id===l.item_id),task=data.tasks.find(t=>t.id===l.task_id);return <li key={`${l.revision_id}:${l.item_id}:${l.task_id}`}><span>{item?.title??'历史条目'}</span><span aria-hidden="true">→</span>{task?<a href={`${projectHref(base)}?task=${encodeURIComponent(task.id)}`}>{task.title}</a>:<span>任务已不可读</span>}{link&&currentConfirmed&&task&&item&&<IconAction label={`解除${item.title}与${task.title}的关联`} disabled={unavailable||!!command} onClick={()=>linkTask(l)}><Unlink size={16}/></IconAction>}</li>;})}</ul>
        </section>}
      </>:!hasDraft&&data.revisions.length===0?<div className="creative-empty"><FileText size={28} aria-hidden="true"/><p>尚未收到策划方案</p></div>:null}
    </>}
    <ConfirmDialog open={!!command} title={command?.title??''} description={command?.description??''} confirmLabel={command?.label??'确认'} error={command?.error} confirmDisabled={command?.blocked||loading||!!loadError} busy={busy} onOpenChange={open=>{if(!open&&!latch.current)setCommand(null);}} onConfirm={()=>void execute()}/>
    <ConfirmDialog open={!!leaving} title="离开未保存的策划内容" description="离开将放弃当前未保存的策划修改和审核说明。已保存草稿、提交与确认版本不受影响。" confirmLabel="放弃修改并离开" busy={busy} onOpenChange={open=>{if(!open&&!latch.current)setLeaving(null);}} onConfirm={()=>{if(latch.current||!leaving)return;const target=leaving;dirtyRef.current=false;setDirty(false);setNotes({});setLeaving(null);if(target.proceed)target.proceed();else window.location.assign(target.href);}}/>
    <Modal open={preview&&!!data} title="草稿预览" description="当前本方草稿，尚不代表正式提交版本。" onOpenChange={setPreview} busy={busy}>{data&&<CreativePreview value={draft} base={base} cooperation={data.cooperation_id} references={data.references}/>}</Modal>
  </section>;
}
