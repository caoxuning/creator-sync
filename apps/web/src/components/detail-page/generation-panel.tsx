'use client';

import {useEffect,useRef,useState} from 'react';
import {Sparkles,Square} from 'lucide-react';
import {Modal,Feedback} from '../ui';
import {adoptGeneratedBlock,generateBlock,type BlockGenerationContext,type BlockGenerationProvider,type BlockProposal} from './block-generation';
import type {PageContent} from './types';

export function BlockGenerationPanel({provider,context,onAdopt}:{provider:BlockGenerationProvider;context:BlockGenerationContext;onAdopt:(content:PageContent)=>void}){
 const current=useRef(context);current.current=context;
 const controller=useRef<AbortController|null>(null),ticket=useRef(0);
 const [target,setTarget]=useState(''),[instruction,setInstruction]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[proposal,setProposal]=useState<BlockProposal|null>(null);
 const stamp=JSON.stringify(context);
 useEffect(()=>{ticket.current++;controller.current?.abort();setBusy(false);setProposal(null);setError(null);return()=>{ticket.current++;controller.current?.abort();};},[stamp,provider]);
 const selected=context.content.blocks.some(b=>b.id===target)?target:context.content.blocks[0]?.id??'';
 async function run(){
  if(controller.current&&!controller.current.signal.aborted||!selected||!current.current.canEdit)return;
  const abort=new AbortController();controller.current=abort;const runId=++ticket.current;setBusy(true);setError(null);setProposal(null);
  try{
   const next=await generateBlock(provider,()=>current.current,selected,instruction,AbortSignal.any([abort.signal,AbortSignal.timeout(60000)]));
   if(runId===ticket.current)setProposal(next);
  }catch(reason){if(runId===ticket.current)setError(reason instanceof Error?reason.name==='TimeoutError'?'生成超时，原草稿未变。':reason.message:'生成未完成，原草稿未变。');}
  finally{if(runId===ticket.current){controller.current=null;setBusy(false);}}
 }
 function cancel(){ticket.current++;controller.current?.abort();controller.current=null;setBusy(false);setProposal(null);setError(null);}
 function adopt(){if(!proposal)return;try{const next=adoptGeneratedBlock(proposal,current.current);onAdopt(next);setProposal(null);setError(null);}catch(reason){setError(reason instanceof Error?reason.message:'提案已失效。');setProposal(null);}}
 return <section aria-label="局部内容修改" className="dp-block">
  <h2>局部内容修改</h2>
  <Feedback error={error}/>
  <label className="dp-field">目标区块<select aria-label="生成目标区块" value={selected} disabled={busy||!!proposal||!context.canEdit} onChange={e=>setTarget(e.target.value)}>{context.content.blocks.map((b,i)=><option key={b.id} value={b.id}>区块 {i+1} · {({heading:'标题',text:'正文',image:'图片说明',parameters:'参数'})[b.type]}</option>)}</select></label>
  <label className="dp-field">修改要求<textarea aria-label="局部修改要求" value={instruction} maxLength={4000} rows={3} disabled={busy||!!proposal||!context.canEdit} onChange={e=>setInstruction(e.target.value)}/></label>
  <div className="dp-actions"><button className="button secondary" disabled={busy||!!proposal||!context.canEdit||!selected||!instruction.trim()} onClick={()=>void run()}><Sparkles size={16}/>生成修改建议</button>{busy&&<button className="button secondary" onClick={cancel}><Square size={16}/>取消生成</button>}</div>
  <Modal open={!!proposal} onOpenChange={open=>{if(!open)cancel();}} title="采用区块修改建议" description="仅替换选中区块的本地待保存内容；其他区块、服务端草稿、历史版本与正式提交均不改变。保存仍需另行确认。">
   {proposal&&<div><h3>原内容</h3><pre className="dp-prose" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(proposal.original,null,2)}</pre><h3>建议内容</h3><pre className="dp-prose" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(proposal.replacement,null,2)}</pre></div>}
   <div className="dp-actions"><button className="button secondary" onClick={cancel}>取消建议</button><button className="button primary" disabled={!context.canEdit} onClick={adopt}>采用到本地草稿</button></div>
  </Modal>
 </section>;
}
