export function quantityInput(value: string): number {
  if (!/^[1-9]\d{0,2}$/.test(value)) throw new Error('承接数量须为 1 至 999 的整数。');
  return Number(value);
}

export function engagementInput(brandId: string, title: string, description: string) {
  if (!brandId || !title.trim()) throw new Error('请选择品牌并填写项目名称。');
  if (title.trim().length > 120 || description.trim().length > 4000) throw new Error('项目名称或说明过长。');
  return {brand_id: brandId, title: title.trim(), description: description.trim()};
}

export function allocationSummary(brief: {quantity: number; allocated_quantity: number; accepted_quantity: number}) {
  return {
    required: brief.quantity,
    allocated: brief.allocated_quantity,
    unallocated: Math.max(0, brief.quantity - brief.allocated_quantity),
    accepted: brief.accepted_quantity,
    remaining: Math.max(0, brief.quantity - brief.accepted_quantity),
    fulfilled: brief.quantity > 0 && brief.accepted_quantity >= brief.quantity,
  };
}

export function canProcure(brief: {status: string; unallocated_quantity: number}) {
  return brief.status === 'ready' && brief.unallocated_quantity > 0;
}
