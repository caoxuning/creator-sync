"""Bounded task evidence: lexical baseline, optional hybrid vectors, Q4 selection/dedupe."""
import hashlib
import json
import re

from sqlalchemy import select

from app.config import Settings
from app.evidence_embedding_client import EmbeddingClient, EmbeddingUnavailable
from app.evidence_schemas import EvidenceItem, TaskEvidence
from app.errors import ApiError
from app.models import BrandDeliverable, BrandProject, CreatorProductionUpload, EvidenceEmbedding
from app.services import detail_pages, evidence_selection

MAX_CANDIDATES = 128
MAX_TEXT = 2000
TEXT_OVERLAP = 200
MAX_TITLE = 120


def tokens(value):
    result = set()
    for word in re.findall(r'[\u3400-\u9fff]+|[a-z0-9]+', value.casefold()):
        if '\u3400' <= word[0] <= '\u9fff':
            result.update(word)
            result.update(word[i:i + 2] for i in range(len(word) - 1))
        else:
            result.add(word)
    return result


def candidates(db, project, cooperation, task):
    items = []
    def add(path, value, title=None, *, media=None, kind=None):
        if not isinstance(value, str) or not value.strip() or len(items) >= MAX_CANDIDATES:
            return
        value = value.strip()
        # Preserve tail requirements and words across chunk boundaries, while
        # retaining the original field ID for the first chunk.
        for part, start in enumerate(range(0, len(value), MAX_TEXT - TEXT_OVERLAP), 1):
            if len(items) >= MAX_CANDIDATES:
                break
            items.append(EvidenceItem(id=path if part == 1 else f'{path}.part{part}',
                kind='image' if media else 'text', title=(title or path)[:MAX_TITLE],
                text=value[start:start + MAX_TEXT], source_version=project.source_version,
                media_id=media, media_kind=kind, score=0.0))
            if media or start + MAX_TEXT >= len(value):
                break

    source = project.current_source_snapshot
    brand = source.get('brand') or {}
    add('source.brand.name', brand.get('name'))
    # Product sharing is explicit; private brand guidelines and arbitrary metadata
    # are not part of the creator-facing product-facts projection.
    if cooperation.shared_brief.get('product_facts') is not None:
        product = source.get('product') or {}
        for key in ('name', 'description'):
            add('source.product.' + key, product.get(key))
        sku = source.get('sku') or {}
        for index, parameter in enumerate(sku.get('parameters', [])[:30]):
            if isinstance(parameter, dict):
                for key in ('key', 'value', 'unit'):
                    add(f'source.sku.parameters[{index}].{key}', parameter.get(key))
    add('project.current_scope', project.current_scope)
    for key in ('objective', 'requirements', 'audience', 'channel'):
        add('shared_brief.' + key, cooperation.shared_brief.get(key))
    delivery = db.get(BrandDeliverable, task.deliverable_id)
    for key in ('title', 'content_type', 'required_quantity'):
        add('deliverable.' + key, str(getattr(delivery, key)))
    add('task.title', task.title)
    add('task.specification', task.specification)
    for row in sorted(detail_pages.shared_images(db, cooperation), key=lambda row: str(row.id))[:MAX_CANDIDATES - len(items)]:
        filename = row.filename.replace('\\', '/').rsplit('/', 1)[-1]
        add('image.shared.' + str(row.id), filename, filename, media=row.id, kind='shared')
    remaining = MAX_CANDIDATES - len(items)
    if remaining:
        uploads = db.scalars(select(CreatorProductionUpload).where(CreatorProductionUpload.project_id == project.id)
            .order_by(CreatorProductionUpload.id).limit(remaining))
        for row in uploads:
            filename = row.filename.replace('\\', '/').rsplit('/', 1)[-1]
            add('image.upload.' + str(row.id), filename, filename, media=row.id, kind='upload')
    return sorted(items, key=lambda item: item.id)


def fingerprint(version, items):
    payload = {'source_version': version, 'items': [item.model_dump(mode='json') for item in items]}
    return hashlib.sha256(json.dumps(payload, ensure_ascii=True, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def _text_digest(text):
    return hashlib.sha256(text.encode('utf-8')).hexdigest()


def _requirement_texts(task, cooperation):
    values = [task.title, task.specification, cooperation.shared_brief.get('requirements')]
    return [value for value in values if isinstance(value, str) and value.strip()]


def _sort_ranked(items):
    return sorted(items, key=lambda item: (
        -item.score, -item.lexical_score,
        -((item.vector_score if item.vector_score is not None else -2.0)),
        item.id,
    ))


def _lexical_ranked(items, query_tokens):
    ranked = []
    for item in items:
        overlap = query_tokens & tokens(item.text)
        lexical = round(len(overlap) / len(query_tokens), 6) if overlap else 0.0
        item.lexical_score = lexical
        item.vector_score = None
        item.score = lexical
        if overlap:
            ranked.append(item)
    return _sort_ranked(ranked)


def _current_index_rows(db, wid, pid, version, fingerprint, items):
    ids = [item.id for item in items]
    if not ids:
        return {}, False
    rows = list(db.scalars(select(EvidenceEmbedding).where(
        EvidenceEmbedding.workspace_id == wid,
        EvidenceEmbedding.project_id == pid,
        EvidenceEmbedding.evidence_id.in_(ids),
        EvidenceEmbedding.model_fingerprint == fingerprint,
    )))
    stale = (any(row.source_version < version for row in rows)
             and not any(row.source_version == version for row in rows))
    current = {}
    for item in items:
        for row in rows:
            if row.evidence_id != item.id or row.source_version != version:
                continue
            if item.kind == 'text':
                if row.kind == 'text' and row.content_sha256 == _text_digest(item.text):
                    current[item.id] = row
                    break
            else:
                if (row.kind == 'image' and row.media_id == item.media_id
                        and row.media_kind == item.media_kind):
                    current[item.id] = row
                    break
    return current, stale


def _response(pid, tid, version, digest, *, requested_mode, mode, fallback_reason, items, total,
              duplicates_merged, token_budget, used_tokens):
    return TaskEvidence(project_id=pid, task_id=tid, source_version=version,
        source_fingerprint=digest, mode=mode, requested_mode=requested_mode,
        fallback_reason=fallback_reason, items=items, total=total,
        duplicates_merged=duplicates_merged, token_budget=token_budget, used_tokens=used_tokens)


def _finish_lexical(items, query_tokens, *, requirement_texts, token_budget, limit, settings, requested_mode,
                    fallback_reason, empty=False):
    if empty:
        selected, used = evidence_selection.select_items(items, requirement_texts=[],
            token_budget=token_budget, limit=limit, tokenize=tokens, empty_query=True)
        return selected, len(items), 0, used
    ranked = _lexical_ranked(items, query_tokens)
    content_keys = {item.id: _text_digest(item.text) for item in ranked if item.kind == 'text'}
    deduped, merged = evidence_selection.merge_near_duplicates(ranked, vectors_by_id={},
        content_keys=content_keys, threshold=settings.evidence_near_duplicate_similarity)
    selected, used = evidence_selection.select_items(deduped, requirement_texts=requirement_texts,
        token_budget=token_budget, limit=limit, tokenize=tokens, empty_query=False)
    return selected, len(deduped), merged, used


def _assert_open(db, project):
    from app.services import cooperation_terminations
    termination = cooperation_terminations.record(db, project.id)
    if termination is not None and termination.status == 'terminated':
        raise ApiError(403, 'cooperation_terminated', 'Cooperation terminated; task evidence is closed')


def get(db, actor, wid, pid, tid, q='', limit=12, *, mode='hybrid', token_budget=64000, settings=None):
    project, cooperation, _, task, _ = detail_pages.context(db, actor, wid, pid, tid)
    _assert_open(db, project)
    version = project.source_version
    source = project.current_source_snapshot
    items = candidates(db, project, cooperation, task)
    digest = fingerprint(version, items)
    # READ COMMITTED spans several queries. Reauthorize and rebuild the bounded
    # admission set to reject source/grant/task changes during assembly.
    db.expire_all()
    project, cooperation, _, task, _ = detail_pages.context(db, actor, wid, pid, tid)
    if fingerprint(project.source_version, candidates(db, project, cooperation, task)) != digest:
        raise ApiError(409, 'evidence_source_conflict', 'Task evidence changed; refresh and retry')
    current = db.execute(select(BrandProject.source_version, BrandProject.current_source_snapshot)
        .where(BrandProject.id == pid)).one_or_none()
    if current is None or current.source_version != version or current.current_source_snapshot != source:
        raise ApiError(409, 'evidence_source_conflict', 'Task evidence changed; refresh and retry')
    settings = settings or Settings()
    requested_mode = mode
    raw_query = q.strip()
    query_tokens = tokens(raw_query)
    def final_fence():
        # Reauthorize and rebuild the bounded admission set after any work so a
        # concurrent revocation, termination, shared-media change or approved
        # source update cannot return stale content through any response path.
        db.expire_all()
        project_after, cooperation_after, _, task_after, _ = detail_pages.context(db, actor, wid, pid, tid)
        _assert_open(db, project_after)
        if fingerprint(project_after.source_version,
                       candidates(db, project_after, cooperation_after, task_after)) != digest:
            raise ApiError(409, 'evidence_source_conflict', 'Task evidence changed; refresh and retry')
        current = db.execute(select(BrandProject.source_version, BrandProject.current_source_snapshot)
            .where(BrandProject.id == pid)).one_or_none()
        if current is None or current.source_version != version or current.current_source_snapshot != source:
            raise ApiError(409, 'evidence_source_conflict', 'Task evidence changed; refresh and retry')

    if not raw_query or not query_tokens:
        matched = items if not raw_query else []
        selected, used = evidence_selection.select_items(matched, requirement_texts=[],
            token_budget=token_budget, limit=limit, tokenize=tokens, empty_query=True)
        final_fence()
        result = _response(pid, tid, version, digest, requested_mode=requested_mode,
            mode='lexical_baseline', fallback_reason=None, items=selected,
            total=len(matched), duplicates_merged=0, token_budget=token_budget, used_tokens=used)
        return result

    requirements = _requirement_texts(task, cooperation)
    if requested_mode == 'lexical_baseline':
        selected, total, merged, used = _finish_lexical(items, query_tokens,
            requirement_texts=requirements, token_budget=token_budget, limit=limit,
            settings=settings, requested_mode=requested_mode, fallback_reason=None)
        final_fence()
        return _response(pid, tid, version, digest, requested_mode=requested_mode,
            mode='lexical_baseline', fallback_reason=None, items=selected, total=total,
            duplicates_merged=merged, token_budget=token_budget, used_tokens=used)

    client = EmbeddingClient(settings)
    try:
        query_vectors, fingerprint_value = client.embed_texts([raw_query])
        if fingerprint_value != settings.evidence_embedding_fingerprint or len(query_vectors) != 1:
            raise EmbeddingUnavailable()
        query_vector = query_vectors[0]
    except (EmbeddingUnavailable, ValueError):
        final_fence()
        selected, total, merged, used = _finish_lexical(items, query_tokens,
            requirement_texts=requirements, token_budget=token_budget, limit=limit,
            settings=settings, requested_mode=requested_mode, fallback_reason='embedding_unavailable')
        final_fence()
        return _response(pid, tid, version, digest, requested_mode=requested_mode,
            mode='lexical_baseline', fallback_reason='embedding_unavailable', items=selected,
            total=total, duplicates_merged=merged, token_budget=token_budget, used_tokens=used)

    index_rows, stale = _current_index_rows(db, wid, pid, version,
        settings.evidence_embedding_fingerprint, items)
    if len(index_rows) != len(items):
        final_fence()
        reason = 'source_updated' if stale else 'index_unavailable'
        try:
            from app.services import evidence_index
            evidence_index.enqueue_best_effort(settings, wid, pid, tid)
        except Exception:
            pass
        selected, total, merged, used = _finish_lexical(items, query_tokens,
            requirement_texts=requirements, token_budget=token_budget, limit=limit,
            settings=settings, requested_mode=requested_mode, fallback_reason=reason)
        final_fence()
        return _response(pid, tid, version, digest, requested_mode=requested_mode,
            mode='lexical_baseline', fallback_reason=reason, items=selected, total=total,
            duplicates_merged=merged, token_budget=token_budget, used_tokens=used)

    lexical_weight = settings.evidence_hybrid_lexical_weight
    vector_weight = settings.evidence_hybrid_vector_weight
    ranked = []
    vectors_by_id = {}
    content_keys = {}
    for item in items:
        row = index_rows[item.id]
        vector = [float(value) for value in row.vector]
        overlap = query_tokens & tokens(item.text)
        lexical = round(len(overlap) / len(query_tokens), 6) if overlap else 0.0
        raw_vector = evidence_selection.cosine_similarity(query_vector, vector)
        item.lexical_score = lexical
        item.vector_score = round(raw_vector, 6)
        item.score = round(lexical_weight * lexical + vector_weight * max(0.0, raw_vector), 6)
        vectors_by_id[item.id] = vector
        content_keys[item.id] = (_text_digest(item.text) if item.kind == 'text' else row.content_sha256)
        if overlap or raw_vector >= settings.evidence_vector_min_similarity:
            ranked.append(item)
    ranked = _sort_ranked(ranked)
    deduped, merged = evidence_selection.merge_near_duplicates(ranked, vectors_by_id=vectors_by_id,
        content_keys=content_keys, threshold=settings.evidence_near_duplicate_similarity)
    selected, used = evidence_selection.select_items(deduped, requirement_texts=requirements,
        token_budget=token_budget, limit=limit, tokenize=tokens, empty_query=False)

    final_fence()
    return _response(pid, tid, version, digest, requested_mode=requested_mode,
        mode='hybrid', fallback_reason=None, items=selected, total=len(deduped),
        duplicates_merged=merged, token_budget=token_budget, used_tokens=used)
