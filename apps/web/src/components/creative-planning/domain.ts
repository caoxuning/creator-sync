import type {CreativeContent,SharedMedia} from './types';

export const revisionLabels={pending:'待品牌审核',confirmed:'已确认',changes_requested:'要求修改',superseded:'已被新版本取代'};
export const emptyContent=():CreativeContent=>({title:'',concept:'',sections:[],shots:[]});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validateCreativeContent(content:CreativeContent,references:Pick<SharedMedia,'id'>[],submission=false):CreativeContent {
  const text=(value:string,max:number,label:string,required=false)=>{
    if(typeof value!=='string'||(required&&!value.trim())||Array.from(value).length>max)throw new Error(`${label}${required?'不能为空，且':''}不能超过 ${max} 字。`);
  };
  text(content.title,120,'方案标题',true);text(content.concept,4000,'创意概述');
  if(!Array.isArray(content.sections)||content.sections.length>30)throw new Error('脚本段上限为 30 条。');
  if(!Array.isArray(content.shots)||content.shots.length>60)throw new Error('分镜上限为 60 条。');
  if(submission&&!content.sections.length&&!content.shots.length)throw new Error('正式提交至少需要一个脚本段或分镜。');
  const ids=new Set<string>();
  const checkId=(id:string)=>{if(!uuid.test(id)||ids.has(id))throw new Error('脚本段和分镜编号须为不重复的 UUID。');ids.add(id);};
  for(const section of content.sections){checkId(section.id);text(section.title,120,'脚本段标题',true);text(section.copy,4000,'脚本文字');text(section.voiceover,2000,'脚本口播');}
  const sections=new Set(content.sections.map(s=>s.id)),media=new Set(references.map(m=>m.id));
  for(const shot of content.shots){
    checkId(shot.id);text(shot.title,120,'分镜标题',true);text(shot.visual,2000,'画面描述');text(shot.voiceover,2000,'分镜口播');
    if(!Number.isInteger(shot.duration_seconds)||shot.duration_seconds<1||shot.duration_seconds>600)throw new Error('每个分镜时长须为 1 到 600 的整数秒。');
    if(shot.section_id!==null&&!sections.has(shot.section_id))throw new Error('分镜所属脚本段已不存在，请重新选择。');
    if(!Array.isArray(shot.media_ids)||shot.media_ids.length>10||new Set(shot.media_ids).size!==shot.media_ids.length||shot.media_ids.some(id=>!uuid.test(id)||!media.has(id)))throw new Error('每个分镜最多选择 10 张当前合作明确共享的图片，且不能重复。');
  }
  if(new TextEncoder().encode(JSON.stringify(content)).byteLength>128*1024)throw new Error('方案内容总大小不能超过 128 KiB。');
  return structuredClone(content);
}
export function moveItem<T>(items:T[],index:number,direction:-1|1):T[]{
  const next=index+direction;if(index<0||index>=items.length||next<0||next>=items.length)return items;
  const result=[...items];[result[index],result[next]]=[result[next],result[index]];return result;
}
export function removeSection(content:CreativeContent,id:string):CreativeContent {
  return {...content,sections:content.sections.filter(s=>s.id!==id),shots:content.shots.map(s=>s.section_id===id?{...s,section_id:null}:s)};
}
export function referenceHref(base:string,cooperationId:string,mediaId:string):string {
  const workspace=base.match(/^\/workspaces\/([^/]+)\/(?:production|brand)\/projects\/[^/]+$/)?.[1];
  if(!workspace)return '';
  return `/api/v1/workspaces/${workspace}/cooperations/${encodeURIComponent(cooperationId)}/media/${encodeURIComponent(mediaId)}`;
}
export function projectHref(base:string):string {
  const match=base.match(/^\/workspaces\/([^/]+)\/(?:production|brand)\/projects\/([^/]+)$/);
  return match?`/app/${match[1]}/projects/${match[2]}`:'';
}
