import type {ChangeForm} from '../components/bilateral-changes/types';

export type ChangeDraft={proposal:{version:number;form:ChangeForm}|null;rejectNotes:Record<string,string>};
type Storage=Pick<globalThis.Storage,'getItem'|'setItem'|'removeItem'>;
const limit=131072;
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const text=(value:unknown,max:number):value is string=>typeof value==='string'&&value.length<=max;

export function changeDraftKey(user:string,workspace:string,cooperation:string) {
  return `bcp:change-draft:${encodeURIComponent(user)}:${encodeURIComponent(workspace)}:${encodeURIComponent(cooperation)}`;
}
export function readChangeDraft(storage:Storage,key:string):ChangeDraft|null {
  try {
    const raw=storage.getItem(key);
    if(!raw||raw.length>limit)return null;
    const value:unknown=JSON.parse(raw);
    if(!object(value)||!object(value.rejectNotes)||Object.keys(value.rejectNotes).length>100)return null;
    if(!Object.entries(value.rejectNotes).every(([id,note])=>id.length<=80&&text(note,4000)))return null;
    if(value.proposal!==null) {
      const p=value.proposal;
      if(!object(p)||!Number.isSafeInteger(p.version)||Number(p.version)<1||!object(p.form))return null;
      const f=p.form;
      if(!text(f.title,120)||!text(f.reason,4000)||!text(f.scope,4000)||!text(f.delta,12)||!text(f.due,limit)||!Array.isArray(f.deliveries)||f.deliveries.length>50)return null;
      if(!f.deliveries.every(row=>object(row)&&text(row.title,120)&&['image','detail_page','short_video','article'].includes(String(row.content_type))&&text(row.quantity,limit)))return null;
    }
    return value as ChangeDraft;
  }catch{return null;}
}
export function writeChangeDraft(storage:Storage,key:string,value:ChangeDraft|null) {
  try {
    if(!value||!value.proposal&&!Object.values(value.rejectNotes).some(Boolean)){storage.removeItem(key);return true;}
    const raw=JSON.stringify(value);
    if(raw.length>limit)return false;
    storage.setItem(key,raw);return true;
  }catch{return false;}
}
