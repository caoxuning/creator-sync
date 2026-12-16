import {pageRequest} from '../detail-page/request';
import type {components} from '../../lib/generated-api';

export type TaskEvidenceItem=components['schemas']['EvidenceItem'];
export type TaskEvidence=components['schemas']['TaskEvidence'];
export type EvidenceState={data:TaskEvidence|null;loading:boolean;error:string|null};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const version=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const invalid=()=>new Error('资料响应格式无效，请刷新详情页后重试。');
const mismatch=()=>new Error('来源资料版本已变化，请刷新详情页后重新检索。');
export function parseEvidence(value:unknown,sourceVersion:number):TaskEvidence{
  if(!record(value)||!version(value.source_version)||!version(sourceVersion))throw invalid();
  if(value.source_version!==sourceVersion)throw mismatch();
  if(typeof value.project_id!=='string'||typeof value.task_id!=='string'||typeof value.source_fingerprint!=='string'||value.mode!=='lexical_baseline'||!Array.isArray(value.items)||value.items.length>12||!version(value.total)||value.total<value.items.length)throw invalid();
  const items=value.items.map((item:unknown):TaskEvidenceItem=>{
    if(!record(item)||!version(item.source_version))throw invalid();
    if(item.source_version!==sourceVersion)throw mismatch();
    if(typeof item.id!=='string'||!['text','image'].includes(String(item.kind))||typeof item.title!=='string'||typeof item.text!=='string'||typeof item.score!=='number'||!Number.isFinite(item.score))throw invalid();
    if(item.kind==='text'?(item.media_id!==null||item.media_kind!==null):(typeof item.media_id!=='string'||!['shared','upload'].includes(String(item.media_kind))))throw invalid();
    return {id:item.id,kind:item.kind as TaskEvidenceItem['kind'],title:item.title,text:item.text,source_version:item.source_version,media_id:item.media_id as string|null,media_kind:item.media_kind as TaskEvidenceItem['media_kind'],score:item.score};
  });
  return {project_id:value.project_id,task_id:value.task_id,source_version:value.source_version,source_fingerprint:value.source_fingerprint,mode:'lexical_baseline',items,total:value.total};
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
