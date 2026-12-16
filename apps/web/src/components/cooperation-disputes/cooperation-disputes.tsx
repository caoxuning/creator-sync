'use client';

import {useEffect, useId, useRef, useState} from 'react';
import {Check, ChevronLeft, ChevronRight, MessageSquare, Plus, RefreshCw, RotateCcw} from 'lucide-react';
import {api, errorMessage} from '@/lib/api';
import {useResource} from '@/lib/use-resource';
import {useWorkspace} from '../shell';
import {useSession} from '../session';
import {ConfirmDialog, DateText, Feedback, IconAction, LoadError, Loading} from '../ui';
import type {Dispute, DisputeEntry, DisputePage, EntryPage} from './types';
import './cooperation-disputes.css';

type Command = {kind:'open'|'notes'|'resolve'|'reopen'; row?:Dispute; text:string; requestId:string};
const labels = {open:'发起争议',notes:'追加讨论',resolve:'记录解决',reopen:'重新打开'};
const historyLabels = {opened:'发起',note:'讨论',resolved:'人工记录解决（非裁决）',reopened:'重新打开'};

export function CooperationDisputes({workspaceId, cooperationId}:{workspaceId:string;cooperationId:string}) {
  const {workspace} = useWorkspace();
  const {user} = useSession();
  return <Panel key={`${user?.id}:${workspaceId}:${cooperationId}:${workspace.role}:${workspace.kind}`} workspaceId={workspaceId} cooperationId={cooperationId}/>;
}

function Panel({workspaceId, cooperationId}:{workspaceId:string;cooperationId:string}) {
  const base = `/workspaces/${encodeURIComponent(workspaceId)}/cooperations/${encodeURIComponent(cooperationId)}/disputes`;
  const [offset,setOffset] = useState(0), resource = useResource<DisputePage>(`${base}?limit=20&offset=${offset}`);
  const [reason,setReason] = useState(''), [texts,setTexts] = useState<Record<string,string>>({});
  const [command,setCommand] = useState<Command|null>(null), [busy,setBusy] = useState(false), [error,setError] = useState<string|null>(null);
  const [histories,setHistories] = useState<Record<string,{items:DisputeEntry[];offset:number}>>({});
  const controller = useRef<AbortController|null>(null), mounted = useRef(false), inFlight = useRef(false), id = useId();
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;controller.current?.abort();};},[]);
  const value = resource.data;
  function prepare(kind:Command['kind'], row?:Dispute) {
    setError(null);
    setCommand({kind,row,text:kind==='open'?reason.trim():(texts[row!.id]||'').trim(),requestId:crypto.randomUUID()});
  }
  async function execute() {
    if(!command || !value?.can_write || inFlight.current)return;
    inFlight.current=true;setBusy(true);setError(null);
    const request = new AbortController();controller.current=request;
    try {
      const suffix=command.kind==='open'?'':`/${command.row!.id}/${command.kind}`;
      await api<Dispute>(base+suffix,{method:'POST',signal:request.signal,body:command.kind==='open'?{reason:command.text,cooperation_version:value.cooperation_version,request_id:command.requestId}:{version:command.row!.version,body:command.text}});
      if(!mounted.current || request.signal.aborted)return;
      setCommand(null);setReason('');setTexts({});setHistories({});resource.reload();
    } catch(cause) {if(mounted.current&&!request.signal.aborted)setError(errorMessage(cause));}
    finally {if(mounted.current&&!request.signal.aborted){inFlight.current=false;setBusy(false);}}
  }
  async function older(row:Dispute) {
    if(inFlight.current)return;
    inFlight.current=true;setBusy(true);setError(null);
    const request=new AbortController();controller.current=request;
    const nextOffset=histories[row.id]?.offset??row.entries.length;
    try {
      const page=await api<EntryPage>(`${base}/${row.id}/entries?limit=20&offset=${nextOffset}&version=${row.version}`,{signal:request.signal});
      if(mounted.current&&!request.signal.aborted)setHistories(previous=>({...previous,[row.id]:{items:page.items,offset:nextOffset+page.items.length}}));
    } catch(cause){if(mounted.current&&!request.signal.aborted)setError(errorMessage(cause));}
    finally {if(mounted.current&&!request.signal.aborted){inFlight.current=false;setBusy(false);}}
  }
  return <section className="coop-section cooperation-disputes" aria-label="履约争议">
    <header className="dispute-toolbar"><h2>履约争议</h2><IconAction label="刷新争议记录" disabled={busy} onClick={()=>{setHistories({});resource.reload();}}><RefreshCw size={16}/></IconAction></header>
    {resource.loading?<Loading label="正在加载争议记录"/>:resource.error?<LoadError message={resource.error} retry={resource.reload}/>:value&&<>
      {!value.can_write&&<p className="muted">当前仅可查阅记录</p>}
      {value.can_write&&<div className="dispute-compose"><label htmlFor={`${id}-reason`}>争议原因</label><textarea id={`${id}-reason`} maxLength={4000} value={reason} disabled={busy} onChange={e=>setReason(e.target.value)}/><button className="button secondary" disabled={busy||!reason.trim()} onClick={()=>prepare('open')}><Plus size={16}/>发起争议</button></div>}
      {!value.items.length&&<p className="muted">暂无争议记录</p>}
      {value.items.map(row=><article className="dispute-record" key={row.id}>
        <header className="dispute-toolbar"><h3>{row.reason}</h3><span role="status">{row.status==='open'?'待解决':'已记录解决'}</span></header>
        {row.entry_total>row.entries.length&&<div className="dispute-toolbar"><span>共 {row.entry_total} 条记录</span><button className="button secondary" disabled={busy||(histories[row.id]?.offset??row.entries.length)>=row.entry_total} onClick={()=>void older(row)}><ChevronLeft size={16}/>较早记录</button>{histories[row.id]&&<button className="button secondary" disabled={busy} onClick={()=>setHistories(previous=>{const next={...previous};delete next[row.id];return next;})}><ChevronRight size={16}/>最新记录</button>}</div>}
        <ol className="dispute-history">{(histories[row.id]?.items??row.entries).map(entry=><li key={entry.id}><div className="dispute-meta"><strong>{historyLabels[entry.kind]}</strong><span>{entry.actor_workspace_id===workspaceId?'本方':'对方'} · {entry.actor_name}</span><DateText value={entry.created_at}/></div><p>{entry.body}</p></li>)}</ol>
        {value.can_write&&<div className="dispute-compose"><label htmlFor={`${id}-${row.id}`}>讨论或处理记录</label><textarea id={`${id}-${row.id}`} maxLength={4000} value={texts[row.id]||''} disabled={busy} onChange={e=>setTexts(previous=>({...previous,[row.id]:e.target.value}))}/><div className="dispute-toolbar">
          {row.status==='open'?<><button className="button secondary" disabled={busy||!texts[row.id]?.trim()} onClick={()=>prepare('notes',row)}><MessageSquare size={16}/>追加讨论</button><button className="button secondary" disabled={busy||!texts[row.id]?.trim()} onClick={()=>prepare('resolve',row)}><Check size={16}/>记录解决</button></>:<button className="button secondary" disabled={busy||!texts[row.id]?.trim()} onClick={()=>prepare('reopen',row)}><RotateCcw size={16}/>重新打开</button>}
        </div></div>}
      </article>)}
      {value.total>20&&<nav className="dispute-toolbar" aria-label="争议分页"><IconAction label="上一页争议" disabled={busy||offset===0} onClick={()=>{setHistories({});setOffset(Math.max(0,offset-20));}}><ChevronLeft size={16}/></IconAction><span>共 {value.total} 条争议</span><IconAction label="下一页争议" disabled={busy||offset+20>=value.total} onClick={()=>{setHistories({});setOffset(offset+20);}}><ChevronRight size={16}/></IconAction></nav>}
    </>}
    {!command&&<Feedback error={error}/>}
    <ConfirmDialog open={command!==null} onOpenChange={open=>{if(!open&&!busy){setCommand(null);setError(null);}}} title={command?labels[command.kind]:'履约争议'} description={`将为本次合作记录：${command?.text??''}。${command?.kind==='resolve'?'这是人工记录的处理结论，不代表双方签署或自动仲裁。':'保留完整历史。'}不会自动更改约定、付款、验收数量或合作执行状态。`} confirmLabel="确认记录" busy={busy} error={error} onConfirm={()=>void execute()}/>
  </section>;
}
