import type {components} from '@/lib/generated-api';
export type ReportingCategory = 'cooperation' | 'delivery' | 'finance' | 'workload';
export type ReportingRange = {start_date:string;end_date:string};
export type ReportingStatusCount = components['schemas']['ReportingStatusCount'];
export type ReportingOverview = components['schemas']['ReportingOverview'];
export type ReportingRecordOut = components['schemas']['ReportingRecordOut'];
export type ReportingRecordPage = components['schemas']['ReportingRecordPage'];
