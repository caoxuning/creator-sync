import type {components} from '../../lib/generated-api';

export type CleanupPage = components['schemas']['PlatformCleanupPage'];
export type Usage = components['schemas']['PlatformUsage'];
export type SecurityPage = components['schemas']['PlatformSecurityEventPage'];
export type SecurityEvent = components['schemas']['PlatformSecurityEventItem'];
export type SecurityAction = 'platform.administrator.grant' | 'platform.administrator.revoke' | 'platform.account.status' | 'platform.content.restriction' | 'platform.complaint.action';
export type SecurityFilter = 'all' | SecurityAction;
export const securityActions: readonly SecurityAction[] = ['platform.administrator.grant', 'platform.administrator.revoke', 'platform.account.status', 'platform.content.restriction', 'platform.complaint.action'];
export const securityActionLabels: Record<SecurityAction, string> = {
  'platform.administrator.grant': '授予平台权限',
  'platform.administrator.revoke': '撤销平台权限',
  'platform.account.status': '账户状态变更',
  'platform.content.restriction': '公开内容处置',
  'platform.complaint.action': '投诉办理',
};
export const securityEffectLabels: Record<string, string> = {
  granted: '已授予', revoked: '已撤销', suspended: '已暂停', restored: '已恢复',
  restricted: '已限制', reviewing: '受理中', resolved: '已解决', rejected: '已驳回',
};
const securityEffects: Record<SecurityAction, readonly string[]> = {
  'platform.administrator.grant': ['granted'], 'platform.administrator.revoke': ['revoked'],
  'platform.account.status': ['suspended', 'restored'], 'platform.content.restriction': ['restricted', 'restored'],
  'platform.complaint.action': ['reviewing', 'resolved', 'rejected'],
};
type View = 'cleanup' | 'usage' | 'security';
export type Filter = 'all' | 'pending' | 'failed';
type State = {phase: 'checking' | 'ready' | 'denied' | 'error'; view: View; filter: Filter; securityFilter: SecurityFilter; offset: number; loading: boolean; error: string; cleanup: CleanupPage | null; usage: Usage | null; security: SecurityPage | null};
const initial = (): State => ({phase: 'checking', view: 'cleanup', filter: 'all', securityFilter: 'all', offset: 0, loading: false, error: '', cleanup: null, usage: null, security: null});
const integer = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const date = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(v) && Number.isFinite(Date.parse(v));
const uuid = (v: unknown, nullable = false): boolean => (nullable && v === null) || (typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));
function check(ok: unknown): asserts ok {if (!ok) throw Error('响应格式异常，请重试。');}
function object(v: unknown): Record<string, unknown> {check(!!v && typeof v === 'object' && !Array.isArray(v)); return v as Record<string, unknown>;}
export function parseCleanup(v: unknown, filter: Filter = 'all'): CleanupPage {
  const o = object(v);
  check(['all', 'pending', 'failed'].includes(filter));
  const expected = filter === 'pending' ? o.pending : filter === 'failed' ? o.failed : (Number.isSafeInteger(o.pending) && Number.isSafeInteger(o.failed) ? (o.pending as number) + (o.failed as number) : NaN);
  check(Array.isArray(o.items) && integer(o.total) && integer(o.pending) && integer(o.failed) && o.items.length <= 24 && o.items.length <= o.total && o.total === expected);
  for (const value of o.items) {
    const row = object(value);
    check(typeof row.id === 'string' && /^[0-9a-f-]{36}$/i.test(row.id) && date(row.created_at) && integer(row.attempts) && [null, 'storage_unavailable', 'unclassified'].includes(row.error_code as never));
    check(Object.keys(row).length === 4);
    const pendingRow = row.attempts === 0 && row.error_code === null;
    const failedRow = row.error_code === 'storage_unavailable' || row.error_code === 'unclassified';
    check(pendingRow || failedRow);
    check(filter === 'all' || (filter === 'pending' ? pendingRow : failedRow));
  }
  return o as CleanupPage;
}
export function parseSecurity(v: unknown, filter: SecurityFilter = 'all'): SecurityPage {
  const o = object(v);
  check(filter === 'all' || securityActions.includes(filter));
  check(Object.keys(o).length === 3 && Array.isArray(o.items) && integer(o.total) && integer(o.retention_days) && o.retention_days >= 1 && o.retention_days <= 3650 && o.items.length <= 24 && o.items.length <= o.total);
  for (const value of o.items) {
    const row = object(value);
    check(Object.keys(row).length === 7 && uuid(row.id) && date(row.created_at) && typeof row.action === 'string' && securityActions.includes(row.action as SecurityAction) && typeof row.effect === 'string' && securityEffects[row.action as SecurityAction].includes(row.effect) && uuid(row.actor_id, true) && uuid(row.target_id) && uuid(row.operation_id, true));
    check(filter === 'all' || row.action === filter);
  }
  return o as SecurityPage;
}
export function parseUsage(v: unknown): Usage {
  const o = object(v); check(date(o.captured_at));
  for (const name of ['users', 'workspaces', 'listings']) for (const count of Object.values(object(o[name]))) check(integer(count));
  const users = object(o.users), workspaces = object(o.workspaces), listings = object(o.listings), files = object(o.files);
  check(integer(users.total) && integer(users.suspended) && users.suspended <= users.total);
  check(integer(workspaces.total) && integer(workspaces.client) && integer(workspaces.creator) && workspaces.total === workspaces.client + workspaces.creator);
  check(integer(listings.total) && integer(listings.draft) && integer(listings.published) && listings.total === listings.draft + listings.published && integer(listings.work) && integer(listings.service) && integer(listings.demand) && listings.total === listings.work + listings.service + listings.demand);
  check(integer(files.records) && integer(files.bytes) && Array.isArray(files.sources) && files.sources.length === 5);
  const names = new Set<string>(); let records = 0, bytes = 0;
  for (const value of files.sources) {
    const row = object(value);
    check(typeof row.source === 'string' && ['catalog','production','marketplace','finance_receipts','message_attachments'].includes(row.source) && !names.has(row.source) && integer(row.records) && integer(row.bytes));
    names.add(row.source); records += row.records; bytes += row.bytes;
  }
  check(records === files.records && bytes === files.bytes);
  const ai = object(o.ai), embedding = object(ai.embedding), generation = object(ai.generation);
  check(Object.keys(embedding).length === 4 && integer(embedding.runs) && integer(embedding.succeeded) && integer(embedding.failed) && integer(embedding.total_latency_ms) && embedding.runs === embedding.succeeded + embedding.failed);
  check(Object.keys(generation).length === 7 && integer(generation.requests) && integer(generation.succeeded) && integer(generation.failed) && integer(generation.pending) && integer(generation.total_latency_ms) && integer(generation.prompt_tokens) && integer(generation.completion_tokens) && generation.requests === generation.succeeded + generation.failed + generation.pending);
  return o as Usage;
}
export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const unit = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), 4);
  return `${Number((bytes / 1024 ** unit).toFixed(2)).toLocaleString('zh-CN')} ${['B','KiB','MiB','GiB','TiB'][unit]}`;
}
export class OperationsStore {
  state = initial();
  private epoch = 0;
  private generation = 0;
  private listeners = new Set<() => void>();
  private transport: typeof fetch;
  constructor(transport: typeof fetch = (...args) => fetch(...args)) {this.transport = transport;}
  subscribe = (listener: () => void) => {this.listeners.add(listener); return () => {this.listeners.delete(listener);};};
  snapshot = () => this.state;
  private patch(change: Partial<State>) {this.state = {...this.state, ...change}; this.listeners.forEach(f => f());}
  close() {this.epoch++; this.state = initial(); this.listeners.forEach(f => f());}
  private deny() {this.epoch++; this.state = {...initial(), phase: 'denied', error: '当前账户无平台访问权限，查询结果已清空。'}; this.listeners.forEach(f => f());}
  private async read(path: string, current: () => boolean): Promise<unknown> {
    const response = await this.transport(`/api/v1${path}`, {method: 'GET', credentials: 'same-origin', cache: 'no-store'});
    if (!current()) return null;
    if ([401,403,404].includes(response.status)) {this.deny(); return null;}
    if (!response.ok) throw Error('查询暂时不可用，请重试。');
    const data: unknown = await response.json();
    return current() ? data : null;
  }
  async start(_identity: string) {
    const epoch = ++this.epoch; this.state = initial(); this.patch({}); const current = () => epoch === this.epoch;
    try {
      const data = await this.read('/auth/capabilities', current); if (!current()) return;
      const cap = object(data); check(typeof cap.platform_admin === 'boolean');
      if (!cap.platform_admin) {this.deny(); return;}
      this.patch({phase: 'ready'}); await this.load();
    } catch {if (current()) this.patch({phase: 'error', error: '权限查询失败，请重试。'});}
  }
  async load(view: View = this.state.view, filter: Filter | SecurityFilter = view === 'security' ? this.state.securityFilter : this.state.filter, offset = this.state.offset) {
    if (this.state.phase !== 'ready') return;
    const epoch = this.epoch, generation = ++this.generation;
    const current = () => epoch === this.epoch && generation === this.generation;
    const securityFilter: SecurityFilter = view === 'security' ? filter as SecurityFilter : this.state.securityFilter;
    const cleanupFilter: Filter = view === 'cleanup' ? filter as Filter : this.state.filter;
    this.patch({view, filter: cleanupFilter, securityFilter, offset, cleanup: null, usage: null, security: null, error: '', loading: true});
    try {
      const securityQuery = `${securityFilter === 'all' ? '' : `action=${securityFilter}&`}limit=24&offset=${offset}`;
      const path = view === 'usage' ? '/platform/operations/usage' : view === 'security' ? `/platform/operations/security-events?${securityQuery}` : `/platform/operations/cleanup?state=${cleanupFilter}&limit=24&offset=${offset}`;
      const data = await this.read(path, current); if (!current()) return;
      this.patch(view === 'usage' ? {usage: parseUsage(data)} : view === 'security' ? {security: parseSecurity(data, securityFilter)} : {cleanup: parseCleanup(data, cleanupFilter)});
    } catch {if (current()) this.patch({error: '查询失败或响应格式异常，请重试。'});}
    finally {if (current()) this.patch({loading: false});}
  }
}
