"""Worker-side task evidence vector indexing.

All candidates come from the same Q1 allowlist builder; vectors are committed
only after every text/image candidate has been embedded successfully.
"""
import hashlib
import logging
import time
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.evidence_embedding_client import EmbeddingClient, EmbeddingUnavailable, EXPECTED_DIMENSION, MAX_IMAGE_REQUEST_BYTES
from app.models import BrandDeliverable, BrandProject, Cooperation, CreatorProductionTask, CreatorProductionUpload, EvidenceEmbedding, EvidenceIndexRun
from app.services import catalog_media, detail_pages, task_evidence

TEXT_BATCH = 32
IMAGE_BATCH = 8


def _image_batches(entries):
    batch = []
    raw_bytes = 0
    for entry in entries:
        length = len(entry['data'])
        if batch and (len(batch) >= IMAGE_BATCH or raw_bytes + length > MAX_IMAGE_REQUEST_BYTES):
            yield batch
            batch = []
            raw_bytes = 0
        batch.append(entry)
        raw_bytes += length
    if batch:
        yield batch


def validate_job(workspace_id, project_id, task_id):
    try:
        values = tuple(UUID(str(value)) for value in (workspace_id, project_id, task_id))
    except (ValueError, TypeError, AttributeError):
        raise ValueError('invalid_evidence_index_job') from None
    return values


def _context(db, workspace_id, project_id, task_id):
    cooperation = db.scalar(select(Cooperation).where(
        Cooperation.creator_workspace_id == workspace_id,
        Cooperation.project_id == project_id,
        Cooperation.status == 'confirmed',
    ))
    if cooperation is None:
        raise RuntimeError('evidence_index_not_found')
    project = db.scalar(select(BrandProject).where(BrandProject.id == project_id))
    task = db.scalar(select(CreatorProductionTask).where(
        CreatorProductionTask.id == task_id, CreatorProductionTask.project_id == project_id))
    delivery = db.get(BrandDeliverable, task.deliverable_id) if task else None
    if (project is None or task is None or delivery is None
            or delivery.content_type != 'detail_page'):
        raise RuntimeError('evidence_index_not_found')
    return project, cooperation, task


def _read_candidates(database, settings, workspace_id, project_id, task_id):
    try:
        with database.sessions() as db:
            project, cooperation, task = _context(db, workspace_id, project_id, task_id)
            items = task_evidence.candidates(db, project, cooperation, task)
            digest = task_evidence.fingerprint(project.source_version, items)
            shared = {row.id: row for row in detail_pages.shared_images(db, cooperation)}
            upload_ids = [item.media_id for item in items
                          if item.kind == 'image' and item.media_kind == 'upload']
            uploads = {row.id: row for row in db.scalars(select(CreatorProductionUpload).where(
                CreatorProductionUpload.project_id == project.id,
                CreatorProductionUpload.id.in_(upload_ids)))}
            prepared = []
            for item in items:
                if item.kind == 'text':
                    content_sha = hashlib.sha256(item.text.encode('utf-8')).hexdigest()
                    prepared.append({'item': item, 'content_sha256': content_sha, 'text': item.text})
                else:
                    row = shared.get(item.media_id) if item.media_kind == 'shared' else uploads.get(item.media_id)
                    if row is None:
                        raise RuntimeError('evidence_index_unavailable')
                    data = catalog_media.read(row, settings.catalog_storage_dir)
                    prepared.append({'item': item, 'content_sha256': hashlib.sha256(data).hexdigest(),
                                     'data': data, 'mime_type': row.mime_type})
            return project.source_version, digest, prepared
    except RuntimeError as error:
        if str(error) in {'evidence_index_not_found', 'evidence_index_unavailable'}:
            raise
        raise RuntimeError('evidence_index_unavailable') from None
    except Exception:
        raise RuntimeError('evidence_index_unavailable') from None


def _encode(settings, prepared):
    client = EmbeddingClient(settings)
    if not client.enabled:
        raise RuntimeError('evidence_index_unavailable')
    try:
        vectors = []
        text_entries = [entry for entry in prepared if entry['item'].kind == 'text']
        image_entries = [entry for entry in prepared if entry['item'].kind == 'image']
        text_vectors = []
        for start in range(0, len(text_entries), TEXT_BATCH):
            batch = text_entries[start:start + TEXT_BATCH]
            result, _ = client.embed_texts([entry['text'] for entry in batch], index=True)
            text_vectors.extend(result)
        image_vectors = []
        for batch in _image_batches(image_entries):
            result, _ = client.embed_images([(entry['data'], entry['mime_type']) for entry in batch])
            image_vectors.extend(result)
        text_iter = iter(text_vectors)
        image_iter = iter(image_vectors)
        for entry in prepared:
            vector = next(text_iter) if entry['item'].kind == 'text' else next(image_iter)
            if len(vector) != EXPECTED_DIMENSION:
                raise EmbeddingUnavailable()
            vectors.append(vector)
        return vectors
    except EmbeddingUnavailable:
        raise RuntimeError('evidence_index_unavailable') from None
    except Exception:
        raise RuntimeError('evidence_index_unavailable') from None


def _record_run(database, workspace_id, project_id, task_id, status, failure_code, latency_ms, candidates):
    try:
        with database.sessions() as db:
            db.add(EvidenceIndexRun(workspace_id=workspace_id, project_id=project_id, task_id=task_id,
                status=status, failure_code=failure_code, latency_ms=max(0, int(latency_ms)),
                candidates=max(0, int(candidates))))
            db.commit()
    except Exception:
        logging.getLogger(__name__).warning('evidence_index_run_record_deferred')


def run_index_build(database, settings, workspace_id, project_id, task_id):
    workspace_id, project_id, task_id = validate_job(workspace_id, project_id, task_id)
    started = time.monotonic()
    try:
        result = _run_index_build(database, settings, workspace_id, project_id, task_id)
    except RuntimeError as error:
        code = str(error) if str(error) in {'evidence_index_not_found', 'evidence_index_unavailable'} else 'evidence_index_unavailable'
        _record_run(database, workspace_id, project_id, task_id, 'failed', code,
                    round((time.monotonic() - started) * 1000), 0)
        raise RuntimeError(code) from None
    except Exception:
        _record_run(database, workspace_id, project_id, task_id, 'failed', 'evidence_index_unavailable',
                    round((time.monotonic() - started) * 1000), 0)
        raise RuntimeError('evidence_index_unavailable') from None
    _record_run(database, workspace_id, project_id, task_id, 'succeeded', None,
                round((time.monotonic() - started) * 1000), result['candidates'])
    return result


def _run_index_build(database, settings, workspace_id, project_id, task_id):
    version, digest, prepared = _read_candidates(database, settings, workspace_id, project_id, task_id)
    vectors = _encode(settings, prepared)
    if len(vectors) != len(prepared):
        raise RuntimeError('evidence_index_unavailable')
    try:
        with database.sessions() as db:
            project, cooperation, task = _context(db, workspace_id, project_id, task_id)
            current_items = task_evidence.candidates(db, project, cooperation, task)
            if (project.source_version != version
                    or task_evidence.fingerprint(project.source_version, current_items) != digest):
                raise RuntimeError('evidence_index_unavailable')
            rows = []
            for entry, vector in zip(prepared, vectors):
                item = entry['item']
                rows.append({
                    'workspace_id': workspace_id,
                    'project_id': project_id,
                    'evidence_id': item.id,
                    'kind': item.kind,
                    'source_version': version,
                    'media_id': item.media_id,
                    'media_kind': item.media_kind,
                    'content_sha256': entry['content_sha256'],
                    'model_fingerprint': settings.evidence_embedding_fingerprint,
                    'vector': vector,
                    'vector_dimension': EXPECTED_DIMENSION,
                })
            inserted = 0
            if rows:
                statement = insert(EvidenceEmbedding).values(rows).on_conflict_do_nothing(
                    index_elements=['workspace_id', 'project_id', 'evidence_id', 'source_version',
                                    'content_sha256', 'model_fingerprint']).returning(EvidenceEmbedding.id)
                inserted = len(db.execute(statement).all())
            db.commit()
            return {
                'candidates': len(rows),
                'inserted': inserted,
                'duplicates': len(rows) - inserted,
                'text_items': sum(1 for entry in prepared if entry['item'].kind == 'text'),
                'image_items': sum(1 for entry in prepared if entry['item'].kind == 'image'),
                'source_version': version,
                'model_fingerprint': settings.evidence_embedding_fingerprint,
            }
    except RuntimeError as error:
        if str(error) in {'evidence_index_not_found', 'evidence_index_unavailable'}:
            raise
        raise RuntimeError('evidence_index_unavailable') from None
    except Exception:
        raise RuntimeError('evidence_index_unavailable') from None


def enqueue_best_effort(settings, workspace_id, project_id, task_id):
    if not settings.worker_enabled:
        return None
    try:
        workspace_id, project_id, task_id = validate_job(workspace_id, project_id, task_id)
        from app.worker import create_worker
        worker = create_worker(settings)
        try:
            return worker.send_task('bcp.evidence.index', kwargs={
                'workspace_id': str(workspace_id), 'project_id': str(project_id), 'task_id': str(task_id),
            }, queue='bcp.maintenance', retry=False).id
        finally:
            worker.close()
    except Exception:
        logging.getLogger(__name__).warning('evidence_index_enqueue_deferred')
        return None
