export type DisputeEntry = {id:string; sequence:number; kind:'opened'|'note'|'resolved'|'reopened'; body:string; actor_name:string; actor_workspace_id:string; created_at:string};
export type Dispute = {id:string; cooperation_id:string; version:number; reason:string; status:'open'|'resolved'; created_at:string; entries:DisputeEntry[]; entry_total:number};
export type DisputePage = {cooperation_version:number; can_write:boolean; items:Dispute[]; total:number};
export type EntryPage = {items:DisputeEntry[]; total:number};
