'use client';

import {useEffect,useId,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {ChevronLeft,ChevronRight,RefreshCw,Flag,UserRound,ArrowLeft,X} from 'lucide-react';
import {useSession} from '../session';
import {ConfirmDialog,DateText,Feedback,IconAction,LoadError,Loading} from '../ui';
import {PlatformHeading} from '../platform-nav';
import {api} from '@/lib/api';
import {ComplaintsStore,categories,statuses} from './domain';
import type {Category,PublicListing,Status,ComplaintOut} from './types';
import './complaints.css';

function useStore(platform:boolean,identity:string,report=false){
 const store=useMemo(()=>new ComplaintsStore(platform),[platform]);
 const s=useSyncExternalStore(store.subscribe,store.snapshot,store.snapshot);
 useEffect(()=>{void store.start(identity,report);return()=>store.close();},[store,identity,report]);
 useEffect(()=>{
  const url=window.location.href,state=window.history.state;
  const allow=()=>!store.locked()&&(!store.dirty()||window.confirm('离开将丢弃未提交的内容，是否继续？'));
  function leave(e:BeforeUnloadEvent){if(store.locked()||store.dirty()){e.preventDefault();e.returnValue='';}}
  function click(e:MouseEvent){if(!(e.target instanceof Element)||!e.target.closest('a[href]')||(!store.locked()&&!store.dirty()))return;if(!allow()){e.preventDefault();e.stopPropagation();}else store.discard();}
  function back(e:PopStateEvent){if(!allow()){e.stopImmediatePropagation();window.history.pushState(state,'',url);}else store.discard();}
  window.addEventListener('beforeunload',leave);document.addEventListener('click',click,true);window.addEventListener('popstate',back,true);
  return()=>{window.removeEventListener('beforeunload',leave);document.removeEventListener('click',click,true);window.removeEventListener('popstate',back,true);};
 },[store]);
 return {store,s};
}
export function ReportContent({listing}:{listing:PublicListing}){
 const session=useSession();
 if(session.loading)return <Loading label="正在确认登录状态"/>;
 if(session.error)return <LoadError message={session.error} retry={session.refresh}/>;
 if(!session.user)return <a className="complaints-report-link" href={`/login?next=${encodeURIComponent(`/discover/${listing.id}`)}`}><Flag size={16} aria-hidden="true"/>登录后举报</a>;
 return <ReportScope key={`${session.user.id}-${listing.id}`} identity={session.user.id} listing={listing}/>;
}
function ReportScope({identity,listing}:{identity:string;listing:PublicListing}){
 const {store,s}=useStore(false,identity,true),uid=useId();
 const [expanded,setExpanded]=useState(false),[category,setCategory]=useState<Category>('misleading'),[dialog,setDialog]=useState(false);
 useEffect(()=>{if(s.phase==='denied'){setCategory('misleading');setDialog(false);setExpanded(false);}},[s.phase]);
 if(s.phase==='checking')return <Loading label="正在确认举报权限"/>;
 if(s.phase!=='ready')return <div className="complaints-report"><LoadError message={s.error} retry={()=>void store.start(identity,true)}/></div>;
 if(s.reported)return <section className="complaints-report" aria-label="举报回执"><Feedback success="举报已提交"/><p>投诉编号：{s.reported.id}</p><a href="/complaints">查看我的投诉</a></section>;
 const locked=store.locked();
 return <section className="complaints-report" aria-label="举报内容">
  <button type="button" className="complaints-link" disabled={locked} onClick={()=>setExpanded(true)}><Flag size={16} aria-hidden="true"/>举报内容</button>
  {expanded&&<form onSubmit={e=>{e.preventDefault();if(store.prepareReport(listing,category,s.reason))setDialog(true);}}>
   <p>举报对象：{listing.payload.title} · 公开版本 {listing.version}</p>
   <label htmlFor={`${uid}-category`}>举报分类</label><select id={`${uid}-category`} disabled={locked||s.reportConflict} value={category} onChange={e=>setCategory(e.target.value as Category)}>{Object.entries(categories).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
   <label htmlFor={`${uid}-description`}>举报说明</label><textarea id={`${uid}-description`} rows={4} disabled={locked||s.reportConflict} value={s.reason} onChange={e=>store.setReason(e.target.value)}/><span className="complaints-muted">{Array.from(s.reason).length} / 2000</span>
   <Feedback error={s.commandError}/>
   <div className="complaints-actions"><button className="button secondary" disabled={locked||s.reportConflict||!s.reason.trim()||Array.from(s.reason.trim()).length>2000}>提交举报</button>
    {s.command?.phase==='unknown'&&<button type="button" className="button secondary" disabled={s.busy} onClick={()=>void store.submit()}>原请求重试</button>}
    {!locked&&!s.reportConflict&&<button type="button" className="complaints-link" onClick={()=>{if(!s.reason||window.confirm('放弃未提交的举报说明？')){store.discard();setExpanded(false);}}}>取消举报</button>}
   </div>
   {s.reportConflict&&<p><a href={`/discover/${listing.id}`}>重新核对公开内容</a> · <a href="/complaints">查看我的投诉</a></p>}
  </form>}
  <Confirmation store={store} open={dialog} setOpen={setDialog}/>
 </section>;
}
export function ComplaintsPage({platform=false}:{platform?:boolean}){
 const session=useSession();
 if(session.loading)return <div className="complaints platform-page"><Loading label="正在确认登录状态"/></div>;
 if(session.error)return <div className="complaints platform-page"><LoadError message={session.error} retry={session.refresh}/></div>;
 if(!session.user)return <div className="complaints platform-page"><Feedback error="请先登录，投诉资料已清空。"/><a href={`/login?next=${encodeURIComponent(platform?'/platform/complaints':'/complaints')}`}>登录</a></div>;
 return <ComplaintScope key={`${session.user.id}-${platform}`} identity={session.user.id} platform={platform}/>;
}
function ComplaintScope({identity,platform}:{identity:string;platform:boolean}){
 const {setUser}=useSession();
 const {store,s}=useStore(platform,identity),[dialog,setDialog]=useState(false),[nextStatus,setNextStatus]=useState<Exclude<Status,'submitted'>>('reviewing'),uid=useId(),[platformLeaving,setPlatformLeaving]=useState(false);
 const selected=s.selected,locked=store.locked();
 const detailHeading = useRef<HTMLHeadingElement>(null);
 useEffect(()=>{setNextStatus(selected?.status==='reviewing'?'resolved':'reviewing');},[selected?.id,selected?.version,selected?.status]);
 useEffect(()=>{if(s.selectedId) detailHeading.current?.focus();},[s.selectedId]);
 useEffect(()=>{if(s.phase==='denied')setDialog(false);},[s.phase]);
 function mayChange(){if(store.locked())return false;if(store.dirty()){if(!window.confirm('切换将丢弃未提交的办理原因，是否继续？'))return false;store.discard();}return true;}
 async function platformLogout(){if(store.locked()||platformLeaving)return;if(store.dirty()){if(!window.confirm('退出将丢弃未提交的办理原因，是否继续？'))return;store.discard();}setPlatformLeaving(true);try{await api('/auth/logout',{method:'POST'});setUser(null);window.location.assign('/login');}catch{setPlatformLeaving(false);}}
 return <div className="complaints platform-page" aria-label={platform?'投诉管理':'我的投诉'}>
  {platform?<PlatformHeading current="complaints" title="投诉管理" locked={locked||platformLeaving} onLogout={()=>void platformLogout()}/>:<header className="complaints-heading page-heading"><h1>我的投诉</h1><nav aria-label="投诉导航"><a href="/discover"><ArrowLeft size={17} aria-hidden="true"/>返回发现</a><a href="/account"><UserRound size={17} aria-hidden="true"/>账户</a></nav></header>}
  {s.phase==='checking'&&<Loading label="正在核对访问权限"/>}
  {(s.phase==='denied'||s.phase==='error')&&<LoadError message={s.error} retry={()=>void store.start(identity)}/>}
  {s.phase==='ready'&&<>
   <div className="complaints-toolbar"><label htmlFor={`${uid}-filter`}>投诉状态</label><select id={`${uid}-filter`} value={s.status} disabled={locked} onChange={e=>{if(mayChange()){store.closeDetail();void store.list(e.target.value,0);}}}><option value="">全部状态</option>{Object.entries(statuses).map(([value,label])=><option value={value} key={value}>{label}</option>)}</select><IconAction label="刷新投诉" disabled={locked} onClick={()=>{if(mayChange()){store.closeDetail();void store.list();}}}><RefreshCw size={18}/></IconAction></div>
   {s.listLoading&&<Loading label="正在读取投诉"/>}{s.listError&&<LoadError message={s.listError} retry={()=>void store.list()}/>}
   {s.list&&<><div className="complaints-list" aria-label="投诉列表">{s.list.items.map(c=><article key={c.id} className="complaints-row"><div><strong>{c.public_snapshot.payload.title}</strong><p className="complaints-muted">{categories[c.category]} · 公开版本 {c.published_version}</p><DateText value={c.created_at}/></div><span className={`complaints-status ${c.status}`}>{statuses[c.status]}</span><button className="complaints-link" disabled={locked} aria-label={`查看详情 ${c.public_snapshot.payload.title}`} onClick={()=>{if(mayChange())void store.select(c.id);}}>查看详情</button></article>)}{!s.list.items.length&&<div className="complaints-empty"><Flag size={24} aria-hidden="true"/><h3>没有符合条件的投诉。</h3><p>换一个投诉状态筛选后再试。</p></div>}</div><Pager offset={s.offset} total={s.list.total} disabled={locked||s.listLoading} change={offset=>{if(mayChange()){store.closeDetail();void store.list(s.status,offset);}}}/></>}
   {s.selectedId&&<section className="complaints-detail" aria-label="投诉详情"><header className="complaints-heading"><h2 ref={detailHeading} tabIndex={-1}>投诉详情</h2><IconAction label="关闭详情" disabled={locked} onClick={()=>{if(mayChange())store.closeDetail();}}><X size={18}/></IconAction></header>
    {s.detailLoading&&<Loading label="正在读取投诉详情"/>}{s.detailError&&<LoadError message={s.detailError} retry={()=>void (s.reconciling?store.reconcile():store.select(s.selectedId!))}/>}
    <Feedback error={s.commandError}/>
    {selected&&<><dl className="complaints-meta"><div><dt>投诉编号</dt><dd>{selected.id}</dd></div><div><dt>当前投诉状态</dt><dd>{statuses[selected.status]} · 记录版本 {selected.version}</dd></div><div><dt>举报分类</dt><dd>{categories[selected.category]}</dd></div><div><dt>举报时间</dt><dd><DateText value={selected.created_at}/></dd></div></dl><h3>举报说明</h3><p className="complaints-text">{selected.description}</p><Snapshot complaint={selected}/>
     {platform&&<section className="complaints-handling" aria-label="投诉办理"><h3>投诉办理</h3><p>投诉办理不会自动下架内容；如需限制公开内容，请独立核对<a href="/platform/content">公开内容治理</a>。</p>
      {s.receipt&&<div role="status"><strong>历史办理回执：{statuses[s.receipt.status]}</strong><p className="complaints-text">{s.receipt.reason}</p><DateText value={s.receipt.created_at}/></div>}
      {['submitted','reviewing'].includes(selected.status)?<form onSubmit={e=>{e.preventDefault();if(store.prepare(nextStatus))setDialog(true);}}><label htmlFor={`${uid}-status`}>办理状态</label><select id={`${uid}-status`} value={nextStatus} disabled={locked} onChange={e=>setNextStatus(e.target.value as typeof nextStatus)}>{selected.status==='submitted'?<option value="reviewing">受理中</option>:<><option value="resolved">已处理</option><option value="rejected">已驳回</option></>}</select><label htmlFor={`${uid}-reason`}>办理原因</label><textarea id={`${uid}-reason`} rows={4} value={s.reason} disabled={locked} onChange={e=>store.setReason(e.target.value)}/><span className="complaints-muted">{Array.from(s.reason).length} / 1000</span><div className="complaints-actions"><button className="button primary" disabled={locked||!s.reason.trim()||Array.from(s.reason.trim()).length>1000}>提交办理</button>{store.dirty()&&!locked&&<button type="button" className="button secondary" onClick={()=>{if(window.confirm('放弃未提交的办理原因？'))store.discard();}}>放弃原因</button>}</div></form>:<p>此投诉已结案，不能重新办理。</p>}
      {s.command?.phase==='unknown'&&<button className="button secondary" disabled={s.busy} onClick={()=>void store.submit()}>原请求重试</button>}
     </section>}
    </>}
    <section className="complaints-history" aria-label="办理历史"><h3>办理历史</h3>{s.historyLoading&&<Loading label="正在读取办理历史"/>}{s.historyError&&<LoadError message={s.historyError} retry={()=>void store.history()}/>}{s.history&&<><ol>{s.history.items.map(a=><li key={a.id}><div className="complaints-heading"><strong>{statuses[a.status]}</strong><DateText value={a.created_at}/></div><p className="complaints-text">{a.reason}</p><details><summary>办理记录</summary><dl className="complaints-meta"><div><dt>办理者编号</dt><dd>{a.actor_id}</dd></div><div><dt>请求编号</dt><dd>{a.request_id}</dd></div></dl></details></li>)}</ol>{!s.history.items.length&&<p className="complaints-muted">暂无办理历史。</p>}<Pager history offset={s.historyOffset} total={s.history.total} disabled={s.historyLoading} change={offset=>void store.history(offset)}/></>}</section>
   </section>}
   <Confirmation store={store} open={dialog} setOpen={setDialog}/>
  </>}
 </div>;
}
function Snapshot({complaint:c}:{complaint:ComplaintOut}){const s=c.public_snapshot,p=s.payload;return <section className="complaints-snapshot" aria-label="举报时公开文字快照"><h3>举报时公开文字快照</h3><h4>{p.title}</h4><p className="complaints-text">{p.description||'未填写公开说明。'}</p><dl className="complaints-meta"><div><dt>发布者 / 内容类型</dt><dd>{s.publisher_name} · {{work:'作品',service:'服务',demand:'需求'}[s.kind]}</dd></div><div><dt>公开版本 / 发布时间</dt><dd>{c.published_version} · <DateText value={s.published_at}/></dd></div><div><dt>内容编号</dt><dd>{c.listing_id}</dd></div><div><dt>内容形式</dt><dd>{{image:'图片',detail_page:'详情页',short_video:'短视频',article:'文章'}[p.content_type]}</dd></div><div><dt>数量 / 当时可用数量</dt><dd>{p.quantity} / {s.available_quantity??'未设定'}</dd></div><div><dt>公开金额</dt><dd>¥{(p.amount_minor/100).toFixed(2)}</dd></div><div><dt>交付天数 / 修改次数</dt><dd>{p.delivery_days} / {p.revision_limit}</dd></div><div><dt>截止日期</dt><dd>{p.due_date??'未设定'}</dd></div></dl>{!!p.options?.length&&<ul>{p.options.map(o=><li key={o.key}>{o.label} · ¥{(o.amount_minor/100).toFixed(2)}</li>)}</ul>}<p className="complaints-muted">历史图片不开放预览。</p></section>;}
function Confirmation({store,open,setOpen}:{store:ComplaintsStore;open:boolean;setOpen:(open:boolean)=>void}){const s=store.state,c=s.command,input=c?JSON.parse(c.body):null;return <ConfirmDialog open={open&&!!c} onOpenChange={value=>{setOpen(value);if(!value)store.cancel();}} title={c?.report?'确认举报内容':'确认投诉办理'} description={c?`对象：${c.title}（${c.target}）。${c.report?`公开版本 ${input.published_version}；分类：${categories[input.category as Category]}；说明：${input.description}。提交后进入平台受理。`:`状态：${statuses[input.status as Status]}；原因：${input.reason}。此操作不自动下架内容。`}`:''} confirmLabel={c?.phase==='unknown'?'原请求重试':c?.report?'确认举报':'确认办理'} busy={s.busy} error={s.commandError} onConfirm={()=>void store.submit()}/>;}
function Pager({offset,total,disabled,change,history=false}:{offset:number;total:number;disabled:boolean;change:(offset:number)=>void;history?:boolean}){return <nav className="complaints-pager" aria-label={history?'历史分页':'投诉分页'}><span>共 {total} 条 · 第 {Math.floor(offset/24)+1} 页</span><IconAction label={history?'历史上一页':'上一页'} disabled={disabled||offset===0} onClick={()=>change(Math.max(0,offset-24))}><ChevronLeft size={18}/></IconAction><IconAction label={history?'历史下一页':'下一页'} disabled={disabled||offset+24>=total} onClick={()=>change(offset+24)}><ChevronRight size={18}/></IconAction></nav>;}
