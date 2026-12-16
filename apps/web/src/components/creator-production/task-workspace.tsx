'use client';

import {useRef,useState,type FormEvent} from 'react';
import Link from 'next/link';
import {Check,FileText,Play,RefreshCw,Save,Send,Upload,X} from 'lucide-react';
import {ConfirmDialog,DateText,Feedback,IconAction} from '../ui';
import {useCooperationWrite} from '../cooperations/use-write';
import {decisionLabels,draftPayload,productionPermissions,taskLabels} from './domain';
import {ProductionMedia} from './media';
import {ArtifactPreview} from '../page-artifacts/preview';
import {FeedbackPanel} from '../submission-feedback/panel';
import {VideoWorkspace} from '../formal-video/workspace';
import type {DraftForm,ProductionImage,ProductionProject,ProductionTask} from './types';

export type DirtyDraft={form:DraftForm;version:number};
type Writer=ReturnType<typeof useCooperationWrite>;

export function TaskWorkspace({project,task,workspaceId,role,userId,base,writer,local,onEdit,onClear,onUpdated,onArrange}:{project:ProductionProject;task:ProductionTask;workspaceId:string;role:string;userId:string;base:string;writer:Writer;local?:DirtyDraft;onEdit:(draft:DirtyDraft)=>void;onClear:()=>void;onUpdated:(task:ProductionTask)=>void;onArrange:()=>void}) {
  const [command,setCommand]=useState<'submit'|'cancel'|'start'|'discard'|'rebase'|null>(null);
  const [inputError,setInputError]=useState<string|null>(null);
  const uploadInput=useRef<HTMLInputElement>(null);
  const permissions=productionPermissions(role,userId,project,task);
  const form=local?.form??{note:task.draft.note,quantity:String(task.draft.declared_quantity||task.draft.media.length||1),media:task.draft.media};
  const dirty=!!local;
  const outdated=dirty&&local.version!==task.version;
  const disabled=writer.busy||!permissions.work||outdated;
  const delivery=project.deliverables.find(item=>item.id===task.deliverable_id);
  const latest=task.submissions.at(-1);
  function edit(next:DraftForm){onEdit({form:next,version:local?.version??task.version});setInputError(null);}
  function save(event:FormEvent) {
    event.preventDefault();
    if(disabled)return;
    try {
      const payload=draftPayload({version:local?.version??task.version},form);
      if(delivery?.content_type==='image'&&payload.declared_quantity!==form.media.length&&form.media.length>0) throw Error('图片交付数量必须与所选图片张数一致。');
      writer.write<ProductionTask>(`${base}/tasks/${task.id}/draft`,payload,next=>{onClear();onUpdated(next);});
    } catch(error){setInputError(error instanceof Error?error.message:'请检查草稿。');}
  }
  function upload(file:File) {
    if(disabled)return;
    if(form.media.length>=10){setInputError('单个版本最多选择10张图片。');return;}
    if(file.size>10*1024*1024){setInputError('请选择不超过10MB的图片。');return;}
    const body=new FormData();body.append('file',file);
    writer.write<ProductionImage>(`${base}/uploads`,body,image=>edit({...form,media:[...form.media,image],quantity:delivery?.content_type==='image'?String(form.media.length+1):form.quantity}));
  }
  function confirm() {
    if(command==='discard'){onClear();setCommand(null);return;}
    if(command==='rebase'){onEdit({form,version:task.version});setCommand(null);return;}
    const done=(next:ProductionTask)=>{setCommand(null);onUpdated(next);};
    if(command==='submit'&&permissions.submit&&!dirty)writer.write<ProductionTask>(`${base}/tasks/${task.id}/submit`,{version:task.version},done);
    if(command==='cancel'&&permissions.arrange)writer.write<ProductionTask>(`${base}/tasks/${task.id}`,{version:task.version,status:'cancelled'},done,'PATCH');
    if(command==='start'&&permissions.work)writer.write<ProductionTask>(`${base}/tasks/${task.id}`,{version:task.version,status:'in_progress'},done,'PATCH');
  }
  const commandText={submit:{title:'正式提交交付版本',label:'确认提交品牌审阅',description:`「${task.title}」：将已保存的 ${task.draft.media.length} 张图片及说明正式交给品牌审阅，申报 ${task.draft.declared_quantity} ${delivery?.unit??'份'}。正式版本不可覆盖，后续修改需保留新版本。`},cancel:{title:'取消制作任务',label:'确认取消任务',description:`「${task.title}」取消后不计入已验收交付数量，历史版本保留。`},start:{title:'开始制作',label:'确认开始制作',description:`「${task.title}」将转为制作中，不改变已确认的合作数量和期限。`},discard:{title:'放弃未保存草稿',label:'确认放弃修改',description:'当前未保存的文字和图片选择将恢复为最近保存的草稿；已上传文件和正式版本不会被删除。'},rebase:{title:'核对后继续编辑',label:'已核对，继续编辑',description:'当前任务版本已更新。请先核对任务安排及最新交付记录；继续将保留本地内容，之后保存会基于当前版本。'}};
  return <section className="production-task-workspace" aria-label="制作与交付">
    <header className="production-section-heading"><div><span className={`production-status production-status-${task.status}`}>{taskLabels[task.status]}</span><h2>{task.title}</h2></div><div className="production-actions">{permissions.arrange&&['todo','in_progress','changes_requested'].includes(task.status)&&<button type="button" className="button secondary" disabled={writer.busy||dirty} onClick={onArrange}>任务安排</button>}{permissions.work&&task.status==='todo'&&<button type="button" className="button secondary" disabled={writer.busy||dirty} onClick={()=>setCommand('start')}><Play size={15}/>开始制作</button>}</div></header>
    <div className="production-task-facts"><span>负责人：{task.assignee_name??'未分配'}</span><span>截止：{task.due_date}</span><span>{delivery?.title} · 尚需 {delivery?.remaining_quantity??'—'} {delivery?.unit}</span></div>
    <div className="production-actions"><Link className="button secondary" href={`/app/${workspaceId}/resources?project_id=${project.id}`}>资源排期</Link></div>
    {delivery?.content_type==='detail_page'&&<div className="production-actions"><Link className="button secondary" aria-disabled={writer.busy} onClick={event=>{if(writer.busy)event.preventDefault();}} href={`/app/${workspaceId}/projects/${project.id}/pages/${task.id}`}><FileText size={16} aria-hidden="true"/>详情页编辑</Link></div>}
    {task.specification&&<p className="production-prose production-task-spec">{task.specification}</p>}
    {latest?.decision==='changes_requested'&&<div className="production-notice production-notice-danger"><strong>品牌要求修改 · 版本 {latest.sequence}</strong><p>{latest.review_comment}</p></div>}
    {task.status==='submitted'&&<div className="production-notice"><strong>已正式提交，等待品牌审阅</strong><p>当前版本已锁定。</p></div>}
    {outdated&&<div className="production-notice production-notice-danger"><strong>任务已更新，未保存内容仍保留</strong>{permissions.work&&<button className="text-link" disabled={writer.busy} onClick={()=>setCommand('rebase')}><RefreshCw size={14}/>核对当前版本后继续编辑</button>}</div>}
    {delivery?.content_type==='short_video'&&<VideoWorkspace key={`${task.id}:${userId}:${role}`} base={base} task={task} canWork={permissions.work&&!dirty} canSubmit={permissions.submit&&!dirty} writer={writer} onUpdated={onUpdated}/>}
    {delivery?.content_type!=='short_video'&&(permissions.work||dirty)&&<section className="production-section">
      <header className="production-section-heading"><h3>制作草稿</h3><span className="production-row-meta">{dirty?'未保存修改':'已保存于本方团队'}</span></header>
      <form className="production-form" onSubmit={save}>
        <div className="field"><label htmlFor="production-draft-note">交付说明</label><textarea id="production-draft-note" rows={4} maxLength={4000} value={form.note} disabled={disabled} onChange={event=>edit({...form,note:event.target.value})}/></div>
        <div className="production-draft-toolbar"><div className="field"><label htmlFor="production-draft-quantity">本次交付数量（{delivery?.unit??'份'}）</label><input id="production-draft-quantity" type="number" min={1} max={999} step={1} required value={form.quantity} disabled={disabled||delivery?.content_type==='image'} onChange={event=>edit({...form,quantity:event.target.value})}/></div>
          <div><input ref={uploadInput} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled} aria-label="上传制作图片" onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)upload(file);}}/><button className="button secondary" type="button" disabled={disabled||form.media.length>=10} onClick={()=>uploadInput.current?.click()}><Upload size={16}/>{writer.busy?'处理中…':'上传图片'}</button></div></div>
        <ProductionMedia images={form.media} workspaceId={workspaceId} projectId={project.id} disabled={disabled} onRemove={id=>{const media=form.media.filter(item=>item.id!==id);edit({...form,media,quantity:delivery?.content_type==='image'?String(Math.max(1,media.length)):form.quantity});}}/>
        <Feedback error={inputError}/>
        <div className="production-actions production-form-actions">{dirty&&<button className="button secondary" type="button" disabled={writer.busy} onClick={()=>setCommand('discard')}>放弃修改</button>}<button className="button secondary" disabled={disabled}><Save size={16}/>保存制作草稿</button>{permissions.submit&&<button className="button primary" type="button" disabled={writer.busy||dirty||!task.draft.media.length} onClick={()=>{writer.setError(null);setCommand('submit');}}><Send size={16}/>正式提交交付</button>}</div>
      </form>
    </section>}
    {role==='member'&&permissions.work&&<p className="production-permission-note">当前账号负责制作草稿，正式对外提交由团队所有者或管理员确认。</p>}
    {!permissions.work&&!dirty&&(task.draft.media.length>0||task.draft.note)&&<section className="production-section"><header className="production-section-heading"><h3>本方制作草稿</h3><span className="production-row-meta">团队内可见 · 只读</span></header><p className="production-prose">{task.draft.note}</p><ProductionMedia images={task.draft.media} workspaceId={workspaceId} projectId={project.id}/></section>}
    <section className="production-section" id="production-versions"><header className="production-section-heading"><h3>正式交付记录</h3><span className="production-row-meta">{task.submissions.length} 个版本</span></header>
      {!task.submissions.length?<p className="muted">暂无正式交付版本。</p>:[...task.submissions].reverse().map(submission=><article className="production-version" key={submission.id}>
        <header className="production-section-heading"><h4>版本 {String(submission.sequence).padStart(2,'0')}</h4><span className={`production-status production-status-${submission.decision==='pending'?'submitted':submission.decision}`}>{decisionLabels[submission.decision]}</span></header>
        <p className="production-prose">{submission.note||'无交付说明'}</p><p className="production-row-meta">申报 {submission.declared_quantity} {delivery?.unit??'份'} · <DateText value={submission.created_at}/></p>
        {submission.artifact?<ArtifactPreview artifact={submission.artifact} base={`${base}/tasks/${task.id}/submissions/${submission.id}`}/>:<ProductionMedia images={submission.media} workspaceId={workspaceId} projectId={project.id}/>}
        {submission.review_comment&&<div className={`production-notice${submission.decision==='changes_requested'?' production-notice-danger':''}`}><strong>品牌审阅意见</strong><p>{submission.review_comment}</p></div>}
        <FeedbackPanel base={`${base}/tasks/${task.id}/submissions/${submission.id}`}/>
      </article>)}
    </section>
    {permissions.arrange&&['todo','in_progress','changes_requested'].includes(task.status)&&<div className="production-task-danger"><IconAction label="取消此制作任务" danger disabled={writer.busy||dirty} onClick={()=>setCommand('cancel')}><X size={16}/></IconAction><span className="production-row-meta">取消此制作任务</span></div>}
    {command&&<ConfirmDialog open title={commandText[command].title} description={commandText[command].description} confirmLabel={commandText[command].label} busy={writer.busy} error={writer.error} onOpenChange={open=>{if(!open)setCommand(null);}} onConfirm={confirm}/>}
  </section>;
}
