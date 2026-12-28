import type {components} from '@/lib/generated-api';
export type MarketPayload=components['schemas']['MarketPayload'];
export type Listing=components['schemas']['MarketListingOut'];
export type PublicListing=components['schemas']['PublicListing'];
export type Consultation=components['schemas']['ConsultationOut'];
export type Application=components['schemas']['ApplicationOut'];
export type CreatorInvitation=components['schemas']['CreatorInvitationOut'];
export type Page<T>={items:T[];total:number};
