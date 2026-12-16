import type {components} from '@/lib/generated-api';

export type Milestone=components['schemas']['MilestoneOut'];
export type ExecutionTask={
  id:string;title:string;assignee_id:string|null;assignee_name:string|null;due_date:string;
  status:'todo'|'in_progress'|'submitted'|'changes_requested'|'accepted'|'cancelled';
  version:number;deliverable_id:string|null;submission_count?:number;
  submissions?:readonly unknown[];handover_required?:boolean;source_ack_required?:boolean;
};
export type ExecutionDelivery={id:string;title:string;unit:string;required_quantity:number;accepted_quantity:number;remaining_quantity:number};
