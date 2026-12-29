"""Q5 local block generation orchestration with server-side evidence and fences."""
from __future__ import annotations

from copy import deepcopy
from datetime import timedelta
import hashlib
import json
import time

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError

from app import page_schemas as schemas
from app.errors import ApiError
from app.models import BrandProject, PageBlockGeneration, now
from app.page_generation_client import GenerationClient, GenerationFailure
from app.page_generation_parse import GenerationOutputError, parse_generated_block
from app.page_generation_prompt import build_messages
from app.services import detail_pages, task_evidence
from app.services.common import audit

FAILURES = {
    'unavailable': (503, 'page_generation_unavailable', '本机生成服务尚未配置或未启用，原草稿未变。'),
    'timeout': (503, 'page_generation_timeout', '生成超时，原草稿未变，可继续人工编辑。'),
    'model_unavailable': (503, 'page_generation_model_unavailable', '本机生成服务暂不可用，原草稿未变，可继续人工编辑。'),
    'invalid_response': (503, 'page_generation_invalid_response', '生成服务返回异常，原草稿未变，可继续人工编辑。'),
    'invalid_output': (503, 'page_generation_invalid_output', '生成结果不符合区块校验，已拒绝，原草稿未变。'),
    'page_generation_in_progress': (409, 'page_generation_in_progress', '上一次生成尚未结束，请稍后重试。'),
    'page_generation_request_conflict': (409, 'page_generation_request_conflict', '此请求编号已用于另一项生成，请重试。'),
    'page_generation_block_mismatch': (409, 'page_generation_block_mismatch', '目标区块与路径不一致，请刷新后重试。'),
    'page_version_conflict': (409, 'page_version_conflict', '文档、任务或项目版本已变化，请刷新后重试。'),
    'page_source_conflict': (409, 'page_source_conflict', '合作来源资料或授权已变化，请刷新后重试。'),
    'page_delivery_required': (409, 'page_delivery_required', '当前任务不是详情页交付物，无法生成。'),
    'page_reference_invalid': (409, 'page_reference_invalid', '图片不在当前授权范围或文件已失效，请重新选择。'),
    'project_locked': (409, 'project_locked', '项目当前只读或已锁定，无法生成。'),
    'task_locked': (409, 'task_locked', '当前任务状态不可编辑，无法生成。'),
    'cooperation_terminated': (409, 'cooperation_terminated', '合作已终止，无法生成。'),
    'forbidden': (403, 'forbidden', '你没有执行此操作的权限。'),
    'page_not_found': (404, 'page_not_found', '详情页不存在或已无法访问。'),
    'workspace_not_found': (404, 'workspace_not_found', '工作区不存在或已无法访问。'),
    'internal_error': (503, 'page_generation_invalid_response', '生成过程未完成，原草稿未变。'),
}


class _OutputRejected(GenerationFailure):
    failure_code = 'invalid_output'


ALIASES = {'evidence_source_conflict': 'page_source_conflict'}


def _failure_code(code: str) -> str:
    code = ALIASES.get(code, code)
    return code if code in FAILURES else 'internal_error'


def _failure_error(code: str) -> ApiError:
    status, api_code, message = FAILURES.get(_failure_code(code), (503, 'page_generation_failed', '生成未完成，原草稿未变。'))
    return ApiError(status, api_code, message)


def _payload_sha(data: schemas.BlockGenerationInput) -> str:
    raw = json.dumps(data.model_dump(mode='json'), ensure_ascii=False, sort_keys=True,
                     separators=(',', ':')).encode('utf-8')
    return hashlib.sha256(raw).hexdigest()


def _evidence_query(data: schemas.BlockGenerationInput) -> str:
    block = data.block
    if block.type in {'heading', 'text'}:
        extra = block.text
    elif block.type == 'image':
        extra = f'{block.alt} {block.caption}'
    else:
        extra = ' '.join(f'{row.key} {row.value} {row.unit}' for row in block.rows)
    return f'{data.instruction} {extra}'.strip()[:200]


def _evidence_meta(evidence) -> dict:
    return {
        'source_version': evidence.source_version,
        'source_fingerprint': evidence.source_fingerprint,
        'mode': evidence.mode,
        'requested_mode': evidence.requested_mode,
        'fallback_reason': evidence.fallback_reason,
        'total': evidence.total,
        'duplicates_merged': evidence.duplicates_merged,
        'token_budget': evidence.token_budget,
        'used_tokens': evidence.used_tokens,
        'items': [{'id': item.id, 'kind': item.kind, 'score': item.score,
                   'merged_ids': list(item.merged_ids)} for item in evidence.items],
    }


def _check_block_reference(db, project, cooperation, block) -> None:
    content = schemas.PageContent.model_validate({'title': '校验', 'blocks': [block.model_dump(mode='json')]})
    detail_pages.references(db, project, cooperation, content)


def _replay(existing: PageBlockGeneration, data: schemas.BlockGenerationInput, *, settings, db, project, cooperation) -> schemas.BlockGenerationOut:
    if (existing.payload_sha256 != _payload_sha(data)
            or existing.model_fingerprint != settings.page_generation_fingerprint):
        raise _failure_error('page_generation_request_conflict')
    if existing.status == 'succeeded':
        try:
            result = schemas.BlockGenerationOut.model_validate(existing.proposal)
        except Exception:
            raise _failure_error('invalid_response') from None
        if result.request_id != data.request_id or result.block.id != data.block.id or result.block.type != data.block.type:
            raise _failure_error('invalid_response')
        if data.block.type == 'image':
            if (result.block.type != 'image' or result.block.kind != data.block.kind
                    or result.block.media_id != data.block.media_id):
                raise _failure_error('invalid_response')
        _check_block_reference(db, project, cooperation, result.block)
        return result
    if existing.status == 'pending':
        raise _failure_error('page_generation_in_progress')
    raise _failure_error(existing.failure_code or 'model_unavailable')


def _record_failure(db, row_id, failure_code: str, *, actor_id, wid, project_id, task_id, block_id,
                    request_id, latency_ms=None, prompt_tokens=None, completion_tokens=None) -> None:
    db.rollback()
    row = db.scalar(select(PageBlockGeneration).where(PageBlockGeneration.id == row_id)
                    .with_for_update().execution_options(populate_existing=True))
    if row is not None and row.status == 'pending':
        row.status = 'failed'
        row.failure_code = failure_code[:64]
        row.completed_at = now()
        if latency_ms is not None:
            row.latency_ms = max(0, int(latency_ms))
        if prompt_tokens is not None:
            row.prompt_tokens = max(0, int(prompt_tokens))
        if completion_tokens is not None:
            row.completion_tokens = max(0, int(completion_tokens))
        audit(db, actor_id, 'page.block.generate_failed', wid, project_id=str(project_id), task_id=str(task_id),
              block_id=str(block_id), generation_id=str(row.id), failure_code=row.failure_code,
              **({'latency_ms': row.latency_ms} if row.latency_ms is not None else {}))
        db.commit()
    else:
        db.rollback()


def _elapsed_ms(start: float) -> int:
    return max(0, int(round((time.monotonic() - start) * 1000)))


def generate(db, actor, settings, wid, pid, tid, block_id, data: schemas.BlockGenerationInput):
    start = time.monotonic()
    payload_sha = _payload_sha(data)
    project, cooperation, member, task, document = detail_pages.context(db, actor, wid, pid, tid, write=True)
    detail_pages.versions(project, task, document, data)
    if data.block.id != block_id:
        raise _failure_error('page_generation_block_mismatch')
    _check_block_reference(db, project, cooperation, data.block)
    source_version = project.source_version
    source_snapshot = deepcopy(project.current_source_snapshot)

    # Reap abandoned pending rows after the model client's timeout + grace.
    stale_before = now() - timedelta(seconds=float(settings.page_generation_timeout_seconds) + 60)
    stale_rows = list(db.scalars(select(PageBlockGeneration).where(
        PageBlockGeneration.task_id == tid, PageBlockGeneration.status == 'pending',
        PageBlockGeneration.created_at < stale_before).with_for_update()))
    quota_ms = int(round((float(settings.page_generation_timeout_seconds) + 60) * 1000))
    for stale in stale_rows:
        stale.status = 'failed'
        stale.failure_code = 'timeout'
        stale.completed_at = now()
        stale.latency_ms = max(0, min(quota_ms, int(round((time.time() - stale.created_at.timestamp()) * 1000))))
        audit(db, actor.id, 'page.block.generate_failed', wid, project_id=str(pid), task_id=str(tid),
              block_id=str(stale.block_id), generation_id=str(stale.id), failure_code='timeout',
              stale_reaped=True)
    db.flush()
    existing = db.scalar(select(PageBlockGeneration).where(
        PageBlockGeneration.task_id == tid, PageBlockGeneration.request_id == data.request_id)
        .with_for_update().execution_options(populate_existing=True))
    if existing is not None:
        try:
            result = _replay(existing, data, settings=settings, db=db, project=project, cooperation=cooperation)
        except Exception:
            db.commit()
            db.expire_all()
            raise
        db.commit()
        db.expire_all()
        return result
    if not settings.page_generation_url:
        raise _failure_error('unavailable')
    used = db.scalar(select(func.count()).select_from(PageBlockGeneration).where(
        PageBlockGeneration.task_id == tid, PageBlockGeneration.status.in_(('pending', 'succeeded'))))
    if (used or 0) >= settings.page_generation_task_limit:
        raise ApiError(429, 'page_generation_limit', '本任务已达到生成次数上限，原草稿未变，可继续人工编辑。')
    row = PageBlockGeneration(project_id=pid, task_id=tid, creator_workspace_id=wid, actor_id=actor.id,
        request_id=data.request_id, payload_sha256=payload_sha, block_id=data.block.id, block_type=data.block.type,
        model_fingerprint=settings.page_generation_fingerprint, status='pending', evidence_meta={})
    row_id = None
    db.add(row)
    try:
        db.flush()
        row_id = row.id
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = db.scalar(select(PageBlockGeneration).where(
            PageBlockGeneration.task_id == tid, PageBlockGeneration.request_id == data.request_id)
            .execution_options(populate_existing=True))
        if existing is not None:
            return _replay(existing, data, settings=settings, db=db, project=project, cooperation=cooperation)
        raise _failure_error('page_generation_in_progress') from None

    client = GenerationClient(settings)
    latency_ms = None
    prompt_tokens = None
    completion_tokens = None
    try:
        evidence = task_evidence.get(db, actor, wid, pid, tid, q=_evidence_query(data),
            limit=settings.page_generation_evidence_limit, mode=settings.page_generation_evidence_mode,
            token_budget=settings.page_generation_evidence_token_budget, settings=settings)
        if evidence.source_version != source_version:
            raise _failure_error('page_source_conflict')
        current = db.execute(select(BrandProject.source_version, BrandProject.current_source_snapshot)
            .where(BrandProject.id == pid)).one_or_none()
        if current is None or current.source_version != source_version or current.current_source_snapshot != source_snapshot:
            raise _failure_error('page_source_conflict')
        meta = _evidence_meta(evidence)
        db.commit()
        messages = build_messages(data.block.model_dump(mode='json'), data.instruction, evidence.items)
        result = client.generate(messages, max_new_tokens=settings.page_generation_max_new_tokens)
        latency_ms, prompt_tokens, completion_tokens = result.latency_ms, result.prompt_tokens, result.completion_tokens
        try:
            replacement = parse_generated_block(result.text, data.block)
        except GenerationOutputError:
            raise _OutputRejected() from None
        proposal = {'request_id': str(data.request_id), 'block': replacement.model_dump(mode='json')}

        project_after, cooperation_after, member_after, task_after, document_after = detail_pages.context(
            db, actor, wid, pid, tid, write=True)
        detail_pages.versions(project_after, task_after, document_after, data)
        if (project_after.source_version != source_version
                or project_after.current_source_snapshot != source_snapshot):
            raise _failure_error('page_source_conflict')
        candidates_after = task_evidence.candidates(db, project_after, cooperation_after, task_after)
        if task_evidence.fingerprint(project_after.source_version, candidates_after) != evidence.source_fingerprint:
            raise _failure_error('page_source_conflict')
        _check_block_reference(db, project_after, cooperation_after, data.block)
        row = db.scalar(select(PageBlockGeneration).where(PageBlockGeneration.id == row_id)
                        .with_for_update().execution_options(populate_existing=True))
        if row is None or row.status != 'pending':
            raise _failure_error('page_generation_in_progress')
        row.status = 'succeeded'
        row.proposal = proposal
        row.evidence_meta = meta
        row.latency_ms = result.latency_ms
        row.prompt_tokens = result.prompt_tokens
        row.completion_tokens = result.completion_tokens
        row.completed_at = now()
        db.flush()
        audit(db, actor.id, 'page.block.generate', wid, project_id=str(pid), task_id=str(tid),
              block_id=str(data.block.id), generation_id=str(row.id), request_id=str(data.request_id),
              evidence_mode=evidence.mode, evidence_count=len(evidence.items),
              fallback_reason=evidence.fallback_reason, latency_ms=result.latency_ms,
              prompt_tokens=result.prompt_tokens, completion_tokens=result.completion_tokens)
        db.commit()
        return schemas.BlockGenerationOut(request_id=data.request_id, block=replacement)
    except ApiError as exc:
        code = _failure_code(exc.code)
        _record_failure(db, row_id, code, actor_id=actor.id, wid=wid, project_id=pid, task_id=tid,
                        block_id=data.block.id, request_id=data.request_id, latency_ms=_elapsed_ms(start),
                        prompt_tokens=prompt_tokens, completion_tokens=completion_tokens)
        raise _failure_error(code) from None
    except GenerationFailure as exc:
        _record_failure(db, row_id, exc.failure_code, actor_id=actor.id, wid=wid, project_id=pid, task_id=tid,
                        block_id=data.block.id, request_id=data.request_id, latency_ms=_elapsed_ms(start),
                        prompt_tokens=prompt_tokens, completion_tokens=completion_tokens)
        raise _failure_error(exc.failure_code) from None
    except Exception:
        _record_failure(db, row_id, 'internal_error', actor_id=actor.id, wid=wid, project_id=pid, task_id=tid,
                        block_id=data.block.id, request_id=data.request_id, latency_ms=_elapsed_ms(start),
                        prompt_tokens=prompt_tokens, completion_tokens=completion_tokens)
        raise _failure_error('internal_error') from None
