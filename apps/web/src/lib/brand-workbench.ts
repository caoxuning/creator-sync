import type { components } from "./generated-api";

export type PageResult<T> = { items: T[]; total: number };
export type BrandAsset = components["schemas"]["BrandAssetOut"];
export type BrandOverview = components["schemas"]["BrandOverviewOut"];
export type BrandActivity = components["schemas"]["BrandActivityOut"];

export const activityLabels: Record<string, string> = {
  "brand.demo.seed": "填充了品牌业务演示数据",
  "catalog.brand.create": "新建了品牌资料",
  "catalog.brand.update": "更新了品牌资料",
  "catalog.product.create": "新建了商品",
  "catalog.product.update": "更新了商品",
  "catalog.media.create": "上传了图片资料",
  "catalog.media.delete": "删除了图片资料",
  "content_plan.create": "新建了内容计划",
  "content_plan.update": "更新了内容计划",
  "content_plan.item.create": "添加了计划内容",
  "content_plan.item.update": "更新了计划内容",
  "brand.partner.create": "登记了合作方",
  "brand.partner.update": "更新了合作方",
  "brand.brief.create": "新建了需求简报",
  "brand.brief.update": "更新了需求简报",
  "brand.brief.from_plan": "从计划创建了需求",
  "brand.proposal.create": "录入了合作报价",
  "brand.proposal.update": "更新了合作报价",
  "brand.project.create": "确认了合作项目",
  "brand.project.archive": "归档了合作项目",
  "brand.project.restore": "恢复了合作项目",
  "brand.project.start": "确认了合作项目",
  "brand.brief.from_plan_item": "从计划创建了需求",
  "brand.asset.favorite": "更新了图片收藏",
  "brand.task.create": "安排了交付任务",
  "brand.task.update": "更新了交付任务",
  "brand.submission.create": "提交了交付版本",
  "brand.submission.review": "完成了版本审阅",
  "brand.change.create": "提出了范围变更",
  "brand.change.review": "处理了范围变更",
  "workspace.create": "创建了工作区",
  "workspace.update": "更新了工作区",
  "member.update": "调整了成员权限",
  "member.role": "调整了成员权限",
  "member.leave": "退出了工作区",
  "member.remove": "移除了成员",
  "invitation.create": "创建了成员邀请",
  "invitation.accept": "接受了成员邀请",
  "invitation.revoke": "撤销了成员邀请",
  "catalog.demo.seed": "填充了演示商品资料",
};

export function activityLabel(action: string): string {
  return activityLabels[action] ?? `未知操作（${action}）`;
}

export function formatAmount(minor: number) {
  return new Intl.NumberFormat("zh-CN", {
    style: "currency",
    currency: "CNY",
  }).format(minor / 100);
}
