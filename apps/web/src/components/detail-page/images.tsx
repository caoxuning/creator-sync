'use client';

import {useEffect,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight} from 'lucide-react';
import {errorMessage} from '../../lib/api';
import {Feedback,IconAction,Loading,Modal} from '../ui';
import {PageImage} from './content';
import {pageRequest} from './request';
import type {PageImageOut,PageImagePage} from './types';

export function ImagePicker({endpoint,base,cooperation,onClose,onSelect}:{endpoint:string;base:string;cooperation:string;onClose:()=>void;onSelect:(image:PageImageOut)=>void}){
  const [kind,setKind]=useState('all'),[offset,setOffset]=useState(0),[data,setData]=useState<PageImagePage|null>(null),[error,setError]=useState<string|null>(null),[busy,setBusy]=useState(true),[retry,setRetry]=useState(0);
  const generation=useRef(0);
  useEffect(()=>{
    const controller=new AbortController(),ticket=++generation.current;setBusy(true);setData(null);setError(null);
    void pageRequest<PageImagePage>(`${endpoint}/images?kind=${kind}&limit=24&offset=${offset}`,{signal:controller.signal,active:()=>ticket===generation.current}).then(next=>{if(!controller.signal.aborted&&ticket===generation.current){setData(next);setBusy(false);}},reason=>{if(!controller.signal.aborted&&ticket===generation.current){setError(errorMessage(reason));setBusy(false);}});
    return()=>{generation.current++;controller.abort();};
  },[endpoint,kind,offset,retry]);
  return <Modal open onOpenChange={open=>{if(!open)onClose();}} title="选择详情页图片" description="本合作共享图与本项目制作图">
    <div className="detail-page dp-picker"><label className="dp-field">图片来源<select aria-label="图片来源" value={kind} onChange={e=>{setKind(e.target.value);setOffset(0);}}><option value="all">全部图片</option><option value="shared">合作共享图</option><option value="upload">项目制作图</option></select></label>
      {busy?<Loading label="正在读取图片"/>:error?<><Feedback error={error}/><button className="button secondary" onClick={()=>setRetry(n=>n+1)}>重试图片列表</button></>:<><div className="dp-image-grid">{data?.items.map(item=><button className="dp-image-option" key={`${item.kind}:${item.id}`} aria-label={`选择 ${item.filename}`} onClick={()=>onSelect(item)}><PageImage base={base} cooperation={cooperation} block={{id:item.id,type:'image',kind:item.kind,media_id:item.id,alt:item.filename,caption:''}}/><span>{item.filename}</span><small>{item.kind==='shared'?'合作共享图':'项目制作图'} · {item.width} × {item.height}</small></button>)}</div>{!data?.items.length&&<p className="dp-empty">当前来源暂无图片</p>}<footer className="dp-pagination"><span>{data?.total??0} 张 · 第 {Math.floor(offset/24)+1} 页</span><div className="dp-actions"><IconAction label="上一页图片" disabled={offset===0} onClick={()=>setOffset(n=>Math.max(0,n-24))}><ChevronLeft size={18}/></IconAction><IconAction label="下一页图片" disabled={offset+24>=(data?.total??0)} onClick={()=>setOffset(n=>n+24)}><ChevronRight size={18}/></IconAction></div></footer></>}
    </div>
  </Modal>;
}
