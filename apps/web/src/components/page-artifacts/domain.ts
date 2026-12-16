import type {ArtifactWorkspace,PageArtifactSubmitInput} from './types';

type Counters=Pick<ArtifactWorkspace,'version'|'task_version'|'project_version'|'source_version'>;
export function canSubmitArtifact(data:Pick<ArtifactWorkspace,'locked'|'can_submit'|'source_version'>|null,version:{source_version:number}|undefined,role:string,dirty:boolean,busy:boolean){
  return !!data&&data.can_submit===true&&!data.locked&&!!version&&version.source_version===data.source_version&&(role==='owner'||role==='admin')&&!dirty&&!busy;
}
export function artifactSubmitBody(data:Counters,requestId:string,note=''):PageArtifactSubmitInput{
  return {version:data.version,task_version:data.task_version,project_version:data.project_version,source_version:data.source_version,request_id:requestId,note};
}
