const kinds = ['work','service','demand'];
const types = ['image','detail_page','short_video','article'];
export const kindLabels = {work:'作品',service:'服务套餐',demand:'公开需求'};
export const applicationLabels = {submitted:'待处理',withdrawn:'已撤回',declined:'未采纳',invited:'已邀请报价'};
export const invitationLabels = {pending:'待处理',accepted:'已接受',declined:'已拒绝',withdrawn:'已撤回'};
export function invitationSendNotice(status:'pending'|'accepted'|'declined'|'withdrawn',publisher:string) {
  if(status==='pending')return `已向${publisher}发出协作邀请，等待对方处理。`;
  if(status==='accepted')return `已向${publisher}发出的协作邀请已被接受，可打开站内会话或查看我发出的邀请。`;
  if(status==='declined')return `此前向${publisher}发出的协作邀请已被拒绝；原记录保留，不能覆盖重发。`;
  return `此前向${publisher}发出的协作邀请已撤回；原记录保留，不能覆盖重发。`;
}

export function marketParams(params: Pick<URLSearchParams,'get'>) {
  const next=new URLSearchParams();
  const kind=params.get('kind')??'work';
  next.set('kind',kinds.includes(kind)?kind:'work');
  const q=(params.get('q')??'').slice(0,120);
  if(q)next.set('q',q);
  const type=params.get('content_type')??'';
  if(types.includes(type))next.set('content_type',type);
  const category=params.get('category_id')??'';
  if(/^[a-z][a-z-]{0,39}$/.test(category)&&kind==='service')next.set('category_id',category);
  const offset=Number(params.get('offset'));
  if(Number.isSafeInteger(offset)&&offset>0&&offset%24===0)next.set('offset',String(offset));
  return next;
}

export function referenceAmount(payload: {amount_minor:number;options:{key:string;amount_minor:number}[]},keys: readonly string[]) {
  if(new Set(keys).size!==keys.length)throw new Error('可选项不能重复。');
  const total=keys.reduce((sum,key)=>{
    const option=payload.options.find(item=>item.key===key);
    if(!option)throw new Error('套餐可选项已变化，请刷新后重新核对。');
    return sum+option.amount_minor;
  },payload.amount_minor);
  if(!Number.isSafeInteger(total)||total<0||total>100000000)throw new Error('参考预算超出允许范围。');
  return total;
}

export function applicationInput(id:string,version:number,quantity:string,message:string,available:number) {
  if(!id||!Number.isSafeInteger(version)||version<1||!/^[1-9]\d{0,2}$/.test(quantity))throw new Error('请填写有效的申请数量。');
  if(Number(quantity)>available)throw new Error('申请数量超过目前可承接数量。');
  if(!message.trim()||message.trim().length>4000)throw new Error('请填写不超过4000字的申请说明。');
  return {listing_id:id,listing_version:version,quantity:Number(quantity),message:message.trim()};
}

export function invitationInput(listingId:string,version:number,message:string) {
  const text=message.trim();
  if(!listingId||!Number.isSafeInteger(version)||version<1)throw new Error('作品公开版本无效，请刷新后重新核对。');
  if(!text||text.length>4000)throw new Error('请填写不超过4000字的邀请说明。');
  return {listing_id:listingId,listing_version:version,message:text};
}

export function publicImageHref(listingId:string,mediaId:string) {
  if(!/^[A-Za-z0-9-]+$/.test(listingId)||!/^[A-Za-z0-9-]+$/.test(mediaId))return null;
  return `/api/v1/marketplace/listings/${listingId}/media/${mediaId}`;
}
