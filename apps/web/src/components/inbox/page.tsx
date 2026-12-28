'use client';
import Link from 'next/link';
import {ArrowUpRight,Check,ChevronLeft,ChevronRight,Inbox,RefreshCw} from 'lucide-react';
import {useEffect,useRef,useState} from 'react';
import {useWorkspace} from '../shell';
import {tablistKeyDown} from '../../lib/tablist';
import {useSession} from '../session';
import {ConfirmDialog,IconAction,Loading} from '../ui';
import {InboxTransport,InboxError,inboxError,inboxQuery,isAbort,notificationCategories,notificationPage,readOut,scopeKey,sourceHref,todoCategories,todoPage,type InboxNotificationPage,type InboxTodoPage} from './domain';
import './inbox.css';
export function InboxPage(){
 const {workspace}=useWorkspace(),{user,loading}=useSession();
 const scope=scopeKey(workspace.id,workspace.role,user?.id??'')+String(loading),current=useRef(scope);current.current=scope;
 if(!user||loading)return <Loading label="正在确认登录状态"/>;
 return <Workbench key={scope} wid={workspace.id} role={workspace.role} userId={user.id} active={()=>current.current===scope}/>;
}
function Workbench({wid,role,userId,active}:{wid:string;role:string;userId:string;active:()=>boolean}){
 const [tab,setTab]=useState<'notifications'|'todos'>('notifications'),[category,setCategory]=useState(''),[unread,setUnread]=useState(false),[offset,setOffset]=useState(0),[snapshot,setSnapshot]=useState<string>(),[version,setVersion]=useState(0);
 const [notifications,setNotifications]=useState<InboxNotificationPage|null>(null),[todos,setTodos]=useState<InboxTodoPage|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[denied,setDenied]=useState(false);
 const [knownUnread,setKnownUnread]=useState<number|null>(null);
 const [selected,setSelected]=useState<string[]>([]),[command,setCommand]=useState<string[]|null>(null),[dialog,setDialog]=useState(false),[busy,setBusy]=useState(false),[unknown,setUnknown]=useState(false),[writeError,setWriteError]=useState('');
 const generation=useRef(0),life=useRef(false),transport=useRef<InboxTransport|null>(null),busyRef=useRef(false),guard=useRef({selected,command,busy,unknown});guard.current={selected,command,busy,unknown};
 const scope=scopeKey(wid,role,userId),base=`/api/v1/workspaces/${encodeURIComponent(wid)}/inbox`;
 const valid=()=>life.current&&active();
 const refuse=(broadcast=true)=>{generation.current++;transport.current?.close();setDenied(true);setNotifications(null);setKnownUnread(null);setTodos(null);setSelected([]);setCommand(null);setDialog(false);setUnknown(false);busyRef.current=false;setBusy(false);setLoading(false);setError('当前通知不可访问，请重新核对工作区权限。');if(broadcast)window.dispatchEvent(new CustomEvent('inbox:denied',{detail:{scope}}));};
 useEffect(()=>{
  life.current=true;const t=new InboxTransport(valid,()=>refuse());transport.current=t;
  const expire=()=>{if(valid())refuse();};
  const releaseDraft=()=>{guard.current={selected:[],command:null,busy:false,unknown:false};setSelected([]);setCommand(null);setUnknown(false);};
  const leaving=(e:BeforeUnloadEvent)=>{if(guard.current.busy||guard.current.selected.length||guard.current.command){e.preventDefault();e.returnValue='';}};
  const navigation=(e:Event)=>{const g=guard.current;if(!g.busy&&!g.command&&!g.selected.length)return;e.preventDefault();if(g.busy||busyRef.current)return;if(window.confirm(g.unknown?'标读结果未知，放弃这组待重试记录并离开？':'放弃当前通知选择并离开？')){releaseDraft();(e as CustomEvent).detail?.proceed?.();}};
  const refusal=(e:Event)=>{if(valid()&&(e as CustomEvent).detail?.scope===scope)refuse(false);};
  const click=(e:MouseEvent)=>{const target=e.target instanceof Element?e.target.closest('a[href]'):null;if(!target)return;const g=guard.current;if(g.busy||busyRef.current){e.preventDefault();e.stopImmediatePropagation();return;}if(g.selected.length||g.command){if(!window.confirm(g.unknown?'标读结果未知，放弃这组待重试记录并离开？':'放弃当前通知选择并离开？')){e.preventDefault();e.stopImmediatePropagation();}else releaseDraft();}};
  window.addEventListener('bcp:unauthenticated',expire);window.addEventListener('inbox:denied',refusal);window.addEventListener('bcp:before-navigation',navigation);window.addEventListener('beforeunload',leaving);document.addEventListener('click',click,true);
  return()=>{life.current=false;generation.current++;t.close();window.removeEventListener('bcp:unauthenticated',expire);window.removeEventListener('inbox:denied',refusal);window.removeEventListener('bcp:before-navigation',navigation);window.removeEventListener('beforeunload',leaving);document.removeEventListener('click',click,true);};
 },[]);
 useEffect(()=>{
  if(denied)return;const ticket=++generation.current,t=transport.current;if(!t)return;
  setLoading(true);setError('');
  const controller=new AbortController(),current=()=>valid()&&generation.current===ticket;
  if(tab==='todos'&&role==='viewer'){setTodos(null);setLoading(false);return;}
  void t.request(base+'/'+tab+inboxQuery({category,limit:24,offset,...(tab==='notifications'?{unread_only:unread,as_of:snapshot}:{})}),{signal:controller.signal},current).then(value=>{
   if(!current())return;if(tab==='notifications'){const page=notificationPage(value);setNotifications(page);setKnownUnread(page.unread_count);setSnapshot(page.as_of);}else setTodos(todoPage(value));setLoading(false);
  }).catch(e=>{if(!current()||isAbort(e))return;setError(inboxError(e));setLoading(false);});
  return()=>{controller.abort();if(generation.current===ticket)generation.current++;};
 },[tab,category,unread,offset,version,denied]);
 const discard=()=>{if(busyRef.current)return false;if((selected.length||command)&&!window.confirm(unknown?'标读结果未知，放弃这组待重试记录？':'放弃当前通知选择？'))return false;setSelected([]);setCommand(null);setUnknown(false);setWriteError('');return true;};
 const reset=(action:()=>void,preserve=false)=>{if(!discard())return;generation.current++;if(!preserve){setNotifications(null);setTodos(null);}setSnapshot(undefined);setOffset(0);action();setVersion(v=>v+1);};
 const prepare=(ids:string[])=>{if(busyRef.current||command||!ids.length)return;setCommand([...ids]);setWriteError('');setDialog(true);};
 const submit=async()=>{
  if(!command||busyRef.current||!transport.current)return;const ids=[...command];busyRef.current=true;setBusy(true);setWriteError('');generation.current++;
  try{readOut(await transport.current.request(base+'/notifications/read',{method:'POST',body:{event_ids:ids}}),ids);if(!valid())return;
   setNotifications(p=>p?{...p,items:p.items.map(row=>ids.includes(row.id)?{...row,read:true}:row)}:p);setSelected([]);setCommand(null);setUnknown(false);setDialog(false);setVersion(v=>v+1);window.dispatchEvent(new CustomEvent('inbox:changed',{detail:{scope}}));
  }catch(e){if(!valid()||isAbort(e))return;if(e instanceof InboxError&&(e.status===401||e.status===403))return;const uncertain=!(e instanceof InboxError)||e.status===0||e.status>=500;setUnknown(uncertain);setWriteError(uncertain?'结果未知，请重试原请求；不会更换这组通知。':inboxError(e));
  }finally{if(valid()){busyRef.current=false;setBusy(false);}}
 };
 const locked=busy||!!command,rows=tab==='notifications'?notifications?.items:todos?.items,total=(tab==='notifications'?notifications?.total:todos?.total)??0;
 const paginate=(direction:number)=>{if(!discard())return;generation.current++;setNotifications(p=>p?{...p,items:[]}:null);setTodos(p=>p?{...p,items:[]}:null);setOffset(n=>Math.max(0,n+direction*24));};
 const stamp=(s:string)=>new Date(s).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
 return <section className="InboxRoot" aria-label="通知与待办">
  <header className="InboxHeading"><div><h1>通知与待办</h1><p>近30天 · 通知 <span>{knownUnread!==null?`${knownUnread} 条未读`:'未读数待确认'}</span></p></div><IconAction label="刷新通知与待办" disabled={locked||denied} onClick={()=>reset(()=>{},offset===0)}><RefreshCw size={18}/></IconAction></header>
  <div className="InboxTabs" role="tablist" aria-label="收件箱视图" onKeyDown={tablistKeyDown}>{(['notifications','todos'] as const).map(t=><button key={t} role="tab" aria-selected={tab===t} disabled={locked} onClick={()=>reset(()=>{setTab(t);setCategory('');})}>{t==='notifications'?'通知':'我的待办'}</button>)}</div>
  <div className="InboxToolbar"><label>{tab==='notifications'?'通知类别':'待办类别'}<select aria-label={tab==='notifications'?'通知类别':'待办类别'} disabled={locked||denied} value={category} onChange={e=>reset(()=>setCategory(e.target.value))}><option value="">全部类别</option>{Object.entries(tab==='notifications'?notificationCategories:todoCategories).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
   {tab==='notifications'&&<><label className="InboxCheck"><input type="checkbox" checked={unread} disabled={locked||denied} onChange={e=>reset(()=>setUnread(e.target.checked))}/>仅未读</label><div className="InboxActions"><button disabled={locked||!selected.length||denied} onClick={()=>prepare(selected)}>标记所选已读</button><button disabled={locked||loading||!notifications?.items.some(r=>!r.read)||denied} onClick={()=>prepare(notifications!.items.filter(r=>!r.read).map(r=>r.id))}>标记本页已读</button></div></>}
  </div>
  {tab==='todos'&&todos&&<div className="InboxCounts"><span>全部 {todos.counts.total}</span><span className="overdue">逾期 {todos.counts.overdue}</span><span className="today">今日 {todos.counts.today}</span><span>未来7天 {todos.counts.upcoming}</span></div>}
  {error&&<div role="alert" className="InboxError">{error} {!denied&&<button disabled={locked} onClick={()=>setVersion(v=>v+1)}>重试</button>}</div>}
  {unknown&&!dialog&&<div className="InboxError" role="status">标读结果未知 <button onClick={()=>setDialog(true)}>重试原请求</button><button onClick={()=>discard()}>放弃待重试记录</button></div>}
  <div role="tabpanel" aria-label={tab==='notifications'?'通知':'我的待办'} aria-busy={loading}>
   {loading&&<p role="status" className="InboxLoading">正在加载…</p>}
   {!loading&&!error&&!rows?.length&&<p className="InboxEmpty"><Inbox size={26} aria-hidden="true"/>{tab==='todos'?'暂无待办':'暂无通知'}</p>}
   {tab==='notifications'?notifications?.items.map(row=><article className="InboxRow" key={row.id} aria-label={row.title}><input type="checkbox" aria-label={'选择通知 '+row.title} disabled={locked||row.read||loading} checked={selected.includes(row.id)} onChange={e=>setSelected(ids=>e.target.checked?[...ids,row.id]:ids.filter(id=>id!==row.id))}/><div className="InboxRowBody"><div className="InboxMeta"><span>{notificationCategories[row.category]}</span><span>{row.read?'已读':'未读'}</span><time dateTime={row.occurred_at}>{stamp(row.occurred_at)}</time></div><h2>{row.title}</h2><p>{row.resource_title}</p><small>{row.actor_name??'历史账号'}</small></div><div className="InboxRowActions">{sourceHref(row.source_href,wid)?<Link href={sourceHref(row.source_href,wid)!}>查看来源<ArrowUpRight size={15}/></Link>:<span>来源不可访问</span>}<IconAction label={'标记已读 '+row.title} disabled={locked||row.read||loading} onClick={()=>prepare([row.id])}><Check size={18}/></IconAction></div></article>):role!=='viewer'&&todos?.items.map(row=><article className="InboxRow todo" key={row.id}><div className="InboxRowBody"><div className="InboxMeta"><span>{todoCategories[row.category]}</span><span>{row.status_label}</span></div><h2>{row.title}</h2><p>{row.resource_title}</p>{row.due_label&&(row.starts_at||row.due_date)&&<small className={row.priority}>{row.due_label}：{row.starts_at?stamp(row.starts_at):row.due_date}</small>}</div>{sourceHref(row.source_href,wid)?<Link href={sourceHref(row.source_href,wid)!}>前往办理<ArrowUpRight size={15}/></Link>:<span>来源不可访问</span>}</article>)}
  </div>
  <footer className="InboxPagination"><span>{(tab==='notifications'?notifications:todos)?`共 ${total} 条`:'总数待确认'} · 第 {Math.floor(offset/24)+1} 页</span><div className="InboxActions"><IconAction label="上一页" disabled={locked||loading||!offset||denied} onClick={()=>paginate(-1)}><ChevronLeft size={18}/></IconAction><IconAction label="下一页" disabled={locked||loading||offset+24>=total||denied} onClick={()=>paginate(1)}><ChevronRight size={18}/></IconAction></div></footer>
  <ConfirmDialog open={dialog} onOpenChange={value=>{setDialog(value);if(!value&&!unknown){setCommand(null);setWriteError('');}}} title="确认标为已读" description={`将这 ${command?.length??0} 条通知标为本人已读，不改变业务处理状态。`} confirmLabel={unknown?'重试原请求':'确认标为已读'} busy={busy} error={writeError} onConfirm={()=>void submit()}/>
 </section>;
}
