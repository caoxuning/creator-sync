"""Q5 real-PostgreSQL contract: block generation authorization, fencing, idempotency and output rules."""
import hashlib
import json
from copy import deepcopy
from threading import Event, Thread, Timer
from uuid import UUID, uuid4

import pytest
from sqlalchemy import func, inspect, select, text
from sqlalchemy.exc import IntegrityError

from test_brand import brand_api
from test_catalog import auth, catalog, error, join, ok
from test_cooperations import cooperation
from test_creator_production import production, task, picture
from test_detail_pages import content, page, save as save_draft, view
from test_page_generation_client import GenerationFakeServer, DEFAULT_GENERATION_FINGERPRINT


def decode_block(prompt):
    marker = '原始区块 JSON：\n'
    start = prompt.index(marker) + len(marker)
    value, _ = json.JSONDecoder().raw_decode(prompt[start:])
    return value


def default_output(payload):
    block = decode_block(payload['messages'][-1]['content'])
    result = deepcopy(block)
    if result['type'] == 'heading':
        result['text'] = ('（建议）' + result['text'])[:120]
    elif result['type'] == 'text':
        result['text'] = '（建议）' + result['text'][:200]
    elif result['type'] == 'image':
        result['alt'] = (result['alt'] + '（建议替代）')[:200]
        result['caption'] = (result['caption'] + '（建议说明）')[:500]
    elif result['type'] == 'parameters':
        if result['rows']:
            result['rows'][0]['value'] = (result['rows'][0]['value'] + '（建议）')[:300]
        else:
            result['rows'] = [{'key': '说明', 'value': '以证据为准', 'unit': ''}]
    return json.dumps(result, ensure_ascii=False)


class GenerationStub(GenerationFakeServer):
    def __init__(self):
        self.fail_mode = None
        self.custom_text = ''
        self.started = None
        self.release = None
        self.hook = None
        super().__init__(responder=self._respond)

    def _respond(self, path, payload, server):
        if self.started is not None:
            self.started.set()
        if self.release is not None:
            self.release.wait(timeout=15)
        if self.hook is not None:
            self.hook(payload)
        if self.fail_mode == 'down':
            return 503, {'error': 'generation_failed'}
        if self.fail_mode == 'invalid_response':
            return 200, {'model_fingerprint': server.fingerprint, 'text': 'missing fields'}
        if self.fail_mode == 'not_json':
            return 200, {'model_fingerprint': server.fingerprint, 'text': '不是 JSON',
                         'prompt_tokens': 10, 'completion_tokens': 3, 'latency_ms': 5, 'finish_reason': 'stop'}
        text = self.custom_text if self.fail_mode == 'custom' else default_output(payload)
        return 200, {'model_fingerprint': server.fingerprint, 'text': text,
                     'prompt_tokens': 20, 'completion_tokens': 12, 'latency_ms': 7, 'finish_reason': 'stop'}


@pytest.fixture
def gen():
    with GenerationStub() as server:
        yield server


def configure(client, gen, **changes):
    settings = client.app.state.settings
    settings.page_generation_url = gen.url
    settings.page_generation_fingerprint = gen.fingerprint
    settings.page_generation_timeout_seconds = 2
    settings.page_generation_evidence_mode = 'lexical_baseline'
    settings.page_generation_task_limit = 20
    for key, value in changes.items():
        setattr(settings, key, value)
    return settings


def block_of(c, kind):
    return deepcopy(next(block for block in content(c)['blocks'] if block['type'] == kind))


def counts(client, c):
    row = view(client, c)
    return {key: row[key] for key in ('version', 'task_version', 'project_version', 'source_version')}


def request_data(client, c, gen=None, *, block=None, instruction='请依据证据改写得更简洁准确', **settings):
    if gen is not None:
        configure(client, gen, **settings)
    return {'request_id': str(uuid4()), 'instruction': instruction,
            'block': block or block_of(c, 'text'), **counts(client, c)}


def prepare(client, c, gen=None, **settings):
    ok(save_draft(client, c))
    return request_data(client, c, gen, **settings)


def post_generate(client, c, data, block_id=None):
    block = data.get('block') if isinstance(data, dict) else None
    identifier = block_id or (block or {}).get('id') or str(uuid4())
    return client.post(c['page'] + '/blocks/' + identifier + '/generate', json=data)


def generation_rows(database):
    from app.models import PageBlockGeneration
    with database.sessions() as db:
        return list(db.scalars(select(PageBlockGeneration).order_by(PageBlockGeneration.created_at)))


def test_generation_success_is_idempotent_and_writes_no_page_content(client, page, database, gen):
    from app.models import AuditEvent, PageBlockGeneration
    c = page
    data = prepare(client, c, gen)
    before = view(client, c)
    response = ok(post_generate(client, c, data))
    assert set(response) == {'request_id', 'block'}
    assert response['request_id'] == data['request_id']
    assert response['block']['id'] == data['block']['id'] and response['block']['type'] == 'text'
    assert response['block']['text'].startswith('（建议）') and response['block']['text'] != data['block']['text']
    assert view(client, c) == before
    assert len(gen.requests) == 1
    with database.sessions() as db:
        rows = list(db.scalars(select(PageBlockGeneration)))
        assert len(rows) == 1
        row = rows[0]
        assert row.status == 'succeeded' and row.block_type == 'text' and row.failure_code is None
        assert row.model_fingerprint == DEFAULT_GENERATION_FINGERPRINT
        assert row.proposal == response
        assert len(row.payload_sha256) == 64
        assert not hasattr(row, 'request_payload')
        assert row.evidence_meta['source_version'] == before['source_version']
        assert row.evidence_meta['mode'] == 'lexical_baseline'
        assert all(set(item) >= {'id', 'kind', 'score'} for item in row.evidence_meta['items'])
        assert all('text' not in item and 'title' not in item for item in row.evidence_meta['items'])
        assert row.latency_ms is not None and row.prompt_tokens == 20 and row.completion_tokens == 12
        audits = list(db.scalars(select(AuditEvent).where(AuditEvent.action == 'page.block.generate')))
        assert len(audits) == 1
        details = json.dumps(audits[0].details, ensure_ascii=False)
        assert '请依据证据改写得更简洁准确' not in details
        assert '（建议）' not in details and 'Private task' not in details
        assert set(audits[0].details) <= {'project_id', 'task_id', 'block_id', 'generation_id', 'request_id',
                                          'evidence_mode', 'evidence_count', 'fallback_reason', 'latency_ms',
                                          'prompt_tokens', 'completion_tokens'}

    replay = ok(post_generate(client, c, data))
    assert replay == response and len(gen.requests) == 1 and len(generation_rows(database)) == 1
    settings = client.app.state.settings
    settings.page_generation_fingerprint = 'a' * 64
    error(post_generate(client, c, data), 409, 'page_generation_request_conflict')
    settings.page_generation_fingerprint = gen.fingerprint
    conflict = post_generate(client, c, {**data, 'instruction': '不同指令'})
    error(conflict, 409, 'page_generation_request_conflict')
    assert len(gen.requests) == 1


def test_missing_service_versions_source_and_payload_validation(client, page, database, gen):
    from app.models import BrandProject
    c = page
    ok(save_draft(client, c))
    base = request_data(client, c)
    error(post_generate(client, c, base), 503, 'page_generation_unavailable')
    assert generation_rows(database) == []
    configure(client, gen)
    for field, code in [('version', 'page_version_conflict'), ('task_version', 'page_version_conflict'),
                        ('project_version', 'page_version_conflict'), ('source_version', 'page_source_conflict')]:
        error(post_generate(client, c, {**base, field: 999}), 409, code)
    for change in [{'extra': 'x'}, {'instruction': ' '}, {'instruction': 'x' * 2001},
                   {'request_id': 'not-a-uuid'}, {'version': True}, {'source_version': 0},
                   {'block': {**base['block'], 'type': 'image'}}, {'block': {**base['block'], 'extra': 1}},
                   {'block': {**base['block'], 'text': 'bad\u0000text'}}]:
        error(post_generate(client, c, {**base, **change}), 422, 'invalid_input')
    error(post_generate(client, c, base, block_id=str(uuid4())), 409, 'page_generation_block_mismatch')
    image = block_of(c, 'image')
    error(post_generate(client, c, {**base, 'block': {**image, 'kind': 'upload'}}, block_id=image['id']),
          409, 'page_reference_invalid')
    assert gen.requests == [] and generation_rows(database) == []
    with database.sessions() as db:
        project = db.get(BrandProject, UUID(c['p'].split('/')[-1]))
        project.source_version += 1
        db.commit()
    error(post_generate(client, c, base), 409, 'page_source_conflict')
    error(post_generate(client, c, {**base, 'version': max(0, base['version'] - 1)}), 409, 'page_version_conflict')
    assert gen.requests == [] and generation_rows(database) == []


@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_roles_only_writable_creator_roles_generate(client, page, database, gen, register, role):
    c = page
    ok(save_draft(client, c))
    data = request_data(client, c, gen)
    user, token, member = (c['creator'], c['ct'], None) if role == 'owner' else join(
        client, register, c['cw'] + '/catalog', c['ct'], role, role + '-generate@example.com')
    auth(client, token)
    if role == 'member':
        error(post_generate(client, c, data), 403, 'forbidden')
        assert gen.requests == []
        auth(client, c['ct'])
        p = ok(client.get(c['p']))
        task_row = next(t for t in p['tasks'] if t['id'] == c['tid'])
        ok(client.patch(c['p'] + '/tasks/' + c['tid'], json={'version': task_row['version'], 'assignee_id': user['id']}))
        auth(client, token)
        data = request_data(client, c, gen)
    response = post_generate(client, c, data)
    if role == 'viewer':
        error(response, 403, 'forbidden')
        assert gen.requests == []
    else:
        ok(response)
        assert len(gen.requests) == 1
    auth(client, c['bt'])
    assert post_generate(client, c, data).status_code == 404
    auth(client, c['ct'])
    assert client.get(c['page'].replace(c['cw'], c['bw'])).status_code in {403, 404}


def test_block_mismatch_does_not_precede_authorization_or_lifecycle_checks(client, page, database, gen, register):
    from app.models import BrandProject, Cooperation, CooperationTermination, CreatorProductionTask, now
    c = page
    ok(save_draft(client, c))
    data = request_data(client, c, gen)
    mismatch = str(uuid4())
    auth(client, c['bt'])
    error(post_generate(client, c, data, block_id=mismatch), 404, 'workspace_not_found')
    viewer, token, _ = join(client, register, c['cw'] + '/catalog', c['ct'], 'viewer',
                            'viewer-mismatch@example.com')
    auth(client, token)
    error(post_generate(client, c, data, block_id=mismatch), 403, 'forbidden')
    member, token, _ = join(client, register, c['cw'] + '/catalog', c['ct'], 'member',
                            'member-mismatch@example.com')
    auth(client, token)
    error(post_generate(client, c, data, block_id=mismatch), 403, 'forbidden')
    auth(client, c['ct'])
    with database.sessions() as db:
        db.get(CreatorProductionTask, UUID(c['tid'])).status = 'submitted'
        db.commit()
    error(post_generate(client, c, data, block_id=mismatch), 409, 'task_locked')
    with database.sessions() as db:
        task = db.get(CreatorProductionTask, UUID(c['tid']))
        task.status = 'in_progress'
        project = db.get(BrandProject, UUID(c['p'].split('/')[-1]))
        project.status = 'archived'
        db.commit()
    error(post_generate(client, c, data, block_id=mismatch), 409, 'project_locked')
    with database.sessions() as db:
        project = db.get(BrandProject, UUID(c['p'].split('/')[-1]))
        project.status = 'active'
        cooperation = db.scalar(select(Cooperation).where(Cooperation.project_id == project.id))
        user_id = UUID(c['creator']['id'])
        db.add(CooperationTermination(cooperation_id=cooperation.id, project_id=project.id,
            brand_workspace_id=cooperation.brand_workspace_id, creator_workspace_id=cooperation.creator_workspace_id,
            proposed_by=user_id, reason='synthetic test', base_terms_version=max(1, project.terms_version),
            status='terminated', brand_confirmed_by=user_id, creator_confirmed_by=user_id,
            brand_confirmed_at=now(), creator_confirmed_at=now(), terminated_at=now()))
        db.commit()
    error(post_generate(client, c, data, block_id=mismatch), 409, 'cooperation_terminated')
    assert gen.requests == [] and generation_rows(database) == []


def test_generation_rejected_for_locked_task_archived_project_and_termination(client, page, database, gen):
    from app.models import BrandProject, Cooperation, CooperationTermination, CreatorProductionTask, now
    c = page
    ok(save_draft(client, c))
    data = request_data(client, c, gen)
    with database.sessions() as db:
        db.get(CreatorProductionTask, UUID(c['tid'])).status = 'submitted'
        db.commit()
    error(post_generate(client, c, data), 409, 'task_locked')
    with database.sessions() as db:
        task = db.get(CreatorProductionTask, UUID(c['tid']))
        task.status = 'in_progress'
        project = db.get(BrandProject, UUID(c['p'].split('/')[-1]))
        project.status = 'archived'
        db.commit()
    error(post_generate(client, c, data), 409, 'project_locked')
    with database.sessions() as db:
        project = db.get(BrandProject, UUID(c['p'].split('/')[-1]))
        project.status = 'active'
        cooperation = db.scalar(select(Cooperation).where(Cooperation.project_id == project.id))
        user_id = UUID(c['creator']['id'])
        db.add(CooperationTermination(cooperation_id=cooperation.id, project_id=project.id,
            brand_workspace_id=cooperation.brand_workspace_id, creator_workspace_id=cooperation.creator_workspace_id,
            proposed_by=user_id, reason='synthetic test', base_terms_version=max(1, project.terms_version),
            status='terminated', brand_confirmed_by=user_id, creator_confirmed_by=user_id,
            brand_confirmed_at=now(), creator_confirmed_at=now(), terminated_at=now()))
        db.commit()
    error(post_generate(client, c, data), 409, 'cooperation_terminated')
    assert gen.requests == [] and generation_rows(database) == []


@pytest.mark.parametrize('mode', ['id', 'type', 'image_kind', 'image_media', 'extra', 'not_json'])
def test_invalid_model_output_is_rejected_and_never_saved(client, page, database, gen, mode):
    c = page
    ok(save_draft(client, c))
    original = block_of(c, 'image' if mode in {'image_kind', 'image_media'} else 'text')
    data = request_data(client, c, gen, block=original)
    before = view(client, c)
    gen.fail_mode = 'custom'
    if mode == 'id':
        gen.custom_text = json.dumps({**original, 'id': str(uuid4())}, ensure_ascii=False)
    elif mode == 'type':
        gen.custom_text = json.dumps({'id': original['id'], 'type': 'heading', 'text': '换类型', 'level': 2}, ensure_ascii=False)
    elif mode == 'image_kind':
        gen.custom_text = json.dumps({**original, 'kind': 'upload'}, ensure_ascii=False)
    elif mode == 'image_media':
        gen.custom_text = json.dumps({**original, 'media_id': str(uuid4())}, ensure_ascii=False)
    elif mode == 'extra':
        gen.custom_text = json.dumps({**original, 'extra': 'x'}, ensure_ascii=False)
    else:
        gen.fail_mode = 'not_json'
    error(post_generate(client, c, data), 503, 'page_generation_invalid_output')
    assert view(client, c) == before
    rows = generation_rows(database)
    assert len(rows) == 1 and rows[0].status == 'failed' and rows[0].failure_code == 'invalid_output' and rows[0].proposal is None
    assert len(gen.requests) == 1
    error(post_generate(client, c, data), 503, 'page_generation_invalid_output')
    assert len(gen.requests) == 1 and len(generation_rows(database)) == 1


def test_model_failures_are_structured_and_do_not_change_manual_draft(client, page, database, gen):
    c = page
    ok(save_draft(client, c))
    data = request_data(client, c, gen, page_generation_timeout_seconds=0.05)
    before = view(client, c)
    gen.delay = 0.25
    error(post_generate(client, c, data), 503, 'page_generation_timeout')
    assert view(client, c) == before
    gen.delay = 0.0
    data2 = {**data, 'request_id': str(uuid4())}
    gen.fail_mode = 'down'
    error(post_generate(client, c, data2), 503, 'page_generation_model_unavailable')
    data3 = {**data, 'request_id': str(uuid4())}
    gen.fail_mode = 'invalid_response'
    error(post_generate(client, c, data3), 503, 'page_generation_invalid_response')
    assert view(client, c) == before
    calls = len(gen.requests)
    error(post_generate(client, c, data2), 503, 'page_generation_model_unavailable')
    assert len(gen.requests) == calls
    changed = deepcopy(content(c))
    changed['title'] = '人工继续编辑'
    ok(save_draft(client, c, changed))
    assert view(client, c)['draft']['title'] == '人工继续编辑'
    assert view(client, c)['versions'] == []


def test_generation_quota_counts_only_success_and_pending(client, page, database, gen):
    c = page
    data = prepare(client, c, gen, page_generation_task_limit=1)
    gen.fail_mode = 'down'
    error(post_generate(client, c, data), 503, 'page_generation_model_unavailable')
    gen.fail_mode = None
    retry = {**data, 'request_id': str(uuid4())}
    ok(post_generate(client, c, retry))
    second = {**data, 'request_id': str(uuid4())}
    error(post_generate(client, c, second), 429, 'page_generation_limit')
    assert len(gen.requests) == 2
    assert len(generation_rows(database)) == 2


def test_pending_request_conflict_and_success_replay(client, page, database, gen):
    from fastapi.testclient import TestClient
    from app.main import create_app
    c = page
    data = prepare(client, c, gen)
    gen.started = Event()
    gen.release = Event()
    result = {}

    def first_call():
        with TestClient(create_app(settings=client.app.state.settings, database=database),
                        base_url='http://testserver', headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            other.cookies.set('bcp_session', client.cookies.get('bcp_session'))
            result['response'] = other.post(c['page'] + '/blocks/' + data['block']['id'] + '/generate', json=data)

    thread = Thread(target=first_call)
    thread.start()
    try:
        assert gen.started.wait(timeout=10), 'first request did not reach the model stub'
        error(post_generate(client, c, data), 409, 'page_generation_in_progress')
        assert gen.requests and len(gen.requests) == 1
    finally:
        gen.release.set()
        thread.join(timeout=15)
    assert not thread.is_alive()
    assert result['response'].status_code == 200, result['response'].text
    replay = ok(post_generate(client, c, data))
    assert replay == result['response'].json() and len(gen.requests) == 1


def test_final_fence_rechecks_versions_and_source_after_model_call(client, page, database, gen):
    from app.models import BrandProject, CreatorProductionTask, PageBlockGeneration
    c = page
    ok(save_draft(client, c))
    data = request_data(client, c, gen)
    before = view(client, c)

    def bump_task(payload):
        with database.sessions() as db:
            task = db.get(CreatorProductionTask, UUID(c['tid']))
            task.version += 1
            db.commit()

    gen.hook = bump_task
    error(post_generate(client, c, data), 409, 'page_version_conflict')
    after_task = view(client, c)
    assert {k: after_task[k] for k in ('version', 'project_version', 'draft', 'versions')} == {
        k: before[k] for k in ('version', 'project_version', 'draft', 'versions')}
    with database.sessions() as db:
        row = db.scalar(select(PageBlockGeneration))
        assert row.status == 'failed' and row.failure_code == 'page_version_conflict' and row.proposal is None
    gen.hook = None

    def bump_source(payload):
        with database.sessions() as db:
            project = db.get(BrandProject, UUID(c['p'].split('/')[-1]))
            source = deepcopy(project.current_source_snapshot)
            source['product_description'] = 'Changed after model call'
            project.current_source_snapshot = source
            project.source_version += 1
            db.commit()

    gen.hook = bump_source
    data2 = {**request_data(client, c, gen), 'request_id': str(uuid4())}
    error(post_generate(client, c, data2), 409, 'page_source_conflict')
    after_source = view(client, c)
    assert {k: after_source[k] for k in ('version', 'project_version', 'draft', 'versions')} == {
        k: before[k] for k in ('version', 'project_version', 'draft', 'versions')}
    rows = generation_rows(database)
    assert [row.status for row in rows] == ['failed', 'failed']
    assert rows[-1].failure_code == 'page_source_conflict'


def test_evidence_excludes_unshared_and_revoked_shared_content(client, page, database, gen):
    from app.models import BrandProject, CooperationMedia, PageBlockGeneration
    c = page
    ok(picture(client, c), 201)
    ok(save_draft(client, c))
    with database.sessions() as db:
        project = db.get(BrandProject, UUID(c['p'].split('/')[-1]))
        source = deepcopy(project.current_source_snapshot)
        source['product'] = {'name': 'Private product', 'description': 'UNSHARED-PRODUCT-SECRET'}
        project.current_source_snapshot = source
        db.commit()
    data = request_data(client, c, gen, instruction='请检查 photo 资料并保持事实准确')
    ok(post_generate(client, c, data))
    prompt = gen.requests[-1][1]['messages'][-1]['content']
    assert 'photo.png' in prompt and 'UNSHARED-PRODUCT-SECRET' not in prompt
    first_meta = generation_rows(database)[0].evidence_meta
    assert any(item['id'] == 'image.shared.' + c['images'][0]['id'] for item in first_meta['items'])

    # Revoking shared media during the model call must fail the final fence.
    data2 = request_data(client, c, gen, instruction='请检查 photo 资料并保持事实准确')
    def revoke_during_model(payload):
        with database.sessions() as db:
            grant = db.scalar(select(CooperationMedia).where(CooperationMedia.media_id == UUID(c['images'][0]['id'])))
            if grant is not None:
                db.delete(grant)
                db.commit()
    gen.hook = revoke_during_model
    error(post_generate(client, c, data2), 409, 'page_source_conflict')
    gen.hook = None
    assert generation_rows(database)[-1].status == 'failed'

    # After revocation, new evidence and prompts never include the shared image.
    data3 = request_data(client, c, gen, instruction='请检查 photo 资料并保持事实准确')
    ok(post_generate(client, c, data3))
    prompt_after = gen.requests[-1][1]['messages'][-1]['content']
    assert 'UNSHARED-PRODUCT-SECRET' not in prompt_after
    second_meta = generation_rows(database)[-1].evidence_meta
    shared_id = 'image.shared.' + c['images'][0]['id']
    assert all(item['id'] != shared_id and shared_id not in item['merged_ids'] for item in second_meta['items'])
    assert all(item['id'] != 'source.product.description' for item in second_meta['items'])

    image = block_of(c, 'image')
    error(post_generate(client, c, {**request_data(client, c, gen), 'block': image}, block_id=image['id']),
          409, 'page_reference_invalid')
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(PageBlockGeneration)) == 3


def test_stale_pending_rows_are_reaped_with_audit_and_do_not_block(client, page, database, gen):
    from datetime import timedelta
    from app.models import AuditEvent, PageBlockGeneration, now
    c = page
    ok(save_draft(client, c))
    data = request_data(client, c, gen)
    with database.sessions() as db:
        db.add(PageBlockGeneration(project_id=UUID(c['p'].split('/')[-1]), task_id=UUID(c['tid']),
            creator_workspace_id=UUID(c['cw'].split('/')[4]), actor_id=UUID(c['creator']['id']),
            request_id=str(uuid4()), payload_sha256='c' * 64, block_id=data['block']['id'],
            block_type='text', model_fingerprint=gen.fingerprint, status='pending', evidence_meta={},
            created_at=now() - timedelta(seconds=1000)))
        db.commit()
    ok(post_generate(client, c, data))
    rows = generation_rows(database)
    assert len(rows) == 2
    assert rows[0].status == 'failed' and rows[0].failure_code == 'timeout'
    assert rows[0].latency_ms is not None and rows[0].latency_ms > 0
    assert rows[1].status == 'succeeded'
    with database.sessions() as db:
        audits = list(db.scalars(select(AuditEvent).where(AuditEvent.action == 'page.block.generate_failed')))
        assert len(audits) == 1 and audits[0].details.get('stale_reaped') is True


def test_evidence_source_conflict_is_canonical_and_replays_same_error(client, page, database, gen, monkeypatch):
    from app.errors import ApiError
    from app.services import page_block_generation as service
    c = page
    data = prepare(client, c, gen)

    def conflict(*_args, **_kwargs):
        raise ApiError(409, 'evidence_source_conflict', 'Task evidence changed; refresh and retry')

    monkeypatch.setattr(service.task_evidence, 'get', conflict)
    error(post_generate(client, c, data), 409, 'page_source_conflict')
    rows = generation_rows(database)
    assert len(rows) == 1 and rows[0].status == 'failed' and rows[0].failure_code == 'page_source_conflict'
    error(post_generate(client, c, data), 409, 'page_source_conflict')
    assert len(gen.requests) == 0 and len(generation_rows(database)) == 1


def test_success_replay_revalidates_fingerprint_image_reference_and_stored_proposal(client, page, database, gen):
    from app.models import CooperationMedia, PageBlockGeneration
    c = page
    ok(save_draft(client, c))
    image = block_of(c, 'image')
    data = request_data(client, c, gen, block=image)
    response = ok(post_generate(client, c, data))
    assert response['block']['type'] == 'image'
    settings = client.app.state.settings
    settings.page_generation_fingerprint = 'a' * 64
    error(post_generate(client, c, data), 409, 'page_generation_request_conflict')
    settings.page_generation_fingerprint = gen.fingerprint

    with database.sessions() as db:
        row = db.scalar(select(PageBlockGeneration))
        original_proposal = deepcopy(row.proposal)
        changed = deepcopy(row.proposal)
        changed['block']['media_id'] = str(uuid4())
        row.proposal = changed
        db.commit()
    error(post_generate(client, c, data), 503, 'page_generation_invalid_response')
    with database.sessions() as db:
        row = db.scalar(select(PageBlockGeneration))
        row.proposal = original_proposal
        db.commit()

    with database.sessions() as db:
        grant = db.scalar(select(CooperationMedia).where(CooperationMedia.media_id == UUID(c['images'][0]['id'])))
        assert grant is not None
        db.delete(grant)
        db.commit()
    error(post_generate(client, c, data), 409, 'page_reference_invalid')
    assert len(gen.requests) == 1


def test_generation_table_constraints_migration_and_audit_redaction(client, page, database, gen):
    from _migration_head import run_revision
    from app.models import PageBlockGeneration
    c = page
    data = prepare(client, c, gen)
    ok(post_generate(client, c, data))
    with database.sessions() as db:
        existing = db.scalar(select(PageBlockGeneration))
        assert existing is not None
        db.add(PageBlockGeneration(project_id=existing.project_id, task_id=existing.task_id,
            creator_workspace_id=existing.creator_workspace_id, actor_id=existing.actor_id,
            request_id=existing.request_id, payload_sha256='a' * 64, block_id=existing.block_id,
            block_type='text', model_fingerprint=DEFAULT_GENERATION_FINGERPRINT, status='pending',
            evidence_meta={}))
        with pytest.raises(IntegrityError):
            db.commit()
    with database.sessions() as db:
        existing = db.scalar(select(PageBlockGeneration))
        db.add(PageBlockGeneration(project_id=existing.project_id, task_id=existing.task_id,
            creator_workspace_id=existing.creator_workspace_id, actor_id=existing.actor_id,
            request_id=uuid4(), payload_sha256='b' * 64, block_id=existing.block_id,
            block_type='text', model_fingerprint=DEFAULT_GENERATION_FINGERPRINT, status='succeeded',
            evidence_meta={}, proposal=None))
        with pytest.raises(IntegrityError):
            db.commit()
    with pytest.raises(RuntimeError, match='Preserve page block generations before downgrade'):
        with database.engine.begin() as conn:
            run_revision(conn, '0037_page_block_generations', 'downgrade')
    with database.engine.begin() as conn:
        assert 'page_block_generations' in inspect(conn).get_table_names()
        assert conn.scalar(text('SELECT count(*) FROM page_block_generations')) == 1
        conn.execute(text('DELETE FROM page_block_generations'))
        run_revision(conn, '0037_page_block_generations', 'downgrade')
        assert 'page_block_generations' not in inspect(conn).get_table_names()
        run_revision(conn, '0037_page_block_generations', 'upgrade')
        assert 'page_block_generations' in inspect(conn).get_table_names()
