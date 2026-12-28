import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Plus, RefreshCw } from 'lucide-react';
import { MessagingTransport, MessageCommand, messagingQuery, messagingUuid, messagingStatuses } from './domain';
import type { MessagingConversationOut, MessagingPage, MessagingSourceOut, MessagingSourceKind } from './types';
import { MessagingModal } from './modal';
import { MessagingThread } from './thread';
type Props = {
    wid: string;
    role: string;
    userId: string;
    active: () => boolean;
    query: string;
};
export function MessagingWorkbench({ wid, role, userId, active, query }: Props) {
    const manager = ['owner', 'admin'].includes(role), base = `/workspaces/${wid}/messaging`;
    const [items, setItems] = useState<MessagingConversationOut[]>([]), [total, setTotal] = useState(0), [offset, setOffset] = useState(0), [status, setStatus] = useState(''), [selected, setSelected] = useState(''), [error, setError] = useState(''), [tick, setTick] = useState(0);
    const [sources, setSources] = useState<MessagingSourceOut[] | null>(null), [kind, setKind] = useState<MessagingSourceKind>('cooperation'), [sourceOffset, setSourceOffset] = useState(0), [sourceTotal, setSourceTotal] = useState(0), [source, setSource] = useState<MessagingSourceOut | null>(null), [command, setCommand] = useState<MessageCommand | null>(null), [busy, setBusy] = useState(false);
    const [sourceMissing, setSourceMissing] = useState(false), [createDismissed, setCreateDismissed] = useState(false), protectedRef = useRef<() => boolean>(() => false);
    useEffect(() => { if (!command) setCreateDismissed(false); }, [command]);
    const [leave, setLeave] = useState<null | (() => void)>(null), guardRef = useRef<(action: () => void) => void>(action => action()), alive = useRef(true), transport = useRef<MessagingTransport | null>(null), posting = useRef(false);
    const current = useRef(active);
    current.current = active;
    const internalQuery = useRef<string | null>(null);
    function selectConversation(id: string) {
        const url = new URL(location.href);
        url.searchParams.delete('source_kind');
        url.searchParams.delete('source_id');
        if (id) url.searchParams.set('conversation', id);
        else url.searchParams.delete('conversation');
        internalQuery.current = url.searchParams.toString();
        history.replaceState(history.state, '', url.pathname + url.search + url.hash);
        setSourceMissing(false);
        setSelected(id);
    }
    const deny = () => { setItems([]); setSelected(''); setSources(null); setSource(null); setCommand(null); setBusy(false); setLeave(null); guardRef.current = a => a(); setError('访问已失效，私有数据已清空。'); };
    useEffect(() => { alive.current = true; const t = new MessagingTransport(() => alive.current && current.current(), deny); transport.current = t; return () => { alive.current = false; t.dispose(); }; }, []);
    const guard = (action: () => void) => { if (busy || posting.current)
        return; if (command?.state === 'unknown') {
        setLeave(() => action);
        return;
    } guardRef.current(action); };
    const guardCurrent = useRef(guard);
    guardCurrent.current = guard;
    const navigationBlocked = useRef<() => boolean>(() => false);
    navigationBlocked.current = () => busy || Boolean(command) || protectedRef.current();
    useEffect(() => {
        const event = (e: Event) => { const n = e as CustomEvent<{
            proceed?: () => void;
        }>; e.preventDefault(); guardCurrent.current(() => n.detail?.proceed?.()); };
        const click = (e: MouseEvent) => { const a = (e.target as Element).closest?.('a[href]') as HTMLAnchorElement | null; if (a && !e.defaultPrevented && e.button === 0 && (!a.target || a.target === '_self') && !a.hasAttribute('download') && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && a.origin === location.origin) {
            if (!navigationBlocked.current()) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            guardCurrent.current(() => location.assign(a.href));
        } };
        window.addEventListener('bcp:before-navigation', event);
        const unload = (e: BeforeUnloadEvent) => { if (navigationBlocked.current()) { e.preventDefault(); e.returnValue = ''; } };
        window.addEventListener('beforeunload', unload);
        document.addEventListener('click', click, true);
        return () => { window.removeEventListener('bcp:before-navigation', event); window.removeEventListener('beforeunload', unload); document.removeEventListener('click', click, true); };
    }, []);
    useEffect(() => { const t = transport.current; if (!t || t.expired)
        return; let live = true; setError(''); t.read<MessagingPage<MessagingConversationOut>>(base + '/conversations' + messagingQuery({ status, limit: 24, offset }), { active: () => live }).then(p => { setItems(p.items); setTotal(p.total); }).catch(e => { if (e.name !== 'AbortError' && !t.expired)
        setError('会话读取失败，请刷新重试。'); }); return () => { live = false; }; }, [base, status, offset, tick]);
    useEffect(() => {
        if (internalQuery.current === query) { internalQuery.current = null; return; }
        const p = new URLSearchParams(query), cid = p.get('conversation'), sk = p.get('source_kind'), sid = p.get('source_id');
        let live = true;
        if (!cid && !sk && !sid)
            return;
        guardCurrent.current(() => {
            if (cid) {
                if (messagingUuid(cid))
                    setSelected(cid);
                else
                    setError('会话链接无效。');
                return;
            }
            if (!sk || !sid || !['cooperation', 'consultation', 'creator_invitation'].includes(sk) || !messagingUuid(sid)) {
                setError('来源链接无效。');
                return;
            }
            transport.current?.read<MessagingPage<MessagingConversationOut>>(base + '/conversations' + messagingQuery({ limit: 24, offset: 0, source_kind: sk, source_id: sid }), { active: () => live }).then(p => {
                if (p.items[0])
                    setSelected(p.items[0].id);
                else {
                    setError('未找到当前可见会话。');
                    if (manager) {
                        setKind(sk as MessagingSourceKind);
                        setSource(null);
                        setSourceMissing(true);
                    }
                }
            }).catch(e => { if (e.name !== 'AbortError' && !transport.current?.expired)
                setError('来源会话读取失败。'); });
        });
        return () => { live = false; };
    }, [query, base]);
    useEffect(() => { if (sources === null)
        return; let live = true; transport.current?.read<MessagingPage<MessagingSourceOut>>(base + '/sources' + messagingQuery({ kind, limit: 24, offset: sourceOffset }), { active: () => live }).then(p => { setSources(p.items); setSourceTotal(p.total); }).catch(e => { if (e.name !== 'AbortError' && !transport.current?.expired)
        setError('来源读取失败。'); }); return () => { live = false; }; }, [kind, sourceOffset, sources === null]);
    async function create() { if (!command?.canSend || posting.current)
        return; setBusy(true); try {
        posting.current = true;
        const row = await transport.current!.read<MessagingConversationOut>(command.path, { method: 'POST', json: command.json });
        setCommand(null);
        setSource(null);
        setSources(null);
        selectConversation(row.id);
        setTick(t => t + 1);
    }
    catch (e) {
        if (!transport.current?.expired) {
            command.fail((e as {
                status?: number;
            }).status ?? 0);
            setCommand(command);
            setError(command.state === 'unknown' ? '结果未知，只能重试原请求。' : '创建未完成，请关闭核对后重读来源。');
        }
    }
    finally {
        posting.current = false;
        if (active())
            setBusy(false);
    } }
    return <section className="MessagingRoot">
  <header className="MessagingHeading"><div><h1>站内会话</h1><p>业务协作 / 会话记录</p></div><div className="MessagingActions"><button title="刷新会话" aria-label="刷新会话" onClick={() => guard(() => setTick(t => t + 1))}><RefreshCw size={17}/></button>{manager && <button onClick={() => guard(() => { setSources([]); setSource(null); setSourceOffset(0); })}><Plus size={17}/>新建会话</button>}</div></header>
  {error && <p role="alert" className="MessagingError">{error}</p>}
  <div className={`MessagingWorkbench ${selected ? 'has-thread' : ''}`}>
   <aside className="MessagingList" aria-label="会话列表"><label className="MessagingFilter">会话状态<select aria-label="会话状态" value={status} onChange={e => { const v = e.target.value; guard(() => { setStatus(v); setOffset(0); }); }}><option value="">全部状态</option><option value="active">交流中</option><option value="closed">已关闭</option></select></label>
    <div className="MessagingRows">{items.map(row => <button key={row.id} className={selected === row.id ? 'selected' : ''} aria-label={`打开 ${row.title}`} aria-current={selected === row.id ? 'true' : undefined} onClick={() => guard(() => selectConversation(row.id))}><strong>{row.title}</strong><span>{row.other_workspace_name}</span><small>{messagingStatuses[row.status]}{row.unread_count > 0 ? ` · ${row.unread_count} 未读` : ''}</small></button>)}{!items.length && <p>暂无可见会话</p>}</div>
    <footer className="MessagingActions"><button title="上一页会话" aria-label="上一页会话" disabled={offset === 0} onClick={() => guard(() => setOffset(o => o - 24))}><ArrowLeft size={16}/></button><span>{total} 个会话</span><button title="下一页会话" aria-label="下一页会话" disabled={offset + 24 >= total} onClick={() => guard(() => setOffset(o => o + 24))}><ArrowRight size={16}/></button></footer>
   </aside>
   {selected ? <MessagingThread key={selected} base={base} cid={selected} wid={wid} userId={userId} active={() => alive.current && current.current()} denied={deny} changed={() => setTick(t => t + 1)} guardRef={guardRef} protectedRef={protectedRef} requestLeave={a => setLeave(() => a)} back={() => guard(() => selectConversation(''))}/> : <div className="MessagingEmpty"><h2>选择会话</h2><p>查看与合作团队的消息记录</p></div>}
  </div>
  {sources !== null && !command && <MessagingModal title="新建会话" close={() => { setSources(null); setSource(null); }}><label>来源类型<select value={kind} onChange={e => { setKind(e.target.value as MessagingSourceKind); setSourceOffset(0); setSource(null); }}><option value="cooperation">合作</option><option value="consultation">咨询</option><option value="creator_invitation">协作邀请</option></select></label><div className="MessagingSourceRows">{sources.map(s => <button key={s.id} onClick={() => { if (s.existing_conversation_id) {
        setSources(null);
        guard(() => selectConversation(s.existing_conversation_id!));
    }
    else
        setSource(s); }}>{s.title} · {s.other_workspace_name}{s.existing_conversation_id ? ' · 打开已有会话' : ''}</button>)}{!sources.length && <p>暂无可开启来源</p>}</div><div className="MessagingActions"><button disabled={sourceOffset === 0} onClick={() => setSourceOffset(o => o - 24)}>上一页来源</button><button disabled={sourceOffset + 24 >= sourceTotal} onClick={() => setSourceOffset(o => o + 24)}>下一页来源</button></div>{source && <p>已选择：{source.title} · {source.other_workspace_name}</p>}<div className="MessagingActions"><button onClick={() => { setSources(null); setSource(null); }}>取消</button><button disabled={!source} onClick={() => setCommand(new MessageCommand(base + '/conversations', { source_kind: source!.kind, source_id: source!.id }))}>核对开启</button></div></MessagingModal>}
  {sourceMissing && sources === null && !command && manager && <div className="MessagingSourceOffer"><span>当前来源尚无可见会话</span><button onClick={() => guard(() => { setSource(null); setSources([]); setSourceOffset(0); })}>选择来源开启会话</button></div>}
  {command && createDismissed && <button onClick={() => setCreateDismissed(false)}>重试原开启请求</button>}
  {command && !createDismissed && <MessagingModal title="确认开启会话" busy={busy} close={() => { if (command.state !== 'unknown')
        setCommand(null);
    else {
        setCreateDismissed(true);
    } }}><p>向来源对应团队开放会话，不复制内部备注或私有需求。双方可查看此后发送的消息。</p><p>{source?.title} · {source?.other_workspace_name}</p>{error && <p role="alert">{error}</p>}<div className="MessagingActions"><button disabled={busy} onClick={() => { if (command.state === 'unknown')
        setCreateDismissed(true);
    else
        setCommand(null); }}>取消</button><button disabled={busy || !command.canSend} onClick={create}>{command.state === 'unknown' ? '重试原请求' : '确认开启'}</button></div></MessagingModal>}
  {leave && <MessagingModal title="离开站内会话" close={() => setLeave(null)}><p>未发送的内容将丢弃；结果未知的请求可能已经提交，请先核对。</p><div className="MessagingActions"><button onClick={() => setLeave(null)}>取消</button><button onClick={() => { const action = leave; setLeave(null); setCommand(null); action(); }}>确认放弃</button></div></MessagingModal>}
 </section>;
}
