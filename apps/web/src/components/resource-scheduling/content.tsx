import {useCallback,useEffect,useRef,useState} from 'react';
import {CalendarDays,ChevronLeft,ChevronRight,Clock,History,List,Package,Plus,RefreshCw,UsersRound,Warehouse} from 'lucide-react';
import type {Member} from '../../lib/types';
import {productionNavigationTarget} from '../../lib/production-navigation';
import {tablistKeyDown} from '../../lib/tablist';
import {ConfirmDialog,Feedback,IconAction,Loading,Modal} from '../ui';
import {addDays,daySegments,displayTime,kindLabels,todayShanghai,warningLabels,weekDays,weekRange} from './domain';
import {allPages,schedulingError,useSchedulingCommand,useSchedulingRequest} from './requests';
import {BookingEditor} from './booking-editor';
import {ResourceDetail,ResourceEditor} from './resource-editor';
import type {Booking,Resource,TargetProject,Unavailability} from './types';
type UnavailableBlock=Unavailability&{resource:Resource};
const historyLimitReason='改期记录已达 99 次，保留最后一次记录用于取消预约。';

export function SchedulingContent({base,role,userId,week:initialWeek,projectId,bookingId='',scopeActive}:{base:string;role:string;userId:string;week:string;projectId:string;bookingId?:string;scopeActive:()=>boolean}) {
  const request=useSchedulingRequest(scopeActive),manager=['owner','admin'].includes(role);
  const [tab,setTab]=useState<'schedule'|'resources'>('schedule'),[view,setView]=useState<'week'|'list'>('week'),[week,setWeek]=useState(initialWeek),[filter,setFilter]=useState(''),[state,setState]=useState('confirmed');
  const [resources,setResources]=useState<Resource[]>([]),[bookings,setBookings]=useState<Booking[]>([]),[projects,setProjects]=useState<TargetProject[]>([]),[members,setMembers]=useState<Member[]>([]);
  const [unavailability,setUnavailability]=useState<UnavailableBlock[]>([]);
  const [revision,setRevision]=useState(0);
  const [loading,setLoading]=useState(true),[ready,setReady]=useState(false),[loadError,setLoadError]=useState<string|null>(null),[error,setError]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null);
  const [bookingEditor,setBookingEditor]=useState<{booking:Booking|null}|null>(null),[detail,setDetail]=useState<Booking|null>(null),[cancelReason,setCancelReason]=useState('');
  const [resourceDetail,setResourceDetail]=useState<Resource|null>(null),[resourceEditor,setResourceEditor]=useState<{resource:Resource|null}|null>(null),[kind,setKind]=useState(''),[query,setQuery]=useState(''),[archived,setArchived]=useState(false),[archivedRows,setArchivedRows]=useState<Resource[]>([]),[archiveError,setArchiveError]=useState<string|null>(null),[archiveLoading,setArchiveLoading]=useState(false);
  const [leaving,setLeaving]=useState<{href:string;proceed?:()=>void}|null>(null),[expired,setExpired]=useState(false);
  const ticket=useRef(0),alive=useRef(true),write=useSchedulingCommand(request),days=weekDays(week),detailTicket=useRef(0),detailOpen=useRef(false);
  const routedBooking=useRef('');
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const refresh=useCallback(async()=>{
    const id=++ticket.current,active=()=>alive.current&&scopeActive()&&id===ticket.current;
    setLoading(true);setLoadError(null);
    try{
      const rows=await allPages<Resource>(request,`${base}/resources?archived=false`,24,active);
      const targets=await allPages<TargetProject>(request,`${base}/resource-targets`,24,active);
      const params=new URLSearchParams({...weekRange(week),...(filter?{resource_id:filter}:{}),...(projectId?{project_id:projectId}:{}),...(state?{state}:{})});
      const schedule=await allPages<Booking>(request,`${base}/resource-bookings?${params}`,100,active);
      const unavailable:UnavailableBlock[]=[];
      if(state!=='cancelled')for(const resource of rows.filter(r=>!filter||r.id===filter)){
        const entries=await allPages<Unavailability>(request,`${base}/resources/${resource.id}/unavailability?${new URLSearchParams(weekRange(week))}`,100,active);
        unavailable.push(...entries.filter(e=>!e.cancelled).map(e=>({...e,resource})));
      }
      if(active()){setResources(rows);setProjects(targets);setBookings(schedule);setUnavailability(unavailable);setReady(true);}
    }catch(e){if(active()&&!(e instanceof Error&&e.name==='AbortError'))setLoadError(schedulingError(e));}
    finally{if(active())setLoading(false);}
  },[base,request,week,filter,state,projectId]);
  useEffect(()=>{void refresh();},[refresh]);
  useEffect(()=>{setWeek(initialWeek);},[initialWeek]);
  useEffect(()=>{
    if(!bookingId||routedBooking.current===bookingId)return;
    const n=++detailTicket.current;detailOpen.current=true;setDetail(null);setCancelReason('');
    void request<Booking>(`${base}/resource-bookings/${bookingId}`,{active:()=>alive.current&&scopeActive()&&n===detailTicket.current}).then(row=>{
      if(!alive.current||!scopeActive()||n!==detailTicket.current)return;
      if(projectId&&row.project?.id!==projectId){detailOpen.current=false;setError('预约不属于当前项目。');return;}
      routedBooking.current=row.id;setDetail(row);setTab('schedule');setState(row.state);setWeek(weekDays(displayTime(row.starts_at).slice(0,10))[0]);
    }).catch(e=>{if(alive.current&&scopeActive()&&n===detailTicket.current&&!(e instanceof Error&&e.name==='AbortError')){detailOpen.current=false;setError(schedulingError(e));}});
    return()=>{if(detailTicket.current===n)detailTicket.current++;};
  },[base,bookingId,projectId,request]);
  useEffect(()=>{
    const reload=()=>{void refresh();},expire=()=>{setExpired(true);setBookingEditor(null);setResourceEditor(null);setResourceDetail(null);setDetail(null);setBookings([]);setResources([]);setProjects([]);setMembers([]);setArchivedRows([]);setUnavailability([]);};
    window.addEventListener('bcp:resource-scheduling-refresh',reload);window.addEventListener('bcp:unauthenticated',expire);
    return()=>{window.removeEventListener('bcp:resource-scheduling-refresh',reload);window.removeEventListener('bcp:unauthenticated',expire);};
  },[refresh]);
  useEffect(()=>{
    if(!manager)return;let active=true;
    void request<{items:Member[]}>(`${base}/members`,{active:()=>active}).then(value=>{if(active)setMembers(value.items);},e=>{if(active&&e.name!=='AbortError')setError(schedulingError(e));});
    return()=>{active=false;};
  },[base,manager,request]);
  useEffect(()=>{
    if(!archived)return;let active=true;setArchiveLoading(true);setArchiveError(null);
    void allPages<Resource>(request,`${base}/resources?archived=true`,24,()=>active).then(rows=>{if(active)setArchivedRows(rows);},e=>{if(active&&e.name!=='AbortError')setArchiveError(schedulingError(e));}).finally(()=>{if(active)setArchiveLoading(false);});return()=>{active=false;};
  },[archived,request,base,revision]);
  const dirty=!!bookingEditor||!!resourceEditor||!!resourceDetail||!!cancelReason||!!write.command;
  useEffect(()=>{
    if(!dirty)return;
    const unload=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
    const navigate=(e:Event)=>{const event=e as CustomEvent<{href:string;proceed:()=>void}>;if(!productionNavigationTarget(location.href,event.detail.href))return;e.preventDefault();setLeaving(event.detail);};
    const click=(e:MouseEvent)=>{if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;const a=e.target instanceof Element?e.target.closest('a'):null;if(!a||a.hasAttribute('download'))return;const href=productionNavigationTarget(location.href,a.href,a.target);if(!href)return;e.preventDefault();e.stopImmediatePropagation();setLeaving({href});};
    window.addEventListener('beforeunload',unload);window.addEventListener('bcp:before-navigation',navigate);document.addEventListener('click',click,true);
    return()=>{window.removeEventListener('beforeunload',unload);window.removeEventListener('bcp:before-navigation',navigate);document.removeEventListener('click',click,true);};
  },[dirty]);
  async function inspect(id:string){
    const n=++detailTicket.current;
    try{const row=await request<Booking>(`${base}/resource-bookings/${id}`,{active:()=>alive.current&&n===detailTicket.current});if(n===detailTicket.current&&detailOpen.current)setDetail(row);}
    catch(e){if(alive.current&&n===detailTicket.current&&!(e instanceof Error&&e.name==='AbortError'))setError(schedulingError(e));}
  }
  function bookingIdentity(id:string){routedBooking.current=id;const url=new URL(location.href);if(id)url.searchParams.set('booking_id',id);else url.searchParams.delete('booking_id');history.replaceState(null,'',url.pathname+url.search+url.hash);}
  async function openBooking(row:Booking){detailOpen.current=true;setCancelReason('');setDetail(row);bookingIdentity(row.id);await inspect(row.id);}
  async function changed(){setNotice('登记记录已更新。');setRevision(n=>n+1);await refresh();}
  function changeWeek(day:string){setWeek(weekDays(day)[0]);const url=new URL(location.href);url.searchParams.set('week',weekDays(day)[0]);history.replaceState(null,'',`${url.pathname}${url.search}`);}
  function cancelBooking(){
    if(!detail||!manager||!detail.can_manage||!cancelReason.trim())return;
    const row=detail;
    write.propose({path:`${base}/resource-bookings/${row.id}/cancel`,body:{version:row.version,reason:cancelReason.trim()},create:false,label:'取消预约',description:`取消「${row.title}」：${displayTime(row.starts_at)} 至 ${displayTime(row.ends_at)}（Asia/Shanghai，+08:00）。释放 ${row.resources.map(r=>r.name).join('、')} 的占用。原因：${cancelReason.trim()}。原关联与历史保留，不改变任务状态或费用。`,validate:()=>detailOpen.current&&row.version===detail?.version,after:()=>{setCancelReason('');void inspect(row.id);void changed();},recover:async()=>{await inspect(row.id);await refresh();}});
  }
  const visible=(archived?archivedRows:resources).filter(r=>(!kind||r.kind===kind)&&(!query||`${r.name} ${r.skills.join(' ')} ${r.member_name??''}`.toLowerCase().includes(query.toLowerCase())));
  const projectTitle=projects.find(p=>p.id===projectId)?.title;
  function card(row:Booking){return <button type="button" key={`booking:${row.id}`} className={`rs-booking ${row.state==='cancelled'?'rs-cancelled':''}`} aria-label={row.title} onClick={()=>void openBooking(row)}><span className="rs-booking-time">{displayTime(row.starts_at).slice(5)} – {displayTime(row.ends_at).slice(5)}</span><strong>{row.title}</strong><span>{row.resources.map(r=>r.name).join('、')}</span>{row.project&&<small>{row.project.title}{row.task?` / ${row.task.title}`:''}</small>}{row.state==='cancelled'&&<small>已取消</small>}{row.warnings.length>0&&<small className="rs-warning">{row.warnings.map(w=>warningLabels[w]??w).join('；')}</small>}</button>;}
  function unavailableCard(row:UnavailableBlock){return <button key={`unavailability:${row.id}`} className="rs-booking rs-unavailable" aria-label={`登记不可用 ${row.resource.name} ${row.reason}`} onClick={()=>setResourceDetail(row.resource)}><span className="rs-booking-time">{displayTime(row.starts_at).slice(5)} – {displayTime(row.ends_at).slice(5)}</span><strong>登记不可用</strong><span>{row.resource.name} · {row.reason}</span></button>;}
  function eventCards(schedule:Booking[],blocks:UnavailableBlock[]){
    const events=[...schedule.map(item=>({kind:'booking' as const,item})),...blocks.map(item=>({kind:'unavailability' as const,item}))];
    events.sort((a,b)=>Date.parse(a.item.starts_at)-Date.parse(b.item.starts_at)||a.item.id.localeCompare(b.item.id)||a.kind.localeCompare(b.kind));
    return events.map(event=>event.kind==='booking'?card(event.item):unavailableCard(event.item));
  }
  if(expired)return <Feedback error="登录已失效，请重新登录。"/>;
  return <section className="cat-scope brand-page rs-page" aria-label="本方资源与排期">
    <header className="rs-heading"><div><h1>资源排期</h1><p className="muted">Asia/Shanghai · +08:00{projectId?` · ${projectTitle??'当前项目筛选'}`:''}</p></div><div className="rs-actions"><IconAction label="刷新排期" disabled={loading||write.busy} onClick={()=>void refresh()}><RefreshCw size={17}/></IconAction>{manager&&tab==='schedule'&&<button className="button primary" disabled={!ready||!!loadError} onClick={()=>setBookingEditor({booking:null})}><Plus size={17}/>新建预约</button>}{manager&&tab==='resources'&&<button className="button primary" disabled={!ready||!!loadError} onClick={()=>setResourceEditor({resource:null})}><Plus size={17}/>新建资源</button>}</div></header>
    <div role="tablist" aria-label="资源排期分类" className="rs-tabs" onKeyDown={tablistKeyDown}><button role="tab" aria-selected={tab==='schedule'} onClick={()=>setTab('schedule')}><CalendarDays size={17}/>排期</button><button role="tab" aria-selected={tab==='resources'} onClick={()=>setTab('resources')}><Package size={17}/>资源</button></div>
    <Feedback error={loadError||error} success={notice}/>{loading&&<Loading label="正在加载排期"/>}
    {tab==='schedule'?<div role="tabpanel" aria-label="排期" className="rs-panel">
      <div className="rs-toolbar"><div className="rs-actions"><IconAction label="上一周" disabled={loading} onClick={()=>changeWeek(addDays(week,-7))}><ChevronLeft size={18}/></IconAction><strong className="rs-week-label">{days[0]} 至 {days[6]}</strong><IconAction label="下一周" disabled={loading} onClick={()=>changeWeek(addDays(week,7))}><ChevronRight size={18}/></IconAction><button className="button secondary" disabled={loading} onClick={()=>changeWeek(todayShanghai())}>今天</button></div><div className="rs-view" role="group" aria-label="排期视图"><button aria-pressed={view==='week'} onClick={()=>setView('week')}><CalendarDays size={16}/>周历</button><button aria-pressed={view==='list'} onClick={()=>setView('list')}><List size={16}/>清单</button></div></div>
      <div className="rs-filters"><label>资源筛选<select aria-label="资源筛选" value={filter} disabled={!ready||loading} onChange={e=>setFilter(e.target.value)}><option value="">全部资源</option>{resources.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label><label>预约状态<select aria-label="预约状态" value={state} onChange={e=>setState(e.target.value)}><option value="confirmed">已确认</option><option value="cancelled">已取消</option><option value="">全部状态</option></select></label><p className="muted rs-availability"><Clock size={15}/>仅本团队登记的预约与不可用时段，不代表外部日历空闲。</p></div>
      {view==='week'&&ready&&!loadError&&!bookings.length&&!unavailability.length?<p className="rs-empty"><CalendarDays size={24} aria-hidden="true"/>本周暂无{state==='cancelled'?'已取消':''}预约</p>:view==='week'?<div className="rs-week" aria-label="七天周日历">{days.map((day,index)=>{const segments=daySegments(bookings,day),blocks=daySegments(unavailability,day);return <section key={day} data-schedule-day={day} className={day===todayShanghai()?'rs-day rs-today':'rs-day'}><header><span>周{['一','二','三','四','五','六','日'][index]}</span><strong>{day.slice(5).replace('-',' / ')}</strong></header><div className="rs-day-body">{eventCards(segments.map(s=>s.item),blocks.map(s=>s.item))}{ready&&!segments.length&&!blocks.length&&<p className="rs-day-empty">无登记</p>}</div></section>;})}</div>:<div className="rs-booking-list">{eventCards(bookings,unavailability)}</div>}
      {view==='list'&&ready&&!loadError&&!bookings.length&&!unavailability.length&&<p className="rs-empty"><CalendarDays size={24} aria-hidden="true"/>本周暂无{state==='cancelled'?'已取消':''}预约</p>}
      {!manager&&<p className="muted rs-readonly">本方日历只读。非只读成员可管理自己人员资源的不可用登记。</p>}
    </div>:<div role="tabpanel" aria-label="资源" className="rs-panel">
      <div className="rs-filters"><label>资源类型筛选<select aria-label="资源类型筛选" value={kind} onChange={e=>setKind(e.target.value)}><option value="">全部类型</option>{Object.entries(kindLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><label>搜索资源<input type="search" aria-label="搜索资源" value={query} onChange={e=>setQuery(e.target.value)}/></label><label className="rs-checkbox"><input type="checkbox" checked={archived} onChange={e=>setArchived(e.target.checked)}/>查看已归档</label></div><Feedback error={archiveError}/>{archiveLoading&&<Loading/>}
      <div className="rs-resource-table" role="list" aria-label="资源档案">{visible.map(r=><div role="listitem" key={r.id} className="rs-resource-row"><span className="rs-kind-icon">{r.kind==='person'?<UsersRound size={20}/>:r.kind==='venue'?<Warehouse size={20}/>:<Package size={20}/>}</span><div><button className="rs-resource-name" aria-label={`查看资源 ${r.name}`} onClick={()=>setResourceDetail(r)}>{r.name}</button><p>{kindLabels[r.kind]}{r.member_name?` · ${r.member_name}`:''} · {r.skills.join('、')||'未登记能力标签'}</p></div><span className={!r.eligible?'rs-warning':'muted'}>{r.archived?'已归档':r.eligible?'有效':'资格失效'}</span></div>)}</div>{ready&&!loadError&&!archiveLoading&&!archiveError&&!visible.length&&<p className="rs-empty"><Package size={24} aria-hidden="true"/>暂无符合条件的资源</p>}
    </div>}
    {bookingEditor&&<BookingEditor base={base} request={request} resources={resources} projects={projects} booking={bookingEditor.booking} day={days[0]} loadError={loadError} onClose={()=>setBookingEditor(null)} onChanged={changed}/>}
    {resourceEditor&&<ResourceEditor base={base} request={request} resource={resourceEditor.resource} members={members} onClose={()=>setResourceEditor(null)} onChanged={changed}/>}
    {resourceDetail&&<ResourceDetail base={base} request={request} resource={resourceDetail} role={role} userId={userId} week={days[0]} onClose={()=>setResourceDetail(null)} onEdit={resource=>{setResourceEditor({resource});setResourceDetail(null);}} onChanged={changed}/>}
    {detail&&!bookingEditor&&<Modal open title={`预约详情 · ${detail.title}`} description="所有时间为 Asia/Shanghai（+08:00）。取消或改期仅调整本方登记排期，不改变关联任务与商业约定。" busy={write.busy} onOpenChange={v=>{if(!v){detailOpen.current=false;detailTicket.current++;setDetail(null);setCancelReason('');bookingIdentity('');}}}>
      <div className="rs-form"><p><strong>{detail.state==='confirmed'?'已确认':'已取消'}</strong> · {displayTime(detail.starts_at)} 至 {displayTime(detail.ends_at)}</p><p>{detail.resources.map(r=>`${r.name}（${kindLabels[r.kind]}${!r.eligible?' · 资格失效':''}）`).join('、')}</p><p>关联：{detail.project?.title??'内部准备'}{detail.task?` / ${detail.task.title}`:''}</p>{detail.notes&&<p className="rs-wrap">{detail.notes}</p>}{detail.warnings.map(w=><p key={w} className="rs-warning">{warningLabels[w]??w}</p>)}
        <h3><History size={17}/>操作历史</h3>{!detail.events.length&&<p className="muted">暂无改期或取消记录</p>}<ol className="rs-history">{detail.events.map(e=><li key={e.id}><strong>{e.action==='cancelled'?'取消':'改期'} · {e.actor_name}</strong><time dateTime={e.created_at}>{displayTime(e.created_at)}</time><p>{e.note}</p><details><summary>前后快照</summary><pre>{JSON.stringify({before:e.before,after:e.after},null,2)}</pre></details></li>)}</ol>
        {manager&&detail.can_manage&&detail.state==='confirmed'&&<><div className="rs-actions"><span className="tooltip-anchor" tabIndex={detail.events.length>=99?0:undefined}><button className="button secondary" disabled={write.busy||detail.events.length>=99} title={detail.events.length>=99?historyLimitReason:undefined} aria-describedby={detail.events.length>=99?'rs-reschedule-limit':undefined} onClick={()=>{if(detail.events.length>=99)return;setBookingEditor({booking:detail});setDetail(null);detailOpen.current=false;}}><CalendarDays size={16}/>改期</button>{detail.events.length>=99&&<span className="tooltip" role="tooltip" id="rs-reschedule-limit">{historyLimitReason}</span>}</span></div><label>取消原因<textarea aria-label="取消原因" maxLength={1000} rows={2} value={cancelReason} disabled={write.busy} onChange={e=>setCancelReason(e.target.value)}/></label><div className="rs-actions"><button className="button danger" disabled={write.busy||!cancelReason.trim()} onClick={cancelBooking}>取消预约</button></div></>}
      </div>
    </Modal>}
    {write.command&&<ConfirmDialog open title={write.command.label} description={write.command.description} confirmLabel="确认取消预约" busy={write.busy} confirmDisabled={write.command.blocked} error={write.command.error} onOpenChange={v=>{if(!v)write.close();}} onConfirm={()=>void write.execute()}/>}
    {leaving&&<ConfirmDialog open title="离开资源排期" description="未提交的输入及结果未知的原请求将离开当前页面，请先核对记录，避免重复登记。" confirmLabel="确认离开" busy={write.busy} onOpenChange={v=>{if(!v)setLeaving(null);}} onConfirm={()=>{if(leaving.proceed)leaving.proceed();else location.assign(leaving.href);}}/>}
  </section>;
}
