import type {DeliveryDefinition} from '@/lib/brand-workflow';
import type {components} from '@/lib/generated-api';

export type BilateralChange=components['schemas']['BilateralChangeOut'];
export type ChangePage=components['schemas']['BilateralChangePage'];
export type ChangeForm={title:string;reason:string;scope:string;delta:string;due:string;deliveries:{title:string;content_type:DeliveryDefinition['content_type'];quantity:string}[]};
