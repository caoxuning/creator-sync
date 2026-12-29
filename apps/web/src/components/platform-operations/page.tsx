'use client';

import {useEffect, useMemo, useSyncExternalStore} from 'react';
import {Activity, ChevronLeft, ChevronRight, Database, Inbox, RefreshCw, ShieldCheck} from 'lucide-react';
import {useSession} from '../session';
import {DateText, Feedback, IconAction, LoadError, Loading} from '../ui';
import { tablistKeyDown } from '../../lib/tablist';
import {formatBytes, OperationsStore, securityActionLabels, securityActions, securityEffectLabels, type SecurityFilter, type Usage} from './domain';
import { PlatformHeading } from '../platform-nav';
import './platform-operations.css';

const sources: Record<string,string> = {catalog:'商品与品牌素材', production:'创作者制作上传', marketplace:'公开展示上传', finance_receipts:'费用凭证', message_attachments:'会话附件'};
export function PlatformOperationsPage() {
  const session = useSession();
  if (session.loading) return <div className="po platform-page"><Loading label="正在确认登录状态" /></div>;
  if (session.error) return <div className="po platform-page"><LoadError message={session.error} retry={session.refresh} /></div>;
  if (!session.user) return <div className="po platform-page"><Feedback error="请先登录。"/><a href="/login?next=%2Fplatform%2Foperations">登录</a></div>;
  return <OperationsScope key={session.user.id} identity={session.user.id}/>;
}
function OperationsScope({identity}: {identity:string}) {
  const store = useMemo(() => new OperationsStore(), []);
  const s = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  useEffect(() => {void store.start(identity); return () => store.close();}, [store,identity]);
  return <div className="po platform-page">
    <PlatformHeading current="operations" title="运行与用量" />
    {s.phase==='checking' && <Loading label="正在核对平台权限"/>}
    {(s.phase==='denied'||s.phase==='error') && <LoadError message={s.error} retry={()=>void store.start(identity)}/>}
    {s.phase==='ready' && <>
      <div className="po-toolbar"><div className="po-tabs" role="tablist" aria-label="运行查询" onKeyDown={tablistKeyDown}><button type="button" role="tab" aria-selected={s.view==='cleanup'} aria-controls="po-content" id="po-tab-cleanup" onClick={()=>void store.load('cleanup',s.filter,0)}><Activity size={17} aria-hidden="true"/>任务异常</button><button type="button" role="tab" aria-selected={s.view==='usage'} aria-controls="po-content" id="po-tab-usage" onClick={()=>void store.load('usage')}><Database size={17} aria-hidden="true"/>平台用量</button><button type="button" role="tab" aria-selected={s.view==='security'} aria-controls="po-content" id="po-tab-security" onClick={()=>void store.load('security', s.securityFilter, 0)}><ShieldCheck size={17} aria-hidden="true"/>安全日志</button></div><IconAction label="刷新查询" disabled={s.loading} onClick={()=>void store.load()}><RefreshCw size={18}/></IconAction></div>
      <section id="po-content" role="tabpanel" aria-labelledby={`po-tab-${s.view}`} aria-busy={s.loading}>
        {s.loading && <Loading label="正在查询"/>}
        {s.error && <LoadError message={s.error} retry={()=>void store.load()}/>}
        {s.view==='cleanup' && <>
          <div className="po-section-heading"><div><h2>文件清理队列</h2><p className="po-muted">当前待清理记录 · {s.cleanup ? `${s.cleanup.pending} 项待尝试，${s.cleanup.failed} 项已有失败记录` : '等待查询'}</p></div><label className="po-filter">清理状态<select aria-label="清理状态" value={s.filter} onChange={e=>void store.load('cleanup',e.target.value as 'all'|'pending'|'failed',0)}><option value="all">全部记录</option><option value="failed">已有失败</option><option value="pending">待尝试</option></select></label></div>
          {s.cleanup && <><div className="po-queue" role="table" aria-label="清理记录"><div className="po-row po-column-head" role="row"><span role="columnheader">记录编号 / 登记时间</span><span role="columnheader">失败次数</span><span role="columnheader">状态 / 错误码</span></div>{s.cleanup.items.map(item=><div className="po-row" role="row" key={item.id}><div role="cell"><span className="po-id">{item.id}</span><span className="po-time"><DateText value={item.created_at}/></span></div><span role="cell" className="po-count"><span className="po-mobile-label">失败次数</span>{item.attempts}</span><div role="cell"><span className={`po-status ${item.error_code||item.attempts?'failed':''}`}>{item.error_code||item.attempts?'已有失败':'待尝试'}</span><span className="po-code">{item.error_code ?? '—'}</span></div></div>)}</div>{s.cleanup.items.length===0 && <div className="po-empty"><Inbox size={24} aria-hidden="true"/><h3>当前筛选下没有待清理记录。</h3><p>可以切换清理状态查看其他记录。</p></div>}<nav className="po-pager" aria-label="清理分页"><span>共 {s.cleanup.total} 条 · 第 {Math.floor(s.offset/24)+1} 页</span><IconAction label="上一页" disabled={s.loading||s.offset===0} onClick={()=>void store.load('cleanup',s.filter,Math.max(0,s.offset-24))}><ChevronLeft size={18}/></IconAction><IconAction label="下一页" disabled={s.loading||s.offset+24>=s.cleanup.total} onClick={()=>void store.load('cleanup',s.filter,s.offset+24)}><ChevronRight size={18}/></IconAction></nav></>}
          <footer className="po-notes"><p>已完成清理的记录会从队列移除；此处不提供完成历史或成功率。</p><p>模型任务观测见「平台用量」；通用异步队列监控尚未接入。</p></footer>
        </>}
        {s.view==='usage' && s.usage && <UsageView data={s.usage}/>}
        {s.view==='security' && <>
          <div className="po-section-heading"><div><h2>平台安全日志</h2><p className="po-muted">仅展示最近 {s.security ? s.security.retention_days : '—'} 天的脱敏平台管理记录 · 不含客户私有正文、办理原因、提示词、令牌或原始错误</p></div><label className="po-filter">操作类型<select aria-label="日志操作类型" value={s.securityFilter} onChange={e=>void store.load('security', e.target.value as SecurityFilter, 0)}><option value="all">全部操作</option>{securityActions.map(action=><option key={action} value={action}>{securityActionLabels[action]}</option>)}</select></label></div>
          {s.security && <><div className="po-security" role="table" aria-label="安全日志"><div className="po-security-row po-column-head" role="row"><span role="columnheader">登记时间</span><span role="columnheader">管理操作 / 结果</span><span role="columnheader">操作人编号</span><span role="columnheader">对象编号 / 操作记录</span></div>{s.security.items.map(item=><div className="po-security-row" role="row" key={item.id}><div role="cell"><span className="po-time"><DateText value={item.created_at}/></span></div><div role="cell"><strong>{securityActionLabels[item.action]}</strong><span className={`po-tag ${['revoked','suspended','restricted','rejected'].includes(item.effect) ? 'warn' : ['granted','restored','resolved'].includes(item.effect) ? 'ok' : ''}`}>{securityEffectLabels[item.effect]}</span></div><div role="cell"><span className="po-mobile-label">操作人编号</span><span className="po-id">{item.actor_id ?? '未记录操作人'}</span></div><div role="cell"><span className="po-mobile-label">对象与操作记录</span><span className="po-id">{item.target_id}</span><span className="po-code">{item.operation_id ? `操作记录 ${item.operation_id}` : '命令行授权 · 无操作记录'}</span></div></div>)}</div>{s.security.items.length===0 && <div className="po-empty"><Inbox size={24} aria-hidden="true"/><h3>该时间范围内没有匹配的安全日志。</h3><p>可以切换操作类型查看其他记录。</p></div>}<nav className="po-pager" aria-label="日志分页"><span>共 {s.security.total} 条 · 第 {Math.floor(s.offset/24)+1} 页</span><IconAction label="上一页" disabled={s.loading||s.offset===0} onClick={()=>void store.load('security',s.securityFilter,Math.max(0,s.offset-24))}><ChevronLeft size={18}/></IconAction><IconAction label="下一页" disabled={s.loading||s.offset+24>=s.security.total} onClick={()=>void store.load('security',s.securityFilter,s.offset+24)}><ChevronRight size={18}/></IconAction></nav></>}
          <footer className="po-notes"><p>安全日志只保存管理动作、结果、操作人编号、对象编号与关联操作记录编号；不保存客户正文、办理原因、提示词、令牌或原始错误。</p><p>超过保留期的日志不再显示，并由后台任务分批物理清理；安全日志只读，不能在本页修改或删除。</p></footer>
        </>}
      </section>
    </>}
  </div>;
}
const rate=(failed:number,completed:number)=>completed?`${(Math.round(failed*1000/completed)/10).toLocaleString('zh-CN')}%`:'—';
const average=(total:number,count:number)=>count?`${Math.round(total/count).toLocaleString('zh-CN')} ms`:'—';
function UsageView({data}: {data:Usage}) {
  const embedding=data.ai.embedding, generation=data.ai.generation;
  const completed=generation.succeeded+generation.failed;
  return <div className="po-usage">
    <div className="po-section-heading"><h2>登记用量</h2><span className="po-muted">查询时间 <DateText value={data.captured_at}/></span></div>
    <dl className="po-summary"><div><dt>注册账户</dt><dd>{data.users.total.toLocaleString()}<small>其中 {data.users.suspended.toLocaleString()} 个已暂停</small></dd></div><div><dt>工作区</dt><dd>{data.workspaces.total.toLocaleString()}<small>品牌 {data.workspaces.client} · 创作者 {data.workspaces.creator}</small></dd></div><div><dt>展示条目</dt><dd>{data.listings.total.toLocaleString()}<small>草稿 {data.listings.draft} · 标记发布 {data.listings.published}</small></dd></div></dl>
    <section className="po-band" aria-label="AI 运行观测"><div className="po-section-heading"><h3>AI 任务观测</h3><span className="po-muted">仅聚合次数、耗时与 token</span></div><dl className="po-inline-facts"><div><dt>资料向量索引</dt><dd>{embedding.runs.toLocaleString()} 次运行 · 成功 {embedding.succeeded.toLocaleString()} · 失败 {embedding.failed.toLocaleString()} · 失败率 {rate(embedding.failed,embedding.runs)} · 平均耗时 {average(embedding.total_latency_ms,embedding.runs)}</dd></div><div><dt>局部内容生成</dt><dd>{completed.toLocaleString()} 次已结束 · 成功 {generation.succeeded.toLocaleString()} · 失败 {generation.failed.toLocaleString()} · 进行中 {generation.pending.toLocaleString()} · 失败率 {rate(generation.failed,completed)} · 平均耗时 {average(generation.total_latency_ms,completed)} · 输入 {generation.prompt_tokens.toLocaleString()} / 输出 {generation.completion_tokens.toLocaleString()} token</dd></div></dl><p className="po-muted">失败率按已结束任务计算，等待中的请求不计入；平均耗时来自本机编码与生成记录，不含正文、提示词、模型输出或密钥。</p></section>
    <section className="po-band" aria-label="展示条目分布"><h3>条目类型</h3><dl className="po-inline-facts"><div><dt>作品</dt><dd>{data.listings.work}</dd></div><div><dt>服务</dt><dd>{data.listings.service}</dd></div><div><dt>需求</dt><dd>{data.listings.demand}</dd></div></dl><p className="po-muted">发布标记不等于当前可公开访问，治理限制与来源资格单独生效。</p></section>
    <section className="po-band" aria-label="文件登记用量"><div className="po-section-heading"><h3>文件登记</h3><strong>{data.files.records.toLocaleString()} 条 · {formatBytes(data.files.bytes)}</strong></div><table className="po-files"><thead><tr><th>来源</th><th>记录数</th><th>登记字节</th><th>换算大小</th></tr></thead><tbody>{data.files.sources.map(item=><tr key={item.source}><th scope="row">{sources[item.source]}</th><td>{item.records.toLocaleString()}</td><td>{item.bytes.toLocaleString()}</td><td>{formatBytes(item.bytes)}</td></tr>)}</tbody></table></section>
    <footer className="po-notes"><p>按当前文件登记记录汇总，不计引用关系；各份独立登记分别计数。登记大小不等于磁盘占用，待清理文件和生成导出文件不计入此表。</p><p>AI 任务观测不记录或展示正文、提示词、模型输出与密钥，也不计算费用或外部 API 调用。</p></footer>
  </div>;
}
