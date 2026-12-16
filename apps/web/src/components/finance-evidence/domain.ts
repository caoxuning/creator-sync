import type {FinanceChangeCandidate,FinanceReceipt} from './types.ts';
export const MAX_IMAGE=5*1024*1024;
export const imageTypes=['image/jpeg','image/png','image/webp'];
export function validateFile(file:{type:string;size:number}){
  if(!imageTypes.includes(file.type)||!Number.isSafeInteger(file.size)||file.size<=0||file.size>MAX_IMAGE)throw Error('请选择不超过 5MiB 的 JPG、PNG 或 WebP 图片。');
}
export function receiptPath(base:string,row:Pick<FinanceReceipt,'id'|'content_url'>){
  const expected=`/api/v1${base}/${encodeURIComponent(row.id)}/content`;
  if(row.content_url!==expected)throw Error('凭据图片地址不属于当前收付。');
  return expected;
}
const integer=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v);
export function receiptList(value:unknown,base:string):FinanceReceipt[]{
  const rows=(value as {items?:FinanceReceipt[]})?.items;
  if(!Array.isArray(rows)||rows.length>10||rows.some(r=>!r||typeof r.id!=='string'||!r.id||typeof r.filename!=='string'||typeof r.notes!=='string'||typeof r.created_at!=='string'||!imageTypes.includes(r.mime_type)||!integer(r.size)||r.size<=0||r.size>MAX_IMAGE||!integer(r.width)||r.width<=0||!integer(r.height)||r.height<=0||r.width*r.height>12000000||!(/^[a-f0-9]{64}$/i).test(r.sha256)))throw Error('凭据图片响应不完整。');
  rows.forEach(r=>receiptPath(base,r));return rows;
}
export function candidatePage(value:unknown):{items:FinanceChangeCandidate[];total:number}{
  const page=value as {items:FinanceChangeCandidate[];total:number};
  if(!page||!integer(page.total)||page.total<0||!Array.isArray(page.items)||page.items.length>24||page.items.length>page.total||page.items.some(r=>!r||!['internal','bilateral'].includes(r.source_kind)||typeof r.source_id!=='string'||!r.source_id||!integer(r.source_version)||r.source_version<1||typeof r.title!=='string'||!integer(r.delta_amount_minor)||r.delta_amount_minor===0||!integer(r.amount_minor)||r.amount_minor<=0||r.amount_minor>1000000000000||!['receivable','payable'].includes(r.kind)||!(r.entry_id===null||typeof r.entry_id==='string')||typeof r.entry_voided!=='boolean'))throw Error('商业变更响应不完整。');
  return page;
}
