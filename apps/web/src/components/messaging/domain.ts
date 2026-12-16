import type {MessagingMessageOut} from './types';
export function messagingQuery(values: Record<string, string | number | undefined>) {
    if (Boolean(values.source_kind) !== Boolean(values.source_id))
        throw Error('Source filters must be paired');
    const query = new URLSearchParams();
    Object.entries(values).forEach(([k, v]) => { if (v !== undefined && v !== '')
        query.set(k, String(v)); });
    return query.size ? '?' + query : '';
}
export function mergeMessages<T extends {
    sequence: number;
}>(old: T[], next: T[]): T[] { return [...new Map([...old, ...next].map(m => [m.sequence, m])).values()].sort((a, b) => a.sequence - b.sequence); }
export function messagingWatermark(current: number, items: {sequence: number}[]): number {
    for (const item of items) {
        if (item.sequence <= current) continue;
        if (item.sequence !== current + 1) throw Error('messaging_sequence_gap');
        current = item.sequence;
    }
    return current;
}
export class MessageCommand {
    path: string;
    json: string;
    file: File | null;
    method: string;
    state: 'ready' | 'unknown' | 'conflict' | 'blocked' = 'ready';
    constructor(path: string, body: unknown, file: File | null = null, method = 'POST') { this.path = path; this.json = JSON.stringify(body); this.file = file; this.method = method; }
    get canSend() { return this.state === 'ready' || this.state === 'unknown'; }
    fail(status: number) { this.state = status === 409 ? 'conflict' : status === 0 || status >= 500 ? 'unknown' : 'blocked'; }
}
export class MessagingHttpError extends Error {
    status: number;
    constructor(status: number, code: string) { super(code); this.status = status; }
}
export class MessagingTransport {
    active: () => boolean;
    denied: () => void;
    fetcher: typeof fetch;
    controllers = new Set<AbortController>();
    expired = false;
    constructor(active: () => boolean, denied: () => void, fetcher: typeof fetch = fetch) { this.active = active; this.denied = denied; this.fetcher = fetcher; }
    get pending() { return this.controllers.size; }
    dispose() { this.expired = true; this.controllers.forEach(c => c.abort()); }
    async read<T>(path: string, options: {
        method?: string;
        json?: string;
        file?: File | null;
        active?: () => boolean;
    } = {}, blob = false): Promise<T> {
        const controller = new AbortController();
        const check = () => { if (this.expired || !this.active() || controller.signal.aborted || options.active && !options.active())
            throw new DOMException('Expired', 'AbortError'); };
        check();
        this.controllers.add(controller);
        let timeout = false;
        const timer = setTimeout(() => { timeout = true; controller.abort(); }, 20000);
        try {
            let body: BodyInit | undefined = options.json;
            if (options.file) {
                const fields = JSON.parse(options.json!);
                const form = new FormData();
                Object.entries(fields).forEach(([k, v]) => form.append(k, String(v)));
                form.append('file', options.file);
                body = form;
            }
            const fetcher = this.fetcher;
            const response = await fetcher(`/api/v1${path}`, { method: options.method ?? 'GET', credentials: 'same-origin', cache: 'no-store', signal: controller.signal, body, headers: options.json && !options.file ? { 'Content-Type': 'application/json' } : undefined });
            check();
            if (!response.ok) {
                const data = await response.json().catch(() => null);
                check();
                if ([401, 403, 404].includes(response.status)) {
                    this.dispose();
                    this.denied();
                    if (response.status === 401 && typeof window !== 'undefined')
                        window.dispatchEvent(new Event('bcp:unauthenticated'));
                }
                throw new MessagingHttpError(response.status, data?.error?.code ?? 'http_error');
            }
            const result = blob ? await response.blob() : await response.json();
            check();
            if (!blob && /\/(messages|files)(\?|$)/.test(path)) {
                if (options.method === 'POST') messagingMessage(result);
                else {
                    if (!result || !Array.isArray(result.items) || typeof result.has_more !== 'boolean' || !Number.isInteger(result.last_sequence)) throw new MessagingHttpError(0, 'invalid_response');
                    result.items.forEach(messagingMessage);
                }
            }
            return result as T;
        }
        catch (e) {
            if (!this.active() || options.active && !options.active())
                throw new DOMException('Expired', 'AbortError');
            if (timeout)
                throw new MessagingHttpError(0, 'timeout');
            throw e;
        }
        finally {
            clearTimeout(timer);
            this.controllers.delete(controller);
        }
    }
}
export const messagingUuid = (v: string) => /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(v);
export function messagingMessage(value: unknown): MessagingMessageOut {
    const m = value as MessagingMessageOut;
    const text = (v: unknown) => typeof v === 'string';
    const nullableInteger = (v: unknown) => v === null || typeof v === 'number' && Number.isInteger(v) && v > 0;
    if (!m || !['id','conversation_id','sender_workspace_id','sender_user_id'].every(k => text(m[k as keyof MessagingMessageOut]) && messagingUuid(m[k as keyof MessagingMessageOut] as string)) || !Number.isInteger(m.sequence) || m.sequence < 1 || !text(m.sender_name) || !text(m.text) || !text(m.created_at)) throw new MessagingHttpError(0, 'invalid_response');
    if (m.attachment !== null) {
        const a = m.attachment;
        if (!a || !text(a.filename) || !text(a.mime_type) || !Number.isInteger(a.size) || a.size < 0 || !nullableInteger(a.width) || !nullableInteger(a.height) || !text(a.content_url) || !(a.preview_url === null || text(a.preview_url))) throw new MessagingHttpError(0, 'invalid_response');
    }
    return m;
}
export const messagingStatuses = { active: '交流中', closed: '已关闭' };
export function messagingFileError(file: File) {
    const image = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type), txt = /\.txt$/i.test(file.name) && ['text/plain', ''].includes(file.type);
    if (!image && !txt)
        return '仅支持 JPEG、PNG、WebP 图片与 UTF-8 .txt。';
    if (file.size > (image ? 5 : 1) * 1024 * 1024)
        return image ? '图片不得超过 5 MiB。' : '文本不得超过 1 MiB。';
    return '';
}
