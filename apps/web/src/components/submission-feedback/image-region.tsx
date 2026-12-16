'use client';

import {useEffect,useRef,useState,type PointerEvent} from 'react';
import {Maximize} from 'lucide-react';
import {Feedback,Loading} from '../ui';
import {containedRect,dragRegion,type Region,type Rect} from './geometry';
import type {FeedbackOut} from './types';

export function ImageRegion({base,resourceId,name,region,items,disabled,onChange,onReady}:{base:string;resourceId:string;name:string;region:Region|null;items:FeedbackOut[];disabled:boolean;onChange:(r:Region)=>void;onReady:(ready:boolean)=>void}) {
  const [url,setUrl]=useState(''),[loaded,setLoaded]=useState(false),[error,setError]=useState<string|null>(null),[box,setBox]=useState<Rect|null>(null);
  const frame=useRef<HTMLDivElement>(null),image=useRef<HTMLImageElement>(null),start=useRef<{x:number;y:number}|null>(null);
  const ready=useRef(onReady);ready.current=onReady;
  useEffect(()=>{
    const controller=new AbortController();let active=true,objectUrl='';
    const current=()=>active&&!controller.signal.aborted;
    ready.current(false);
    const expire=()=>{active=false;controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);setUrl('');setLoaded(false);ready.current(false);};
    window.addEventListener('bcp:unauthenticated',expire);
    void (async()=>{
      try {
        const response=await fetch(`/api/v1${base}/feedback/images/${encodeURIComponent(resourceId)}`,{credentials:'same-origin',cache:'no-store',signal:controller.signal});
        if(!current())return;
        if(!response.ok){if(response.status===401){window.dispatchEvent(new Event('bcp:unauthenticated'));return;}throw new Error(response.status===409?'正式图片已失效，请刷新核对。':'正式图片加载失败，请刷新后重试。');}
        const blob=await response.blob();if(!current())return;
        if(!['image/jpeg','image/png','image/webp'].includes(blob.type))throw new Error('正式图片格式无效。');
        objectUrl=URL.createObjectURL(blob);setUrl(objectUrl);
      }catch(reason){if(current())setError(reason instanceof Error?reason.message:'正式图片加载失败。');}
    })();
    return()=>{active=false;controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);window.removeEventListener('bcp:unauthenticated',expire);};
  },[base,resourceId]);
  function measure(){
    const host=frame.current,img=image.current;
    if(!host||!img||!img.naturalWidth||!img.naturalHeight)return null;
    return containedRect(host.getBoundingClientRect(),img.naturalWidth,img.naturalHeight);
  }
  useEffect(()=>{
    if(!loaded||!frame.current)return;
    const update=()=>{const rect=measure(),host=frame.current?.getBoundingClientRect();if(rect&&host)setBox({...rect,left:rect.left-host.left,top:rect.top-host.top});};
    const observer=new ResizeObserver(update);observer.observe(frame.current);update();return()=>observer.disconnect();
  },[loaded]);
  function pointer(event:PointerEvent<HTMLDivElement>,begin=false){
    if(disabled||!loaded)return;
    const rect=measure();if(!rect)return;
    if(begin){
      if(event.button!==0||event.clientX<rect.left||event.clientX>rect.left+rect.width||event.clientY<rect.top||event.clientY>rect.top+rect.height)return;
      start.current={x:event.clientX,y:event.clientY};event.currentTarget.setPointerCapture(event.pointerId);
    }else if(start.current){const next=dragRegion(rect,start.current,{x:event.clientX,y:event.clientY});if(next)onChange(next);}
  }
  function overlay(r:Region){return box?{left:box.left+r.x*box.width,top:box.top+r.y*box.height,width:r.width*box.width,height:r.height*box.height}:undefined;}
  return <div className="sf-image-editor">
    <div ref={frame} className="sf-image-frame" data-testid="feedback-image-frame" style={{touchAction:disabled?'pan-y':'none'}} onPointerDown={e=>pointer(e,true)} onPointerMove={e=>pointer(e)} onPointerUp={e=>{pointer(e);start.current=null;}} onPointerCancel={()=>{start.current=null;}}>
      {!loaded&&!error&&<Loading label="正在加载正式图片"/>}
      {url&&<img ref={image} src={url} alt={name} draggable={false} style={{opacity:loaded?1:0}} onLoad={()=>{const ok=!!image.current?.naturalWidth&&!!image.current?.naturalHeight;setLoaded(ok);ready.current(ok);if(!ok)setError('正式图片无法解码。');}} onError={()=>{setLoaded(false);ready.current(false);setError('正式图片无法解码，请刷新后重试。');}}/>}
      {loaded&&box&&items.map((item,index)=>item.target.kind==='image'&&item.target.resource_id===resourceId&&<span key={item.id} className="sf-region sf-existing" style={overlay(item.target)} aria-label={`批注区域 ${index+1}`}><b>{index+1}</b></span>)}
      {loaded&&box&&region&&<span className="sf-region sf-selected" style={overlay(region)} data-testid="feedback-selected-region" aria-label="当前批注区域"/>}
    </div>
    <Feedback error={error}/>
    <button type="button" className="button secondary" disabled={disabled||!loaded} onClick={()=>onChange({x:0,y:0,width:1,height:1})}><Maximize size={16} aria-hidden="true"/>整图</button>
  </div>;
}
