"use client";

import {useId, useState} from 'react';
import {ClipboardCheck, Pencil, Plus, Trash2} from 'lucide-react';
import type {DeliveryDefinition, Project, SourceVersion} from '@/lib/brand-workflow';
import {archiveBlockerLabels, validateDeliveryDefinitions} from '@/lib/brand-workflow';
import {contentLabels, contentUnits} from '@/lib/planning-domain';
import {Details, Editor, ListTable, ResourceState, useAll, useMutation, useWorkflow} from './shared';
import {BriefSourceEditor, type BriefSources} from './brief-source-editor';
import {BriefSourceSummary} from './brief-source-summary';
import {Feedback} from '../ui';
import './project-closure.css';

export function DeliveryDefinitions({value,onChange}:{value:DeliveryDefinition[];onChange:(rows:DeliveryDefinition[])=>void}) {
  const id = useId();
  function update(index:number, patch:Partial<DeliveryDefinition>) { onChange(value.map((row,i)=>i===index?{...row,...patch}:row)); }
  return <section className="bw-delivery-editor" aria-label="新增交付项">
    <h3>新增交付项</h3>
    {value.map((row,index)=><div className="bw-delivery-fields" key={index}>
      <div className="cat-field"><label htmlFor={`${id}-${index}-title`}>交付项名称 {index+1}</label><input id={`${id}-${index}-title`} required maxLength={120} value={row.title} onChange={e=>update(index,{title:e.target.value})}/></div>
      <div className="cat-field"><label htmlFor={`${id}-${index}-type`}>内容类型</label><select id={`${id}-${index}-type`} value={row.content_type} onChange={e=>{
        const type=e.target.value;
        if(type==='image'||type==='detail_page'||type==='short_video'||type==='article') update(index,{content_type:type});
      }}>{Object.entries(contentLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>
      <div className="cat-field"><label htmlFor={`${id}-${index}-quantity`}>应交数量（{contentUnits[row.content_type]}）</label><input id={`${id}-${index}-quantity`} type="number" required min={1} max={999} step={1} value={row.required_quantity||''} onChange={e=>update(index,{required_quantity:Number(e.target.value)})}/></div>
      <button className="cat-icon danger" type="button" aria-label={`移除新增交付项 ${index+1}`} title="移除新增交付项" onClick={()=>onChange(value.filter((_,i)=>i!==index))}><Trash2 size={16}/></button>
    </div>)}
    <button type="button" className="cat-button quiet" disabled={value.length>=50} onClick={()=>onChange([...value,{title:'',content_type:'image',required_quantity:1}])}><Plus size={16}/>添加交付项</button>
  </section>;
}

export function DeliveryChecklist({project,path,writable,manager,onChanged}:{project:Project;path:string;writable:boolean;manager:boolean;onChanged:()=>void}) {
  const [establishing,setEstablishing]=useState(false);
  const [rows,setRows]=useState<DeliveryDefinition[]>([]);
  const mutation=useMutation(onChanged);
  return <section className="bw-page-section" aria-label="约定交付清单">
    <header className="cat-section-heading"><h2>约定交付清单</h2><span>约定版本 {project.terms_version}</span></header>
    <Feedback error={mutation.error}/>
    {!project.delivery_baseline_established ? <>
      <p className="bw-notice">历史项目尚未建立交付基线。历史任务与验收记录保留，数量不会自动计入。建立清单后，可创建关联交付项的核对任务，使用已有历史图片凭证并明确审阅数量；不要求重新制作素材。</p>
      {manager&&writable&&<button className="cat-button" onClick={()=>{setRows([]);setEstablishing(true);}}><ClipboardCheck size={16}/>建立交付清单</button>}
    </> : <ListTable caption="约定交付数量" headings={['交付项','应交','已验收','尚需']}>
      {project.deliverables.map(item=><tr key={item.id}><td data-label="交付项">{item.title}<small>{contentLabels[item.content_type]}</small></td><td data-label="应交">{item.required_quantity} {item.unit}</td><td data-label="已验收">{item.accepted_quantity} {item.unit}</td><td data-label="尚需">{item.remaining_quantity} {item.unit}</td></tr>)}
    </ListTable>}
    {project.status==='active'&&project.archive_blockers.length>0&&<div className="bw-notice" aria-label="归档阻碍"><strong>归档前待处理</strong><ul>{project.archive_blockers.map(code=><li key={code}>{archiveBlockerLabels[code]??`待核对条件：${code}`}</li>)}</ul></div>}
    {establishing&&<Editor title="建立交付清单" fields={[]} initial={{}} saveLabel="确认建立基线" onClose={()=>setEstablishing(false)} onSave={()=>mutation.run(`${path}/delivery-baseline`,{version:project.version,deliverables:validateDeliveryDefinitions(rows,true)})}>
      <p>「{project.title}」将启用严格数量核对。历史已验收任务不会自动折算数量；未完成或新任务需关联交付项。可创建关联核对任务，使用已有历史图片凭证，经当前资料核对和明确审阅后计入数量，无需重新制作素材。待审批变更将因约定版本更新而过期。</p>
      <DeliveryDefinitions value={rows} onChange={setRows}/>
      <label className="cat-inline"><input type="checkbox" required/>我已核对实际约定，确认建立清单且不追认历史数量</label>
    </Editor>}
  </section>;
}

function record(value:unknown):Record<string,unknown> { return value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{}; }
function sourceSelection(project:Project):BriefSources {
  const snapshot=project.current_source_snapshot;
  const product=record(snapshot.product), sku=record(snapshot.sku);
  return {brand_id:project.brand_id, product_id:typeof product.id==='string'?product.id:null,sku_id:typeof sku.id==='string'?sku.id:null,
    reference_media_ids:(Array.isArray(snapshot.media)?snapshot.media:[]).map(record).flatMap(item=>typeof item.id==='string'?[item.id]:[])};
}
export function ProjectSources({project,path,writable,onChanged}:{project:Project;path:string;writable:boolean;onChanged:()=>void}) {
  const {workspace,brands}=useWorkflow();
  const history=useAll<SourceVersion>(`${path}/sources`);
  const [editing,setEditing]=useState(false);
  const [selection,setSelection]=useState(()=>sourceSelection(project));
  const [valid,setValid]=useState(false);
  const mutation=useMutation(()=>{history.reload();onChanged();});
  return <section className="bw-page-section bw-source-current" aria-label="当前有效资料" id="bw-project-sources">
    <header className="bw-source-heading">
      <div><h2>当前有效资料</h2><span className="bw-source-version">版本 {project.source_version}</span></div>
      {writable&&<button className="cat-button quiet" onClick={()=>{setSelection(sourceSelection(project));setEditing(true);}}><Pencil size={15}/>纠正项目资料</button>}
    </header>
    <Feedback error={mutation.error}/>
    <BriefSourceSummary snapshot={project.current_source_snapshot} title="当前资料内容" heading={false}/>
    <details className="bw-source-history"><summary>资料版本历史</summary><ResourceState resource={history} compact empty="暂无独立历史记录，初始资料见立项快照"><ol className="bw-timeline">{history.data?.items.map(item=><li key={item.id}><h3>资料版本 {item.version}</h3><Details rows={[["更新原因",item.reason],["更新时间",new Date(item.created_at).toLocaleString('zh-CN')]]}/><BriefSourceSummary snapshot={item.snapshot} title={`版本 ${item.version} 资料`}/></li>)}</ol></ResourceState></details>
    {editing&&<Editor title="纠正项目资料" fields={[{key:'reason',label:'资料更新原因',type:'textarea',required:true}]} initial={{reason:''}} saveLabel="确认更新资料" saveDisabled={!valid||brands.loading||!!brands.error} onClose={()=>setEditing(false)} onSave={values=>{
      if(!valid||!values.reason.trim()) return Promise.reject(new Error('请核对关联资料并填写更新原因。'));
      return mutation.run(`${path}/sources`,{version:project.version,reason:values.reason.trim(),product_id:selection.product_id,sku_id:selection.sku_id,reference_media_ids:selection.reference_media_ids});
    }}><p>「{project.title}」当前资料将更新为版本 {project.source_version+1}。立项快照保持不变；未完成任务须重新核对资料，待审批变更会过期。</p>
      <BriefSourceEditor workspaceId={workspace.id} brands={brands.data?.items??[]} value={selection} onChange={setSelection} onValidityChange={setValid} fixedBrand/>
    </Editor>}
  </section>;
}
