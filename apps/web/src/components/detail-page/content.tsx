'use client';

import {useState} from 'react';
import {ArrowDown,ArrowUp,Heading,ImagePlus,ListPlus,Plus,Trash2,Type,Upload} from 'lucide-react';
import {IconAction} from '../ui';
import {imageHref,moveBlock,newBlock} from './domain';
import type {ImageBlock,PageBlock,PageContent} from './types';

const names={heading:'标题',text:'正文',image:'图片',parameters:'参数'};
export function PageImage({base,cooperation,block,imageSrc}:{base:string;cooperation:string;block:ImageBlock;imageSrc?:(block:ImageBlock)=>string}){
  const src=imageSrc?imageSrc(block):block.media_id?imageHref(base,cooperation,block):'', [failed,setFailed]=useState('');
  return <div className="dp-image-frame">{src&&failed!==src?<img src={src} alt={block.alt} loading="lazy" onError={()=>setFailed(src)} decoding="async"/>:<span>{src?'图片已无法访问':'尚未选择图片'}</span>}</div>;
}
export function PagePreview({value,base,cooperation,imageSrc}:{value:PageContent;base:string;cooperation:string;imageSrc?:(block:ImageBlock)=>string}){
  return <article className="dp-preview"><h2 className="dp-page-title">{value.title}</h2>{!value.blocks.length&&<p className="dp-muted">暂无区块</p>}{value.blocks.map(block=>{
    if(block.type==='heading')return block.level===2?<h2 key={block.id}>{block.text}</h2>:<h3 key={block.id}>{block.text}</h3>;
    if(block.type==='text')return <p className="dp-prose" key={block.id}>{block.text}</p>;
    if(block.type==='image')return <figure key={block.id}><PageImage base={base} cooperation={cooperation} block={block} imageSrc={imageSrc}/>{block.caption&&<figcaption>{block.caption}</figcaption>}</figure>;
    return <dl className="dp-parameters" key={block.id}>{block.rows.map((row,index)=><div key={index}><dt>{row.key}</dt><dd>{row.value}{row.unit&&` ${row.unit}`}</dd></div>)}</dl>;
  })}</article>;
}
export function PageEditor({value,onChange,disabled,base,cooperation,onChoose,onUpload}:{value:PageContent;onChange:(value:PageContent)=>void;disabled:boolean;base:string;cooperation:string;onChoose:(id:string)=>void;onUpload:(id:string,file:File)=>void}){
  function update(id:string,next:PageBlock){onChange({...value,blocks:value.blocks.map(b=>b.id===id?next:b)});}
  return <div className="dp-editor"><label className="dp-field">页面标题<input aria-label="页面标题" value={value.title} maxLength={240} disabled={disabled} onChange={e=>onChange({...value,title:e.target.value})}/></label>
    <div className="dp-section-heading"><h2>内容区块</h2><span className="dp-muted">{value.blocks.length} / 80</span></div>
    {!value.blocks.length&&<p className="dp-empty">暂无内容区块</p>}
    <div className="dp-blocks">{value.blocks.map((block,index)=>{
      const n=index+1,label=`区块 ${n}`;
      return <section key={block.id} className="dp-block" aria-label={`内容${label} · ${names[block.type]}`}>
        <header className="dp-block-heading"><h3><span>{String(n).padStart(2,'0')}</span>{names[block.type]}</h3><div className="dp-actions">
          <IconAction label={`上移${label}`} disabled={disabled||index===0} onClick={()=>onChange({...value,blocks:moveBlock(value.blocks,index,-1)})}><ArrowUp size={16}/></IconAction>
          <IconAction label={`下移${label}`} disabled={disabled||index===value.blocks.length-1} onClick={()=>onChange({...value,blocks:moveBlock(value.blocks,index,1)})}><ArrowDown size={16}/></IconAction>
          <IconAction label={`删除${label}`} danger disabled={disabled} onClick={()=>onChange({...value,blocks:value.blocks.filter(b=>b.id!==block.id)})}><Trash2 size={16}/></IconAction>
        </div></header>
        {block.type==='heading'&&<div className="dp-heading-fields"><label className="dp-field">标题<input aria-label={`${label} 标题`} value={block.text} maxLength={240} disabled={disabled} onChange={e=>update(block.id,{...block,text:e.target.value})}/></label><label className="dp-field">层级<select aria-label={`${label} 标题层级`} value={block.level} disabled={disabled} onChange={e=>{const level=Number(e.target.value);if(level===2||level===3)update(block.id,{...block,level});}}><option value={2}>二级标题</option><option value={3}>三级标题</option></select></label></div>}
        {block.type==='text'&&<label className="dp-field">正文<textarea aria-label={`${label} 正文`} value={block.text} maxLength={8000} rows={4} disabled={disabled} onChange={e=>update(block.id,{...block,text:e.target.value})}/></label>}
        {block.type==='image'&&<><div className="dp-image-editor"><PageImage block={block} base={base} cooperation={cooperation}/><div className="dp-image-fields"><div className="dp-actions"><button className="button secondary" disabled={disabled} onClick={()=>onChoose(block.id)} aria-label={`${label} 选择图片`}><ImagePlus size={16}/>选择图片</button><label className={`button secondary dp-upload${disabled?' dp-disabled':''}`}><Upload size={16}/>上传图片<input className="sr-only" aria-label={`${label} 上传图片`} type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)onUpload(block.id,file);}}/></label></div><label className="dp-field">替代文字<input aria-label={`${label} 替代文字`} value={block.alt} maxLength={400} disabled={disabled} onChange={e=>update(block.id,{...block,alt:e.target.value})}/></label><label className="dp-field">图片说明<textarea aria-label={`${label} 图片说明`} value={block.caption} maxLength={1000} rows={2} disabled={disabled} onChange={e=>update(block.id,{...block,caption:e.target.value})}/></label></div></div></>}
        {block.type==='parameters'&&<><div className="dp-rows">{block.rows.map((row,r)=><div className="dp-row" key={r}>{(['key','value','unit'] as const).map(field=><label className="dp-field" key={field}>{field==='key'?'名称':field==='value'?'值':'单位'}<input aria-label={`${label} 参数 ${r+1} ${field==='key'?'名称':field==='value'?'值':'单位'}`} value={row[field]} maxLength={{key:160,value:600,unit:60}[field]} disabled={disabled} onChange={e=>update(block.id,{...block,rows:block.rows.map((item,i)=>i===r?{...item,[field]:e.target.value}:item)})}/></label>)}<IconAction label={`${label} 删除参数 ${r+1}`} disabled={disabled} danger onClick={()=>update(block.id,{...block,rows:block.rows.filter((_,i)=>i!==r)})}><Trash2 size={16}/></IconAction></div>)}</div><button className="button secondary" aria-label={`${label} 新增参数`} disabled={disabled||block.rows.length>=30} onClick={()=>update(block.id,{...block,rows:[...block.rows,{key:'',value:'',unit:''}]})}><Plus size={16}/>新增参数</button></>}
      </section>;
    })}</div>
    <div className="dp-add" role="group" aria-label="新增区块">{([{type:'heading',Icon:Heading},{type:'text',Icon:Type},{type:'image',Icon:ImagePlus},{type:'parameters',Icon:ListPlus}] as const).map(({type,Icon})=><button className="button secondary" key={type} aria-label={`新增${names[type]}区块`} disabled={disabled||value.blocks.length>=80||type==='image'&&value.blocks.filter(b=>b.type==='image').length>=20} onClick={()=>onChange({...value,blocks:[...value.blocks,newBlock(type)]})}><Icon size={17}/>{names[type]}</button>)}</div>
  </div>;
}
