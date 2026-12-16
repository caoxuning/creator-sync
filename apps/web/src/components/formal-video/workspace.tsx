'use client';
import {useEffect,useRef,useState} from 'react';
import {Send,Upload,ChevronDown} from 'lucide-react';
import {ConfirmDialog,Feedback} from '../ui';
import {pageRequest} from '../detail-page/request';
import {errorMessage} from '../../lib/api';
import type {useCooperationWrite} from '../cooperations/use-write';
import type {ProductionTask} from '../creator-production/types';
import './video.css';

type Video={id:string;filename:string;duration_ms:number;size:number};
type VideoPage={items:Video[];total:number};
export function VideoWorkspace({base,task,canWork,canSubmit,writer,onUpdated}:{base:string;task:ProductionTask;canWork:boolean;canSubmit:boolean;writer:ReturnType<typeof useCooperationWrite>;onUpdated:(task:ProductionTask)=>void}){
  const [videos,setVideos]=useState<Video[]>([]),[total,setTotal]=useState(0),[selected,setSelected]=useState(''),[note,setNote]=useState(''),[error,setError]=useState<string|null>(null),[loading,setLoading]=useState(false);
  const [command,setCommand]=useState<{version:number;video_id:string;note:string}|null>(null);
  const file=useRef<HTMLInputElement>(null),alive=useRef(false),reader=useRef<AbortController|null>(null);
  const path=`${base}/tasks/${task.id}/videos`;
  async function load(offset=0){
    reader.current?.abort();const controller=new AbortController();reader.current=controller;setLoading(true);setError(null);
    const active=()=>alive.current&&!controller.signal.aborted;
    try{const page=await pageRequest<VideoPage>(`${path}?offset=${offset}`,{signal:controller.signal,active});if(active()){setVideos(old=>offset?[...old,...page.items]:page.items);setTotal(page.total);}}
    catch(reason){if(active())setError(errorMessage(reason));}finally{if(active())setLoading(false);}
  }
  useEffect(()=>{alive.current=true;void load();return()=>{alive.current=false;reader.current?.abort();};},[path]);
  function upload(value:File){
    if(!canWork||writer.busy)return;
    if(value.size>32*1024*1024||!value.name.toLowerCase().endsWith('.mp4')){setError('请选择不超过 32 MiB 的 MP4 视频。');return;}
    const body=new FormData();body.append('file',value);
    void writer.write<Video>(path,body,video=>{setSelected(video.id);void load();});
  }
  const chosen=videos.find(v=>v.id===selected);
  return <section className="production-section formal-video" aria-label="短视频交付">
    <header className="production-section-heading"><h3>短视频交付</h3><span className="muted">{total} 个本方视频</span></header>
    <input ref={file} className="sr-only" type="file" accept="video/mp4,.mp4" aria-label="上传制作视频" disabled={!canWork||writer.busy||!!command} onChange={e=>{const value=e.target.files?.[0];e.target.value='';if(value)upload(value);}}/>
    <div className="production-actions"><button className="button secondary" disabled={!canWork||writer.busy||!!command} onClick={()=>file.current?.click()}><Upload size={16}/>上传视频</button></div>
    <label className="field">本次视频<select aria-label="本次视频" value={selected} disabled={!canWork||writer.busy||!!command} onChange={e=>setSelected(e.target.value)}><option value="">请选择视频</option>{videos.map(v=><option key={v.id} value={v.id}>{v.filename} · {(v.duration_ms/1000).toFixed(2)} 秒</option>)}</select></label>
    {videos.length<total&&<button className="button secondary" disabled={loading||writer.busy||!!command} onClick={()=>void load(videos.length)}><ChevronDown size={16}/>加载更多（{videos.length}/{total}）</button>}
    <label className="field">视频交付说明<textarea aria-label="视频交付说明" value={note} maxLength={4000} disabled={!canWork||writer.busy||!!command} onChange={e=>setNote(e.target.value)}/></label>
    <Feedback error={error}/>
    {canSubmit&&<button className="button primary" disabled={!chosen||writer.busy||loading||!!error} onClick={()=>{writer.setError(null);setCommand({version:task.version,video_id:selected,note});}}><Send size={16}/>正式提交视频</button>}
    {command&&<ConfirmDialog open title="正式提交视频" description={`「${task.title}」：将视频「${chosen?.filename??''}」及说明正式交给品牌审阅，申报 1 条。正式版本保留独立视频身份与时间点。`} confirmLabel="确认提交视频" busy={writer.busy} confirmDisabled={command.version!==task.version||!canSubmit} error={writer.error} onOpenChange={open=>{if(!open)setCommand(null);}} onConfirm={()=>{if(command.version!==task.version||!canSubmit)return;void writer.write<ProductionTask>(path+'/submit',command,next=>{setCommand(null);setNote('');onUpdated(next);});}}/>}
  </section>;
}
