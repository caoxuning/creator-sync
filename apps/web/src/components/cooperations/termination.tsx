'use client';

import {useState} from 'react';
import {Check, CircleStop, RefreshCw} from 'lucide-react';
import {api, errorMessage} from '@/lib/api';
import {useResource} from '@/lib/use-resource';
import {ConfirmDialog, Feedback, IconAction, LoadError, Loading} from '../ui';

type RecordOut={id:string;version:number;base_terms_version:number;reason:string;status:'pending'|'terminated'|'withdrawn';brand_confirmed_at:string|null;creator_confirmed_at:string|null;released_quantity:number;retained_quantity:number};
type Page={terms_version:number;record:RecordOut|null};

export function CooperationTermination({base,role,kind,title,onChanged}:{base:string;role:string;kind:string;title:string;onChanged?:()=>void}) {
  const path=base+'/termination',resource=useResource<Page>(path);
  const [reason,setReason]=useState(''),[command,setCommand]=useState<'propose'|'confirm'|'withdraw'|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
  const value=resource.data,row=value?.record,manager=['owner','admin'].includes(role);
  const signed=kind==='client'?row?.brand_confirmed_at:row?.creator_confirmed_at;
  async function execute(){
    if(busy||!command||!value||!manager)return;
    setBusy(true);setError(null);
    try{const next=await api<RecordOut>(path+(command==='propose'?'':'/'+command),{method:'POST',body:command!=='propose'?{version:row?.version}:{reason:reason.trim(),base_terms_version:value.terms_version,...(row?{version:row.version}:{})}});resource.replace({...value,record:next});setCommand(null);onChanged?.();}
    catch(cause){setError(errorMessage(cause));}finally{setBusy(false);}
  }
  return <section className="coop-section" aria-label="合作终止">
    <div className="coop-actions"><h2>合作终止</h2><IconAction label="刷新终止记录" disabled={busy} onClick={()=>{setError(null);resource.reload();}}><RefreshCw size={16}/></IconAction></div>
    {resource.loading?<Loading label="正在加载终止记录"/>:resource.error?<LoadError message={resource.error} retry={resource.reload}/>:<>
      {row&&row.status!=='withdrawn'?<><p role="status">{row.status==='terminated'?'已双边确认终止':'待双方确认终止'}</p><p style={{overflowWrap:'anywhere'}}>{row.reason}</p><dl className="coop-facts"><div><dt>品牌方</dt><dd>{row.brand_confirmed_at?'已确认':'待确认'}</dd></div><div><dt>创作者方</dt><dd>{row.creator_confirmed_at?'已确认':'待确认'}</dd></div>{row.status==='terminated'&&<><div><dt>保留已验收数量</dt><dd>{row.retained_quantity}</dd></div><div><dt>释放未履行分配</dt><dd>{row.released_quantity}</dd></div></>}</dl>
        {row.status==='pending'&&manager&&!signed&&<button className="button secondary" disabled={busy} onClick={()=>setCommand('confirm')}><Check size={16}/>确认本方终止</button>}
        {row.status==='pending'&&manager&&<button className="button secondary" disabled={busy} onClick={()=>setCommand('withdraw')}>撤回终止提议</button>}
      </>:manager?<><div className="field"><label htmlFor="termination-reason">终止原因</label><textarea id="termination-reason" value={reason} maxLength={4000} disabled={busy} onChange={event=>setReason(event.target.value)}/></div><button className="button secondary" disabled={busy||!reason.trim()} onClick={()=>setCommand('propose')}><CircleStop size={16}/>提出终止合作</button></>:<p className="muted">暂无终止记录</p>}
    </>}
    {!command&&<Feedback error={error}/>}
    <ConfirmDialog open={command!==null} onOpenChange={open=>{if(!open){setCommand(null);setError(null);}}} title={command==='propose'?'提出终止合作':command==='withdraw'?'撤回终止提议':'确认本方终止'} description={`「${title}」：${command==='propose'?'记录终止原因，尚不终止订单。':command==='withdraw'?'撤回本次终止提议并保留签署历史，订单继续。':'双方均确认后，本订单停止制作，仅释放未履行分配；已验收成果和报价保留，其他订单继续。费用不自动取消。'}`} confirmLabel={command==='propose'?'确认提出':command==='withdraw'?'确认撤回':'确认终止'} busy={busy} error={error} onConfirm={()=>void execute()}/>
  </section>;
}
