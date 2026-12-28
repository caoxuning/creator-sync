import {useCallback,useEffect,useRef,useState} from 'react';
import {ChevronDown,ChevronUp,Download,RefreshCw,Upload} from 'lucide-react';
import {ConfirmDialog,Feedback,IconAction,Loading} from '../ui';
import {receiptList,receiptPath,validateFile} from './domain';
import {conflict,ignored,message,unknownResult,useEvidenceDirty,useEvidenceRequest,useEvidenceState} from './lifetime';
import type {FinanceReceipt,FinanceReceiptPanelProps} from './types';

type UploadCommand={file:File;notes:string;version:number;requestId:string};
export function FinanceReceiptPanel(props:FinanceReceiptPanelProps){return <ReceiptPanel key={`${props.base}/${props.entryId}/${props.settlementId}`} {...props}/>;}
function ReceiptPanel(p:FinanceReceiptPanelProps){
  const path=`${p.base}/entries/${p.entryId}/settlements/${p.settlementId}/receipts`;
  const [open,setOpen]=useState(false),[rows,setRows]=useState<FinanceReceipt[]>([]),[loading,setLoading]=useState(false),[ready,setReady]=useState(false),[denied,setDenied]=useState(false),[error,setError]=useState<string|null>(null);
  const [file,setFile]=useState<File|null>(null),[notes,setNotes]=useState(''),[command,setCommand]=useState<UploadCommand|null>(null),[showConfirm,setShowConfirm]=useState(false),[retry,setRetry]=useState(false),[blocked,setBlocked]=useState(false),[busy,setBusy]=useState(false),[conflictVersion,setConflictVersion]=useState<number|null>(null);
  const latch=useRef(false),input=useRef<HTMLInputElement>(null),ticket=useRef(0);
  const clear=useCallback(()=>{latch.current=false;ticket.current++;setBusy(false);setLoading(false);setReady(false);setBlocked(false);setConflictVersion(null);setError(null);setDenied(true);setRows([]);setFile(null);setNotes('');setCommand(null);setRetry(false);setShowConfirm(false);setOpen(false);if(input.current)input.current.value='';},[]);
  const {run,active}=useEvidenceRequest(p.scopeActive,clear,p.onDenied);
  const dirty=!!file||!!notes||!!command;
  const leaving=useEvidenceDirty(dirty&&!p.onDirtyChange,busy,active);
  useEvidenceState(p,dirty,busy);
  useEffect(()=>{if(command&&!retry&&p.entryVersion!==command.version){setBlocked(true);setConflictVersion(command.version);setError('事项版本已变化，旧确认已停用，请显式核对。');}},[p.entryVersion,command,retry]);
  async function reload(){const n=++ticket.current;setLoading(true);setReady(false);try{const items=receiptList(await run(path,{active:()=>n===ticket.current}),path);if(!active()||n!==ticket.current)return;setRows(items);setReady(true);setError(null);}catch(e){if(active()&&!ignored(e)){setError(message(e));setReady(false);}}finally{if(active()&&n===ticket.current)setLoading(false);}}
  useEffect(()=>{if(open)void reload();return()=>{ticket.current++;};},[open,path]);
  function propose(){if(!active()||busy||blocked||p.locked||!ready||rows.length>=10)return;try{if(!file)throw Error('请选择凭据图片。');validateFile(file);if(notes.length>1000)throw Error('凭据备注不得超过 1000 字。');setCommand({file,notes,version:p.entryVersion,requestId:crypto.randomUUID()});setError(null);setShowConfirm(true);}catch(e){setError(message(e));}}
  async function execute(){
    const c=command;if(!c||latch.current||blocked||!active()||p.locked&&!retry)return;latch.current=true;setBusy(true);
    const form=new FormData();form.append('file',c.file);form.append('request_id',c.requestId);form.append('entry_version',String(c.version));form.append('notes',c.notes);
    try{const value=await run<{receipt:FinanceReceipt;entry_version:number}>(path,{method:'POST',body:form});
      if(!active())return;const receipt=receiptList({items:[value?.receipt]},path)[0];if(!Number.isSafeInteger(value.entry_version)||value.entry_version<=c.version)throw Error('上传响应版本无效，结果未知。');
      setRows(old=>[...old.filter(r=>r.id!==receipt.id),receipt]);setFile(null);setNotes('');setCommand(null);setShowConfirm(false);setRetry(false);setError(null);if(input.current)input.current.value='';p.onChanged();
    }catch(e){if(!active()||ignored(e))return;if(conflict(e)){setBlocked(true);setConflictVersion(c.version);setRetry(false);setError(`${message(e)} 旧确认已停用，请重读当前事项并显式核对。`);p.onChanged();}else if(unknownResult(e)){setRetry(true);setError(`${message(e)} 结果未知，只能重试完全相同的原请求。`);}else{setCommand(null);setShowConfirm(false);setError(message(e));}}
    finally{latch.current=false;if(active())setBusy(false);}
  }
  if(denied)return <div className="finance-evidence"><Feedback error="权限已失效，凭据图片与草稿已清空。"/></div>;
  return <section className="finance-evidence" aria-label="收付凭据图片">
    <button type="button" className="fe-toggle" aria-expanded={open} onClick={()=>{if(!dirty&&!busy)setOpen(v=>!v);else if(!open)setOpen(true);}}>{open?<ChevronUp size={16}/>:<ChevronDown size={16}/>}凭据图片</button>
    {open&&<div className="fe-body"><div className="fe-toolbar"><span>{rows.length} / 10 份</span><IconAction label="刷新凭据图片" disabled={busy||loading} onClick={()=>void reload()}><RefreshCw size={16}/></IconAction></div>
      <Feedback error={error}/>{loading&&<Loading label="正在读取凭据图片"/>}
      <ul className="fe-list">{rows.map(row=><li key={row.id}><strong>{row.filename}</strong><ReceiptImage key={row.id} row={row} path={path} run={run} active={active}/><p>{row.notes}</p></li>)}</ul>
      {ready&&!rows.length&&<p className="fe-status">暂无凭据图片</p>}
      {(!p.locked||retry)&&<form className="fe-form" onSubmit={e=>{e.preventDefault();propose();}}><fieldset disabled={busy||retry||blocked||p.locked||!ready||rows.length>=10}><label>凭据文件<input ref={input} aria-label="凭据文件" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const next=e.target.files?.[0]??null;setFile(null);setCommand(null);setError(null);if(next)try{validateFile(next);setFile(next);}catch(err){setError(message(err));e.target.value='';}}}/></label><label>凭据备注<textarea aria-label="凭据备注" value={notes} maxLength={1000} onChange={e=>{setNotes(e.target.value);setCommand(null);}}/></label></fieldset>
        <div className="fe-actions">{retry?<button className="button primary" type="button" disabled={busy} onClick={()=>setShowConfirm(true)}><RefreshCw size={16}/>重试原上传</button>:<button className="button primary" disabled={busy||blocked||!file||!ready||rows.length>=10}><Upload size={16}/>核对上传</button>}</div></form>}
      {blocked&&<div className="fe-reconcile"><p>原确认版本：{conflictVersion}；当前事项版本：{p.entryVersion}。{p.locked?'当前记录已作废，不能新增图片。':'核对事项与收付状态后再继续。'}</p><button type="button" className="button secondary" disabled={busy||p.locked||p.entryVersion===conflictVersion} onClick={()=>{setBlocked(false);setCommand(null);setShowConfirm(false);setError(null);}}>核对后继续上传</button><button type="button" className="button secondary" disabled={busy} onClick={p.onChanged}>重读当前事项</button></div>}
    </div>}
    <ConfirmDialog open={showConfirm&&!!command} onOpenChange={setShowConfirm} title="上传凭据图片" description={command?`为当前收付保留「${command.file.name}」（${command.file.size} 字节），备注：${command.notes||'无'}。上传后历史保留，不支持删除或覆盖；仅本方管理者可读。`:''} confirmLabel="确认上传凭据" busy={busy} error={error} confirmDisabled={blocked||p.locked&&!retry||!active()} onConfirm={()=>void execute()}/>{leaving}
  </section>;
}
function ReceiptImage({row,path,run,active}:{row:FinanceReceipt;path:string;run:ReturnType<typeof useEvidenceRequest>['run'];active:()=>boolean}){
  const [url,setUrl]=useState<string|null>(null),[error,setError]=useState<string|null>(null),[revision,setRevision]=useState(0),lifetime=useRef<AbortController|null>(null);
  useEffect(()=>{let live=true,objectUrl:string|null=null;const controller=new AbortController();lifetime.current=controller;setUrl(null);setError(null);void run<Blob>(receiptPath(path,row),{active:()=>live,signal:controller.signal},true).then(blob=>{if(!live||!active())return;objectUrl=URL.createObjectURL(blob);setUrl(objectUrl);},e=>{if(live&&active()&&!ignored(e))setError(message(e));});return()=>{live=false;controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};},[row.content_url,revision]);
  async function download(){try{const blob=await run<Blob>(receiptPath(path,row),{active:()=>!!lifetime.current&&!lifetime.current.signal.aborted,signal:lifetime.current?.signal},true);if(!active())return;const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=row.filename.replace(/[\\/\u0000-\u001f]/g,'_');a.click();setTimeout(()=>URL.revokeObjectURL(u),0);}catch(e){if(active()&&!ignored(e))setError(message(e));}}
  return <div>{url&&!error?<img className="fe-image" src={url} alt={row.filename} width={row.width} height={row.height} onError={()=>setError('凭据图片无法解码，请重试或下载核对。')}/>:<p className="fe-status">{error??'正在读取图片…'}</p>}<div className="fe-actions"><button className="button secondary" type="button" onClick={()=>void download()}><Download size={16}/>下载 {row.filename}</button>{error&&<button className="button secondary" type="button" onClick={()=>setRevision(n=>n+1)}><RefreshCw size={16}/>重试图片</button>}</div></div>;
}
