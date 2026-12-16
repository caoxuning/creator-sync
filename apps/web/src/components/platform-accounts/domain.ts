import type { PlatformCapabilities, PlatformUserOut, PlatformUserPage, PlatformAccountActionOut, PlatformAccountActionPage, PlatformAccountResult, PlatformAccountStatusInput } from './types';

const uuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const integer = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const text = (v: unknown): v is string => typeof v === 'string';
const date = (v: unknown) => text(v) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(v) && Number.isFinite(Date.parse(v));
function record(v: unknown, keys: string[]): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length !== keys.length || keys.some(k => !Object.hasOwn(v, k))) throw Error('响应格式不符合账户契约，请重试。');
  return v as Record<string, unknown>;
}
function check(ok: unknown): asserts ok { if (!ok) throw Error('响应格式不符合账户契约，请重试。'); }
export function parseCapabilities(v: unknown): PlatformCapabilities { const o = record(v, ['platform_admin']); check(typeof o.platform_admin === 'boolean'); return o as PlatformCapabilities; }
export function parseUser(v: unknown): PlatformUserOut {
  const o = record(v, ['id', 'name', 'email', 'created_at', 'suspended', 'status_version', 'is_platform_admin']);
  check(uuid(o.id) && text(o.name) && text(o.email) && date(o.created_at) && typeof o.suspended === 'boolean' && integer(o.status_version) && typeof o.is_platform_admin === 'boolean');
  return o as PlatformUserOut;
}
export function parseAction(v: unknown): PlatformAccountActionOut {
  const o = record(v, ['id', 'actor_id', 'target_user_id', 'request_id', 'previous_suspended', 'suspended', 'reason', 'created_at']);
  check(uuid(o.id) && uuid(o.actor_id) && uuid(o.target_user_id) && uuid(o.request_id) && typeof o.previous_suspended === 'boolean' && typeof o.suspended === 'boolean' && o.previous_suspended !== o.suspended && text(o.reason) && o.reason.trim().length > 0 && Array.from(o.reason).length <= 1000 && date(o.created_at));
  return o as PlatformAccountActionOut;
}
function page<T>(v: unknown, parse: (v: unknown) => T): { items: T[]; total: number } {
  const o = record(v, ['items', 'total']); check(Array.isArray(o.items) && integer(o.total) && o.total >= o.items.length && o.items.length <= 24);
  return { items: o.items.map(parse), total: o.total };
}
export const parseUserPage = (v: unknown): PlatformUserPage => page(v, parseUser);
export const parseActionPage = (v: unknown): PlatformAccountActionPage => page(v, parseAction);
function parseResult(v: unknown): PlatformAccountResult { const o = record(v, ['user', 'operation']); return { user: parseUser(o.user), operation: parseAction(o.operation) }; }
class RequestError extends Error {
  status: number; code: string;
  constructor(status: number, code: string) { super(status === 422 ? '请检查办理原因与请求内容。' : '读取失败，请重试。'); this.status = status; this.code = code; }
}
type Command = { target: string; name: string; email: string; body: string; phase: 'confirm' | 'sending' | 'unknown'; input: PlatformAccountStatusInput };
type State = {
  identity: string | null; phase: 'checking' | 'ready' | 'denied' | 'error'; error: string;
  list: PlatformUserPage | null; listLoading: boolean; listError: string; q: string; filter: string; offset: number;
  selected: PlatformUserOut | null; selectedId: string | null; detailLoading: boolean; detailError: string;
  history: PlatformAccountActionPage | null; historyLoading: boolean; historyError: string; historyOffset: number;
  reason: string; command: Command | null; commandError: string; receipt: PlatformAccountActionOut | null;
  busy: boolean; reconciling: boolean;
};
const initial = (identity: string | null = null): State => ({ identity, phase: 'checking', error: '', list: null, listLoading: false, listError: '', q: '', filter: '', offset: 0, selected: null, selectedId: null, detailLoading: false, detailError: '', history: null, historyLoading: false, historyError: '', historyOffset: 0, reason: '', command: null, commandError: '', receipt: null, busy: false, reconciling: false });
const aborted = () => new DOMException('Replaced read', 'AbortError');
export class PlatformAccountsStore {
  state = initial();
  private epoch = 0; private listGeneration = 0; private detailGeneration = 0; private historyGeneration = 0;
  private listeners = new Set<() => void>(); private transport: typeof fetch;
  constructor(transport: typeof fetch = (...args) => fetch(...args)) { this.transport = transport; }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  snapshot = () => this.state;
  private patch(values: Partial<State>) { this.state = { ...this.state, ...values }; this.listeners.forEach(f => f()); }
  close() { this.epoch++; this.state = initial(); this.listeners.forEach(f => f()); }
  private deny() { this.epoch++; this.state = { ...initial(this.state.identity), phase: 'denied', error: '访问已失效，账户资料已清空。' }; this.listeners.forEach(f => f()); }
  private async request<T>(path: string, parse: (v: unknown) => T, current: () => boolean, body?: string): Promise<T> {
    if (!current()) throw aborted();
    const response = await this.transport(`/api/v1${path}`, { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', headers: body === undefined ? undefined : { 'Content-Type': 'application/json' }, body });
    if (!current()) throw aborted();
    if ([401, 403, 404].includes(response.status)) { this.deny(); throw aborted(); }
    const data: unknown = await response.json().catch(() => null);
    if (!current()) throw aborted();
    if (!response.ok) { const code = (data as { error?: { code?: unknown } } | null)?.error?.code; throw new RequestError(response.status, typeof code === 'string' ? code : 'request_failed'); }
    return parse(data);
  }
  async start(identity: string) {
    const epoch = ++this.epoch; this.state = initial(identity); this.patch({}); const current = () => epoch === this.epoch;
    try { const cap = await this.request('/auth/capabilities', parseCapabilities, current); if (!cap.platform_admin) { this.deny(); return; } this.patch({ phase: 'ready' }); await this.list(); }
    catch (e) { if (current()) this.patch({ phase: 'error', error: e instanceof Error ? e.message : '权限读取失败。' }); }
  }
  async list(q = this.state.q, filter = this.state.filter, offset = this.state.offset) {
    if (this.state.phase !== 'ready') return;
    const epoch = this.epoch, generation = ++this.listGeneration; const current = () => epoch === this.epoch && generation === this.listGeneration;
    this.patch({ q: q.slice(0, 100), filter, offset, list: null, listLoading: true, listError: '' });
    const params = new URLSearchParams({ q: q.slice(0, 100), limit: '24', offset: String(offset) }); if (filter) params.set('suspended', filter);
    try { const result = await this.request(`/platform/users?${params}`, parseUserPage, current); if (current()) this.patch({ list: result }); }
    catch (e) { if (current()) this.patch({ listError: e instanceof Error ? e.message : '读取失败。' }); }
    finally { if (current()) this.patch({ listLoading: false }); }
  }
  locked() { return this.state.busy || this.state.reconciling || !!this.state.command; }
  dirty() { return this.state.reason.trim().length > 0; }
  setReason(reason: string) { if (!this.locked()) this.patch({ reason }); }
  discard() { if (!this.locked()) this.patch({ reason: '' }); }
  closeDetail(): boolean {
    if (this.locked() || this.dirty()) return false;
    ++this.detailGeneration; ++this.historyGeneration;
    this.patch({ selected: null, selectedId: null, detailLoading: false, detailError: '', history: null, historyLoading: false, historyError: '', historyOffset: 0, reason: '', receipt: null, commandError: '' });
    return true;
  }
  async select(id: string) {
    if (this.state.phase !== 'ready' || this.locked() || this.dirty()) return;
    const epoch = this.epoch, generation = ++this.detailGeneration; ++this.historyGeneration;
    const current = () => epoch === this.epoch && generation === this.detailGeneration;
    this.patch({ selectedId: id, selected: null, detailLoading: true, detailError: '', reason: '', commandError: '', receipt: null, history: null, historyOffset: 0, historyError: '' });
    try { const result = await this.request(`/platform/users/${id}`, parseUser, current); check(result.id === id); if (current()) { this.patch({ selected: result }); await this.history(0); } }
    catch (e) { if (current()) this.patch({ detailError: e instanceof Error ? e.message : '读取失败。' }); }
    finally { if (current()) this.patch({ detailLoading: false }); }
  }
  async history(offset = this.state.historyOffset) {
    const target = this.state.selectedId; if (this.state.phase !== 'ready' || !target) return;
    const epoch = this.epoch, generation = ++this.historyGeneration; const current = () => epoch === this.epoch && generation === this.historyGeneration && target === this.state.selectedId;
    this.patch({ historyOffset: offset, history: null, historyLoading: true, historyError: '' });
    try { const result = await this.request(`/platform/users/${target}/actions?limit=24&offset=${offset}`, parseActionPage, current); check(result.items.every(item => item.target_user_id === target)); if (current()) this.patch({ history: result }); }
    catch (e) { if (current()) this.patch({ historyError: e instanceof Error ? e.message : '读取失败。' }); }
    finally { if (current()) this.patch({ historyLoading: false }); }
  }
  prepare(): boolean {
    const user = this.state.selected, reason = this.state.reason.trim();
    if (this.state.phase !== 'ready' || this.locked() || !user || user.is_platform_admin || user.id === this.state.identity || !reason || Array.from(reason).length > 1000) return false;
    const input: PlatformAccountStatusInput = { request_id: crypto.randomUUID(), version: user.status_version, suspended: !user.suspended, reason };
    this.patch({ command: { target: user.id, name: user.name, email: user.email, body: JSON.stringify(input), input, phase: 'confirm' }, commandError: '' }); return true;
  }
  cancel() { if (this.state.command?.phase === 'confirm' && !this.state.busy) this.patch({ command: null, commandError: '' }); }
  async reconcile() {
    const target = this.state.selectedId; if (!target || this.state.phase !== 'ready' || this.state.busy) return;
    const epoch = this.epoch; const current = () => epoch === this.epoch && target === this.state.selectedId;
    this.patch({ reconciling: true, selected: null, detailError: '' });
    try { const user = await this.request(`/platform/users/${target}`, parseUser, current); check(user.id === target); if (current()) { this.patch({ selected: user, reconciling: false, reason: '', commandError: '状态已变化，请核对最新账户后重新填写原因。' }); await this.history(0); } }
    catch (e) { if (current()) this.patch({ detailError: e instanceof Error ? e.message : '读取失败。' }); }
  }
  async submit() {
    const command = this.state.command; if (!command || this.state.busy || this.state.phase !== 'ready') return;
    const epoch = this.epoch; const current = () => epoch === this.epoch;
    this.patch({ busy: true, command: { ...command, phase: 'sending' }, commandError: '' });
    try {
      const result = await this.request(`/platform/users/${command.target}/status`, parseResult, current, command.body);
      check(result.user.id === command.target && result.operation.target_user_id === command.target && result.operation.actor_id === this.state.identity && result.operation.request_id === command.input.request_id && result.operation.suspended === command.input.suspended && result.operation.reason === command.input.reason);
      if (current()) { this.patch({ busy: false, command: null, reason: '', selected: result.user, receipt: result.operation }); await this.history(0); await this.list(); }
    } catch (e) {
      if (!current()) return;
      if (e instanceof RequestError && e.status === 409) { this.patch({ busy: false, command: null, reconciling: true, receipt: null }); await this.reconcile(); }
      else if (e instanceof RequestError && e.status === 422) this.patch({ busy: false, command: null, commandError: e.message });
      else this.patch({ busy: false, command: { ...command, phase: 'unknown' }, commandError: '办理结果未知。仅可使用原请求重试，不要重复办理。' });
    }
  }
  async logout(): Promise<boolean> {
    if (this.locked() || this.dirty()) return false;
    const epoch = this.epoch; const current = () => epoch === this.epoch;
    this.patch({ busy: true });
    try { await this.request('/auth/logout', () => true, current, '{}'); if (!current()) return false; this.close(); return true; }
    catch { if (current()) this.patch({ busy: false, error: '退出失败，请重试。' }); return false; }
  }
}
