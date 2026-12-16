import type {components} from '../../lib/generated-api';
export type EvidenceScope={base:string;scopeActive:()=>boolean;onChanged:()=>void;onDirtyChange?:(dirty:boolean)=>void;onBusyChange?:(busy:boolean)=>void;onDenied?:()=>void};
export type FinanceReceiptPanelProps=EvidenceScope&{entryId:string;settlementId:string;entryVersion:number;locked:boolean};
export type FinanceChangePanelProps=EvidenceScope&{projectId:string};
export type FinanceReceipt=components['schemas']['FinanceReceiptOut'];
export type FinanceChangeCandidate=components['schemas']['FinanceChangeCandidateOut'];
