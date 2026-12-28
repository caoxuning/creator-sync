export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const statusMessages: Record<number, string> = {
  401: '登录已失效，请重新登录。', 403: '你没有执行此操作的权限。',
  404: '内容不存在或已无法访问。', 409: '当前状态已变化或记录已存在，请刷新后重试。',
  410: '邀请已失效，可能已过期或被撤销。', 422: '请检查填写的内容。',
  429: '尝试次数过多，请稍等片刻再试。',
  503: '服务暂时不可用，请稍后重试。',
};

const codeMessages: Record<string, string> = {
  media_not_effective: '这份图片资料已停用，请为新计划或需求选择当前有效资料。历史项目仍保留原引用。',
  cooperation_terminated: '这笔合作已由双方确认终止，历史可查看，不能继续制作或修改。',
  termination_pending_work: '请先处理待审提交和未完成的变更，再确认终止合作。',
  termination_active_bookings: '仍有有效的资源预约，请先取消本项目相关预约，再提出或确认终止合作。',
  termination_exists: '已有终止提议，请核对现有记录，不要重复创建。',
  termination_withdrawn: '终止提议已撤回，请刷新后核对当前状态。',
  termination_signer_ineligible: '此前确认人的管理权限已失效，请撤回提议并由当前负责人重新确认。',
  termination_allocation_unreconciled: '交付数量尚未完成核对，请先核对分配记录，再终止合作。',
  account_suspended: '账户已暂停，请联系平台管理者核对；恢复后需重新登录。',
  marketplace_not_found: '公开内容不存在或已下架；私有记录也可能不属于当前工作区。',
  marketplace_unavailable: '当前服务或需求已不可用、已满额或已变化，请重新核对。',
  marketplace_version_conflict: '公开版本或操作记录已变化，请核对当前版本后重新办理。',
  marketplace_application_exists: '本团队已有这条需求的申请，不能用另一份内容覆盖原申请。',
  marketplace_request_conflict: '同一请求编号的内容已变化，请核对已有需求，避免重复创建。',
  marketplace_invitation_exists: '本团队已向这位创作者发送过这条作品的协作邀请，不能用另一份内容覆盖原邀请。',
  marketplace_invitation_state: '这条协作邀请已有处理结果，请刷新后核对当前状态。',
  allocation_capacity_exceeded: '报价超出需求剩余可分配数量，请核对其他合作单；不会自动减少对方报价。',
  brief_allocated: '此需求已有已分配数量，不能重写采购基数；请在对应合作单处理变更。',
  plan_item_brief_linked: '内容项已关联需求，不能在计划里改写需求定义；请核对关联需求。',
  engagement_not_found: '总体项目不存在、不属于此品牌或已无法访问。',
  cooperation_not_found: '合作邀请不存在、已停止共享或你没有访问权限。',
  production_not_found: '制作项目、任务或图片不存在，或你没有访问权限。',
  project_locked: '项目已归档或本方已确认收尾，当前制作区只读。',
  external_project_read_only: '此项目由创作者团队安排制作，品牌方请等待正式提交后审阅。',
  external_task_read_only: '这是创作者正式交付的任务，品牌方只能审阅，不能代录或覆盖对方版本。',
  delivery_media_required: '请先保存至少一张制作图片，再正式提交交付。',
  cooperation_state_conflict: '合作状态已变化，请刷新后核对当前邀请与报价。',
  cooperation_conflict: '合作记录被同时更新，请刷新后重新核对。',
  cooperation_exists: '此简报已有发给该创作者的有效邀请，请查看原邀请。',
  creator_workspace_required: '请切换到创作者工作区使用此功能。',
  creator_workspace_not_found: '未找到该创作者工作区，请向对方核对工作区编号。',
  partner_creator_conflict: '此合作方已关联其他创作者工作区，不能更换身份编号。',
  shared_media_invalid: '只能共享本次简报中明确选择的参考图，请重新核对。',
  quote_immutable: '正式提交的报价不能直接修改；请由品牌提出修改后再提交新版本。',
  quote_expired: '此报价已过期，不能继续确认；请由创作者保存并提交有效的新版本。',
  quote_line_items_invalid: '报价明细或咨询选项的对应关系不完整，请核对选中项与合计后修订报价。',
  quote_source_items_incomplete: '请逐项核对咨询选项，在报价明细中明确标记包含或不包含后再提交。',
  quote_not_current: '当前报价不是最新版本，请刷新并核对最新报价。',
  quote_not_submitted: '请等待创作者正式提交报价后再办理。',
  quote_version_conflict: '报价已变化，请刷新核对当前条款后重新确认。',
  brief_version_conflict: '需求版本已变化，请刷新核对；已有旧邀请需先撤销，再按新需求重新邀请。',
  confirmation_conflict: '此需求已有确认结果，请刷新查看，不能重复确认不同报价。',
  external_quote_immutable: '这是创作者正式提交的报价，品牌不能修改对方条款。',
  external_cooperation_required: '此需求已有创作者合作邀请，请在合作邀请中核对报价并确认。',
  bilateral_change_required: '此项目属于双边合作，不能通过内部流程单方修改商业约定。',
  cooperation_not_confirmed: '合作尚未确认，请先完成报价确认再提出变更。',
  change_noop: '提议没有实际改变，请调整范围、费用、交期或新增交付项后提交。',
  change_resolved: '此变更已处理，不能再次操作；请刷新查看最新结果。',
  brand_workspace_required: '此业务仅适用于品牌方工作区，请切换工作区。',
  partner_not_found: '合作方不存在或已无法访问。',
  brief_not_found: '需求简报不存在或已无法访问。',
  proposal_not_found: '报价记录不存在或已无法访问。',
  project_not_found: '合作项目不存在或已无法访问。',
  task_not_found: '任务不存在或已无法访问。',
  submission_not_found: '交付版本不存在或已无法访问。',
  change_not_found: '变更记录不存在或已无法访问。',
  project_status_conflict: '项目状态已变化，请重新打开核对。',
  project_incomplete: '尚未满足归档条件，请核对项目交付清单、任务、待审批变更、人员交接与资料确认。',
  delivery_baseline_required: '请先由负责人核对并建立项目交付清单。',
  deliverable_required: '请选择此项目的交付项。',
  deliverable_not_found: '交付项不存在或不属于此项目，请核对当前清单。',
  delivery_quantity_exceeded: '本次数量超过交付项尚需数量，请核对已验收记录。',
  delivery_quantity_invalid: '图片交付的申报数量必须等于本次图片凭证张数。',
  delivery_media_reused: '此交付项已有已验收任务使用这张图片，请选择尚未计数的新图片。',
  delivery_limit: '项目交付项已达到上限，请核对现有清单。',
  source_ack_required: '资料已更新，请先核对当前资料并确认，再提交或验收。',
  source_version_conflict: '项目资料版本再次变化，请重新核对当前资料。',
  delivery_baseline_exists: '此项目已建立交付基线，请核对当前交付清单。',
  handover_required: '任务负责人需要交接，请先重新分配给当前可制作成员。',
  assignee_ineligible: '负责人须为当前可制作成员，只读或已离开成员不可分配。',
  assignee_not_found: '负责人已不在当前工作区，请重新选择成员。',
  project_dates_conflict: '日期与项目或现有任务冲突，请核对交付期限。',
  task_locked: '任务当前状态不允许此操作，请核对最新任务和交付版本。',
  submission_not_reviewable: '只能审阅当前最新的待审核版本，请重新打开任务。',
  change_reviewed: '这条变更已经处理，请查看最新结果。',
  change_outdated: '项目约定版本已更新，请先驳回旧变更，再依据最新约定重新提出。',
  change_amount_invalid: '调整后的约定金额超出允许范围，请核对金额。',
  project_archived: '项目已归档，请先恢复后再修改。',
  plan_item_inactive: '计划已归档或内容项已取消，不能从此项创建需求。',
  brief_converted: '此简报已立项，后续修改请在合作项目中提交范围变更。',
  brief_archived: '简报已归档，请先恢复后再修改。',
  brief_incomplete: '请先填写内容目标和交付要求，再标记为待立项。',
  brief_locked: '简报当前状态不允许修改，请核对最新资料。',
  project_already_started: '此简报已按其他报价立项，请查看现有项目。',
  brief_not_ready: '请先将简报标记为待立项，再确认报价。',
  plan_not_found: '计划不存在或已无法访问。',
  plan_item_not_found: '内容项不存在或已无法访问。',
  plan_archived: '计划已归档，请先恢复后再修改。',
  plan_dates_conflict: '现有待发起内容的日期超出新范围，请先调整内容日期或取消对应内容项。',
  plan_empty: '请先添加至少一个待发起内容项，再启用计划。',
  media_in_use: '此图片仍被内容计划或交付版本引用，暂不能删除。',
  brand_not_found: '品牌不存在或已无法访问。',
  category_not_found: '分类不存在或已无法访问。',
  product_not_found: '商品不存在或已无法访问。',
  sku_not_found: '该规格不存在或已无法访问。',
  media_not_found: '图片不存在或已无法访问。',
  brand_exists: '此工作区已有同名品牌。',
  category_exists: '此分类名称已存在。',
  sku_exists: '此商品已有相同的 SKU 编码。',
  category_in_use: '仍有商品使用此分类，请先调整商品分类。',
  sku_in_use: '此规格仍有关联图片或被内容计划引用，请先处理相关关联。',
  catalog_archived: '品牌或商品已归档，请先恢复后再修改。',
  version_conflict: '其他成员已修改此资料。请关闭后重新打开，核对最新内容再保存。',
  image_too_large: '图片过大，请选择不超过 10MB、1200 万像素的图片。',
  invalid_image: '无法读取此图片，请选择有效的 JPEG、PNG 或 WebP 图片。',
  storage_unavailable: '图片存储暂时不可用，请稍后重试。',
  database_unavailable: '数据库暂时不可用，请稍后重试。',
  unauthenticated: '登录已失效，请重新登录。',
  invalid_credentials: '邮箱或密码不正确，请重试。',
  email_exists: '此邮箱已注册，请直接登录。',
  forbidden: '你没有执行此操作的权限。',
  origin_forbidden: '请求来源未获允许，请从已配置的工作台地址访问。',
  owner_cannot_leave: '所有者不能退出工作区。',
  workspace_not_found: '工作区不存在，或你已没有访问权限。',
  member_not_found: '该成员已不在工作区中，请刷新列表。',
  invitation_not_found: '未找到此邀请，请确认链接完整或联系工作区管理员。',
  already_member: '此账户已经是该工作区的成员。',
  invitation_exists: '此邮箱已有待接受的邀请，请先撤销原邀请再重新创建。',
  invitation_accepted: '此邀请已被接受，不能重复使用。',
  invitation_declined: '此邀请已被拒绝，如需加入，请联系工作区管理员重新邀请。',
  invitation_expired: '此邀请已过期，请联系工作区管理员重新邀请。',
  invitation_revoked: '此邀请已被撤销，请联系工作区管理员。',
  invitation_email_mismatch: '当前账户邮箱与受邀邮箱不一致，请更换账户后重试。',
  inviter_permission_changed: '邀请人的权限已变更，此邀请无法接受，请联系工作区管理员。',
  invalid_input: '填写的内容不符合要求，请检查后重试。',
  rate_limited: '尝试次数过多，请稍等片刻再试；连续失败会延长等待。',
  not_found: '内容不存在或已无法访问。',
  http_error: '请求未能完成，请稍后重试。',
  internal_error: '服务暂时出现异常，请稍后重试。',
};

export async function api<T>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let response: Response;
  const multipart = options.body instanceof FormData;
  try {
    response = await fetch(`/api/v1${path}`, {
      method: options.method ?? 'GET', credentials: 'same-origin', cache: 'no-store', signal: options.signal,
      headers: options.body === undefined || multipart ? undefined : { 'Content-Type': 'application/json' },
      body: options.body === undefined ? undefined : multipart ? options.body as FormData : JSON.stringify(options.body),
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'network_error', '无法连接服务，请检查网络后重试。');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && path !== '/auth/login' && path !== '/auth/register') {
      window.dispatchEvent(new Event('bcp:unauthenticated'));
    }
    const error = data?.error;
    const code = typeof error?.code === 'string' ? error.code : 'request_failed';
    throw new ApiError(response.status, code, codeMessages[code] ?? statusMessages[response.status] ?? '服务暂时不可用，请稍后重试。');
  }
  return data as T;
}

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : '操作未完成，请重试。';
}
