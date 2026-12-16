"""Bounded text/filename lexical evidence; no image understanding or stored index."""
import hashlib
import json
import re

from sqlalchemy import select

from app.evidence_schemas import EvidenceItem, TaskEvidence
from app.errors import ApiError
from app.models import BrandDeliverable, BrandProject, CreatorProductionUpload
from app.services import detail_pages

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


def get(db, actor, wid, pid, tid, q='', limit=12):
    project, cooperation, _, task, _ = detail_pages.context(db, actor, wid, pid, tid)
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
    query = tokens(q.strip())
    if q.strip():
        ranked = []
        for item in items:
            overlap = query & tokens(item.text)
            if overlap:
                item.score = round(len(overlap) / len(query), 6)
                ranked.append(item)
        items = sorted(ranked, key=lambda item: (-item.score, item.id))
    return TaskEvidence(project_id=pid, task_id=tid, source_version=version,
        source_fingerprint=digest, items=items[:limit], total=len(items))
