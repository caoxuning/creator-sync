'use client';

import {useState} from 'react';
import {ImageOff,X} from 'lucide-react';
import {IconAction} from '../ui';
import {uploadHref} from './domain';
import type {ProductionImage} from './types';

export function ProductionMedia({images,workspaceId,projectId,onRemove,disabled=false}:{images:ProductionImage[];workspaceId:string;projectId:string;onRemove?:(id:string)=>void;disabled?:boolean}) {
  return <div className="production-media-grid">{images.map(image=><ImageTile key={image.id} image={image} src={uploadHref(workspaceId,projectId,image.id)} onRemove={onRemove} disabled={disabled}/>)}</div>;
}
function ImageTile({image,src,onRemove,disabled}:{image:ProductionImage;src:string;onRemove?:(id:string)=>void;disabled:boolean}) {
  const [error,setError]=useState(false);
  return <figure className="production-image">
    {error?<div className="production-image-error"><ImageOff size={24}/>图片暂不可读</div>:<a href={src} target="_blank" rel="noreferrer"><img src={src} alt={image.filename} width={image.width} height={image.height} onError={()=>setError(true)} loading="lazy" decoding="async"/></a>}
    <figcaption><span>{image.filename}<small>{image.width} × {image.height}</small></span>{onRemove&&<IconAction label={`移除草稿图片 ${image.filename}`} disabled={disabled} onClick={()=>onRemove(image.id)}><X size={16}/></IconAction>}</figcaption>
  </figure>;
}
