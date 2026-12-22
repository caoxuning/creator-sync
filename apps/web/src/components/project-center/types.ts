export type ProgressStatus='partial'|'pending'|'verified';
export type ChainStatus=ProgressStatus|'scoped';
export type DocumentMeta={id:string;path:string;title:string;category:string;updatedAt:string;bytes:number};
export type RoadmapItem={code:string;title:string;hours:number|null;dependencies:string[];status:ProgressStatus;delivered:string[];remaining:string[];evidenceDocIds:string[]};
export type ChainItem={id:string;title:string;status:ChainStatus;covered:string[];missing:string[];evidenceDocIds:string[]};
export type RoleGroup={name:string;completed:number;total:number;roles:string[]};
export type ProjectCenterData={updatedAt:string;documents:DocumentMeta[];roadmap:RoadmapItem[];chains:ChainItem[];roles:RoleGroup[];focus:{title:string;reason:string;steps:string[]}};
