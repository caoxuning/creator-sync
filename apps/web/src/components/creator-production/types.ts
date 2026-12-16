import type {components} from '@/lib/generated-api';

export type ProductionImage = components['schemas']['UploadOut'];
export type ProductionSubmission = components['schemas']['app__production_schemas__SubmissionOut'];
export type ProductionTask = components['schemas']['app__production_schemas__TaskOut'];
export type ProductionSummary = components['schemas']['ProjectSummary'];
export type ProductionDelivery = components['schemas']['DeliveryOut'];
export type ProductionProject = components['schemas']['ProjectDetail'] & {read_only?:boolean;termination_status?:'pending'|'terminated'|'withdrawn'|null};
export type ProductionPage = components['schemas']['ProjectPage'];
export type DraftForm = {note:string;quantity:string;media:ProductionImage[]};
