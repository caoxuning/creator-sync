'use client';
import {Plus,Trash2,ListPlus} from 'lucide-react';
import {money,moneyInput} from '@/lib/brand-workflow';
import type {QuoteLineItem,SharedServiceSource} from './types';

export function QuoteLines({items=[]}:{items?:QuoteLineItem[]}) {
  if(!items.length)return <p className="muted">未列明细</p>;
  return <ul className="coop-pricing-summary">{items.map(line=><li key={line.id}><strong>{line.title}</strong><span>{line.optional?'可选':'必选'} · {line.selected?'已包含':'未包含'} · {line.quantity} × {money(line.unit_amount_minor)} = {money(line.quantity*line.unit_amount_minor)}</span>{line.source_option_key&&<span>来源选项：{line.source_option_key}</span>}</li>)}</ul>;
}

export function QuoteLinesEditor({items=[],disabled=false,source,onChange,onAmount}:{items?:QuoteLineItem[];disabled?:boolean;source?:SharedServiceSource|null;onChange:(items:QuoteLineItem[],amount?:string)=>void;onAmount:(amount:string)=>void}) {
  function update(index:number,patch:Partial<QuoteLineItem>){onChange(items.map((item,i)=>i===index?{...item,...patch}:item));}
  const total=items.filter(l=>l.selected).reduce((sum,l)=>sum+l.quantity*l.unit_amount_minor,0);
  return <div className="coop-wide coop-pricing-editor"><h3>报价明细</h3>
    {source&&<button type="button" className="button secondary" disabled={disabled||items.length>0} onClick={()=>{
      const rows:QuoteLineItem[]=[{id:crypto.randomUUID(),title:source.title,quantity:1,unit_amount_minor:source.base_amount_minor,optional:false,selected:true,source_option_key:null},...source.selected_options.map(o=>({id:crypto.randomUUID(),title:o.title,quantity:1,unit_amount_minor:o.amount_minor,optional:true,selected:true,source_option_key:o.key}))];
      onChange(rows,moneyInput(rows.reduce((sum,l)=>sum+l.quantity*l.unit_amount_minor,0)));
    }}><ListPlus size={16}/>引用套餐明细</button>}
    {!items.length&&<p className="muted">未列明细</p>}
    {items.map((line,index)=><fieldset key={line.id} className="coop-pricing-line" disabled={disabled}><legend>计价行 {index+1}</legend>
      <div className="field coop-wide"><label htmlFor={`${line.id}-title`}>明细名称</label><input id={`${line.id}-title`} maxLength={120} required value={line.title} onChange={e=>update(index,{title:e.target.value})}/></div>
      <div className="field"><label htmlFor={`${line.id}-qty`}>计价数量</label><input id={`${line.id}-qty`} type="number" min={1} max={999999} step={1} required value={line.quantity} onChange={e=>update(index,{quantity:e.target.value===''?0:Number(e.target.value)})}/></div>
      <div className="field"><label htmlFor={`${line.id}-unit`}>单价（分）</label><input id={`${line.id}-unit`} type="number" min={0} max={100000000} step={1} required value={line.unit_amount_minor} onChange={e=>update(index,{unit_amount_minor:e.target.value===''?0:Number(e.target.value)})}/></div>
      <label><input type="checkbox" checked={line.optional} onChange={e=>update(index,{optional:e.target.checked,...(!e.target.checked?{selected:true}:{})})}/>可选项</label>
      <label><input type="checkbox" checked={line.selected} disabled={!line.optional||disabled} onChange={e=>update(index,{selected:e.target.checked})}/>选中</label>
      <button type="button" className="icon-button" title={`删除计价行 ${index+1}`} aria-label={`删除计价行 ${index+1}`} onClick={()=>onChange(items.filter((_,i)=>i!==index))}><Trash2 size={16}/></button>
    </fieldset>)}
    <div className="coop-actions"><button type="button" className="button secondary" disabled={disabled||items.length>=50} onClick={()=>onChange([...items,{id:crypto.randomUUID(),title:'',quantity:1,unit_amount_minor:0,optional:false,selected:true,source_option_key:null}])}><Plus size={16}/>添加计价行</button>
      {!!items.length&&<><span>选中明细合计 {money(total)}</span><button type="button" className="button secondary" disabled={disabled||total>100000000} onClick={()=>onAmount(moneyInput(total))}>采用明细合计</button></>}
    </div>
  </div>;
}
