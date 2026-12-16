'use client';
import {useEffect,useRef,useState} from 'react';
import {Clock,Plus} from 'lucide-react';
import './video.css';
export type ReviewVideo={id:string;name:string;duration_ms:number};
export function VideoReview({base,videos,disabled,canWrite,comment,onComment,onPropose}:{base:string;videos:ReviewVideo[];disabled:boolean;canWrite:boolean;comment:string;onComment:(value:string)=>void;onPropose:(id:string,time:number)=>void}){
  const player=useRef<HTMLVideoElement>(null),[time,setTime]=useState(0),[ready,setReady]=useState(false),[failed,setFailed]=useState(false);
  const video=videos[0];
  useEffect(()=>{setTime(0);setReady(false);setFailed(false);},[base,video?.id]);
  useEffect(()=>{const seek=(event:Event)=>{const e=event as CustomEvent<{base:string;id:string;time:number}>;if(e.detail.base===base&&e.detail.id===video?.id&&player.current){player.current.currentTime=e.detail.time/1000;player.current.focus();}};window.addEventListener('bcp:video-seek',seek);return()=>window.removeEventListener('bcp:video-seek',seek);},[base,video?.id]);
  if(!video)return null;
  return <div className="formal-video">
    <strong>{video.name} · {(video.duration_ms/1000).toFixed(2)} 秒</strong>
    <video ref={player} aria-label="正式交付视频" controls playsInline preload="metadata" src={`/api/v1${base}/videos/${video.id}`} onLoadedData={()=>{setReady(true);setFailed(false);}} onError={()=>{setReady(false);setFailed(true);}}/>
    {failed&&<p role="alert">视频暂时无法读取，请刷新核对权限和正式版本。</p>}
    {canWrite&&<>
      <div className="sf-actions"><button type="button" className="button secondary" disabled={disabled||!ready} onClick={()=>setTime(Math.min(video.duration_ms,Math.max(0,Math.round((player.current?.currentTime??0)*1000))))}><Clock size={16}/>记录当前时间点</button><output aria-label="已选视频时间点">{(time/1000).toFixed(3)} 秒</output></div>
      <label className="sf-field">视频时间点意见<textarea aria-label="视频时间点意见" value={comment} maxLength={2000} disabled={disabled} onChange={e=>onComment(e.target.value)}/></label>
      <button type="button" className="button primary" disabled={disabled||!ready||!comment.trim()} onClick={()=>onPropose(video.id,time)}><Plus size={16}/>添加时间点批注</button>
    </>}
  </div>;
}
