import type { components } from './generated-api';
export type ContentPlan = components['schemas']['ContentPlanOut'];
export const executionLabels = {not_started:'未发起需求',brief_draft:'需求整理中',awaiting_project:'待立项',in_production:'制作中',partially_fulfilled:'部分交付已验收',fulfilled:'已交齐，待收尾',archived:'合作已归档',brief_archived:'简报已归档'};
export type PlanItem = components['schemas']['ContentPlanItemOut'];
export type CalendarItem = components['schemas']['ContentPlanCalendarItem'];
export type PlanPage = { items: ContentPlan[]; total: number };
