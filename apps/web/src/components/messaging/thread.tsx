import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { ArrowLeft, Download, Lock, Paperclip, Send, Users, X } from 'lucide-react';
import { MessagingTransport, MessageCommand, mergeMessages, messagingFileError, messagingStatuses, messagingWatermark } from './domain';
import type { MessagingConversationOut, MessagingMessagesPage, MessagingMessageOut, MessagingParticipantPage } from './types';
import { MessagingModal } from './modal';
type Props = {
    base: string;
    cid: string;
    wid: string;
    userId: string;
    active: () => boolean;
    denied: () => void;
    changed: () => void;
    guardRef: MutableRefObject<(action: () => void) => void>;
    protectedRef: MutableRefObject<() => boolean>;
    requestLeave: (action: () => void) => void;
    back: () => void;
};
export function MessagingThread({ base, cid, wid, userId, active, denied, changed, guardRef, protectedRef, requestLeave, back }: Props) {
    const path = base + '/conversations/' + cid, [row, setRow] = useState<MessagingConversationOut | null>(null), [messages, setMessages] = useState<MessagingMessageOut[]>([]), [older, setOlder] = useState(false), [upper, setUpper] = useState(0), [read, setRead] = useState(0), [text, setText] = useState(''), [file, setFile] = useState<File | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [command, setCommand] = useState<MessageCommand | null>(null), [confirm, setConfirm] = useState(false), [reconciled, setReconciled] = useState(false), [participants, setParticipants] = useState<MessagingParticipantPage | null>(null), [grants, setGrants] = useState<string[]>([]), [unseen, setUnseen] = useState(false);
    const live = useRef(false), t = useRef<MessagingTransport | null>(null), scroll = useRef<HTMLDivElement>(null), bottom = useRef(true), max = useRef(0), marking = useRef(0), urls = useRef(new Set<string>()), state = useRef({ busy: false, text: '', file: null as File | null, command: null as MessageCommand | null }), fileInput = useRef<HTMLInputElement>(null);
    state.current = { busy, text, file, command };
    const syncFlight = useRef<Promise<void> | null>(null);
    const activeRef = useRef(active);
    activeRef.current = active;
    const ownActive = () => live.current && activeRef.current();
    const revoke = () => { urls.current.forEach(u => URL.revokeObjectURL(u)); urls.current.clear(); };
    const failure = (e: unknown) => { if ((e as Error).name !== 'AbortError' && !t.current?.expired)
        setError('读取失败，请重试。'); };
    const dirty = () => Boolean(state.current.text || state.current.file || state.current.command?.state === 'unknown');
    protectedRef.current = () => state.current.busy || dirty();
    guardRef.current = action => { if (state.current.busy)
        return; if (dirty())
        requestLeave(() => { setText(''); setFile(null); setCommand(null); setConfirm(false); action(); });
    else
        action(); };
    useEffect(() => {
        live.current = true;
        const transport = new MessagingTransport(ownActive, () => { setMessages([]); setRow(null); setText(''); setFile(null); setCommand(null); setConfirm(false); setParticipants(null); setBusy(false); revoke(); denied(); });
        t.current = transport;
        Promise.all([transport.read<MessagingConversationOut>(path), transport.read<MessagingMessagesPage>(path + '/messages?limit=50')]).then(([c, p]) => { setRow(c); setMessages(p.items); setOlder(p.has_more); setUpper(p.last_sequence); max.current = p.items.at(-1)?.sequence ?? 0; bottom.current = true; }).catch(failure);
        const unload = (e: BeforeUnloadEvent) => { if (dirty() || state.current.busy) {
            e.preventDefault();
            e.returnValue = '';
        } };
        window.addEventListener('beforeunload', unload);
        return () => { live.current = false; transport.dispose(); revoke(); window.removeEventListener('beforeunload', unload); guardRef.current = a => a(); protectedRef.current = () => false; };
    }, [path]);
    async function mark(sequence: number) {
        if (!ownActive() || document.visibilityState !== 'visible' || !bottom.current || sequence <= marking.current)
            return;
        marking.current = sequence;
        try {
            const cursor = await t.current!.read<{
                read_sequence: number;
            }>(path + '/read', { method: 'POST', json: JSON.stringify({ up_to_sequence: sequence }) });
            setRead(previous => Math.max(previous, cursor.read_sequence));
            changed();
        }
        catch (e) {
            marking.current = 0;
            failure(e);
        }
    }
    useEffect(() => { if (!row || !bottom.current || document.visibilityState !== 'visible')
        return; const frame = requestAnimationFrame(() => { if (!ownActive())
        return; scroll.current?.scrollTo({ top: scroll.current.scrollHeight }); void mark(messages.at(-1)?.sequence ?? 0); }); return () => cancelAnimationFrame(frame); }, [messages, row !== null]);
    function appendFetched(items: MessagingMessageOut[]) {
        const next = messagingWatermark(max.current, items);
        if (items.length) {
            max.current = next;
            setMessages(old => mergeMessages(old, items));
            if (!bottom.current) setUnseen(true);
        }
    }
    // Polling and acknowledgement catch-up share one ordered after-page stream.
    async function synchronize(target = 0): Promise<void> {
        if (syncFlight.current) {
            await syncFlight.current;
            if (max.current >= target) return;
        }
        const flight = (async () => {
            let more = true;
            while (more && ownActive() && (target > 0 || document.visibilityState === 'visible')) {
                const page = await t.current!.read<MessagingMessagesPage>(path + `/messages?limit=50&after=${max.current}`);
                appendFetched(page.items);
                setUpper(previous => Math.max(previous, page.last_sequence));
                more = page.has_more && page.items.length > 0;
            }
            if (max.current < target) throw Error('messaging_ack_not_fetched');
        })();
        syncFlight.current = flight;
        try { await flight; }
        finally { if (syncFlight.current === flight) syncFlight.current = null; }
    }
    useEffect(() => {
        let polling = false;
        async function poll() {
            if (document.visibilityState !== 'visible' || !ownActive() || polling)
                return;
            polling = true;
            try {
                const c = await t.current!.read<MessagingConversationOut>(path);
                setRow(c);
                await synchronize();
            }
            catch (e) {
                failure(e);
            }
            finally {
                polling = false;
            }
        }
        const timer = setInterval(() => void poll(), 15000);
        const visibility = () => { if (document.visibilityState === 'visible')
            void poll(); };
        document.addEventListener('visibilitychange', visibility);
        return () => { clearInterval(timer); document.removeEventListener('visibilitychange', visibility); };
    }, [path]);
    async function earlier() { if (busy || !messages.length)
        return; const old = scroll.current, top = old?.scrollTop ?? 0, height = old?.scrollHeight ?? 0; bottom.current = false; try {
        const p = await t.current!.read<MessagingMessagesPage>(path + `/messages?limit=50&before=${messages[0].sequence}`);
        setMessages(m => mergeMessages(m, p.items));
        setOlder(p.has_more);
        requestAnimationFrame(() => { if (old && ownActive())
            old.scrollTop = top + old.scrollHeight - height; });
    }
    catch (e) {
        failure(e);
    } }
    async function members() { if (busy)
        return; try {
        const p = await t.current!.read<MessagingParticipantPage>(path + '/participants');
        setParticipants(p);
        setGrants(p.items.filter(m => m.workspace_id === wid && !m.automatic).map(m => m.membership_id));
    }
    catch (e) {
        failure(e);
    } }
    async function send() {
        if (!command?.canSend || state.current.busy)
            return;
        state.current.busy = true;
        setBusy(true);
        setError('');
        try {
            const response = await t.current!.read<MessagingMessageOut | MessagingConversationOut | MessagingParticipantPage>(command.path, { method: command.method, json: command.json, file: command.file });
            if (command.path.endsWith('/messages') || command.path.endsWith('/files')) {
                const m = response as MessagingMessageOut;
                if (!m || m.conversation_id !== cid || !Number.isInteger(m.sequence) || typeof m.text !== 'string')
                    throw Error('invalid_response');
                if (m.sequence > max.current) {
                    if (m.sequence === max.current + 1 && !syncFlight.current) appendFetched([m]);
                    else await synchronize(m.sequence);
                }
                setMessages(old => mergeMessages(old, [m]));
                setUpper(v => Math.max(v, m.sequence));
                setText('');
                setFile(null);
                if (fileInput.current)
                    fileInput.current.value = '';
            }
            else if (command.path.endsWith('/status'))
                setRow(response as MessagingConversationOut);
            else
                setParticipants(null);
            setCommand(null);
            setConfirm(false);
            changed();
        }
        catch (e) {
            if (!t.current?.expired && ownActive()) {
                command.fail((e as {
                    status?: number;
                }).status ?? 0);
                setCommand(command);
                setError(command.state === 'unknown' ? '结果未知，保留原请求编号、正文与文件；只能重试原请求。' : command.state === 'conflict' ? '记录已变化，旧确认已停止。请重读后显式核对。' : '请求被拒绝，请检查内容。');
                if (command.state === 'conflict') {
                    setReconciled(false);
                    Promise.all([t.current!.read<MessagingConversationOut>(path), t.current!.read<MessagingMessagesPage>(path + '/messages?limit=50'), ...(participants ? [t.current!.read<MessagingParticipantPage>(path + '/participants')] : [])]).then(([c, p, m]) => { setRow(c as MessagingConversationOut); const page = p as MessagingMessagesPage; setMessages(page.items); max.current = page.items.at(-1)?.sequence ?? 0; setUpper(page.last_sequence); if (m)
                        setParticipants(m as MessagingParticipantPage); setReconciled(true); }).catch(failure);
                }
            }
        }
        finally {
            state.current.busy = false;
            if (ownActive())
                setBusy(false);
        }
    }
    const frozen = busy || command?.state === 'unknown' || command?.state === 'conflict';
    return <article className="MessagingThread" aria-label="会话详情">
  <header className="MessagingThreadHeader"><button className="MessagingBack" title="返回会话列表" aria-label="返回会话列表" onClick={back}><ArrowLeft size={18}/></button><div><h2>{row?.title ?? '读取会话'}</h2><p>{row?.other_workspace_name} {row && messagingStatuses[row.status]}</p></div><div className="MessagingActions">{row?.source_href?.startsWith(`/app/${wid}/`) && <a href={row.source_href}>业务来源</a>}{row && <button title="成员可见范围" aria-label="成员可见范围" disabled={busy} onClick={members}><Users size={18}/></button>}{row?.can_manage && <button disabled={busy || Boolean(command)} onClick={() => { setError(''); setCommand(new MessageCommand(path + '/status', { version: row.version, status: row.status === 'active' ? 'closed' : 'active' })); setConfirm(true); }}><Lock size={16}/>{row.status === 'active' ? '关闭会话' : '重开会话'}</button>}</div></header>
  {error && <p className="MessagingError" role="alert">{error}</p>}
  <div ref={scroll} className="MessagingTimeline" role="log" aria-label="消息记录" onScroll={() => { const el = scroll.current; if (!el)
        return; bottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 32; if (bottom.current) {
        setUnseen(false);
        void mark(messages.at(-1)?.sequence ?? 0);
    } }}>
   {older && <button className="MessagingEarlier" onClick={earlier} disabled={busy}>加载更早消息</button>}
   {messages.map(m => <section key={m.sequence} className={`MessagingMessage ${m.sender_user_id === userId ? 'mine' : ''}`}><header><strong>{m.sender_name}</strong><time dateTime={m.created_at}>{new Date(m.created_at).toLocaleString('zh-CN')}</time><small>#{m.sequence}</small></header><p>{m.text}</p>{m.attachment && <MessagingAttachment key={m.id} message={m} path={path} transport={t.current!} active={ownActive} urls={urls.current} onError={failure}/>}</section>)}
   {row && messages.length === 0 && <p>暂无消息</p>}
  </div>
  <div className="MessagingRead"><span>本人已读至第{read}条 / 会话共{upper}条</span>{unseen && <button onClick={() => { bottom.current = true; scroll.current?.scrollTo({ top: scroll.current.scrollHeight }); setUnseen(false); void mark(messages.at(-1)?.sequence ?? 0); }}>查看新消息</button>}</div>
  {row && !row.can_send && command?.state === 'unknown' && <button disabled={busy} onClick={() => setConfirm(true)}>重试原请求</button>}
  {row && !row.can_send && command?.state === 'conflict' && <button disabled={!reconciled || busy} onClick={() => { setCommand(null); setConfirm(false); setError(''); }}>核对后继续编辑</button>}
  {row?.can_send ? <div className="MessagingComposer"><label htmlFor="messaging-text">消息正文</label><textarea id="messaging-text" value={text} maxLength={4000} disabled={frozen} onChange={e => setText(e.target.value)} rows={3}/><div className="MessagingActions"><label className="MessagingFile"><Paperclip size={17}/>选择文件<input ref={fileInput} aria-label="消息文件" type="file" accept="image/jpeg,image/png,image/webp,.txt" disabled={frozen} onChange={e => { const f = e.target.files?.[0]; if (!f)
        return; const error = messagingFileError(f); setError(error); if (error) {
        e.target.value = '';
        return;
    } setFile(f); }}/></label>{file && <span className="MessagingFilename">{file.name}<button title="移除文件" aria-label="移除文件" disabled={frozen} onClick={() => { setFile(null); if (fileInput.current)
        fileInput.current.value = ''; }}><X size={16}/></button></span>}<small>{text.length}/4000</small>{command?.state === 'unknown' ? <button onClick={() => setConfirm(true)}>重试原请求</button> : command?.state === 'conflict' ? <button disabled={!reconciled} onClick={() => { setCommand(null); setConfirm(false); setError(''); }}>核对后继续编辑</button> : <button disabled={busy || !text.trim() && !file} onClick={() => { setError(''); setCommand(new MessageCommand(path + (file ? '/files' : '/messages'), { request_id: crypto.randomUUID(), text }, file)); setConfirm(true); }}><Send size={16}/>核对发送</button>}</div></div> : row && <p className="MessagingReadonly">当前会话只读，可查看历史与下载附件。</p>}
  {participants && !confirm && <MessagingModal title="成员可见范围" busy={busy} close={() => setParticipants(null)}><p className="MessagingModalIntro">被加入的本方成员可读取全部历史消息及附件；不会更改工作区角色。</p><ul className="MessagingParticipantList">{participants.items.map(m => <li key={m.membership_id}><span>{m.name}</span><small>{m.role}{m.automatic ? ' · 自动访问' : ''}</small></li>)}</ul>{row?.can_manage && <fieldset className="MessagingParticipantPicker" disabled={busy || Boolean(command)}><legend><span>本方授权成员</span><small>{grants.length} / {participants.eligible.length} 已选择</small></legend>{participants.eligible.map(m => <label className="MessagingParticipantOption" key={m.membership_id}><input type="checkbox" checked={grants.includes(m.membership_id)} onChange={e => setGrants(old => e.target.checked ? [...old, m.membership_id] : old.filter(id => id !== m.membership_id))}/><span className="MessagingParticipantCopy"><strong>{m.name}</strong><small>{m.role}</small></span></label>)}</fieldset>}<div className="MessagingActions"><button onClick={() => setParticipants(null)}>取消</button>{row?.can_manage && <button disabled={busy || Boolean(command)} onClick={() => { if (state.current.busy || state.current.command) return; setError(''); setCommand(new MessageCommand(path + '/participants', { version: participants.version, membership_ids: grants }, null, 'PUT')); setConfirm(true); }}>核对可见范围</button>}</div></MessagingModal>}
  {confirm && command && <MessagingModal title={command.path.endsWith('/status') ? '确认会话状态' : command.path.endsWith('/participants') ? '确认成员可见范围' : '确认发送消息'} busy={busy} close={() => { setConfirm(false); if (command.state === 'ready' || command.state === 'blocked')
        setCommand(null); }}><p>对方：{row?.other_workspace_name} · {row?.title}</p>{command.path.endsWith('/status') ? <p>{JSON.parse(command.json).status === 'closed' ? '关闭后双方均不能继续发送；不取消合作或更改费用。' : '重新开放交流；来源必须仍有效。'}</p> : command.path.endsWith('/participants') ? <p>所选 {grants.length} 名本方成员可读取全部历史与附件，未选成员将失去访问权限。</p> : <><p className="MessagingConfirmText">{JSON.parse(command.json).text}</p><p>文件：{command.file?.name ?? '无'}{command.file ? '，确认发送给对方。' : ''}</p></>}{error && <p role="alert">{error}</p>}<div className="MessagingActions"><button disabled={busy} onClick={() => { setConfirm(false); if (command.state === 'ready' || command.state === 'blocked')
        setCommand(null); }}>取消</button><button disabled={busy || !command.canSend} onClick={send}>{command.path.endsWith('/status') ? (JSON.parse(command.json).status === 'closed' ? '确认关闭' : '确认重开') : command.path.endsWith('/participants') ? '确认可见范围' : '确认发送'}</button></div></MessagingModal>}
 </article>;
}
function MessagingAttachment({ message, path, transport, active, urls, onError }: {
    message: MessagingMessageOut;
    path: string;
    transport: MessagingTransport;
    active: () => boolean;
    urls: Set<string>;
    onError: (e: unknown) => void;
}) {
    const a = message.attachment!, [preview, setPreview] = useState(''), [busy, setBusy] = useState(false), alive = useRef(true), activeRef = useRef(active);
    activeRef.current = active;
    const scope = () => alive.current && activeRef.current();
    useEffect(() => { alive.current = true; let url = ''; if (a.preview_url)
        transport.read<Blob>(path + '/messages/' + message.id + '/preview', { active: scope }, true).then(blob => { if (!scope())
            return; url = URL.createObjectURL(blob); urls.add(url); setPreview(url); }).catch(onError); return () => { alive.current = false; if (url) {
        URL.revokeObjectURL(url);
        urls.delete(url);
    } }; }, [a.preview_url, message.id, path, transport]);
    async function download() { if (busy)
        return; setBusy(true); let url = ''; try {
        const blob = await transport.read<Blob>(path + '/messages/' + message.id + '/attachment', { active: scope }, true);
        if (!scope())
            return;
        url = URL.createObjectURL(blob);
        urls.add(url);
        const link = document.createElement('a');
        link.href = url;
        link.download = a.filename;
        link.click();
    }
    catch (e) {
        onError(e);
    }
    finally {
        if (url) {
            URL.revokeObjectURL(url);
            urls.delete(url);
        }
        if (scope())
            setBusy(false);
    } }
    return <div className="MessagingAttachment">{preview && <img src={preview} alt={a.filename} width={320} height={240} loading="lazy" decoding="async"/>}<div><span>{a.filename}</span><small>{(a.size / 1024).toFixed(1)} KiB</small><button title={`下载 ${a.filename}`} aria-label={`下载 ${a.filename}`} disabled={busy} onClick={download}><Download size={17}/></button></div></div>;
}
