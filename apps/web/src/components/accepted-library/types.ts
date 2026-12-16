import type {components} from '@/lib/generated-api';

export type LibraryPage<T>={items:T[];total:number};
export type LibrarySourceOut=components['schemas']['LibrarySourceOut'];
export type LibraryAssetOut=components['schemas']['LibraryAssetOut'];
export type LibraryRevisionOut=components['schemas']['LibraryRevisionOut'];
export type LibraryTargetOut=components['schemas']['LibraryTargetOut'];
export type LibraryReuseOut=components['schemas']['LibraryReuseOut'];
