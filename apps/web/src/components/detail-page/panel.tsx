'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {Download,Eye,FolderOpen,RefreshCw,Save,Send} from 'lucide-react';
import {ApiError,errorMessage} from '../../lib/api';
import {productionNavigationTarget} from '../../lib/production-navigation';
import {useSession} from '../session';
import {useWorkspace} from '../shell';
import {ConfirmDialog,DateText,Feedback,IconAction,LoadError,Loading,Modal} from '../ui';
import {PageEditor,PagePreview} from './content';
import {ImagePicker} from './images';
import {TaskEvidencePanel} from '../task-evidence/panel';
import {emptyContent,isMonotonic,validatePageContent} from './domain';
import {pageRequest} from './request';
import type {PageContent,PageImageOut,PageVersionOut,PageWorkspace} from './types';
import {artifactSubmitBody,canSubmitArtifact} from '../page-artifacts/domain';
import type {ArtifactWorkspace} from '../page-artifacts/types';
import type {BlockGenerationProvider} from './block-generation';
import {BlockGenerationPanel} from './generation-panel';
import './detail-page.css';
import '../page-artifacts/artifact.css';

type Command={kind:'draft'|'snapshot'|'restore'|'submit';body:Record<string,unknown>;title:string;description:string;label:string;blocked:boolean;unknown:boolean;error:string|null;content?:PageContent;versionId?:string};
const authority=(data:ArtifactWorkspace)=>[data.can_edit,data.can_snapshot,data.can_submit===true,data.locked,data.cooperation_id,data.source_version].join(':');
function pageError(reason:unknown){
  if(!(reason instanceof ApiError))return reason instanceof Error?reason.message:'操作未完成，请重试。';
  const messages:Record<string,string>={page_not_found:'详情页不存在或已无法访问。',page_delivery_required:'此任务不是详情页交付类型。',page_version_conflict:'文档、任务或项目版本已变化。',page_source_conflict:'合作来源资料已变化，请重新核对图片与内容。',page_request_conflict:'此请求编号已对应另一份保存版本。',page_reference_invalid:'图片不在当前授权范围或文件已失效，请重新选择。',page_empty:'保存版本至少需要一个区块。',page_snapshot_limit:'保存版本已达到 50 份上限。',page_export_limit:'版本图片合计超过 24 MiB，无法导出。'};
  const message=messages[reason.code]??errorMessage(reason);
  return reason.status===409?`${message} 本次确认已停用，正在刷新。输入保留，请取消后重新核对。`:reason.status===0||reason.status>=500?`${message} 结果尚不明确，请重试原请求。`:message;
}
export function DetailPagePanel({base,taskId,generationProvider}:{base:string;taskId:string;generationProvider?:BlockGenerationProvider}){
  const {user}=useSession(),{workspace}=useWorkspace();
  return <DetailPageContent key={`${base}:${taskId}:${user?.id??''}:${workspace.id}:${workspace.role}:${workspace.kind}`} base={base} taskId={taskId} scope={`${endpointScope(base,taskId)}:${user?.id??''}:${workspace.role}`} role={workspace.role} creator={workspace.kind==='creator'} signedIn={!!user} generationProvider={generationProvider}/>;
}
const endpointScope=(base:string,taskId:string)=>`${base}/tasks/${encodeURIComponent(taskId)}/page`;
function DetailPageContent({base,taskId,scope,role,creator,signedIn,generationProvider}:{base:string;taskId:string;scope:string;role:string;creator:boolean;signedIn:boolean;generationProvider?:BlockGenerationProvider}){
  const endpoint=`${base}/tasks/${encodeURIComponent(taskId)}/page`;
  const [data,setData]=useState<ArtifactWorkspace|null>(null),[loading,setLoading]=useState(true),[loadError,setLoadError]=useState<string|null>(null);
  const [draft,setDraft]=useState<PageContent>(emptyContent),[dirty,setDirty]=useState(false),[selected,setSelected]=useState('draft'),[compare,setCompare]=useState('');
  const [command,setCommand]=useState<Command|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState<string|null>(null),[error,setError]=useState<string|null>(null);
  const [preview,setPreview]=useState(false),[picker,setPicker]=useState<string|null>(null),[leaving,setLeaving]=useState<{href:string;proceed:(()=>void)|null}|null>(null);
  const [submitNote,setSubmitNote]=useState('');
  const mounted=useRef(false),generation=useRef(0),latch=useRef(false),reads=useRef(0),reader=useRef<AbortController|null>(null),writers=useRef(new Set<AbortController>()),blocked=useRef(!signedIn||!creator);
  const latest=useRef<ArtifactWorkspace|null>(null),local=useRef(draft),baseline=useRef(JSON.stringify(emptyContent())),dirtyRef=useRef(false),snapshotRetry=useRef<Command|null>(null),submitRetry=useRef<Command|null>(null);
  function invalidate(preserveSubmit=false,keepRejectedSubmit=false){generation.current++;for(const controller of writers.current)controller.abort();writers.current.clear();latch.current=false;snapshotRetry.current=null;if(!preserveSubmit)submitRetry.current=null;setBusy(false);setCommand(current=>current?.kind==='submit'&&(preserveSubmit&&current.unknown||keepRejectedSubmit&&current.blocked)?current:null);setPreview(false);setPicker(null);setLeaving(null);setNotice(null);setError(null);}
  function accept(next:ArtifactWorkspace,saved=false){
    // Reject every regressing coordinate before touching authority or the saved baseline.
    if(!isMonotonic(latest.current,next))return false;
    if(latest.current&&authority(latest.current)!==authority(next))invalidate(!!submitRetry.current?.unknown&&latest.current.cooperation_id===next.cooperation_id&&latest.current.source_version===next.source_version,true);
    latest.current=next;setData(next);
    const nextDraft=next.draft??emptyContent();baseline.current=JSON.stringify(nextDraft);
    if(saved||!dirtyRef.current){local.current=structuredClone(nextDraft);setDraft(local.current);}
    dirtyRef.current=JSON.stringify(local.current)!==baseline.current;setDirty(dirtyRef.current);
    setSelected(current=>current==='draft'?current:next.versions.some(v=>v.id===current)?current:next.versions[0]?.id??'draft');
    if(!next.draft&&!next.can_edit&&next.versions.length)setSelected(current=>current==='draft'?next.versions[0].id:current);
    setCompare(current=>next.versions.some(v=>v.id===current)?current:'');return true;
  }
  const acceptRef=useRef(accept);acceptRef.current=accept;
  const refresh=useCallback(async()=>{
    if(!mounted.current||blocked.current)return;
    const ticket=++reads.current;reader.current?.abort();const controller=new AbortController();reader.current=controller;setLoading(true);setLoadError(null);
    try{
      const next=await pageRequest<ArtifactWorkspace>(endpoint,{signal:controller.signal,active:()=>mounted.current&&ticket===reads.current&&!blocked.current});
      if(!mounted.current||controller.signal.aborted||ticket!==reads.current||blocked.current)return;
      acceptRef.current(next);setLoading(false);
    }catch(reason){
      if(!mounted.current||controller.signal.aborted||ticket!==reads.current||blocked.current)return;
      setLoadError(pageError(reason));setLoading(false);
      if(reason instanceof ApiError&&[401,403,404].includes(reason.status)){invalidate();latest.current=null;setData(null);local.current=emptyContent();setDraft(local.current);baseline.current=JSON.stringify(local.current);dirtyRef.current=false;setDirty(false);}
    }
  },[endpoint]);
  useEffect(()=>{
    mounted.current=true;if(!blocked.current)void refresh();else setLoading(false);
    const reload=()=>{void refresh();};
    const expire=()=>{blocked.current=true;reader.current?.abort();reads.current++;invalidate();latest.current=null;setData(null);local.current=emptyContent();setDraft(local.current);baseline.current=JSON.stringify(local.current);dirtyRef.current=false;setDirty(false);setLoadError('登录已失效，请重新登录。');setLoading(false);};
    window.addEventListener('bcp:detail-page-refresh',reload);window.addEventListener('bcp:unauthenticated',expire);
    const requests=writers.current;
    return()=>{mounted.current=false;generation.current++;reader.current?.abort();for(const controller of requests)controller.abort();requests.clear();window.removeEventListener('bcp:detail-page-refresh',reload);window.removeEventListener('bcp:unauthenticated',expire);};
  },[refresh]);
  useEffect(()=>{
    if(!dirty&&!busy)return;
    const unload=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
    const click=(event:MouseEvent)=>{
      if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      const anchor=event.target instanceof Element?event.target.closest('a'):null;if(!anchor||anchor.hasAttribute('download'))return;
      const target=productionNavigationTarget(window.location.href,anchor.href,anchor.target);if(!target)return;
      event.preventDefault();event.stopImmediatePropagation();if(!latch.current)setLeaving({href:target,proceed:null});
    };
    const navigate=(event:Event)=>{const next=event as CustomEvent<{href:string;proceed:()=>void}>;if(!productionNavigationTarget(window.location.href,next.detail.href))return;event.preventDefault();if(!latch.current)setLeaving({href:next.detail.href,proceed:next.detail.proceed});};
    window.addEventListener('beforeunload',unload);document.addEventListener('click',click,true);window.addEventListener('bcp:before-navigation',navigate);
    return()=>{window.removeEventListener('beforeunload',unload);document.removeEventListener('click',click,true);window.removeEventListener('bcp:before-navigation',navigate);};
  },[dirty,busy]);
  const edit=creator&&role!=='viewer'&&!!data?.can_edit&&!data.locked&&!blocked.current;
  const snapshot=creator&&role!=='viewer'&&!!data?.can_snapshot&&!data.locked&&!blocked.current;
  const unavailable=busy||loading||!!loadError||blocked.current;
  const revision=data?.versions.find(v=>v.id===selected),other=data?.versions.find(v=>v.id===compare);
  const manager=creator&&(role==='owner'||role==='admin');
  const canSubmit=canSubmitArtifact(data,revision,role,dirty,unavailable);
  let canSnapshot=false;
  if(snapshot&&data?.draft&&!dirty&&data.draft_source_version===data.source_version&&data.versions.length<50){try{validatePageContent(data.draft,true);canSnapshot=true;}catch{}}
  function change(next:PageContent){if(!edit||latch.current||command||loading||loadError)return;local.current=next;setDraft(next);dirtyRef.current=JSON.stringify(next)!==baseline.current;setDirty(dirtyRef.current);setError(null);setNotice(null);}
  const counters=(value:PageWorkspace)=>({version:value.version,task_version:value.task_version,project_version:value.project_version,source_version:value.source_version});
  function propose(kind:Command['kind']){
    if(unavailable||latch.current||!data)return;setError(null);setNotice(null);
    try{
      if(kind==='draft'&&edit){const content=validatePageContent(local.current);setCommand({kind,body:{...counters(data),content},title:'保存详情页草稿',description:`将保存本方私有草稿「${content.title}」，共 ${content.blocks.length} 个区块。历史版本不变，不改变任务状态或验收数量。`,label:'确认保存',blocked:false,unknown:false,error:null});}
      if(kind==='snapshot'&&snapshot&&(canSnapshot||snapshotRetry.current))setCommand(snapshotRetry.current??{kind,body:{...counters(data),request_id:crypto.randomUUID()},title:'保存详情页版本',description:`将把已保存草稿「${data.draft?.title}」冻结为私有版本。图片将核验授权及摘要；不向品牌正式提交，不改变任务状态或验收数量。`,label:'确认保存版本',blocked:false,unknown:false,error:null});
      if(kind==='restore'&&edit&&revision)setCommand({kind,body:counters(data),content:structuredClone(revision.content),title:'载入历史版本到本地',description:`将以版本 ${revision.sequence}「${revision.content.title}」替换当前本地内容，未保存修改会被替换。只载入本地待保存草稿，不写入服务器，原历史版本保留。`,label:'确认载入本地',blocked:false,unknown:false,error:null});
      if(kind==='submit'&&manager&&(submitRetry.current||canSubmit&&revision)){
        if(submitRetry.current){setCommand(submitRetry.current);return;}
        if(!revision)return;
        setCommand({kind,versionId:revision.id,body:{...artifactSubmitBody(data,crypto.randomUUID(),submitNote)},title:'正式提交详情页',description:`将向品牌正式提交任务 ${taskId} 的保存版本 ${revision.sequence}「${revision.content.title}」，来源 v${revision.source_version}，固定 1 套。页面文字、参数及全部选中图片将冻结并共享给品牌；提交后待品牌审阅，不自动验收，也不增加已验收数量。`,label:'确认正式提交',blocked:false,unknown:false,error:null});
      }
    }catch(reason){setError(pageError(reason));}
  }
  async function execute(){
    const current=latest.current,c=command;if(!c||c.blocked||latch.current||unavailable||!current||blocked.current)return;
    const replay=c.kind==='submit'&&c.unknown;
    if(current.locked&&!replay)return;
    if(c.kind==='submit'?!manager||!replay&&!canSubmit:c.kind==='snapshot'?!snapshot:!edit)return;
    if(!((c.kind==='snapshot'||c.kind==='submit')&&c.unknown)&&Object.entries(counters(current)).some(([key,value])=>c.body[key]!==value)){
      setCommand({...c,blocked:true,error:'文档、任务、项目或来源版本已变化，本次确认已停用。输入保留，请取消后重新核对。'});void refresh();return;
    }
    if(c.kind==='restore'&&c.content){local.current=structuredClone(c.content);setDraft(local.current);dirtyRef.current=JSON.stringify(local.current)!==baseline.current;setDirty(dirtyRef.current);setSelected('draft');setCompare('');setCommand(null);setNotice('历史版本已载入本地，待保存。');return;}
    const controller=new AbortController(),ticket=generation.current;writers.current.add(controller);
    const active=()=>mounted.current&&!controller.signal.aborted&&ticket===generation.current&&!blocked.current;
    latch.current=true;setBusy(true);setCommand({...c,error:null});
    try{
      if(c.kind==='submit'){
        if(!c.versionId)return;
        await pageRequest<unknown>(`${endpoint}/versions/${encodeURIComponent(c.versionId)}/submit`,{method:'POST',body:c.body,signal:controller.signal,active});if(!active())return;
        submitRetry.current=null;setCommand(null);setNotice('详情页已正式提交，待品牌审阅；已验收数量不变。');setSubmitNote('');
        window.dispatchEvent(new CustomEvent('bcp:detail-page-changed',{detail:{base,taskId}}));
        await refresh();if(mounted.current&&!blocked.current)setNotice('详情页已正式提交，待品牌审阅；已验收数量不变。');return;
      }
      const next=await pageRequest<PageWorkspace>(`${endpoint}/${c.kind==='draft'?'draft':'versions'}`,{method:'POST',body:c.body,signal:controller.signal,active});if(!active())return;
      const accepted=acceptRef.current(next,c.kind==='draft');if(!active())return;
      snapshotRetry.current=null;setCommand(null);setNotice(accepted?(c.kind==='draft'?'私有草稿已保存。':'私有版本已保存。'):'已保留更新的服务端版本，请核对当前内容。');
      window.dispatchEvent(new CustomEvent('bcp:detail-page-changed',{detail:{base,taskId}}));
    }catch(reason){
      if(!active())return;
      const conflict=reason instanceof ApiError&&reason.status===409,denied=reason instanceof ApiError&&[401,403,404].includes(reason.status),unknown=reason instanceof ApiError&&(reason.status===0||reason.status>=500);
      const next={...c,error:pageError(reason),blocked:conflict||denied,unknown:c.unknown||unknown};setCommand(next);
      if(c.kind==='snapshot')snapshotRetry.current=conflict||denied?null:next;
      if(c.kind==='submit')submitRetry.current=conflict||denied?null:unknown||c.unknown?next:null;
      if(conflict||denied)void refresh();
    }finally{writers.current.delete(controller);if(active()){latch.current=false;setBusy(false);}}
  }
  async function upload(blockId:string,file:File){
    if(!edit||unavailable||latch.current||command)return;
    if(file.size>10*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type)){setError('请选择不超过 10MB 的 JPEG、PNG 或 WebP 图片。');return;}
    const controller=new AbortController(),ticket=generation.current;writers.current.add(controller);latch.current=true;setBusy(true);setError(null);setNotice(null);
    const active=()=>mounted.current&&!controller.signal.aborted&&ticket===generation.current&&!blocked.current;
    try{
      const body=new FormData();body.append('file',file);const image=await pageRequest<{id:string}>(`${base}/uploads`,{method:'POST',body,signal:controller.signal,active});if(!active())return;
      const next={...local.current,blocks:local.current.blocks.map(block=>block.id===blockId&&block.type==='image'?{...block,kind:'upload' as const,media_id:image.id}:block)};local.current=next;setDraft(next);dirtyRef.current=JSON.stringify(next)!==baseline.current;setDirty(dirtyRef.current);setNotice('图片已上传，详情页引用待保存。');
    }catch(reason){if(active()){setError(pageError(reason));if(reason instanceof ApiError&&[403,404,409].includes(reason.status))void refresh();}}finally{writers.current.delete(controller);if(active()){latch.current=false;setBusy(false);}}
  }
  function choose(image:PageImageOut){if(!picker||!edit||unavailable)return;change({...local.current,blocks:local.current.blocks.map(block=>block.id===picker&&block.type==='image'?{...block,kind:image.kind,media_id:image.id}:block)});setPicker(null);}
  async function download(format:'html'|'zip',version:PageVersionOut){
    if(unavailable||latch.current||command)return;
    const controller=new AbortController(),ticket=generation.current;writers.current.add(controller);latch.current=true;setBusy(true);setError(null);
    const active=()=>mounted.current&&!controller.signal.aborted&&ticket===generation.current&&!blocked.current;
    try{
      const response=await fetch(`/api/v1${endpoint}/versions/${encodeURIComponent(version.id)}/export/${format}`,{credentials:'same-origin',cache:'no-store',signal:controller.signal});
      if(!response.ok){const result=await response.json().catch(()=>null);if(!active())return;if(response.status===401)window.dispatchEvent(new Event('bcp:unauthenticated'));throw new ApiError(response.status,result?.error?.code??'http_error','导出失败，请核对版本与图片授权。');}
      const blob=await response.blob();if(!active())return;
      const url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download=`detail-page-${version.id}.${format}`;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(reason){if(active()){setError(pageError(reason));if(reason instanceof ApiError&&[403,404,409].includes(reason.status))void refresh();}}finally{writers.current.delete(controller);if(active()){latch.current=false;setBusy(false);}}
  }
  return <section className="detail-page" aria-label="详情页编辑器">
    <header className="dp-header"><div><h1>详情页编辑</h1><p className="dp-muted">{data?.locked?'当前任务只读':'本方私有草稿与保存版本'}</p></div><IconAction label="刷新详情页" disabled={busy||loading||blocked.current} onClick={()=>void refresh()}><RefreshCw size={18}/></IconAction></header>
    {!creator?<p className="notice">仅创作者团队可访问此私有详情页。</p>:<>
      <Feedback error={error}/><Feedback success={notice}/>{loadError?<LoadError message={loadError} retry={()=>void refresh()}/>:loading&&!data?<Loading label="正在读取详情页"/>:null}
      {data&&<><div className="dp-toolbar"><label className="dp-field">查看版本<select aria-label="查看版本" value={selected} disabled={busy||!!command} onChange={e=>{setSelected(e.target.value);setCompare('');}}><option value="draft">本方草稿</option>{data.versions.map(v=><option value={v.id} key={v.id}>版本 {v.sequence} · {v.content.title}</option>)}</select></label><div className="dp-meta"><span>来源 v{data.source_version}</span><span>{data.versions.length} / 50 个版本</span>{selected==='draft'&&<span role="status">{dirty?'有未保存修改':data.draft?'已保存草稿':'尚无草稿'}</span>}</div></div>
        {!edit&&<p className="dp-muted">{role==='member'?'仅本人负责且可编辑状态的任务可修改；以当前后台权限为准。':'当前权限为只读。'}</p>}
        <TaskEvidencePanel key={`${endpoint}:${data.source_version}:${data.evidence_closed}`} endpoint={endpoint} sourceVersion={data.source_version} closed={data.evidence_closed}/>
        {loading&&<p className="dp-muted" role="status">正在刷新详情页…</p>}
        {selected==='draft'?<>
          {generationProvider&&edit&&<BlockGenerationPanel provider={generationProvider} context={{scope,canEdit:edit&&!unavailable&&!command,...counters(data),content:draft}} onAdopt={change}/>}
          {data.draft_source_version!==null&&data.draft_source_version!==data.source_version&&<p className="notice">草稿来源资料已变化，请核对图片和内容后重新保存。</p>}
          {edit?<PageEditor value={draft} onChange={change} disabled={unavailable||!!command} base={base} cooperation={data.cooperation_id} onChoose={setPicker} onUpload={(id,file)=>void upload(id,file)}/>:data.draft?<PagePreview value={draft} base={base} cooperation={data.cooperation_id}/>:<p className="dp-empty">暂无草稿</p>}
          <footer className="dp-footer"><div className="dp-actions"><button className="button secondary" disabled={unavailable||!!command} onClick={()=>setPreview(true)}><Eye size={16}/>预览草稿</button>{edit&&<button className="button primary" disabled={unavailable||!!command} onClick={()=>propose('draft')}><Save size={16}/>保存草稿</button>}{snapshot&&<button className="button secondary" disabled={unavailable||!!command||!canSnapshot&&!snapshotRetry.current} onClick={()=>propose('snapshot')}><Save size={16}/>保存版本</button>}</div></footer>
        </>:revision?<><div className="dp-version-meta"><span>版本 {revision.sequence}</span><DateText value={revision.created_at}/><span>来源 v{revision.source_version}</span></div><div className="dp-actions dp-version-actions">{edit&&<button className="button secondary" disabled={unavailable||!!command} onClick={()=>propose('restore')}><FolderOpen size={16}/>载入此版</button>}<button className="button secondary" disabled={unavailable||!!command} onClick={()=>void download('html',revision)}><Download size={16}/>导出 HTML</button><button className="button secondary" disabled={unavailable||!!command} onClick={()=>void download('zip',revision)}><Download size={16}/>导出 ZIP</button></div><label className="dp-field dp-compare-select">比较版本<select aria-label="比较版本" value={compare} disabled={busy||!!command} onChange={e=>setCompare(e.target.value)}><option value="">不比较</option>{data.versions.filter(v=>v.id!==selected).map(v=><option key={v.id} value={v.id}>版本 {v.sequence} · {v.content.title}</option>)}</select></label>
          {manager&&<div><label className="dp-field dp-submit-note">正式提交备注<textarea aria-label="正式提交备注" value={submitNote} maxLength={4000} disabled={unavailable||!!command||!!submitRetry.current} onChange={e=>setSubmitNote(e.target.value)} rows={2}/></label><button className="button primary" disabled={unavailable||!!command||!submitRetry.current&&!canSubmit} onClick={()=>propose('submit')}><Send size={16}/>{submitRetry.current?'重试原正式提交':'正式提交详情页'}</button>{dirty&&<p className="notice">有未保存修改，请先保存后再正式提交。</p>}</div>}
          {other?<section className="dp-comparison" aria-label="版本比较"><div><h2>版本 {revision.sequence}</h2><PagePreview value={revision.content} base={base} cooperation={data.cooperation_id}/></div><div><h2>版本 {other.sequence}</h2><PagePreview value={other.content} base={base} cooperation={data.cooperation_id}/></div></section>:<PagePreview value={revision.content} base={base} cooperation={data.cooperation_id}/>}</>:null}
      </>}
    </>}
    <ConfirmDialog open={!!command} onOpenChange={open=>{if(!open&&!latch.current)setCommand(null);}} title={command?.title??''} description={command?.description??''} confirmLabel={command?.label??'确认'} busy={busy} error={command?.error} confirmDisabled={!!command?.blocked||loading||!!loadError} onConfirm={()=>void execute()}/>
    <ConfirmDialog open={!!leaving} onOpenChange={open=>{if(!open)setLeaving(null);}} title="离开未保存的详情页" description="离开将放弃未保存的文字和图片选择。已保存草稿、历史版本及上传文件不受影响。" confirmLabel="放弃修改并离开" busy={busy} onConfirm={()=>{if(!leaving||latch.current)return;const target=leaving;dirtyRef.current=false;setDirty(false);setLeaving(null);generation.current++;for(const controller of writers.current)controller.abort();reader.current?.abort();if(target.proceed)target.proceed();else window.location.assign(target.href);}}/>
    <Modal open={preview} onOpenChange={setPreview} title="草稿预览" description="本方当前草稿"><div className="detail-page">{data&&<PagePreview value={draft} base={base} cooperation={data.cooperation_id}/>}</div></Modal>
    {picker&&data&&edit&&<ImagePicker key={`${endpoint}:${data.source_version}`} endpoint={endpoint} base={base} cooperation={data.cooperation_id} onClose={()=>setPicker(null)} onSelect={choose}/>}
  </section>;
}
