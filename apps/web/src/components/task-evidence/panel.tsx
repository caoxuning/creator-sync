'use client';

import {useEffect,useId,useRef,useState} from 'react';
import {ChevronDown,ChevronRight,FileText,ImageIcon,Search} from 'lucide-react';
import {createEvidenceReader,type EvidenceState,type TaskEvidenceItem} from './reader';
import './evidence.css';

const selectionLabels:Record<TaskEvidenceItem['selection_reason'],string>={requirement_coverage:'需求覆盖',relevance:'相关度排序',baseline:'基线顺序'};
export function TaskEvidencePanel({endpoint,sourceVersion,closed=false}:{endpoint:string;sourceVersion:number;closed?:boolean}){
  if(closed)return <section className="task-evidence" aria-label="任务资料">
    <h2 className="te-heading">任务资料检索</h2>
    <p className="te-notice" role="status">合作已终止，相关检索与生成已关闭。</p>
  </section>;
  return <EvidenceContent key={`${endpoint}:${sourceVersion}:${closed}`} endpoint={endpoint} sourceVersion={sourceVersion}/>;
}
function EvidenceContent({endpoint,sourceVersion}:{endpoint:string;sourceVersion:number}){
  const uid=useId(),[expanded,setExpanded]=useState(false),[query,setQuery]=useState('');
  const [state,setState]=useState<EvidenceState>({data:null,loading:false,error:null});
  const reader=useRef<ReturnType<typeof createEvidenceReader>|null>(null);
  useEffect(()=>{
    const current=createEvidenceReader(endpoint,sourceVersion,setState);reader.current=current;
    const expire=()=>{current.clear();setQuery('');setState({data:null,loading:false,error:'登录已失效，请重新登录。'});};window.addEventListener('bcp:unauthenticated',expire);
    return()=>{current.dispose();reader.current=null;window.removeEventListener('bcp:unauthenticated',expire);};
  },[endpoint,sourceVersion]);
  function toggle(){
    if(expanded){reader.current?.clear();setQuery('');}else void reader.current?.search('');
    setExpanded(!expanded);
  }
  const data=state.data?.source_version===sourceVersion?state.data:null;
  const fallbackNotice=data?.fallback_reason==='source_updated'?'来源已更新，请刷新详情页后重新检索；当前显示文字与文件名检索结果。'
    :data?.fallback_reason==='embedding_unavailable'?'嵌入模型服务暂不可用，已降级为文字与文件名检索。'
    :data?.fallback_reason==='index_unavailable'?'向量索引尚未就绪，已降级为文字与文件名检索。':null;
  return <section className="task-evidence" aria-label="任务资料">
    <h2 className="te-heading"><button type="button" className="te-toggle" aria-expanded={expanded} aria-controls={uid} onClick={toggle}>{expanded?<ChevronDown size={18} aria-hidden="true"/>:<ChevronRight size={18} aria-hidden="true"/>}任务资料检索</button></h2>
    {expanded&&<div id={uid} className="te-body">
      {data&&<p className="te-caption">{data.mode==='hybrid'?'混合检索：文字与图像语义向量':'文字与文件名检索'}</p>}
      <form className="te-search" role="search" aria-label="任务资料检索" onSubmit={event=>{event.preventDefault();void reader.current?.search(query);}}>
        <label className="te-input"><Search size={16} aria-hidden="true"/><input aria-label="检索任务资料" type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} value={query} maxLength={200} onChange={event=>{reader.current?.clear();setQuery(event.target.value);}}/></label>
        <button type="submit" className="button secondary" aria-label="搜索资料" title="搜索资料"><Search size={16} aria-hidden="true"/>搜索资料</button>
      </form>
      <p className="te-status" role="status" aria-live="polite">{state.loading?'正在检索资料…':data?`来源 v${data.source_version} · 共 ${data.total} 条${data.total>data.items.length?`，显示 ${data.items.length} 条`:''}${data.duplicates_merged>0?` · 已合并 ${data.duplicates_merged} 条近似重复`:''}`:'当前来源 v'+sourceVersion}</p>
      {fallbackNotice&&<p className="te-notice" role="status">{fallbackNotice}</p>}
      {state.error&&<p className="te-error" role="alert">{state.error}</p>}
      {data&&data.items.length===0&&<p className="te-empty">未找到匹配资料</p>}
      {data&&data.items.length>0&&<ul className="te-results">{data.items.map(item=><li key={item.id}>
        <div className="te-item-heading">{item.kind==='text'?<FileText size={16} aria-hidden="true"/>:<ImageIcon size={16} aria-hidden="true"/>}<h3>{item.title}</h3></div>
        <div className="te-provenance"><span>{item.kind==='text'?'任务文字资料':item.media_kind==='shared'?'共享参考图':'项目上传'}</span><span>入选原因：{selectionLabels[item.selection_reason]}</span><span>来源 v{item.source_version}</span><span>资料编号：{item.id}</span>{item.media_id&&<span>文件编号：{item.media_id}</span>}{item.duplicate_count>0&&<span>已合并 {item.duplicate_count} 条重复</span>}</div>
        <p className="te-text">{item.text}</p>
      </li>)}</ul>}
    </div>}
  </section>;
}
