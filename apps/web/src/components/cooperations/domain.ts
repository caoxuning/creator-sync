import type {CooperationOut, CooperationStatus, QuoteOut, QuoteForm} from './types.ts';
import {moneyMinor} from '../../lib/brand-workflow.ts';
import {contentUnits} from '../../lib/planning-domain.ts';

export const statusLabels: Record<CooperationStatus,string> = {pending:'待接受',accepted:'已接受',declined:'已拒绝',revoked:'已撤销',expired:'已过期',confirmed:'已确认'};
export const quoteStatusLabels = {draft:'草稿',submitted:'已提交',changes_requested:'待修改'};
export const eventLabels: Record<string,string> = {
  invited:'发出邀请',created:'发出邀请',accepted:'接受邀请',declined:'拒绝邀请',revoked:'撤销邀请',expired:'邀请过期',
  quote_saved:'保存方案草稿',quote_submitted:'提交报价',changes_requested:'要求修改报价',quote_changes_requested:'要求修改报价',confirmed:'确认报价并立项',quote_confirmed:'确认报价并立项',
  'quote.saved':'保存方案草稿','quote.submitted':'提交报价','quote.changes_requested':'要求修改报价',
  'change.proposed':'提出合作变更','change.brand_confirmed':'品牌方确认变更','change.creator_confirmed':'创作者方确认变更','change.applied':'双方变更生效','change.rejected':'拒绝合作变更','change.withdrawn':'撤回合作变更',
};
export function cooperationStatus(value: Pick<CooperationOut,'status' | 'expires_at'>, now = Date.now()): CooperationStatus {
  return value.status === 'pending' && Date.parse(value.expires_at) <= now ? 'expired' : value.status;
}
export function latestQuote<T extends Pick<QuoteOut,'sequence'>>(quotes: readonly T[]): T | undefined {
  return quotes.reduce<T | undefined>((latest,quote) => !latest || quote.sequence > latest.sequence ? quote : latest, undefined);
}
export function quoteExpired(quote: Pick<QuoteOut,'valid_until'> | undefined, now = Date.now()) {
  return Boolean(quote?.valid_until && Date.parse(quote.valid_until) <= now);
}
export function cooperationPermissions(kind: string, role: string, value: Pick<CooperationOut,'status' | 'expires_at' | 'project_id' | 'quotes'>) {
  const manager = role === 'owner' || role === 'admin';
  const creator = kind === 'creator';
  const status = cooperationStatus(value);
  const active = status === 'accepted' && !value.project_id;
  const quote = latestQuote(value.quotes);
  return {
    respond:creator && manager && status === 'pending' && !value.project_id,
    saveDraft:creator && ['owner','admin','member'].includes(role) && active && (!quote || quote.status !== 'submitted' || quoteExpired(quote)),
    submit:creator && manager && active && quote?.status === 'draft',
    revoke:kind === 'client' && manager && ['pending','accepted'].includes(status) && !value.project_id,
    requestChanges:kind === 'client' && manager && active && quote?.status === 'submitted',
    confirm:kind === 'client' && manager && active && quote?.status === 'submitted' && !quoteExpired(quote),
  };
}
export function commitmentQuantity(value: string, maximum = 999): number {
  const quantity = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > Math.min(999,maximum)) throw new Error(`承接数量须为 1 至 ${Math.min(999,maximum)} 的整数。`);
  return quantity;
}
export function quoteUnit(contentType: string): string {
  return Object.entries(contentUnits).find(([type])=>type===contentType)?.[1] ?? '份';
}
export function briefCapabilities(brief: {status: string; allocated_quantity: number; unallocated_quantity: number}, writable: boolean) {
  return {
    editContent:writable && brief.allocated_quantity === 0 && ['draft','ready'].includes(brief.status),
    procure:writable && brief.status === 'ready' && brief.unallocated_quantity > 0,
  };
}
export function boundBriefInput<T extends {brand_id: string}>(body: T, prefill: {brand: string; engagement: string}) {
  if (!prefill.engagement) return body;
  if (!/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(prefill.engagement)) throw new Error('总体项目编号无效，请从总体项目重新新增需求。');
  if (!prefill.brand || body.brand_id !== prefill.brand) throw new Error('总体项目与需求品牌不一致，请从总体项目重新新增需求。');
  return {...body,engagement_id:prefill.engagement};
}
export function quoteInput(form: QuoteForm, version: number, maximum = 999) {
  const lines=form.line_items??[];
  if(lines.length>50||new Set(lines.map(l=>l.id)).size!==lines.length||lines.some(l=>!l.title.trim()||l.title.length>120||!Number.isSafeInteger(l.quantity)||l.quantity<1||l.quantity>999999||!Number.isSafeInteger(l.unit_amount_minor)||l.unit_amount_minor<0||l.unit_amount_minor>100000000||(!l.optional&&!l.selected)))throw new Error('请核对明细名称、计价数量、整数单价与必选项。');
  if(lines.length&&lines.filter(l=>l.selected).reduce((sum,l)=>sum+l.quantity*l.unit_amount_minor,0)!==moneyMinor(form.amount.trim()))throw new Error('选中明细合计必须等于报价总价。');
  if (form.valid_until && (!Number.isFinite(Date.parse(form.valid_until)) || Date.parse(form.valid_until) <= Date.now())) throw new Error('报价有效至须为未来时间。');
  const scope = form.scope.trim();
  if (!scope) throw new Error('请填写方案说明。');
  if (scope.length > 4000 || form.notes.trim().length > 4000) throw new Error('方案说明和报价备注不能超过 4000 字。');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.due_date) || !Number.isFinite(Date.parse(form.due_date)) || new Date(form.due_date).toISOString().slice(0,10) !== form.due_date) throw new Error('请填写有效交付日期。');
  if (!/^\d+$/.test(form.revision_limit) || !Number.isSafeInteger(Number(form.revision_limit)) || Number(form.revision_limit) > 99) throw new Error('包含修改次数须为 0 至 99 的整数。');
  return {version,...(form.line_items===undefined?{}:{line_items:form.line_items}),...(form.valid_until ? {valid_until:new Date(form.valid_until).toISOString()} : {}),...(form.quantity === undefined ? {} : {quantity:commitmentQuantity(form.quantity,maximum)}),amount_minor:moneyMinor(form.amount.trim()),due_date:form.due_date,scope,revision_limit:Number(form.revision_limit),notes:form.notes.trim()};
}
export function createRequestScope() {
  const controller = new AbortController();
  return {signal:controller.signal,active:()=>!controller.signal.aborted,dispose:()=>controller.abort()};
}
