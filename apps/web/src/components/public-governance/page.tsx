'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ChevronLeft, ChevronRight, FileCheck2, LogOut, RefreshCw, Search, ShieldCheck, UserRound, Users, X } from 'lucide-react';
import { useSession } from '../session';
import { ConfirmDialog, DateText, Feedback, IconAction, LoadError, Loading } from '../ui';
import { PublicGovernanceStore } from './domain';
import type { GovernanceContentOut } from './types';
import './public-governance.css';

const kinds = {work:'作品',service:'服务',demand:'需求'};
export function PublicGovernancePage() {
  const session = useSession();
  if(session.loading)return <main className="pg"><Loading label="正在确认登录状态" /></main>;
  if(session.error)return <main className="pg"><LoadError message={session.error} retry={session.refresh} /></main>;
  if(!session.user)return <main className="pg"><Feedback error="请先登录，管理资料已清空。" /><a href="/login">登录</a></main>;
  return <GovernanceScope key={session.user.id} identity={session.user.id} />;
}
function GovernanceScope({identity}:{identity:string}) {
  const { setUser } = useSession();
  const store=useMemo(()=>new PublicGovernanceStore(),[]);
  const s=useSyncExternalStore(store.subscribe,store.snapshot,store.snapshot);
  const [query,setQuery]=useState(''),[kind,setKind]=useState(''),[blocked,setBlocked]=useState(''),[dialog,setDialog]=useState(false);
  useEffect(()=>{void store.start(identity);return ()=>store.close();},[identity,store]);
  useEffect(()=>{if(s.phase==='denied'||s.phase==='error'){setQuery('');setKind('');setBlocked('');setDialog(false);}},[s.phase]);
  useEffect(()=>{
    const url=window.location.href,historyState=window.history.state;
    function leave(e:BeforeUnloadEvent){if(store.locked()||store.dirty()){e.preventDefault();e.returnValue='';}}
    function click(e:MouseEvent){const link=e.target instanceof Element?e.target.closest('a[href]'):null;if(!link||(!store.locked()&&!store.dirty()))return;if(store.locked()||!window.confirm('离开将丢弃未提交的办理原因，是否继续？')){e.preventDefault();e.stopPropagation();}else store.discard();}
    function back(e:PopStateEvent){if(store.locked()||(store.dirty()&&!window.confirm('离开将丢弃未提交的办理原因，是否继续？'))){e.stopImmediatePropagation();window.history.pushState(historyState,'',url);}else store.discard();}
    window.addEventListener('beforeunload',leave);document.addEventListener('click',click,true);window.addEventListener('popstate',back,true);
    return()=>{window.removeEventListener('beforeunload',leave);document.removeEventListener('click',click,true);window.removeEventListener('popstate',back,true);};
  },[store]);
  const selected=s.selected,command=s.command,locked=store.locked();
  function mayChange(){if(store.locked())return false;if(store.dirty()){if(!window.confirm('切换将丢弃未提交的办理原因，是否继续？'))return false;store.discard();}return true;}
  function filter(nextKind:string,nextBlocked:string){if(!mayChange())return;setKind(nextKind);setBlocked(nextBlocked);store.closeDetail();void store.list(query,nextKind,nextBlocked,0);}
  async function logout(){
    if(store.locked())return;
    if(store.dirty()){if(!window.confirm('退出将丢弃未提交的办理原因，是否继续？'))return;store.discard();}
    if(await store.logout()){setUser(null);window.location.assign('/login');}
  }
  return <main className="pg" aria-label="公开内容治理">
    <header className="pg-heading"><div><span className="pg-eyebrow"><ShieldCheck size={17} aria-hidden="true" />平台管理</span><h1>公开内容</h1></div><nav className="pg-platform-nav" aria-label="平台导航"><a href="/platform/users"><Users size={17} aria-hidden="true" />用户管理</a><span aria-current="page"><FileCheck2 size={17} aria-hidden="true" />公开内容</span><a href="/platform/complaints">投诉受理</a><a href="/platform/operations">运行与用量</a><a href="/account"><UserRound size={17} aria-hidden="true" />账户</a><button type="button" disabled={locked||s.phase==='checking'} onClick={()=>void logout()}><LogOut size={17} aria-hidden="true" />退出登录</button></nav>{s.list&&<span className="pg-total">{s.list.total} 条内容</span>}</header>
    {s.phase==='checking'&&<Loading label="正在核对平台权限" />}
    {(s.phase==='denied'||s.phase==='error')&&<LoadError message={s.error} retry={()=>void store.start(identity)} />}
    {s.phase==='ready'&&<>
      <Feedback error={s.error} />
      <form className="pg-toolbar" onSubmit={e=>{e.preventDefault();if(mayChange()){store.closeDetail();void store.list(query,kind,blocked,0);}}}>
        <label className="pg-search"><Search size={18} aria-hidden="true" /><input aria-label="搜索公开内容" maxLength={120} placeholder="标题或发布者" value={query} disabled={locked} onChange={e=>setQuery(e.target.value)} /></label>
        <button type="submit" className="button secondary" disabled={locked}><Search size={16} aria-hidden="true" />搜索</button>
        <label>内容类型<select aria-label="内容类型" value={kind} disabled={locked} onChange={e=>filter(e.target.value,blocked)}><option value="">全部类型</option>{Object.entries(kinds).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
        <label>治理状态<select aria-label="治理状态" value={blocked} disabled={locked} onChange={e=>filter(kind,e.target.value)}><option value="">全部状态</option><option value="false">未限制</option><option value="true">已限制</option></select></label>
        <IconAction label="刷新公开内容" disabled={locked} onClick={()=>{if(mayChange())void store.list();}}><RefreshCw size={18}/></IconAction>
      </form>
      {s.listLoading&&<Loading label="正在读取公开内容" />}
      {s.listError&&<LoadError message={s.listError} retry={()=>void store.list()} />}
      {s.list&&<><div className="pg-list" role="table" aria-label="公开内容列表"><div className="pg-row pg-column-head" role="row"><span role="columnheader">公开标题 / 发布者</span><span role="columnheader">类型</span><span role="columnheader">发布状态</span><span role="columnheader">治理状态</span><span role="columnheader">办理</span></div>
        {s.list.items.map(item=><div className={`pg-row${s.selectedId===item.id?' selected':''}`} role="row" key={item.id}><div role="cell"><strong>{item.title}</strong><span className="pg-muted pg-publisher">{item.publisher_name}</span></div><span role="cell">{kinds[item.kind]}</span><span role="cell">{item.publication_status==='published'?'已发布':'已下架'}</span><span role="cell"><span className={`pg-status${item.blocked?' blocked':''}`}>{item.blocked?'已限制':'未限制'}</span></span><span role="cell"><button className="pg-link" aria-label={`查看详情 ${item.title}`} disabled={locked} onClick={()=>{if(mayChange())void store.select(item.id);}}>查看详情</button></span></div>)}
        {!s.list.items.length&&<p className="pg-empty">没有符合条件的公开内容。</p>}</div>
        <Pager offset={s.offset} total={s.list.total} disabled={locked} change={offset=>{if(mayChange())void store.list(s.q,s.kind,s.blocked,offset);}} />
      </>}
      {s.selectedId&&<section className="pg-detail" aria-label="公开内容详情">
        <header className="pg-section-heading"><h2>公开内容详情</h2><IconAction label="关闭详情" disabled={locked} onClick={()=>{if(mayChange())store.closeDetail();}}><X size={19}/></IconAction></header>
        {s.detailLoading&&<Loading label="正在读取公开快照" />}
        {s.detailError&&<LoadError message={s.detailError} retry={()=>void (s.reconciling?store.reconcile():store.select(s.selectedId!))} />}
        {selected&&<><div className="pg-detail-title"><h3>{selected.title}</h3><span aria-label="当前治理状态" className={`pg-status${selected.blocked?' blocked':''}`}>{selected.blocked?'已限制':'未限制'}</span></div>
          <dl className="pg-meta"><div><dt>发布者</dt><dd>{selected.publisher_name}</dd></div><div><dt>类型 / 发布状态</dt><dd>{kinds[selected.kind]} / {selected.publication_status==='published'?'已发布':'已下架'}</dd></div><div><dt>内容编号</dt><dd>{selected.id}</dd></div><div><dt>工作区编号</dt><dd>{selected.workspace_id}</dd></div><div><dt>当前公开版本 / 治理版本</dt><dd>{selected.published_version??'无当前公开版本'} / {selected.restriction_version}</dd></div><div><dt>当前公共入口</dt><dd>{selected.public_available?'可访问':'不可访问'}</dd></div></dl>
          <div className="pg-workspace"><Preview content={selected} onMediaFailure={id=>void store.mediaFailure(selected,id)} />
            <section className="pg-command" aria-label="治理办理"><h3>治理办理</h3><Feedback error={s.commandError} />
              {s.receipt&&<div className="pg-receipt" aria-label="办理回执"><strong>历史办理结果：{s.receipt.blocked?'限制':'恢复'}</strong><p>{s.receipt.reason}</p><DateText value={s.receipt.created_at}/><p>当前状态以本页最新治理状态为准。</p></div>}
              <label htmlFor="pg-reason">办理原因</label><textarea id="pg-reason" rows={5} value={s.reason} disabled={locked} onChange={e=>store.setReason(e.target.value)} />
              <span className="pg-muted">{Array.from(s.reason).length} / 1000</span>
              <div className="pg-actions"><button className={`button ${selected.blocked?'secondary':'danger'}`} disabled={locked||!s.reason.trim()||Array.from(s.reason.trim()).length>1000} onClick={()=>{if(store.prepare())setDialog(true);}}>{selected.blocked?'恢复公开内容':'限制公开内容'}</button>
              {store.dirty()&&!locked&&<button className="button secondary" onClick={()=>{if(window.confirm('放弃未提交的办理原因？'))store.discard();}}>放弃原因</button>}</div>
              {command?.phase==='unknown'&&<button className="button secondary" disabled={s.busy} onClick={()=>void store.submit()}>原请求重试</button>}
              {s.busy&&!dialog&&<Loading label="正在使用原请求办理" />}
            </section></div></>}
        <section className="pg-history" aria-label="办理历史"><h3>办理历史</h3>{s.historyLoading&&<Loading label="正在读取办理历史" />}{s.historyError&&<LoadError message={s.historyError} retry={()=>void store.history()} />}
          {s.history&&<><ol>{s.history.items.map((a,i)=><li key={`${a.id}-${i}`}><div className="pg-history-heading"><strong>{a.blocked?'限制':'恢复'}</strong><DateText value={a.created_at}/></div><p>{a.reason}</p><details><summary>办理记录</summary><dl className="pg-meta"><div><dt>办理者编号</dt><dd>{a.actor_id}</dd></div><div><dt>请求编号</dt><dd>{a.request_id}</dd></div><div><dt>当时公开版本</dt><dd>{a.published_version??'无'}</dd></div></dl></details></li>)}</ol>{!s.history.items.length&&<p className="pg-muted">暂无办理历史。</p>}<Pager history offset={s.historyOffset} total={s.history.total} disabled={s.historyLoading} change={offset=>void store.history(offset)} /></>}
        </section>
      </section>}
      <ConfirmDialog open={dialog&&!!command} onOpenChange={open=>{setDialog(open);if(!open)store.cancel();}} title={command?.input.blocked?'限制公开内容':'恢复公开内容'} description={command?`对象：${command.title}（${command.target}）。${command.input.blocked?'限制后，该内容的公开入口与新咨询、申请将被阻止；不修改发布者草稿或既有合作。':'恢复仅移除治理限制，不自动重新发布，也不保证已下架或失效内容重新可见。'} 原因：${command.input.reason}`:''} confirmLabel={command?.phase==='unknown'?'原请求重试':command?.input.blocked?'确认限制':'确认恢复'} busy={s.busy} error={s.commandError} onConfirm={()=>void store.submit()} />
    </>}
  </main>;
}
function Pager({offset,total,disabled,change,history=false}:{offset:number;total:number;disabled:boolean;change:(offset:number)=>void;history?:boolean}){
 return <nav className="pg-pager" aria-label={history?'历史分页':'内容分页'}><span>共 {total} 条 · 第 {Math.floor(offset/24)+1} 页</span><IconAction label={history?'历史上一页':'上一页'} disabled={disabled||offset===0} onClick={()=>change(Math.max(0,offset-24))}><ChevronLeft size={18}/></IconAction><IconAction label={history?'历史下一页':'下一页'} disabled={disabled||offset+24>=total} onClick={()=>change(offset+24)}><ChevronRight size={18}/></IconAction></nav>;
}
function Preview({content,onMediaFailure}:{content:GovernanceContentOut;onMediaFailure:(id:string)=>void}){
 const snapshot=content.public_snapshot,p=snapshot?.payload;
 return <section className="pg-preview" aria-label="公开内容预览"><h3>公开内容预览</h3>{snapshot&&p?<>
   {content.published_version===null&&<p className="pg-notice">历史公开快照 · 版本 {snapshot.version} · 当前已下架</p>}
   <h4>{p.title}</h4><p className="pg-description">{p.description||'未填写公开说明。'}</p>
   <dl className="pg-meta"><div><dt>内容形式</dt><dd>{{image:'图片',detail_page:'详情页',short_video:'短视频',article:'文章'}[p.content_type]}</dd></div><div><dt>公开金额</dt><dd>¥{(p.amount_minor/100).toFixed(2)}</dd></div><div><dt>数量 / 可用数量</dt><dd>{p.quantity} / {snapshot.available_quantity??'未设定'}</dd></div><div><dt>交付天数 / 修改次数</dt><dd>{p.delivery_days} / {p.revision_limit}</dd></div><div><dt>截止日期</dt><dd>{p.due_date??'未设定'}</dd></div><div><dt>快照发布时间</dt><dd><DateText value={snapshot.published_at}/></dd></div></dl>
   {p.options.length>0&&<ul>{p.options.map(option=><li key={option.key}>{option.label} · ¥{(option.amount_minor/100).toFixed(2)}</li>)}</ul>}
   {content.published_version!==null?<div className="pg-media">{p.media_ids.map((id,i)=><PublicImage key={`${content.id}-${content.published_version}-${id}`} content={content} id={id} index={i} onFailure={()=>onMediaFailure(id)}/>)}</div>:p.media_ids.length>0&&<p className="pg-muted">历史快照图片不开放预览。</p>}
 </>:<p className="pg-muted">无可用公开快照。</p>}</section>;
}
function PublicImage({content,id,index,onFailure}:{content:GovernanceContentOut;id:string;index:number;onFailure:()=>void}){
 const [failed,setFailed]=useState(false);
 return <figure>{failed?<p role="status">公开图片读取失败。</p>:<img src={`/api/v1/platform/content/${content.id}/media/${id}`} alt={`${content.title} · 公开图片 ${index+1}`} width={800} height={600} loading="lazy" decoding="async" onError={()=>{setFailed(true);onFailure();}} />}</figure>;
}
