'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronLeft, ChevronRight, Inbox, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';
import { useSession } from '../session';
import { ConfirmDialog, DateText, Feedback, IconAction, LoadError, Loading } from '../ui';
import { PlatformHeading } from '../platform-nav';
import { PlatformAccountsStore } from './domain';
import './platform-accounts.css';

export function PlatformAccountsPage() {
  const session = useSession();
  if (session.loading) return <div className="pa platform-page"><Loading label="正在确认登录状态" /></div>;
  if (session.error) return <div className="pa platform-page"><LoadError message={session.error} retry={session.refresh} /></div>;
  if (!session.user) return <div className="pa platform-page"><Feedback error="请先登录，账户资料已清空。" /><a href="/login">登录</a></div>;
  return <AccountsScope key={session.user.id} identity={session.user.id} />;
}

function AccountsScope({ identity }: { identity: string }) {
  const { user, setUser } = useSession();
  const store = useMemo(() => new PlatformAccountsStore(), []);
  const state = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  const [query, setQuery] = useState(''), [filter, setFilter] = useState(''), [dialog, setDialog] = useState(false);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { void store.start(identity); return () => store.close(); }, [identity, store]);
  useEffect(() => { if (state.phase === 'denied' || state.phase === 'error') { setQuery(''); setFilter(''); setDialog(false); } }, [state.phase]);
  useEffect(() => {
    const protectedURL = window.location.href, protectedHistory = window.history.state;
    function leave(event: BeforeUnloadEvent) { if (store.locked() || store.dirty()) { event.preventDefault(); event.returnValue = ''; } }
    function click(event: MouseEvent) {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!link || (!store.locked() && !store.dirty())) return;
      if (store.locked() || !window.confirm('离开将丢弃未提交的办理原因，是否继续？')) { event.preventDefault(); event.stopPropagation(); }
      else store.discard();
    }
    function back(event: PopStateEvent) {
      if (store.locked() || (store.dirty() && !window.confirm('离开将丢弃未提交的办理原因，是否继续？'))) {
        event.stopImmediatePropagation();
        window.history.pushState(protectedHistory, '', protectedURL);
      }
      else store.discard();
    }
    window.addEventListener('beforeunload', leave); document.addEventListener('click', click, true); window.addEventListener('popstate', back, true);
    return () => { window.removeEventListener('beforeunload', leave); document.removeEventListener('click', click, true); window.removeEventListener('popstate', back, true); };
  }, [store]);
  const selected = state.selected, command = state.command, locked = store.locked();
  useEffect(() => { if (selected?.id) detailHeading.current?.focus(); }, [selected?.id]);
  function select(id: string) { if (store.locked()) return; if (store.dirty()) { if (!window.confirm('切换账户将丢弃未提交的办理原因，是否继续？')) return; store.discard(); } void store.select(id); }
  function closeDetail() { if (store.locked()) return; if (store.dirty()) { if (!window.confirm('关闭将丢弃未提交的办理原因，是否继续？')) return; store.discard(); } store.closeDetail(); }
  async function logout() { if (store.locked()) return; if (store.dirty()) { if (!window.confirm('退出将丢弃未提交的办理原因，是否继续？')) return; store.discard(); } if (await store.logout()) { setUser(null); window.location.assign('/login'); } }
  return <div className="pa platform-page">
    <div className="pa-main">
      <PlatformHeading current="users" title="用户管理" locked={locked} onLogout={() => void logout()} meta={<span className="pa-identity">{user?.name}<span>{user?.email}</span></span>} />
      {state.phase === 'checking' ? <Loading label="正在核对平台权限" /> : null}
      {state.phase === 'denied' || state.phase === 'error' ? <LoadError message={state.error} retry={() => void store.start(identity)} /> : null}
      {state.phase === 'ready' ? <>
        <Feedback error={state.error} />
        <form className="pa-toolbar" onSubmit={event => { event.preventDefault(); void store.list(query, filter, 0); }}>
          <label className="pa-search"><Search size={17} aria-hidden="true" /><input aria-label="搜索账户" maxLength={100} value={query} onChange={e => setQuery(e.target.value)} placeholder="姓名、邮箱或完整编号" /></label>
          <label className="pa-filter">账户状态<select aria-label="账户状态" value={filter} onChange={e => { setFilter(e.target.value); void store.list(query, e.target.value, 0); }}><option value="">全部状态</option><option value="false">有效</option><option value="true">暂停</option></select></label>
          <button className="button secondary" type="submit"><Search size={16} aria-hidden="true" />搜索</button>
          <IconAction label="刷新账户" onClick={() => void store.list()} disabled={state.listLoading}><RefreshCw size={17} /></IconAction>
        </form>
        <section aria-label="账户列表" className="pa-list" aria-busy={state.listLoading}>
          {state.listLoading ? <Loading label="正在加载账户" /> : null}
          {state.listError ? <LoadError message={state.listError} retry={() => void store.list()} /> : null}
          {state.list ? <><table><caption className="pa-sr">账户列表</caption><thead><tr><th scope="col">账户</th><th scope="col">状态</th><th scope="col">平台权限</th><th scope="col">注册时间</th><th scope="col"><span className="pa-sr">操作</span></th></tr></thead><tbody>{state.list.items.map(item => <tr key={item.id} aria-selected={state.selectedId === item.id}><td><strong>{item.name}</strong><span className="pa-email">{item.email}</span><span className="pa-mobile-permission">{item.is_platform_admin ? '平台管理员' : '普通账户'}</span></td><td><span className={`pa-status ${item.suspended ? 'paused' : ''}`}>{item.suspended ? '暂停' : '有效'}</span></td><td>{item.is_platform_admin ? '平台管理员' : '普通账户'}</td><td><DateText value={item.created_at} /></td><td><button type="button" className="pa-detail-link" disabled={locked} aria-label={`查看详情 ${item.name}`} onClick={() => select(item.id)}>查看详情<ChevronRight size={15} aria-hidden="true" /></button></td></tr>)}</tbody></table>
          {state.list.items.length === 0 ? <div className="pa-empty"><Inbox size={24} aria-hidden="true"/><h3>没有符合条件的账户。</h3><p>换一个关键词或放宽账户状态筛选后再试。</p></div> : null}
          <Pager total={state.list.total} offset={state.offset} onPage={offset => void store.list(state.q, state.filter, offset)} /></> : null}
        </section>
        {state.detailLoading && !selected ? <Loading label="正在加载账户详情" /> : null}
        {state.detailError ? <LoadError message={state.detailError} retry={() => state.reconciling ? void store.reconcile() : state.selectedId && select(state.selectedId)} /> : null}
        {state.reconciling ? <p role="status">正在核对最新账户状态，核对完成前不能办理。</p> : null}
        {selected ? <section className="pa-detail" aria-label="账户详情">
          <div className="pa-section-heading"><h2 ref={detailHeading} tabIndex={-1}>{selected.name}</h2><div className="pa-detail-actions"><span aria-label="当前账户状态" className={`pa-status ${selected.suspended ? 'paused' : ''}`}>{selected.suspended ? '暂停' : '有效'}</span><IconAction label="关闭账户详情" disabled={locked} onClick={closeDetail}><X size={17} /></IconAction></div></div>
          <dl className="pa-facts"><div><dt>账户邮箱</dt><dd>{selected.email}</dd></div><div><dt>平台权限</dt><dd>{selected.is_platform_admin ? '平台管理员' : '普通账户'}</dd></div><div><dt>账户编号</dt><dd className="pa-id">{selected.id}</dd></div><div><dt>注册时间</dt><dd><DateText value={selected.created_at} /></dd></div><div><dt>状态版本</dt><dd>{selected.status_version}</dd></div></dl>
          {selected.is_platform_admin || selected.id === identity ? <p className="pa-protected"><ShieldCheck size={17} aria-hidden="true" />平台管理员受保护</p> : <div className="pa-operation">
            <label htmlFor="pa-reason">办理原因</label><textarea id="pa-reason" maxLength={1000} required value={state.reason} disabled={locked} onChange={e => store.setReason(e.target.value)} rows={3} aria-describedby="pa-reason-count" /><div className="pa-operation-footer"><span id="pa-reason-count">{Array.from(state.reason).length} / 1000</span><button className={`button ${selected.suspended ? 'primary' : 'danger'}`} disabled={locked || !state.reason.trim() || Array.from(state.reason.trim()).length > 1000} onClick={() => { if (store.prepare()) setDialog(true); }}>{selected.suspended ? '恢复账户' : '暂停账户'}</button></div>
          </div>}
          {state.commandError && !dialog ? <Feedback error={state.commandError} /> : null}
          {command?.phase === 'unknown' && !dialog ? <div className="pa-unknown"><p>请求编号：<span className="pa-id">{command.input.request_id}</span></p><button className="button secondary" onClick={() => void store.submit()}>原请求重试</button></div> : null}
          {state.receipt ? <div className="pa-receipt" aria-label="办理回执" role="status"><strong>历史办理结果：{state.receipt.suspended ? '暂停' : '恢复'}</strong><span>当前账户状态以详情为准。</span><span className="pa-id">请求编号：{state.receipt.request_id}</span><DateText value={state.receipt.created_at} /></div> : null}
          <div className="pa-section-heading"><h3>办理历史</h3><IconAction label="刷新办理历史" disabled={state.historyLoading} onClick={() => void store.history()}><RefreshCw size={16} /></IconAction></div>
          {state.historyLoading ? <Loading label="正在加载办理历史" /> : null}
          {state.historyError ? <LoadError message={state.historyError} retry={() => void store.history()} /> : null}
          {state.history ? <><ol className="pa-history">{state.history.items.map((item, index) => <li key={`${item.id}-${index}`}><div className="pa-history-top"><strong>{item.previous_suspended ? '暂停' : '有效'} → {item.suspended ? '暂停' : '有效'}</strong><DateText value={item.created_at} /></div><p>{item.reason}</p><dl><div><dt>办理人</dt><dd>{item.actor_id}</dd></div><div><dt>办理编号</dt><dd>{item.id}</dd></div><div><dt>请求编号</dt><dd>{item.request_id}</dd></div></dl></li>)}</ol>{state.history.total === 0 ? <p className="pa-empty">暂无办理历史。</p> : null}<Pager history total={state.history.total} offset={state.historyOffset} onPage={offset => void store.history(offset)} /></> : null}
        </section> : null}
      </> : null}
    </div>
    <ConfirmDialog open={dialog && !!command && state.phase === 'ready'} onOpenChange={open => { if (!open) { store.cancel(); setDialog(false); } }} title={command?.input.suspended ? '确认暂停' : '确认恢复'} description={command ? `账户：${command.name}（${command.email}）。${command.input.suspended ? '暂停将撤销该账户现有会话，并阻止后续登录；不会撤销已鉴权的在途操作。' : '恢复后须重新登录，旧会话不会恢复。'} 不修改邮箱、密码、成员或项目。办理原因：${command.input.reason}` : ''} confirmLabel={command?.phase === 'unknown' ? '原请求重试' : command?.input.suspended ? '确认暂停' : '确认恢复'} busy={state.busy} error={state.commandError} onConfirm={() => void store.submit()} />
  </div>;
}

function Pager({ total, offset, onPage, history = false }: { total: number; offset: number; onPage: (offset: number) => void; history?: boolean }) {
  return <div className="pa-pager"><span>{total ? `${offset + 1}–${Math.min(offset + 24, total)}` : '0'} / {total}</span><IconAction label={history ? '历史上一页' : '上一页'} disabled={offset === 0} onClick={() => onPage(Math.max(0, offset - 24))}><ChevronLeft size={17} /></IconAction><IconAction label={history ? '历史下一页' : '下一页'} disabled={offset + 24 >= total} onClick={() => onPage(offset + 24)}><ChevronRight size={17} /></IconAction></div>;
}
