"""Q3/Q4 real-PG contract: vector index, hybrid retrieval, fallback, budget and dedupe."""
import base64
import hashlib
from copy import deepcopy
from uuid import UUID, uuid4

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from test_brand import brand_api
from test_catalog import auth, catalog, ok, error
from test_cooperations import cooperation
from test_creator_production import picture, production
from test_detail_pages import page
from test_evidence_embedding_client import FakeServer, unit, DEFAULT_MODEL_FINGERPRINT
from test_catalog_media import image_bytes


def basis(index):
    return unit(index)


def raw_image():
    return image_bytes()


class EmbeddingStub(FakeServer):
    def __init__(self):
        self.text_map = {}
        self.image_map = {}
        self.fail_on_kind = None
        self.fail_all = False
        super().__init__(responder=self._respond)

    def set_text(self, key, vector):
        self.text_map[key.casefold()] = vector

    def set_image(self, data, vector):
        self.image_map[hashlib.sha256(data).hexdigest()] = vector

    def _vector(self, kind, value):
        if kind == 'text':
            lowered = value.casefold()
            for key, vector in self.text_map.items():
                if key in lowered:
                    return vector
            digest = hashlib.sha256(value.encode()).digest()
        else:
            mapped = self.image_map.get(hashlib.sha256(value).hexdigest())
            if mapped is not None:
                return mapped
            digest = hashlib.sha256(value).digest()
        return basis(int.from_bytes(digest[:2], 'big') % 2048)

    def _respond(self, path, payload, server):
        if path != '/embed':
            return 404, {'error': 'not_found'}
        if self.fail_all:
            return 503, {'error': 'down'}
        inputs = payload['inputs']
        vectors = []
        for entry in inputs:
            if self.fail_on_kind == entry['kind']:
                return 503, {'error': 'down'}
            if entry['kind'] == 'text':
                vectors.append(self._vector('text', entry['text']))
            else:
                vectors.append(self._vector('image', base64.b64decode(entry['data_base64'])))
        return 200, {'model_fingerprint': server.fingerprint, 'dimension': 2048, 'vectors': vectors}


@pytest.fixture
def stub():
    with EmbeddingStub() as server:
        yield server


def configure(client, stub, **changes):
    settings = client.app.state.settings
    settings.evidence_embedding_url = stub.url
    settings.evidence_embedding_fingerprint = stub.fingerprint
    for key, value in changes.items():
        setattr(settings, key, value)
    return settings


def build_index(database, client, c):
    from app.services.evidence_index import run_index_build
    return run_index_build(database, client.app.state.settings,
                           UUID(c['cw'].split('/')[-1]), UUID(c['p'].split('/')[-1]), UUID(c['tid']))


def evidence(client, c, **params):
    return client.get(c['page'] + '/evidence', params=params)


def approve_source(database, c, description):
    from app.models import BrandProject
    with database.sessions() as db:
        project = db.get(BrandProject, UUID(c['p'].split('/')[-1]))
        source = deepcopy(project.current_source_snapshot)
        source['product']['description'] = description
        project.current_source_snapshot = source
        project.source_version += 1
        db.commit()


def set_scope(database, c, value):
    from app.models import BrandProject
    with database.sessions() as db:
        db.get(BrandProject, UUID(c['p'].split('/')[-1])).current_scope = value
        db.commit()


def test_hybrid_index_is_idempotent_and_hybrid_differs_from_lexical(client, page, database, stub):
    from app.models import EvidenceEmbedding
    c = page
    raw = raw_image()
    upload = ok(picture(client, c, raw), 201)
    set_scope(database, c, 'Warm studio reference')
    stub.set_text('warm studio', basis(3))
    stub.set_text('warmstudiounique', basis(3))
    stub.set_image(raw, basis(7))
    configure(client, stub)
    first = build_index(database, client, c)
    assert first['inserted'] > 0 and first['duplicates'] == 0
    with database.sessions() as db:
        total = db.scalar(select(func.count()).select_from(EvidenceEmbedding))
    assert total == first['inserted']
    second = build_index(database, client, c)
    assert second['inserted'] == 0 and second['duplicates'] == first['inserted']
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(EvidenceEmbedding)) == total

    row = ok(evidence(client, c, q='warmstudiounique', limit=30))
    assert row['mode'] == 'hybrid' and row['requested_mode'] == 'hybrid' and row['fallback_reason'] is None
    assert row['total'] >= 1
    target = next(item for item in row['items'] if item['id'] == 'project.current_scope')
    assert target['lexical_score'] == 0.0 and target['vector_score'] == 1.0
    assert target['selection_reason'] in {'requirement_coverage', 'relevance'}
    assert target['estimated_tokens'] > 0 and target['source_version'] == row['source_version']
    assert {'merged_ids', 'duplicate_count', 'lexical_score', 'vector_score', 'estimated_tokens', 'selection_reason'} <= set(target)
    assert row['duplicates_merged'] == sum(item['duplicate_count'] for item in row['items'])
    assert row['token_budget'] == 64000 and 0 < row['used_tokens'] <= row['token_budget']

    lexical = ok(evidence(client, c, q='warmstudiounique', mode='lexical_baseline', limit=30))
    assert lexical['mode'] == 'lexical_baseline' and lexical['requested_mode'] == 'lexical_baseline'
    assert lexical['fallback_reason'] is None and lexical['items'] == []
    lexical_match = ok(evidence(client, c, q='warm studio', mode='lexical_baseline', limit=30))
    entry = next(item for item in lexical_match['items'] if item['id'] == 'project.current_scope')
    assert entry['vector_score'] is None and entry['score'] == entry['lexical_score']

    images = [item for item in ok(evidence(client, c, limit=30))['items'] if item['kind'] == 'image']
    assert any(item['media_id'] == upload['id'] for item in images)
    assert all(item['vector_score'] is None for item in images)  # empty query is the Q1 listing baseline


def test_hybrid_fallback_reasons_are_explicit_and_lexical_still_works(client, page, database, stub):
    c = page
    ok(picture(client, c), 201)
    row = ok(evidence(client, c, q='Private'))
    assert row['mode'] == 'lexical_baseline' and row['requested_mode'] == 'hybrid'
    assert row['fallback_reason'] == 'embedding_unavailable'
    assert any(item['id'] == 'task.title' for item in row['items'])

    configure(client, stub)
    row = ok(evidence(client, c, q='Private'))
    assert row['mode'] == 'lexical_baseline' and row['fallback_reason'] == 'index_unavailable'
    assert any(item['id'] == 'task.title' for item in row['items'])

    build_index(database, client, c)
    row = ok(evidence(client, c, q='Private'))
    assert row['mode'] == 'hybrid' and row['fallback_reason'] is None
    assert all(item['vector_score'] is not None for item in row['items'])
    stub.fail_all = True
    row = ok(evidence(client, c, q='Private'))
    assert row['mode'] == 'lexical_baseline' and row['fallback_reason'] == 'embedding_unavailable'
    assert any(item['id'] == 'task.title' for item in row['items'])
    explicit = ok(evidence(client, c, q='Private', mode='lexical_baseline'))
    assert explicit['mode'] == 'lexical_baseline' and explicit['fallback_reason'] is None
    # Empty query/list mode does not require the model or index.
    empty = ok(evidence(client, c))
    assert empty['mode'] == 'lexical_baseline' and empty['fallback_reason'] is None


def test_source_update_fingerprint_and_digest_mismatch_exclude_old_vectors(client, page, database, stub):
    from app.models import EvidenceEmbedding, CreatorProductionTask
    c = page
    ok(picture(client, c), 201)
    configure(client, stub)
    build_index(database, client, c)
    approve_source(database, c, 'Revised approved material')
    row = ok(evidence(client, c, q='Private'))
    assert row['mode'] == 'lexical_baseline' and row['fallback_reason'] == 'source_updated'
    assert row['requested_mode'] == 'hybrid' and row['source_version'] == 2
    assert all(item['source_version'] == 2 and item['vector_score'] is None for item in row['items'])
    build_index(database, client, c)
    assert ok(evidence(client, c, q='Private'))['mode'] == 'hybrid'

    # A changed model fingerprint must not reuse rows built by another model.
    stub.fingerprint = 'c' * 64
    configure(client, stub)
    row = ok(evidence(client, c, q='Private'))
    assert row['mode'] == 'lexical_baseline' and row['fallback_reason'] == 'index_unavailable'
    assert all(item['vector_score'] is None for item in row['items'])
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(EvidenceEmbedding)) > 0

    # Same source_version but changed content digest is not current either.
    stub.fingerprint = DEFAULT_MODEL_FINGERPRINT
    configure(client, stub)
    with database.sessions() as db:
        t = db.get(CreatorProductionTask, UUID(c['tid']))
        t.title = 'Changed task title without source bump'
        db.commit()
    row = ok(evidence(client, c, q='Private'))
    assert row['mode'] == 'lexical_baseline' and row['fallback_reason'] == 'index_unavailable'


def test_shared_revoke_and_wrong_scope_never_return_unauthorized_content(client, page, database, stub):
    from app.models import CooperationMedia, Media, CreatorProductionUpload
    from app.services import catalog_media, evidence_index
    c = page
    upload = ok(picture(client, c, image_bytes(size=(20, 12))), 201)
    with database.sessions() as db:
        shared = db.get(Media, UUID(c['images'][0]['id']))
        shared_bytes = catalog_media.read(shared, client.app.state.settings.catalog_storage_dir)
        upload_bytes = catalog_media.read(db.get(CreatorProductionUpload, UUID(upload['id'])),
                                           client.app.state.settings.catalog_storage_dir)
    stub.set_image(shared_bytes, basis(5))
    stub.set_image(upload_bytes, basis(9))
    stub.set_text('sharedsemantic', basis(5))
    configure(client, stub)
    build_index(database, client, c)
    before = ok(evidence(client, c, q='sharedsemantic', limit=30))
    shared_item = next(item for item in before['items'] if item['media_id'] == c['images'][0]['id'])
    assert shared_item['media_kind'] == 'shared' and shared_item['vector_score'] == 1.0
    with database.sessions() as db:
        grant = db.scalar(select(CooperationMedia).where(CooperationMedia.media_id == UUID(c['images'][0]['id'])))
        db.delete(grant)
        db.commit()
    after = ok(evidence(client, c, q='sharedsemantic', limit=30))
    assert after['mode'] == 'hybrid' and after['fallback_reason'] is None
    assert c['images'][0]['id'] not in str(after)
    assert not any(item['media_id'] == c['images'][0]['id'] for item in after['items'])

    with pytest.raises(RuntimeError, match='evidence_index_not_found'):
        evidence_index.run_index_build(database, client.app.state.settings,
                                       UUID(c['bw'].split('/')[-1]), UUID(c['p'].split('/')[-1]), UUID(c['tid']))
    with pytest.raises(RuntimeError, match='evidence_index_not_found'):
        evidence_index.run_index_build(database, client.app.state.settings,
                                       UUID(c['cw'].split('/')[-1]), UUID(c['p'].split('/')[-1]), uuid4())


def test_concurrent_shared_revoke_during_embedding_rejects_mixed_response(client, page, database, stub, monkeypatch):
    from app.models import CooperationMedia, Media
    from app.services import task_evidence as service
    c = page
    stub.set_text('concurrentsemantic', basis(5))
    configure(client, stub)
    build_index(database, client, c)
    original = service.EmbeddingClient.embed_texts
    def revoke_during_query(self, texts, **kwargs):
        vectors, fingerprint_value = original(self, texts, **kwargs)
        with database.sessions() as db:
            grant = db.scalar(select(CooperationMedia).where(
                CooperationMedia.media_id == UUID(c['images'][0]['id'])))
            if grant is not None:
                db.delete(grant)
                db.commit()
        return vectors, fingerprint_value
    monkeypatch.setattr(service.EmbeddingClient, 'embed_texts', revoke_during_query)
    error(evidence(client, c, q='concurrentsemantic'), 409, 'evidence_source_conflict')


@pytest.mark.parametrize('branch', ['embedding_unavailable', 'index_unavailable'])
def test_concurrent_shared_revoke_during_fallback_is_rejected(client, page, database, stub, monkeypatch, branch):
    from app.evidence_embedding_client import EmbeddingUnavailable
    from app.models import CooperationMedia
    from app.services import task_evidence as service
    c = page
    if branch == 'index_unavailable':
        configure(client, stub)
    original = service.EmbeddingClient.embed_texts
    def revoke_during_query(self, texts, **kwargs):
        if branch == 'index_unavailable':
            vectors, fingerprint_value = original(self, texts, **kwargs)
        with database.sessions() as db:
            grant = db.scalar(select(CooperationMedia).where(
                CooperationMedia.media_id == UUID(c['images'][0]['id'])))
            assert grant is not None
            db.delete(grant)
            db.commit()
        if branch == 'embedding_unavailable':
            raise EmbeddingUnavailable()
        return vectors, fingerprint_value
    monkeypatch.setattr(service.EmbeddingClient, 'embed_texts', revoke_during_query)
    error(evidence(client, c, q='fallbacksemantic'), 409, 'evidence_source_conflict')


def test_image_batching_respects_request_byte_cap_and_count(monkeypatch):
    from app.services import evidence_index
    entries = [{'data': b'x' * 6, 'mime_type': 'image/png'} for _ in range(5)]
    monkeypatch.setattr(evidence_index, 'MAX_IMAGE_REQUEST_BYTES', 10)
    monkeypatch.setattr(evidence_index, 'IMAGE_BATCH', 8)
    batches = list(evidence_index._image_batches(entries))
    assert [len(batch) for batch in batches] == [1, 1, 1, 1, 1]
    entries = [{'data': b'x' * 4, 'mime_type': 'image/png'} for _ in range(5)]
    monkeypatch.setattr(evidence_index, 'IMAGE_BATCH', 2)
    batches = list(evidence_index._image_batches(entries))
    assert [len(batch) for batch in batches] == [2, 2, 1]


def test_nonempty_evidence_embedding_downgrade_refuses_data_loss(client, page, database, stub):
    from _migration_head import run_revision
    from sqlalchemy import inspect, text
    c = page
    ok(picture(client, c), 201)
    configure(client, stub)
    built = build_index(database, client, c)
    assert built['inserted'] > 0
    with pytest.raises(RuntimeError, match='Preserve task evidence vectors before downgrade'):
        with database.engine.begin() as conn:
            run_revision(conn, '0036_evidence_embeddings', 'downgrade')
    with database.engine.begin() as conn:
        assert 'evidence_embedding' in inspect(conn).get_table_names()
        assert conn.scalar(text('SELECT count(*) FROM evidence_embedding')) == built['inserted']
        conn.execute(text('DELETE FROM evidence_embedding'))
        run_revision(conn, '0036_evidence_embeddings', 'downgrade')
        assert 'evidence_embedding' not in inspect(conn).get_table_names()
        run_revision(conn, '0036_evidence_embeddings', 'upgrade')
        assert 'evidence_embedding' in inspect(conn).get_table_names()


def test_worker_failure_leaves_no_partial_index_and_success_is_atomic(client, page, database, stub, monkeypatch):
    from app.models import EvidenceEmbedding
    from app.services import catalog_media
    c = page
    ok(picture(client, c), 201)
    configure(client, stub)
    stub.fail_on_kind = 'image'
    with pytest.raises(RuntimeError, match='evidence_index_unavailable'):
        build_index(database, client, c)
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(EvidenceEmbedding)) == 0
    stub.fail_on_kind = None
    original = catalog_media.read
    def broken_read(*args):
        raise RuntimeError('private storage failure')
    monkeypatch.setattr(catalog_media, 'read', broken_read)
    with pytest.raises(RuntimeError, match='evidence_index_unavailable'):
        build_index(database, client, c)
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(EvidenceEmbedding)) == 0
    monkeypatch.setattr(catalog_media, 'read', original)
    assert build_index(database, client, c)['inserted'] > 0


def test_near_duplicate_merge_is_display_only_and_rechecks_media_authorization(client, page, database, stub):
    from app.models import CreatorProductionUpload, BrandProject
    from app.services import catalog_media
    c = page
    raw = image_bytes(size=(20, 12))
    first = ok(picture(client, c, raw), 201)
    second = ok(picture(client, c, raw), 201)
    with database.sessions() as db:
        db.get(CreatorProductionUpload, UUID(first['id'])).filename = 'alpha-unique.png'
        db.get(CreatorProductionUpload, UUID(second['id'])).filename = 'beta-unique.png'
        stored = catalog_media.read(db.get(CreatorProductionUpload, UUID(first['id'])),
                                    client.app.state.settings.catalog_storage_dir)
        assert stored == catalog_media.read(db.get(CreatorProductionUpload, UUID(second['id'])),
                                           client.app.state.settings.catalog_storage_dir)
        db.commit()
    stub.set_image(stored, basis(11))
    stub.set_text('duplicatephotoquery', basis(11))
    configure(client, stub)
    build_index(database, client, c)
    row = ok(evidence(client, c, q='duplicatephotoquery', limit=30))
    assert row['mode'] == 'hybrid' and row['total'] == 1 and row['duplicates_merged'] == 1
    assert len(row['items']) == 1 and row['items'][0]['media_id'] in {first['id'], second['id']}
    primary = row['items'][0]
    assert len(primary['merged_ids']) == 1 and primary['duplicate_count'] == 1
    other = next(item_id for item_id in (first['id'], second['id']) if item_id != primary['media_id'])
    assert primary['merged_ids'] == [f'image.upload.{other}']
    # Move the merged duplicate out of this project: it must not be authorized or shown.
    from test_brand import partner_data, brief_data
    auth(client, c['bt'])
    with database.sessions() as db:
        original = db.get(BrandProject, UUID(c['p'].split('/')[-1]))
        brand = {'id': str(original.brand_id)}
    partner = ok(client.post(c['base'] + '/partners', json=partner_data()), 201)
    brief = ok(client.post(c['base'] + '/briefs', json=brief_data(brand)), 201)
    bp = c['base'] + '/briefs/' + brief['id']
    brief = ok(client.patch(bp, json={'version': 1, 'status': 'ready'}))
    proposal = ok(client.post(bp + '/proposals', json={'partner_id': partner['id'], 'amount_minor': 1,
        'due_date': '2028-03-31', 'notes': ''}), 201)
    other_project = ok(client.post(bp + '/start-project', json={'version': brief['version'],
        'proposal_id': proposal['id'], 'proposal_version': proposal['version']}))
    with database.sessions() as db:
        db.get(CreatorProductionUpload, UUID(other)).project_id = UUID(other_project['id'])
        db.commit()
    auth(client, c['ct'])
    after = ok(evidence(client, c, q='duplicatephotoquery', limit=30))
    assert after['total'] == 1 and after['duplicates_merged'] == 0
    assert after['items'][0]['media_id'] == primary['media_id'] and after['items'][0]['merged_ids'] == []
    assert other not in str(after)


def test_token_budget_preserves_long_requirement_tail_and_never_truncates(client, page, database, stub):
    from app.models import Cooperation
    from app.services.evidence_selection import estimate_tokens
    c = page
    tail = '尾标记' + '关键要求' * 3
    value = ''.join(chr(0x4e00 + (index % 200)) for index in range(3700)) + tail
    with database.sessions() as db:
        cooperation = db.get(Cooperation, UUID(c['row']['id']))
        brief = deepcopy(cooperation.shared_brief)
        brief['requirements'] = value
        cooperation.shared_brief = brief
        db.commit()
    stub.set_text(tail, basis(100))
    configure(client, stub)
    build_index(database, client, c)
    row = ok(evidence(client, c, q=tail, limit=30, token_budget=100000))
    assert row['mode'] == 'hybrid'
    tail_item = next(item for item in row['items'] if item['id'].startswith('shared_brief.requirements.part'))
    assert tail in tail_item['text']
    budget = tail_item['estimated_tokens'] + 10
    tight = ok(evidence(client, c, q=tail, limit=30, token_budget=budget))
    assert tight['total'] >= 1 and tight['used_tokens'] <= budget
    selected = next(item for item in tight['items'] if item['id'] == tail_item['id'])
    assert tail in selected['text'] and len(selected['text']) == len(tail_item['text'])
    assert selected['selection_reason'] == 'requirement_coverage'
    assert tight['token_budget'] == budget
    empty = ok(evidence(client, c, q=tail, limit=30, token_budget=500))
    assert empty['items'] == [] and empty['total'] >= 1 and empty['used_tokens'] == 0
    assert estimate_tokens(tail_item['text']) == tail_item['estimated_tokens']


@pytest.mark.parametrize('params', [{'mode': 'multimodal'}, {'token_budget': 499}, {'token_budget': 100001},
                                    {'token_budget': 'abc'}, {'token_budget': True}])
def test_hybrid_query_parameters_are_bounded(client, page, params):
    error(evidence(client, page, **params), 422, 'invalid_input')


def test_evidence_embedding_table_constraints_and_worker_contract(database, page, client):
    from app.models import EvidenceEmbedding
    from app.worker import create_worker
    from app.config import Settings
    c = page
    project_id = UUID(c['p'].split('/')[-1])
    workspace_id = UUID(c['cw'].split('/')[-1])
    valid = dict(workspace_id=workspace_id, project_id=project_id, evidence_id='test.text', kind='text',
                 source_version=1, content_sha256='a' * 64, model_fingerprint='b' * 64, vector=[0.0] * 2048)
    with database.sessions() as db:
        db.add(EvidenceEmbedding(**valid))
        db.commit()
        db.add(EvidenceEmbedding(**valid))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
        for bad in (
            {**valid, 'evidence_id': 'bad.text', 'content_sha256': 'short'},
            {**valid, 'evidence_id': 'bad.vector', 'vector': [0.0] * 2047},
            {**valid, 'evidence_id': 'bad.image', 'kind': 'image'},
            {**valid, 'evidence_id': 'bad.version', 'source_version': 0},
        ):
            with pytest.raises(IntegrityError), db.begin_nested():
                db.add(EvidenceEmbedding(**bad))
                db.flush()
    worker = create_worker(Settings())
    task = worker.tasks.get('bcp.evidence.index')
    assert task is not None and task.name == 'bcp.evidence.index'
    assert task.soft_time_limit > 0 and task.time_limit > task.soft_time_limit
    with pytest.raises(ValueError, match='invalid_evidence_index_job'):
        task.run('not-a-uuid', str(project_id), str(UUID(c['tid'])))


def test_evidence_index_enqueue_payload_and_safe_retry(client, page, database, monkeypatch):
    from celery import Celery
    from celery.exceptions import Retry
    from app.services import evidence_index
    from app.services.worker_runtime import SafeRedisBackend, SafeWorkerFormatter
    from app.config import Settings
    from app.worker import create_worker
    import logging
    import json
    c = page
    workspace_id = c['cw'].split('/')[-1]
    project_id = c['p'].split('/')[-1]
    tid = str(UUID(c['tid']))
    settings = Settings(worker_enabled=True, redis_url='redis://localhost:6379/0')
    captured = []
    def send(self, name, **kwargs):
        captured.append((name, kwargs))
        return type('Result', (), {'id': 'task-1'})()
    monkeypatch.setattr(Celery, 'send_task', send)
    assert evidence_index.enqueue_best_effort(settings, workspace_id, project_id, tid) == 'task-1'
    assert captured == [('bcp.evidence.index', {
        'kwargs': {'workspace_id': workspace_id, 'project_id': project_id, 'task_id': tid},
        'queue': 'bcp.maintenance', 'retry': False})]
    assert evidence_index.enqueue_best_effort(settings, 'bad', project_id, tid) is None
    worker = create_worker(settings)
    try:
        task = worker.tasks['bcp.evidence.index']
        def unavailable(*args):
            raise RuntimeError('evidence_index_unavailable')
        monkeypatch.setattr(evidence_index, 'run_index_build', unavailable)
        task.push_request(retries=0, called_directly=False, is_eager=True)
        try:
            with pytest.raises(Retry) as error:
                task.run(workspace_id, project_id, tid)
            assert str(error.value.exc) == 'evidence_index_unavailable'
        finally:
            task.pop_request()
        formatter = SafeWorkerFormatter()
        record = logging.LogRecord('app.services.evidence_index', logging.WARNING, '/private/path', 1,
                                   'evidence_index_enqueue_deferred', (), None)
        assert json.loads(formatter.format(record))['event'] == 'evidence_index_enqueue_deferred'
        backend = worker.backend
        assert isinstance(backend, SafeRedisBackend)
    finally:
        worker.close()
