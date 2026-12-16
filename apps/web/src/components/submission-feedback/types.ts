import type {components} from '../../lib/generated-api';

export type FeedbackWorkspace=Omit<components['schemas']['FeedbackWorkspace'],'items'|'videos'>&{items:FeedbackOut[];videos?:import('../formal-video/review').ReviewVideo[]};
export type FeedbackOut=Omit<components['schemas']['FeedbackOut'],'target'>&{target:FeedbackTarget};
export type FeedbackEventOut=components['schemas']['FeedbackEventOut'];
export type ReviewImageOut=components['schemas']['ReviewImageOut'];
export type ReviewBlockOut=components['schemas']['ReviewBlockOut'];
export type FeedbackTarget=components['schemas']['FeedbackOut']['target']|{kind:'video';resource_id:string;timestamp_ms:number};
export type FeedbackStatus=FeedbackOut['status'];
