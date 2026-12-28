'use client';

import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {ImagePlus,LoaderCircle,Plus,Save,Trash2,X} from 'lucide-react';
import {api,ApiError,errorMessage} from '../../lib/api';
import type {components} from '../../lib/generated-api';
import {Feedback,IconAction,Modal} from '../ui';
import type {Listing as MarketListingOut,MarketPayload} from './types';
import {useResource} from '../../lib/use-resource';
import type {ServiceCategory} from './profile-types';

export type {MarketPayload,PublicListing,Listing as MarketListingOut} from './types';
export type MarketplaceMediaOut = components['schemas']['MarketplaceMediaOut'];
type Kind = 'work'|'service';
export type ListingForm = {
  title:string;description:string;content_type:MarketPayload['content_type'];quantity:string;amount:string;
  delivery_days:string;revision_limit:string;due_date:string;options:{key:string;label:string;amount:string}[];media_ids:string[];
};
export const creatorContentTypes = {image:'图片',detail_page:'详情页',short_video:'短视频',article:'文章'};

function minorAmount(value:string) {
  if(!/^\d+(?:\.\d{1,2})?$/.test(value))throw Error('价格须为非负金额，最多两位小数。');
  const [whole,fraction='']=value.split('.');
  const amount=Number(whole)*100+Number(fraction.padEnd(2,'0'));
  if(!Number.isSafeInteger(amount)||amount>100000000)throw Error('价格不能超过 1,000,000 元。');
  return amount;
}
function integer(value:string,min:number,max:number,label:string) {
  if(!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value))||Number(value)<min||Number(value)>max)throw Error(`${label}须为 ${min} 至 ${max} 的整数。`);
  return Number(value);
}
export function serializeListing(form:ListingForm):MarketPayload {
  if(!form.title.trim()||form.title.trim().length>120)throw Error('请填写不超过 120 字的标题。');
  if(form.description.length>4000)throw Error('说明不能超过 4000 字。');
  if(!(form.content_type in creatorContentTypes))throw Error('请选择有效的内容类型。');
  if(form.due_date&&(!/^\d{4}-\d{2}-\d{2}$/.test(form.due_date)||new Date(`${form.due_date}T00:00:00Z`).toISOString().slice(0,10)!==form.due_date))throw Error('请填写有效的截止日期。');
  if(form.options.length>12||new Set(form.options.map(option=>option.key)).size!==form.options.length)throw Error('最多添加 12 个不重复的可选项。');
  if(form.media_ids.length>10||new Set(form.media_ids).size!==form.media_ids.length)throw Error('最多选择 10 张不重复的图片。');
  return {title:form.title.trim(),description:form.description,content_type:form.content_type,quantity:integer(form.quantity,1,999,'数量'),amount_minor:minorAmount(form.amount),delivery_days:integer(form.delivery_days,1,365,'交付周期'),revision_limit:integer(form.revision_limit,0,99,'修改次数'),due_date:form.due_date||null,options:form.options.map(option=>{
    if(!/^[a-zA-Z0-9_]{1,32}$/.test(option.key)||!option.label.trim()||option.label.trim().length>120)throw Error('请填写不超过 120 字的可选项名称。');
    return {key:option.key,label:option.label.trim(),amount_minor:minorAmount(option.amount)};
  }),media_ids:[...form.media_ids]};
}
function initialForm(payload?:MarketPayload):ListingForm {
  return payload?{title:payload.title,description:payload.description,content_type:payload.content_type,quantity:String(payload.quantity),amount:(payload.amount_minor/100).toFixed(2),delivery_days:String(payload.delivery_days),revision_limit:String(payload.revision_limit),due_date:payload.due_date??'',options:payload.options.map(option=>({key:option.key,label:option.label,amount:(option.amount_minor/100).toFixed(2)})),media_ids:[...payload.media_ids]}:{title:'',description:'',content_type:'image',quantity:'1',amount:'0.00',delivery_days:'7',revision_limit:'2',due_date:'',options:[],media_ids:[]};
}
export function creatorError(error:unknown):string {
  if(error instanceof ApiError&&error.code==='marketplace_version_conflict')return '版本已变化，当前输入仍保留。请关闭后重新读取，核对最新草稿再操作。';
  if(error instanceof ApiError&&['marketplace_not_found','marketplace_unavailable'].includes(error.code))return '条目已不可用，或当前账号已失去访问权限。请刷新列表。';
  return error instanceof ApiError?errorMessage(error):error instanceof Error?error.message:'操作未完成，请重试。';
}
export function creatorMediaHref(base:string,id:string){return `/api/v1${base}/media/${encodeURIComponent(id)}`;}

export function useCreatorRequestScope(){
  const lifetime=useRef<{active:boolean;requests:Set<AbortController>}|null>(null);
  useEffect(()=>{
    const owner={active:true,requests:new Set<AbortController>()};lifetime.current=owner;
    return ()=>{
      owner.active=false;
      // Cancellation cannot roll back a write already accepted by the server.
      for(const controller of owner.requests)controller.abort();
      owner.requests.clear();if(lifetime.current===owner)lifetime.current=null;
    };
  },[]);
  return ()=>{
    const owner=lifetime.current;if(!owner?.active)return null;
    const controller=new AbortController();owner.requests.add(controller);
    return {signal:controller.signal,active:()=>owner.active&&!controller.signal.aborted,finish:()=>owner.requests.delete(controller)};
  };
}

export function ListingEditor({base,kind,listing,onClose,onSaved}:{base:string;kind:Kind;listing:MarketListingOut|null;onClose:()=>void;onSaved:(listing:MarketListingOut)=>void}) {
  const id=useId();
  const [form,setForm]=useState(()=>initialForm(listing?.draft));
  const categories=useResource<{items:ServiceCategory[]}>('/marketplace/service-categories');
  const [category,setCategory]=useState(listing?.category_id??'');
  const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[conflict,setConflict]=useState(false);
  const [media,setMedia]=useState<Record<string,MarketplaceMediaOut>>({});
  const latch=useRef(false),input=useRef<HTMLInputElement>(null);
  const startRequest=useCreatorRequestScope();
  const noun=kind==='work'?'作品':'服务套餐';
  function change<K extends keyof ListingForm>(key:K,value:ListingForm[K]){setForm(current=>({...current,[key]:value}));}
  async function save(event:FormEvent) {
    event.preventDefault();if(latch.current||conflict)return;
    let payload:MarketPayload;
    try{payload=serializeListing(form);}catch(error){setError(creatorError(error));return;}
    const request=startRequest();if(!request)return;
    latch.current=true;setBusy(true);setError(null);
    try{
      const next=await api<MarketListingOut>(`${base}/listings${listing?`/${encodeURIComponent(listing.id)}`:''}`,{method:listing?'PATCH':'POST',body:listing?{version:listing.version,payload,category_id:category||null}:{kind,payload,category_id:category||null},signal:request.signal});
      if(request.active())onSaved(next);
    }catch(error){if(request.active()){setError(creatorError(error));if(error instanceof ApiError&&error.status===409)setConflict(true);}}
    finally{if(request.active()){latch.current=false;setBusy(false);}request.finish();}
  }
  async function upload(files:File[]) {
    if(latch.current||!files.length)return;
    if(form.media_ids.length+files.length>10){setError('最多上传 10 张图片，请减少本次选择。');return;}
    if(files.some(file=>!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024)){setError('请选择不超过 10MB 的 JPEG、PNG 或 WebP 图片。');return;}
    const request=startRequest();if(!request)return;
    latch.current=true;setBusy(true);setError(null);
    try{
      for(const file of files){
        if(!request.active())return;
        const body=new FormData();body.append('file',file);
        const image=await api<MarketplaceMediaOut>(`${base}/uploads`,{method:'POST',body,signal:request.signal});
        if(!request.active())return;
        setMedia(current=>({...current,[image.id]:image}));
        setForm(current=>({...current,media_ids:current.media_ids.includes(image.id)?current.media_ids:[...current.media_ids,image.id]}));
      }
    }catch(error){if(request.active())setError(creatorError(error));}
    finally{if(request.active()){latch.current=false;setBusy(false);}request.finish();}
  }
  return <Modal open title={`${listing?'编辑':'新建'}${noun}`} description={listing?.status==='published'?'保存仅更新团队草稿，重新发布后才会更新公开内容。':'草稿仅本方团队可见。'} busy={busy} onOpenChange={open=>{if(!open)onClose();}}>
    <form className="mc-editor cat-scope" onSubmit={save}>
      <fieldset disabled={busy} className="mc-fields">
        <div className="field"><label htmlFor={`${id}-title`}>标题</label><input id={`${id}-title`} maxLength={120} required value={form.title} onChange={event=>change('title',event.target.value)}/></div>
        <div className="field"><label htmlFor={`${id}-description`}>公开说明</label><textarea id={`${id}-description`} rows={3} maxLength={4000} value={form.description} onChange={event=>change('description',event.target.value)}/></div>
        <div className="mc-form-grid">
          <div className="field"><label htmlFor={`${id}-type`}>内容类型</label><select id={`${id}-type`} value={form.content_type} onChange={event=>{const type=event.target.value;if(type==='image'||type==='detail_page'||type==='short_video'||type==='article')change('content_type',type);}}>{Object.entries(creatorContentTypes).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></div>
          <div className="field"><label htmlFor={`${id}-quantity`}>套餐数量</label><input id={`${id}-quantity`} type="number" min={1} max={999} step={1} required value={form.quantity} onChange={event=>change('quantity',event.target.value)}/></div>
          <div className="field"><label htmlFor={`${id}-amount`}>参考价格（元）</label><input id={`${id}-amount`} inputMode="decimal" required value={form.amount} onChange={event=>change('amount',event.target.value)}/></div>
          <div className="field"><label htmlFor={`${id}-days`}>交付周期（天）</label><input id={`${id}-days`} type="number" min={1} max={365} step={1} required value={form.delivery_days} onChange={event=>change('delivery_days',event.target.value)}/></div>
          <div className="field"><label htmlFor={`${id}-revision`}>修改次数</label><input id={`${id}-revision`} type="number" min={0} max={99} step={1} required value={form.revision_limit} onChange={event=>change('revision_limit',event.target.value)}/></div>
          <div className="field"><label htmlFor={`${id}-due`}>截止日期</label><input id={`${id}-due`} type="date" value={form.due_date} onChange={event=>change('due_date',event.target.value)}/></div>
        </div>
        {kind==='service'&&<div className="field"><label htmlFor={`${id}-category`}>服务分类</label><select id={`${id}-category`} value={category} onChange={e=>setCategory(e.target.value)}><option value="">未分类</option>{categories.data?.items.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>{categories.error&&<p role="alert">{categories.error}</p>}</div>}
        <section className="mc-editor-section" aria-label="公开图片">
          <header className="mc-section-head"><h3>公开图片 <span>{form.media_ids.length}/10</span></h3><input ref={input} className="sr-only" type="file" multiple accept="image/jpeg,image/png,image/webp" aria-label="上传公开图片" disabled={busy||form.media_ids.length>=10} onChange={event=>{const files=Array.from(event.target.files??[]);event.target.value='';void upload(files);}}/><button className="button secondary" type="button" disabled={busy||form.media_ids.length>=10} onClick={()=>input.current?.click()}><ImagePlus size={16}/>上传图片</button></header>
          {form.media_ids.length?<ul className="mc-media">{form.media_ids.map((mediaId,index)=><li key={mediaId}><img src={creatorMediaHref(base,mediaId)} alt={media[mediaId]?.filename??`公开图片 ${index+1}`} width={160} height={120} loading="lazy" decoding="async"/><IconAction label={`移除图片 ${index+1}`} disabled={busy} onClick={()=>change('media_ids',form.media_ids.filter(value=>value!==mediaId))}><X size={15}/></IconAction></li>)}</ul>:<p className="mc-note">暂无上传图片{kind==='work'?'，发布作品前需至少一张。':'。'}</p>}
        </section>
        {kind==='service'&&<section className="mc-editor-section" aria-label="套餐可选项"><header className="mc-section-head"><h3>可选项 <span>{form.options.length}/12</span></h3><button className="button secondary" type="button" disabled={form.options.length>=12||busy} onClick={()=>change('options',[...form.options,{key:`option_${crypto.randomUUID().replaceAll('-','').slice(0,24)}`,label:'',amount:'0.00'}])}><Plus size={16}/>添加可选项</button></header>
          {form.options.map((option,index)=><div className="mc-option" key={option.key}><div className="field"><label htmlFor={`${id}-${option.key}-label`}>可选项名称 {index+1}</label><input id={`${id}-${option.key}-label`} maxLength={120} required value={option.label} onChange={event=>change('options',form.options.map(item=>item.key===option.key?{...item,label:event.target.value}:item))}/></div><div className="field"><label htmlFor={`${id}-${option.key}-amount`}>可选项价格（元）{index+1}</label><input id={`${id}-${option.key}-amount`} inputMode="decimal" required value={option.amount} onChange={event=>change('options',form.options.map(item=>item.key===option.key?{...item,amount:event.target.value}:item))}/></div><IconAction label={`移除可选项 ${index+1}`} disabled={busy} onClick={()=>change('options',form.options.filter(item=>item.key!==option.key))}><Trash2 size={16}/></IconAction></div>)}
        </section>}
      </fieldset>
      <Feedback error={error}/>
      <footer className="mc-editor-footer"><button className="button secondary" type="button" disabled={busy} onClick={onClose}>取消</button><button className="button primary" type="submit" disabled={busy||conflict}>{busy?<LoaderCircle className="spin" size={16}/>:<Save size={16}/>} {busy?'处理中...':'保存草稿'}</button></footer>
    </form>
  </Modal>;
}
