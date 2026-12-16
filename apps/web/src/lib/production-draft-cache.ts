import type {DirtyDraft} from '@/components/creator-production/task-workspace';

type ReadStorage=Pick<Storage,'getItem'>;
type WriteStorage=Pick<Storage,'setItem'|'removeItem'>;
export const productionDraftKey=(user:string,workspace:string,project:string)=>`bcp:production-drafts:${encodeURIComponent(user)}:${encodeURIComponent(workspace)}:${encodeURIComponent(project)}`;
export function readProductionDrafts(storage:ReadStorage,key:string):Record<string,DirtyDraft> {
  try {
    const raw=storage.getItem(key);
    if(!raw||raw.length>131072)return {};
    const data=JSON.parse(raw);
    if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).length>100)return {};
    for(const [id,value] of Object.entries(data)) {
      const draft=value as DirtyDraft;
      if(!/^[\w-]{1,80}$/.test(id)||!draft||!Number.isSafeInteger(draft.version)||draft.version<1||
        typeof draft.form?.note!=='string'||draft.form.note.length>4000||typeof draft.form.quantity!=='string'||draft.form.quantity.length>32||
        !Array.isArray(draft.form.media)||draft.form.media.length>10)return {};
      for(const image of draft.form.media) {
        if(!image||typeof image.id!=='string'||!/^[\w-]{1,80}$/.test(image.id)||typeof image.filename!=='string'||image.filename.length>255||
          !['image/jpeg','image/png','image/webp'].includes(image.mime_type)||!Number.isFinite(image.width)||image.width<1||!Number.isFinite(image.height)||image.height<1)return {};
      }
    }
    return data;
  }catch{return {};}
}
export function writeProductionDrafts(storage:WriteStorage,key:string,drafts:Record<string,DirtyDraft>) {
  try {
    if(Object.keys(drafts).length===0){storage.removeItem(key);return true;}
    const value=JSON.stringify(drafts);
    if(value.length>131072)return false;
    storage.setItem(key,value);return true;
  }catch{return false;}
}
