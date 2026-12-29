import {validatePageContent} from './domain.ts';
import type {PageBlock,PageContent} from './types';

export type BlockGenerationContext={scope:string;canEdit:boolean;version:number;task_version:number;project_version:number;source_version:number;content:PageContent};
export type BlockGenerationRequest={request_id:string;scope:string;version:number;task_version:number;project_version:number;source_version:number;instruction:string;block:PageBlock};
export type BlockGenerationProvider=(request:BlockGenerationRequest,signal:AbortSignal)=>Promise<unknown>;
export type BlockProposal={request_id:string;original:PageBlock;replacement:PageBlock};
const proposals=new WeakMap<BlockProposal,{context:BlockGenerationContext;replacement:PageBlock}>();

function validContext(c:BlockGenerationContext){
 if(!c.canEdit||!c.scope)throw Error('当前任务不可编辑。');
 for(const key of ['version','task_version','project_version','source_version'] as const)if(!Number.isSafeInteger(c[key])||c[key]<(key==='version'?0:1))throw Error('任务版本无效，请刷新。');
 validatePageContent(c.content);
}
function unchanged(before:BlockGenerationContext,current:BlockGenerationContext){
 validContext(current);
 if(before.scope!==current.scope||(['version','task_version','project_version','source_version'] as const).some(k=>before[k]!==current[k])||JSON.stringify(before.content)!==JSON.stringify(current.content))throw Error('任务、来源或本地草稿已变化，请重新生成。');
}

// A provider can only propose; this boundary never saves or formally submits content.
export async function generateBlock(provider:BlockGenerationProvider,current:()=>BlockGenerationContext,blockId:string,instruction:string,signal:AbortSignal):Promise<BlockProposal>{
 const before=structuredClone(current());validContext(before);
 if(!instruction.trim()||Array.from(instruction).length>2000)throw Error('请输入不超过 2000 字的修改要求。');
 const original=before.content.blocks.find(b=>b.id===blockId);if(!original)throw Error('目标区块已不存在。');
 const request:BlockGenerationRequest={request_id:crypto.randomUUID(),scope:before.scope,version:before.version,task_version:before.task_version,project_version:before.project_version,source_version:before.source_version,instruction:instruction.trim(),block:structuredClone(original)};
 signal.throwIfAborted();
 const result=await new Promise<unknown>((resolve,reject)=>{
  const abort=()=>reject(signal.reason??new DOMException('已取消生成','AbortError'));
  signal.addEventListener('abort',abort,{once:true});
  Promise.resolve().then(()=>provider(structuredClone(request),signal)).then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));
 });
 signal.throwIfAborted();unchanged(before,current());
 if(!result||typeof result!=='object'||Array.isArray(result)||Object.keys(result).length!==2||!('request_id' in result)||!('block' in result)||result.request_id!==request.request_id)throw Error('生成结果与本次请求不匹配。');
 const replacement=result.block as PageBlock;
 if(!replacement||replacement.id!==original.id||replacement.type!==original.type)throw Error('生成结果不能更改区块编号或类型。');
 const content=validatePageContent({...before.content,blocks:before.content.blocks.map(b=>b.id===blockId?replacement:b)});
 const checked=content.blocks.find(b=>b.id===blockId)!;
 if(original.type==='image'&&checked.type==='image'&&(original.kind!==checked.kind||original.media_id!==checked.media_id))throw Error('生成结果不能引入未经选择的图片。');
 const proposal={request_id:request.request_id,original:structuredClone(original),replacement:structuredClone(checked)};
 proposals.set(proposal,{context:before,replacement:structuredClone(checked)});return proposal;
}

export function adoptGeneratedBlock(proposal:BlockProposal,current:BlockGenerationContext):PageContent{
 const staged=proposals.get(proposal);if(!staged)throw Error('生成提案已失效。');
 unchanged(staged.context,current);
 const next=validatePageContent({...current.content,blocks:current.content.blocks.map(b=>b.id===staged.replacement.id?staged.replacement:b)});
 proposals.delete(proposal);return next;
}
