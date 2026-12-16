'use client';

import {useEffect, useMemo, useSyncExternalStore} from 'react';
import {Activity, ChevronLeft, ChevronRight, Database, RefreshCw, ShieldCheck} from 'lucide-react';
import {useSession} from '../session';
import {DateText, Feedback, IconAction, LoadError, Loading} from '../ui';
import {formatBytes, OperationsStore, type Usage} from './domain';
import './platform-operations.css';

const sources: Record<string,string> = {catalog:'商品与品牌素材', production:'创作者制作上传', marketplace:'公开展示上传', finance_receipts:'费用凭证', message_attachments:'会话附件'};
export function PlatformOperationsPage() {
  const session = useSession();
  if (session.loading) return <main className="po"><Loading label="正在确认登录状态" /></main>;
  if (session.error) return <main className="po"><LoadError message={session.error} retry={session.refresh} /></main>;
  if (!session.user) return <main className="po"><Feedback error="请先登录。"/><a href="/login?next=%2Fplatform%2Foperations">登录</a></main>;
  return <OperationsScope key={session.user.id} identity={session.user.id}/>;
}
function OperationsScope({identity}: {identity:string}) {
  const store = useMemo(() => new OperationsStore(), []);
  const s = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  useEffect(() => {void store.start(identity); return () => store.close();}, [store,identity]);
  return <main className="po">
    <header className="po-heading"><div><span className="po-eyebrow"><ShieldCheck size={17} aria-hidden="true"/>平台管理</span><h1>运行与用量</h1></div><nav aria-label="平台导航"><a href="/platform/users">用户管理</a><a href="/platform/content">公开内容</a><a href="/platform/complaints">投诉受理</a><span aria-current="page">运行与用量</span><a href="/account">账户</a></nav></header>
    {s.phase==='checking' && <Loading label="正在核对平台权限"/>}
    {(s.phase==='denied'||s.phase==='error') && <LoadError message={s.error} retry={()=>void store.start(identity)}/>}
    {s.phase==='ready' && <>
      <div className="po-toolbar"><div className="po-tabs" role="tablist" aria-label="运行查询"><button type="button" role="tab" aria-selected={s.view==='cleanup'} aria-controls="po-content" id="po-tab-cleanup" onClick={()=>void store.load('cleanup',s.filter,0)}><Activity size={17} aria-hidden="true"/>任务异常</button><button type="button" role="tab" aria-selected={s.view==='usage'} aria-controls="po-content" id="po-tab-usage" onClick={()=>void store.load('usage')}><Database size={17} aria-hidden="true"/>平台用量</button></div><IconAction label="刷新查询" disabled={s.loading} onClick={()=>void store.load()}><RefreshCw size={18}/></IconAction></div>
      <section id="po-content" role="tabpanel" aria-labelledby={`po-tab-${s.view}`} aria-busy={s.loading}>
        {s.loading && <Loading label="正在查询"/>}
        {s.error && <LoadError message={s.error} retry={()=>void store.load()}/>}
        {s.view==='cleanup' && <>
          <div className="po-section-heading"><div><h2>文件清理队列</h2><p className="po-muted">当前待清理记录 · {s.cleanup ? `${s.cleanup.pending} 项待尝试，${s.cleanup.failed} 项已有失败记录` : '等待查询'}</p></div><label className="po-filter">清理状态<select aria-label="清理状态" value={s.filter} onChange={e=>void store.load('cleanup',e.target.value as 'all'|'pending'|'failed',0)}><option value="all">全部记录</option><option value="failed">已有失败</option><option value="pending">待尝试</option></select></label></div>
          {s.cleanup && <><div className="po-queue" role="table" aria-label="清理记录"><div className="po-row po-column-head" role="row"><span role="columnheader">记录编号 / 登记时间</span><span role="columnheader">失败次数</span><span role="columnheader">状态 / 错误码</span></div>{s.cleanup.items.map(item=><div className="po-row" role="row" key={item.id}><div role="cell"><span className="po-id">{item.id}</span><span className="po-time"><DateText value={item.created_at}/></span></div><span role="cell" className="po-count"><span className="po-mobile-label">失败次数</span>{item.attempts}</span><div role="cell"><span className={`po-status ${item.error_code||item.attempts?'failed':''}`}>{item.error_code||item.attempts?'已有失败':'待尝试'}</span><span className="po-code">{item.error_code ?? '—'}</span></div></div>)}</div>{s.cleanup.items.length===0 && <p className="po-empty">当前筛选下没有待清理记录。</p>}<nav className="po-pager" aria-label="清理分页"><span>共 {s.cleanup.total} 条 · 第 {Math.floor(s.offset/24)+1} 页</span><IconAction label="上一页" disabled={s.loading||s.offset===0} onClick={()=>void store.load('cleanup',s.filter,Math.max(0,s.offset-24))}><ChevronLeft size={18}/></IconAction><IconAction label="下一页" disabled={s.loading||s.offset+24>=s.cleanup.total} onClick={()=>void store.load('cleanup',s.filter,s.offset+24)}><ChevronRight size={18}/></IconAction></nav></>}
          <footer className="po-notes"><p>已完成清理的记录会从队列移除；此处不提供完成历史或成功率。</p><p>模型任务与通用异步队列：尚未接入。</p></footer>
        </>}
        {s.view==='usage' && s.usage && <UsageView data={s.usage}/>}
      </section>
    </>}
  </main>;
}
function UsageView({data}: {data:Usage}) {
  return <div className="po-usage">
    <div className="po-section-heading"><h2>登记用量</h2><span className="po-muted">查询时间 <DateText value={data.captured_at}/></span></div>
    <dl className="po-summary"><div><dt>注册账户</dt><dd>{data.users.total.toLocaleString()}<small>其中 {data.users.suspended.toLocaleString()} 个已暂停</small></dd></div><div><dt>工作区</dt><dd>{data.workspaces.total.toLocaleString()}<small>品牌 {data.workspaces.client} · 创作者 {data.workspaces.creator}</small></dd></div><div><dt>展示条目</dt><dd>{data.listings.total.toLocaleString()}<small>草稿 {data.listings.draft} · 标记发布 {data.listings.published}</small></dd></div></dl>
    <section className="po-band" aria-label="展示条目分布"><h3>条目类型</h3><dl className="po-inline-facts"><div><dt>作品</dt><dd>{data.listings.work}</dd></div><div><dt>服务</dt><dd>{data.listings.service}</dd></div><div><dt>需求</dt><dd>{data.listings.demand}</dd></div></dl><p className="po-muted">发布标记不等于当前可公开访问，治理限制与来源资格单独生效。</p></section>
    <section className="po-band" aria-label="文件登记用量"><div className="po-section-heading"><h3>文件登记</h3><strong>{data.files.records.toLocaleString()} 条 · {formatBytes(data.files.bytes)}</strong></div><table className="po-files"><thead><tr><th>来源</th><th>记录数</th><th>登记字节</th><th>换算大小</th></tr></thead><tbody>{data.files.sources.map(item=><tr key={item.source}><th scope="row">{sources[item.source]}</th><td>{item.records.toLocaleString()}</td><td>{item.bytes.toLocaleString()}</td><td>{formatBytes(item.bytes)}</td></tr>)}</tbody></table></section>
    <footer className="po-notes"><p>按当前文件登记记录汇总，不计引用关系；各份独立登记分别计数。登记大小不等于磁盘占用，待清理文件和生成导出文件不计入此表。</p><p>模型调用、Token 与 API 计费：尚无记录来源。</p></footer>
  </div>;
}
