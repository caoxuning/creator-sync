import type { components } from "./generated-api";

export type Page<T> = { items: T[]; total: number };
export type Partner = components["schemas"]["PartnerOut"];
export type Brief = components["schemas"]["BriefOut"];
export type Proposal = components["schemas"]["ProposalOut"];
export type DeliveryDefinition = components["schemas"]["DeliveryInput"];
export type Delivery = components["schemas"]["DeliveryOut"];
export type Project = components["schemas"]["ProjectOut"];
export type Task = components["schemas"]["app__brand_schemas__TaskOut"];
export type TaskStatus = Task["status"];
export type Submission = components["schemas"]["app__brand_schemas__SubmissionOut"];
export type ScopeChange = components["schemas"]["ChangeOut"];
export type SourceVersion = components["schemas"]["SourceVersionOut"];
export type Asset = components["schemas"]["BrandAssetOut"];
export function taskAssigneeLabel(task: Pick<Task, 'assignee_name'>, externalProduction = false): string {
  return externalProduction ? '外部创作者负责' : task.assignee_name || '未分配';
}
export function clampPageOffset(offset: number, total: number): number {
  return Math.min(Math.max(0, offset), Math.max(0, Math.ceil(total / 24) - 1) * 24);
}
export const briefLabels = {
  draft: "草稿",
  ready: "待立项",
  converted: "已立项",
  archived: "已归档",
};
export const taskLabels: Record<TaskStatus, string> = {
  todo: "待开始",
  in_progress: "进行中",
  submitted: "待审核",
  changes_requested: "待修改",
  accepted: "已验收",
  cancelled: "已取消",
};
export const reviewLabels = {
  pending: "待审核",
  accepted: "验收通过",
  changes_requested: "退回修改",
};
export const changeLabels = {
  pending: "待审批",
  approved: "已批准",
  rejected: "已驳回",
};
export function moneyMinor(value: string, signed = false): number {
  if (!(signed ? /^-?\d+(\.\d{1,2})?$/ : /^\d+(\.\d{1,2})?$/).test(value))
    throw new Error("金额须为最多两位小数的有效数值。");
  const negative = value.startsWith("-");
  const [whole, decimal = ""] = value.replace(/^-/, "").split(".");
  const amount = Number(whole) * 100 + Number(decimal.padEnd(2, "0"));
  if (!Number.isSafeInteger(amount) || amount > 100000000)
    throw new Error("金额不能超过 1,000,000 元。");
  return negative ? -amount : amount;
}
export function money(value: number): string {
  return new Intl.NumberFormat("zh-CN", {
    style: "currency",
    currency: "CNY",
  }).format(value / 100);
}
export function moneyInput(value: number): string {
  return (value / 100).toFixed(2);
}
export function taskEditable(status: string): boolean {
  return ["todo", "in_progress", "changes_requested"].includes(status);
}
export function canArchiveProject(
  tasks: Pick<Task, "status">[],
  changes: Pick<ScopeChange, "status">[],
  project?: Pick<Project, "delivery_baseline_established" | "archive_blockers">,
): boolean {
  return (
    !!project?.delivery_baseline_established &&
    project.archive_blockers.length === 0 &&
    tasks.some((t) => t.status === "accepted") &&
    tasks.every((t) => ["accepted", "cancelled"].includes(t.status)) &&
    !changes.some((c) => c.status === "pending")
  );
}

export const archiveBlockerLabels: Record<string,string> = {
  pending_disputes: "仍有未解决履约争议",
  delivery_baseline_required: "尚未建立交付清单", deliveries_incomplete: "交付数量尚未齐备",
  tasks_incomplete: "仍有未完成任务", pending_changes: "仍有待审批变更",
  handover_required: "仍有待交接负责人", source_ack_required: "仍有任务未核对当前资料",
    creator_completion_required: "等待创作者确认本方收尾", creator_tasks_incomplete: "创作者内部任务尚未结束",
};
export const handoverReasonLabels:Record<string,string> = {
  member_removed:'成员已移除',member_left:'成员已退出',member_read_only:'成员已转为只读',
  created:'创建时分配',reassigned:'重新分配',previous_recorded_assignment:'此前记录的负责人',
};
export function eligibleAssignees<T extends {role:string}>(members:T[]):T[] {
  return members.filter(member => ['owner','admin','member'].includes(member.role));
}
export function deliveryLinkUpdate(current:string|null, selected:string):{deliverable_id?:string} {
  const next=selected||null;
  if(next===current) return {};
  if(!next) throw new Error('任务须关联有效交付项，不能清空已有交付关联。');
  return {deliverable_id:next};
}
export function declaredQuantityLabel(quantity:number, unit:string|undefined):string {
  return quantity===0?'历史数量未核对':`${quantity} ${unit??'（历史单位未记录）'}`;
}
export function submissionQuantity(type: DeliveryDefinition['content_type'], proofs:number, declared:string, remaining:number):number {
  if (!Number.isInteger(proofs) || proofs < 1 || proofs > 10) throw new Error("请选择 1 至 10 张交付凭证图片。");
  const quantity = type === 'image' ? proofs : Number(declared);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) throw new Error("申报数量须为 1 至 999 的整数。");
  if (quantity > remaining) throw new Error("申报数量超过此交付项尚需数量，请核对已验收记录。");
  return quantity;
}
export function validateDeliveryDefinitions(rows:DeliveryDefinition[], required = false):DeliveryDefinition[] {
  if ((required && !rows.length) || rows.length > 50) throw new Error("交付清单须为 1 至 50 项。");
  return rows.map(row => {
    if (!row.title.trim() || !['image','detail_page','short_video','article'].includes(row.content_type) || !Number.isInteger(row.required_quantity) || row.required_quantity < 1 || row.required_quantity > 999)
      throw new Error("请填写交付项名称、类型及 1 至 999 的整数数量。");
    return {...row,title:row.title.trim()};
  });
}
