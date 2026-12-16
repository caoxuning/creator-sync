import {workspaceHome} from './workspace-entry.ts';

export const channelLabels = {
  xiaohongshu: "小红书",
  wechat_video: "视频号",
  taobao: "淘宝",
  douyin: "抖音",
  website: "官网",
  other: "其他",
};
export const contentLabels = {
  image: "图片",
  detail_page: "详情页",
  short_video: "短视频",
  article: "图文文章",
};
export const contentUnits = {
  image: "张",
  detail_page: "套",
  short_video: "条",
  article: "篇",
};

export function planDemandProgress(item: {brief_id: string | null; demand_quantity: number | null; demand_content_type: string | null; accepted_quantity: number}) {
  const quantity = item.demand_quantity;
  const type = item.demand_content_type;
  if (!item.brief_id || quantity === null || !Number.isSafeInteger(quantity) || quantity < 1 || !type || !Object.hasOwn(contentUnits,type)) return null;
  if (!Number.isSafeInteger(item.accepted_quantity) || item.accepted_quantity < 0 || item.accepted_quantity > quantity) return null;
  const unit = contentUnits[type as keyof typeof contentUnits];
  return {quantity,unit,accepted:item.accepted_quantity,label:`已验收 ${item.accepted_quantity} / ${quantity} ${unit}`};
}
export const planStatusLabels = {
  draft: "规划中",
  active: "使用中",
  archived: "已归档",
};

function monthDate(month: string): Date {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("Invalid month");
  const date = new Date(`${month}-01T12:00:00Z`);
  if (!Number.isFinite(date.getTime())) throw new Error("Invalid month");
  return date;
}
export function calendarDays(month: string): string[] {
  const start = monthDate(month);
  const offset = (start.getUTCDay() + 6) % 7;
  start.setUTCDate(1 - offset);
  return Array.from({ length: 42 }, (_, i) => {
    const day = new Date(start);
    day.setUTCDate(start.getUTCDate() + i);
    return day.toISOString().slice(0, 10);
  });
}
export function shiftMonth(month: string, delta: number): string {
  const date = monthDate(month);
  date.setUTCMonth(date.getUTCMonth() + delta);
  return date.toISOString().slice(0, 7);
}
export function todayDate(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function workspaceDestination(
  space: { id: string; kind: string; role?: string },
  current: string,
): string {
  const currentLeaf = current.split("/")[3] ?? "";
  if(['overview','work','audit'].includes(currentLeaf)) {
    if(currentLeaf==='audit' && space.kind==='client' && ['owner','admin'].includes(space.role??'')) return `/app/${encodeURIComponent(space.id)}/audit`;
    return workspaceHome(space);
  }
  const brandPages = [
    "overview",
    "plans",
    "briefs",
    "projects",
    "engagements",
    "assets",
    "partners",
  ];
  const leaf = brandPages.includes(currentLeaf)
    ? space.kind === "client"
      ? currentLeaf
      : "members"
    : ["settings", "catalog"].includes(currentLeaf)
      ? currentLeaf
      : "members";
  return `/app/${encodeURIComponent(space.id)}/${leaf}`;
}
