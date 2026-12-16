import {moneyMinor,validateDeliveryDefinitions} from '../../lib/brand-workflow.ts';
import type {BilateralChange,ChangeForm} from './types.ts';
type Parties={brand_workspace_id:string;creator_workspace_id:string};
type PermissionRow=Pick<BilateralChange,'status'|'outdated'|'proposed_by'|'proposed_workspace_id'|'brand_confirmed_at'|'creator_confirmed_at'>;

export function changeSide(wid:string,cooperation:Parties):'brand'|'creator'|null {
  return wid===cooperation.brand_workspace_id?'brand':wid===cooperation.creator_workspace_id?'creator':null;
}
export function changePermissions(role:string,userId:string,wid:string,cooperation:Parties,locked:boolean,row?:PermissionRow) {
  const side=changeSide(wid,cooperation);
  const manager=['owner','admin'].includes(role);
  const write=!!side&&!locked&&['owner','admin','member'].includes(role);
  const pending=write&&row?.status==='pending';
  return {
    propose:write,
    confirm:!!pending&&manager&&!row?.outdated&&!(side==='brand'?row?.brand_confirmed_at:row?.creator_confirmed_at),
    reject:!!pending&&manager,
    withdraw:!!pending&&row?.proposed_workspace_id===wid&&(manager||row?.proposed_by===userId),
  };
}
export function changeStatusLabel(row:Pick<BilateralChange,'status'|'outdated'>) {
  if(row.status==='pending'&&row.outdated)return '约定已变化';
  return {pending:'待双方确认',applied:'已生效',rejected:'已拒绝',withdrawn:'已撤回'}[row.status];
}
export function changePayload(form:ChangeForm,baseVersion:number) {
  const title=form.title.trim(),reason=form.reason.trim(),scope=form.scope.trim();
  if(!title||title.length>120||!reason||!scope||reason.length>4000||scope.length>4000)throw new Error('请填写变更标题、原因和完整范围，标题最多120字，原因与范围各最多4000字。');
  if(form.due&&(!/^\d{4}-\d{2}-\d{2}$/.test(form.due)||!Number.isFinite(Date.parse(form.due))||new Date(form.due).toISOString().slice(0,10)!==form.due))throw new Error('请填写有效交付日期。');
  const deliverables=validateDeliveryDefinitions(form.deliveries.map(item=>{
    if(!/^\d+$/.test(item.quantity))throw new Error('新增交付数量须为整数。');
    return {title:item.title,content_type:item.content_type,required_quantity:Number(item.quantity)};
  }));
  return {base_terms_version:baseVersion,title,reason,scope,delta_amount_minor:moneyMinor(form.delta.trim(),true),new_due_date:form.due||null,deliverables};
}
