import {ApiError} from '../../lib/api';
import type {BlockGenerationProvider, BlockGenerationRequest} from './block-generation';
import {pageRequest} from './request';

const messages: Record<string, string> = {
  page_generation_unavailable: '本机生成服务尚未配置或未启用，原草稿未变，可继续人工编辑。',
  page_generation_timeout: '生成超时，原草稿未变，可继续人工编辑。',
  page_generation_model_unavailable: '本机生成服务暂不可用，原草稿未变，可继续人工编辑。',
  page_generation_invalid_response: '生成服务返回异常，原草稿未变，可继续人工编辑。',
  page_generation_invalid_output: '生成结果不符合区块校验，已拒绝，原草稿未变。',
  page_generation_limit: '本任务已达到生成次数上限，原草稿未变，可继续人工编辑。',
  page_generation_in_progress: '上一次生成尚未结束，请稍后重试。',
  page_generation_request_conflict: '此请求编号已用于另一项生成，请重试。',
  page_generation_block_mismatch: '目标区块与路径不一致，请刷新后重试。',
  page_generation_failed: '生成未完成，原草稿未变，请稍后重试。',
  page_version_conflict: '文档、任务或项目版本已变化，请刷新后重试。',
  page_source_conflict: '合作来源资料或授权已变化，请刷新后重试。',
  page_reference_invalid: '图片不在当前授权范围或文件已失效，请刷新后重试。',
  project_locked: '项目当前只读或已锁定，无法生成。',
  task_locked: '当前任务状态不可编辑，无法生成。',
  cooperation_terminated: '合作已终止，无法生成。',
};

export function generationErrorMessage(reason: unknown): string {
  if (reason instanceof ApiError) {
    if (messages[reason.code]) return messages[reason.code];
    if (reason.status === 401) return '登录已失效，请重新登录。';
    if (reason.status === 403) return '你没有执行此操作的权限。';
    if (reason.status === 404) return '内容不存在或已无法访问。';
    if (reason.status === 409) return '当前状态已变化，请刷新后重试。';
    if (reason.status === 422) return '填写的内容不符合要求，请检查后重试。';
    if (reason.status === 429) return messages.page_generation_limit;
    if (reason.status === 0) return '无法连接服务，请检查网络后重试。';
    if (reason.status >= 500) return messages.page_generation_model_unavailable;
    return reason.message;
  }
  return reason instanceof Error ? reason.message : '生成未完成，原草稿未变。';
}

function requestBody(request: BlockGenerationRequest) {
  // `scope` is a client identity fence for the generation boundary, not an API field.
  return {
    request_id: request.request_id,
    version: request.version,
    task_version: request.task_version,
    project_version: request.project_version,
    source_version: request.source_version,
    instruction: request.instruction,
    block: request.block,
  };
}

export function createBlockGenerationProvider(endpoint: string): BlockGenerationProvider {
  return async (request, signal) => {
    try {
      return await pageRequest<unknown>(
        `${endpoint}/blocks/${encodeURIComponent(request.block.id)}/generate`,
        {method: 'POST', body: requestBody(request), signal, active: () => !signal.aborted},
      );
    } catch (reason) {
      if (reason instanceof Error && (reason.name === 'AbortError' || reason.name === 'TimeoutError')) throw reason;
      throw new Error(generationErrorMessage(reason));
    }
  };
}
