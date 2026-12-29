import {pageRequest} from '../detail-page/request';
import type {components} from '../../lib/generated-api';

export type TaskEvidenceItem=components['schemas']['EvidenceItem'];
export type TaskEvidence=components['schemas']['TaskEvidence'];
export type EvidenceState={data:TaskEvidence|null;loading:boolean;error:string|null};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const version=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const modes=['lexical_baseline','hybrid'] as const;
const reasons=['embedding_unavailable','index_unavailable','source_updated'] as const;
const selectionReasons=['baseline','requirement_coverage','relevance'] as const;
const scoreValue=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const invalid=()=>new Error('资料响应格式无效，请刷新详情页后重试。');
const mismatch=()=>new Error('来源已更新或版本发生变化，请刷新详情页后重新检索。');
export function parseEvidence(value:unknown,sourceVersion:number):TaskEvidence{
  if(!record(value)||!version(value.source_version)||!version(sourceVersion))throw invalid();
  if(value.source_version!==sourceVersion)throw mismatch();
  const mode=value.mode,requested=value.requested_mode,fallback=value.fallback_reason;
  if(typeof value.project_id!=='string'||typeof value.task_id!=='string'||typeof value.source_fingerprint!=='string'
    ||typeof mode!=='string'||typeof requested!=='string'||!(fallback===null||typeof fallback==='string')
    ||!modes.includes(mode as typeof modes[number])||!modes.includes(requested as typeof modes[number])
    ||!(fallback===null||reasons.includes(fallback as typeof reasons[number]))
    ||(fallback!==null&&(mode!=='lexical_baseline'||requested!=='hybrid'))
    ||(requested==='lexical_baseline'&&(mode!=='lexical_baseline'||fallback!==null))
    ||!Array.isArray(value.items)||value.items.length>12||!version(value.total)||value.total<value.items.length||value.total>128
    ||!version(value.duplicates_merged)||value.duplicates_merged>128||value.total+value.duplicates_merged>128
    ||!version(value.token_budget)||value.token_budget<500||value.token_budget>100000
    ||!version(value.used_tokens)||value.used_tokens>value.token_budget)throw invalid();
  const items=value.items.map((item:unknown):TaskEvidenceItem=>{
    if(!record(item)||!version(item.source_version))throw invalid();
    if(item.source_version!==sourceVersion)throw mismatch();
    const lexical=item.lexical_score,vector=item.vector_score;
    const merged=item.merged_ids,duplicates=item.duplicate_count;
    if(typeof item.id!=='string'||typeof item.kind!=='string'||!['text','image'].includes(item.kind)||typeof item.title!=='string'||typeof item.text!=='string'||!scoreValue(item.score))throw invalid();
    if(!scoreValue(lexical)||lexical<0||lexical>1||!(vector===null||(scoreValue(vector)&&vector>=-1.000001&&vector<=1.000001)))throw invalid();
    if((mode==='hybrid'&&vector===null)||(mode==='lexical_baseline'&&vector!==null))throw invalid();
    if(!version(item.estimated_tokens)||typeof item.selection_reason!=='string'||!selectionReasons.includes(item.selection_reason as typeof selectionReasons[number]))throw invalid();
    if(!Array.isArray(merged)||merged.length>128||merged.some(id=>typeof id!=='string')||!version(duplicates)||duplicates!==merged.length)throw invalid();
    if(item.kind==='text'?(item.media_id!==null||item.media_kind!==null):(typeof item.media_id!=='string'||typeof item.media_kind!=='string'||!['shared','upload'].includes(item.media_kind)))throw invalid();
    return {id:item.id,kind:item.kind as TaskEvidenceItem['kind'],title:item.title,text:item.text,source_version:item.source_version,media_id:item.media_id as string|null,media_kind:item.media_kind as TaskEvidenceItem['media_kind'],score:item.score,lexical_score:lexical,vector_score:vector as number|null,estimated_tokens:item.estimated_tokens,selection_reason:item.selection_reason as TaskEvidenceItem['selection_reason'],merged_ids:[...(merged as string[])],duplicate_count:duplicates};
  });
  if(items.reduce((sum,item)=>sum+item.estimated_tokens,0)!==value.used_tokens)throw invalid();
  return {project_id:value.project_id,task_id:value.task_id,source_version:value.source_version,source_fingerprint:value.source_fingerprint,mode:mode as TaskEvidence['mode'],requested_mode:requested as TaskEvidence['requested_mode'],fallback_reason:fallback as TaskEvidence['fallback_reason'],items,total:value.total,duplicates_merged:value.duplicates_merged,token_budget:value.token_budget,used_tokens:value.used_tokens};
}
export function evidencePath(endpoint:string,query:string){return `${endpoint}/evidence?${new URLSearchParams({q:Array.from(query).slice(0,200).join(''),limit:'12'})}`;}
export function createEvidenceReader(endpoint:string,sourceVersion:number,publish:(state:EvidenceState)=>void){
  let generation=0,controller:AbortController|null=null,disposed=false;
  const cancel=()=>{generation++;controller?.abort();controller=null;};
  return {
    async search(query:string){
      if(disposed)return;
      cancel();const ticket=generation,request=new AbortController();controller=request;
      const active=()=>!disposed&&ticket===generation&&!request.signal.aborted;
      publish({data:null,loading:true,error:null});
      try{
        const value=await pageRequest<unknown>(evidencePath(endpoint,query),{signal:request.signal,active});
        if(!active())return;
        const data=parseEvidence(value,sourceVersion);publish({data,loading:false,error:null});
      }catch(reason){if(active())publish({data:null,loading:false,error:reason instanceof Error?reason.message:'检索未完成，请重试。'});}
    },
    clear(){cancel();if(!disposed)publish({data:null,loading:false,error:null});},
    dispose(){cancel();disposed=true;},
  };
}
