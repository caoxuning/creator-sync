import type { GovernanceContentOut, GovernanceActionOut, GovernanceRestrictionInput, GovernanceContentPage, GovernanceActionPage, GovernanceResult } from './types';

const uuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const integer = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const text = (v: unknown): v is string => typeof v === 'string';
const bool = (v: unknown) => typeof v === 'boolean';
const version = (v: unknown) => v === null || (integer(v) && v > 0);
const date = (v: unknown) => text(v) && /^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:\d{2})$/.test(v) && Number.isFinite(Date.parse(v));
function check(ok: unknown): asserts ok { if (!ok) throw Error('响应不符合公开内容契约，请重试。'); }
function record(v: unknown, keys: string[]): Record<string, unknown> {
  check(v && typeof v === 'object' && !Array.isArray(v));
  const o = v as Record<string, unknown>; check(Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o, k))); return o;
}
export function parseContent(v: unknown): GovernanceContentOut {
  const o = record(v, ['id','workspace_id','kind','title','publisher_name','published_version','publication_status','blocked','restriction_version','public_snapshot','public_available']);
  check(uuid(o.id) && uuid(o.workspace_id) && ['work','service','demand'].includes(String(o.kind)) && text(o.title) && text(o.publisher_name) && version(o.published_version) && ['draft','published'].includes(String(o.publication_status)) && bool(o.blocked) && integer(o.restriction_version) && bool(o.public_available));
  if (o.public_snapshot !== null) {
    const s = record(o.public_snapshot, ['id','workspace_id','kind','publisher_name','version','payload','available_quantity','published_at']);
    check(s.id === o.id && s.workspace_id === o.workspace_id && s.kind === o.kind && text(s.publisher_name) && integer(s.version) && s.version > 0 && (s.available_quantity === null || integer(s.available_quantity)) && date(s.published_at));
    const p = record(s.payload, ['title','description','content_type','quantity','amount_minor','delivery_days','revision_limit','due_date','options','media_ids']);
    check(text(p.title) && text(p.description) && ['image','detail_page','short_video','article'].includes(String(p.content_type)) && integer(p.quantity) && integer(p.amount_minor) && integer(p.delivery_days) && integer(p.revision_limit) && (p.due_date === null || (text(p.due_date) && /^\d{4}-\d{2}-\d{2}$/.test(p.due_date))) && Array.isArray(p.media_ids) && p.media_ids.every(uuid) && Array.isArray(p.options));
    for (const option of p.options) { const x = record(option, ['key','label','amount_minor']); check(text(x.key) && text(x.label) && integer(x.amount_minor)); }
  }
  return o as GovernanceContentOut;
}
export function parseAction(v: unknown): GovernanceActionOut {
  const o = record(v, ['id','actor_id','listing_id','request_id','blocked','reason','published_version','created_at']);
  check(uuid(o.id) && uuid(o.actor_id) && uuid(o.listing_id) && uuid(o.request_id) && bool(o.blocked) && text(o.reason) && o.reason.trim().length > 0 && Array.from(o.reason).length <= 1000 && version(o.published_version) && date(o.created_at)); return o as GovernanceActionOut;
}
function page<T>(v: unknown, parse: (x: unknown) => T): {items: T[]; total: number} {
  const o = record(v, ['items','total']); check(Array.isArray(o.items) && o.items.length <= 24 && integer(o.total) && o.total >= o.items.length); return {items: o.items.map(parse),total:o.total};
}
const parseResult = (v: unknown): GovernanceResult => { const o = record(v, ['content','operation']); return {content:parseContent(o.content),operation:parseAction(o.operation)}; };
class RequestError extends Error { status: number; constructor(status: number) { super(status === 422 ? '请检查办理原因与请求内容。' : '读取失败，请重试。'); this.status = status; } }
type Command = { target: string; title: string; input: GovernanceRestrictionInput; body: string; phase: 'confirm' | 'sending' | 'unknown' };
type State = {
  identity: string | null; phase: 'checking' | 'ready' | 'denied' | 'error'; error: string;
  list: GovernanceContentPage | null; listLoading: boolean; listError: string; q: string; kind: string; blocked: string; offset: number;
  selectedId: string | null; selected: GovernanceContentOut | null; detailLoading: boolean; detailError: string;
  history: GovernanceActionPage | null; historyLoading: boolean; historyError: string; historyOffset: number;
  reason: string; command: Command | null; commandError: string; receipt: GovernanceActionOut | null; busy: boolean; reconciling: boolean;
};
const initial = (identity: string | null = null): State => ({identity,phase:'checking',error:'',list:null,listLoading:false,listError:'',q:'',kind:'',blocked:'',offset:0,selectedId:null,selected:null,detailLoading:false,detailError:'',history:null,historyLoading:false,historyError:'',historyOffset:0,reason:'',command:null,commandError:'',receipt:null,busy:false,reconciling:false});
const aborted = () => new DOMException('Superseded read','AbortError');
export class PublicGovernanceStore {
  state = initial();
  private epoch = 0; private listGeneration = 0; private detailGeneration = 0; private historyGeneration = 0;
  private listeners = new Set<() => void>();
  transport: typeof fetch;
  constructor(transport: typeof fetch = (...args) => fetch(...args)) { this.transport = transport; }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  snapshot = () => this.state;
  private patch(values: Partial<State>) { this.state = {...this.state,...values}; this.listeners.forEach(f => f()); }
  close() { ++this.epoch; this.state = initial(); this.patch({}); }
  private deny() { ++this.epoch; this.state = {...initial(this.state.identity),phase:'denied',error:'访问已失效，管理资料已清空。'}; this.patch({}); }
  private async request<T>(path: string, parse: (v: unknown) => T, current: () => boolean, body?: string): Promise<T> {
    if (!current()) throw aborted();
    const response = await this.transport(`/api/v1${path}`, {method:body === undefined ? 'GET':'POST',credentials:'same-origin',cache:'no-store',headers:body === undefined ? undefined : {'Content-Type':'application/json'},body});
    if (!current()) throw aborted();
    if ([401,403,404].includes(response.status)) { this.deny(); throw aborted(); }
    const data: unknown = await response.json().catch(() => null);
    if (!current()) throw aborted();
    if (!response.ok) throw new RequestError(response.status);
    return parse(data);
  }
  async start(identity: string) {
    const epoch = ++this.epoch; this.state = initial(identity); this.patch({}); const current = () => epoch === this.epoch;
    try { const cap = await this.request('/auth/capabilities', v => { const o = record(v,['platform_admin']); check(bool(o.platform_admin)); return o.platform_admin; }, current); if (!cap) {this.deny();return;} this.patch({phase:'ready'}); await this.list(); }
    catch(e) { if(current())this.patch({phase:'error',error:message(e)}); }
  }
  async list(q = this.state.q, kind = this.state.kind, blocked = this.state.blocked, offset = this.state.offset) {
    if (this.state.phase !== 'ready' || this.locked() || this.dirty()) return;
    const epoch = this.epoch, generation = ++this.listGeneration; const current = () => epoch === this.epoch && generation === this.listGeneration;
    q = Array.from(q).slice(0,120).join(''); this.patch({q,kind,blocked,offset,list:null,listLoading:true,listError:''});
    const params = new URLSearchParams({q,limit:'24',offset:String(offset)}); if(kind)params.set('kind',kind); if(blocked)params.set('blocked',blocked);
    try { const value = await this.request(`/platform/content?${params}`, v => page(v,parseContent),current); if(current())this.patch({list:value}); }
    catch(e) { if(current())this.patch({listError:message(e)}); } finally {if(current())this.patch({listLoading:false});}
  }
  locked() { return this.state.busy || this.state.reconciling || !!this.state.command; }
  dirty() { return this.state.reason.length > 0; }
  setReason(reason: string) { if(!this.locked())this.patch({reason}); }
  discard() { if(!this.locked())this.patch({reason:''}); }
  closeDetail() {
    if(this.locked() || this.dirty())return false;
    ++this.detailGeneration; ++this.historyGeneration; this.patch({selectedId:null,selected:null,detailLoading:false,detailError:'',history:null,historyLoading:false,historyError:'',historyOffset:0,reason:'',receipt:null,commandError:''}); return true;
  }
  async select(id: string) {
    if(this.state.phase !== 'ready' || this.locked() || this.dirty())return;
    const epoch = this.epoch, generation = ++this.detailGeneration; ++this.historyGeneration;
    const current = () => epoch === this.epoch && generation === this.detailGeneration;
    this.patch({selectedId:id,selected:null,detailLoading:true,detailError:'',history:null,historyLoading:false,historyError:'',historyOffset:0,receipt:null,commandError:''});
    try { const value = await this.request(`/platform/content/${id}`,parseContent,current); check(value.id === id); if(current()){this.patch({selected:value}); await this.history(0);} }
    catch(e){if(current())this.patch({detailError:message(e)});}finally{if(current())this.patch({detailLoading:false});}
  }
  async history(offset = this.state.historyOffset) {
    const target = this.state.selectedId; if(this.state.phase !== 'ready' || !target)return;
    const epoch = this.epoch, generation = ++this.historyGeneration; const current = () => epoch === this.epoch && generation === this.historyGeneration && target === this.state.selectedId;
    this.patch({historyOffset:offset,history:null,historyLoading:true,historyError:''});
    try {const value = await this.request(`/platform/content/${target}/actions?limit=24&offset=${offset}`,v=>page(v,parseAction),current);check(value.items.every(a=>a.listing_id===target));if(current())this.patch({history:value});}
    catch(e){if(current())this.patch({historyError:message(e)});}finally{if(current())this.patch({historyLoading:false});}
  }
  prepare() {
    const value = this.state.selected, reason = this.state.reason.trim();
    if(this.state.phase !== 'ready' || this.locked() || !value || !reason || Array.from(reason).length > 1000)return false;
    const input: GovernanceRestrictionInput = {request_id:crypto.randomUUID(),version:value.restriction_version,published_version:value.published_version,blocked:!value.blocked,reason};
    this.patch({command:{target:value.id,title:value.title,input,body:JSON.stringify(input),phase:'confirm'},commandError:''});return true;
  }
  cancel(){if(this.state.command?.phase==='confirm'&&!this.state.busy)this.patch({command:null,commandError:''});}
  async mediaFailure(content: GovernanceContentOut, mediaId: string) {
    if (this.state.phase !== 'ready' || this.state.selected?.id !== content.id || content.published_version === null || !content.public_snapshot?.payload.media_ids.includes(mediaId)) return;
    const epoch = this.epoch, generation = this.detailGeneration;
    try {
      const response = await this.transport(`/api/v1/platform/content/${content.id}/media/${mediaId}`, {credentials:'same-origin',cache:'no-store'});
      if (epoch !== this.epoch || generation !== this.detailGeneration || this.state.selected?.id !== content.id) return;
      if ([401,403,404].includes(response.status)) this.deny();
    } catch { /* The failed image already has visible inline feedback. */ }
  }
  async reconcile() {
    const target=this.state.selectedId;if(!target||this.state.phase!=='ready'||this.state.busy)return;
    const epoch=this.epoch,generation=++this.detailGeneration;const current=()=>epoch===this.epoch&&generation===this.detailGeneration&&target===this.state.selectedId;
    this.patch({reconciling:true,selected:null,detailError:''});
    try{const value=await this.request(`/platform/content/${target}`,parseContent,current);check(value.id===target);if(current()){this.patch({selected:value,reconciling:false,reason:'',commandError:'状态已变化，请核对最新公开快照后重新填写原因并确认。'});await this.history(0);}}
    catch(e){if(current())this.patch({detailError:message(e)});}
  }
  async logout(): Promise<boolean> {
    if(this.locked() || this.dirty())return false;
    const epoch=this.epoch;const current=()=>epoch===this.epoch;
    this.patch({busy:true,error:''});
    try{await this.request('/auth/logout',()=>true,current,'{}');if(!current())return false;this.close();return true;}
    catch{if(current())this.patch({busy:false,error:'退出失败，请重试。'});return false;}
  }
  async submit(){
    const command=this.state.command;if(!command||this.state.busy||this.state.phase!=='ready')return;
    const epoch=this.epoch;const current=()=>epoch===this.epoch;
    this.patch({busy:true,command:{...command,phase:'sending'},commandError:''});
    try{const result=await this.request(`/platform/content/${command.target}/restriction`,parseResult,current,command.body);
      check(result.content.id===command.target&&result.operation.listing_id===command.target&&result.operation.actor_id===this.state.identity&&result.operation.request_id===command.input.request_id&&result.operation.blocked===command.input.blocked&&result.operation.reason===command.input.reason&&result.operation.published_version===command.input.published_version);
      if(current()){this.patch({busy:false,command:null,reason:'',selected:result.content,receipt:result.operation});await this.history(0);await this.list();}
    }catch(e){if(!current())return;
      if(e instanceof RequestError&&e.status===409){this.patch({busy:false,command:null,receipt:null,reconciling:true,reason:''});await this.reconcile();}
      else if(e instanceof RequestError&&e.status===422)this.patch({busy:false,command:{...command,phase:'confirm'},commandError:e.message});
      else this.patch({busy:false,command:{...command,phase:'unknown'},commandError:'办理结果未知。仅可使用原请求重试，不要重复办理。'});
    }
  }
}
function message(e: unknown){return e instanceof Error?e.message:'读取失败，请重试。';}
