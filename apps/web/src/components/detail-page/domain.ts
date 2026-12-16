import type {ImageBlock,PageBlock,PageContent} from './types';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function object(value:unknown,keys:string[]):asserts value is Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||Object.keys(value).some(key=>!keys.includes(key)))throw Error('内容含缺失或不支持的字段。');
}
function text(value:unknown,max:number,required=false){if(typeof value!=='string'||value.includes('\0')||Array.from(value).length>max||required&&!value.trim())throw Error(`请检查文字，${required?'不能为空，':''}最多 ${max} 字，不能包含空字符。`);}
export const emptyContent=():PageContent=>({title:'未命名详情页',blocks:[]});
export function validatePageContent(value:unknown,snapshot=false):PageContent{
  object(value,['title','blocks']);text(value.title,120,true);
  if(!Array.isArray(value.blocks)||value.blocks.length>80)throw Error('最多 80 个区块。');
  if(snapshot&&!value.blocks.length)throw Error('保存版本至少需要一个区块。');
  const ids=new Set<string>();let images=0;
  for(const block of value.blocks){
    if(!block||typeof block!=='object')throw Error('请检查区块。');
    const keys:Record<string,string[]>={heading:['id','type','text','level'],text:['id','type','text'],image:['id','type','kind','media_id','alt','caption'],parameters:['id','type','rows']};
    if(typeof block.type!=='string'||!Object.hasOwn(keys,block.type))throw Error('不支持的区块类型。');object(block,keys[block.type]);
    if(typeof block.id!=='string'||!uuid.test(block.id)||ids.has(block.id))throw Error('区块编号必须为不重复的 UUID。');ids.add(block.id);
    if(block.type==='heading'){text(block.text,120,true);if(block.level!==2&&block.level!==3)throw Error('标题层级只能是 2 或 3。');}
    if(block.type==='text')text(block.text,4000);
    if(block.type==='image'){
      if(++images>20)throw Error('最多 20 个图片区块。');
      if(block.kind!=='shared'&&block.kind!=='upload'||typeof block.media_id!=='string'||!uuid.test(block.media_id))throw Error('请选择本合作共享图或本项目制作图。');text(block.alt,200);text(block.caption,500);
    }
    if(block.type==='parameters'){
      if(!Array.isArray(block.rows)||block.rows.length>30)throw Error('每个参数区块最多 30 行。');
      for(const row of block.rows){object(row,['key','value','unit']);text(row.key,80,true);text(row.value,300);text(row.unit,30);}
    }
  }
  if(new TextEncoder().encode(JSON.stringify(value)).byteLength>128*1024)throw Error('内容不能超过 128 KiB。');
  return structuredClone(value) as PageContent;
}
export function moveBlock<T>(blocks:T[],index:number,direction:-1|1):T[]{const next=[...blocks],target=index+direction;if(index<0||index>=next.length||target<0||target>=next.length)return next;[next[index],next[target]]=[next[target],next[index]];return next;}
type Counters={version:number;task_version:number;project_version:number};
export function isMonotonic(old:Counters|null,next:Counters){return !old||next.version>=old.version&&next.task_version>=old.task_version&&next.project_version>=old.project_version;}
export function imageHref(base:string,cooperation:string,image:Pick<ImageBlock,'kind'|'media_id'>){
  if(image.kind==='upload')return `/api/v1${base}/uploads/${encodeURIComponent(image.media_id)}`;
  const workspace=base.split('/')[2];return `/api/v1/workspaces/${encodeURIComponent(workspace)}/cooperations/${encodeURIComponent(cooperation)}/media/${encodeURIComponent(image.media_id)}`;
}
export function newBlock(type:PageBlock['type']):PageBlock{
  const id=crypto.randomUUID();
  if(type==='heading')return {id,type,text:'新标题',level:2};
  if(type==='text')return {id,type,text:''};
  if(type==='image')return {id,type,kind:'shared',media_id:'',alt:'',caption:''};
  return {id,type,rows:[{key:'参数名称',value:'',unit:''}]};
}
