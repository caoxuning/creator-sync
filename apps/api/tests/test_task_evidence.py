from copy import deepcopy
from uuid import UUID, uuid4

import pytest
from sqlalchemy import event, select

from test_brand import brand_api, brief_data, partner_data
from test_catalog import auth, catalog, error, join, ok
from test_cooperations import cooperation
from test_creator_production import production, picture, task
from test_detail_pages import page, save, command, snapshot


def evidence(client, c, **params):
    return client.get(c['page'] + '/evidence', params=params)


def approve_source(database, c, description):
    from app.models import BrandProject
    with database.sessions() as db:
        p = db.get(BrandProject, UUID(c['p'].split('/')[-1]))
        source = deepcopy(p.current_source_snapshot)
        source['product']['description'] = description
        p.current_source_snapshot = source
        p.source_version += 1
        db.commit()


def share_facts(database, c):
    from app.models import Cooperation
    with database.sessions() as db:
        row = db.get(Cooperation, UUID(c['row']['id']))
        brief = deepcopy(row.shared_brief)
        brief['product_facts'] = {'name': 'Camera', 'description': 'Private description', 'sku': None}
        row.shared_brief = brief
        db.commit()


def test_fixed_contract_no_draft_metadata_only_and_zero_writes(client, page, database):
    from app.models import DetailPageDocument
    c = page
    upload = ok(picture(client, c), 201)
    statements = []
    def record(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)
    event.listen(database.engine, 'before_cursor_execute', record)
    try:
        row = ok(evidence(client, c))
        assert ok(evidence(client, c)) == row
    finally:
        event.remove(database.engine, 'before_cursor_execute', record)
    assert all(sql.lstrip().upper().startswith(('SELECT', 'SET', 'SHOW', 'BEGIN')) for sql in statements)
    assert set(row) == {'project_id', 'task_id', 'source_version', 'source_fingerprint', 'mode', 'requested_mode', 'fallback_reason', 'items', 'total', 'duplicates_merged', 'token_budget', 'used_tokens'}
    assert row['project_id'] == c['p'].split('/')[-1] and row['task_id'] == c['tid']
    assert row['mode'] == 'lexical_baseline' and row['requested_mode'] == 'hybrid'
    assert row['fallback_reason'] is None and row['source_version'] == 1
    assert row['token_budget'] == 64000 and row['duplicates_merged'] == 0
    assert len(row['source_fingerprint']) == 64 and len(row['items']) <= 12
    images = [i for i in ok(evidence(client, c, limit=30))['items'] if i['kind'] == 'image']
    assert {(i['media_kind'], i['media_id']) for i in images} == {('shared', c['images'][0]['id']), ('upload', upload['id'])}
    for item in row['items']:
        assert set(item) == {'id', 'kind', 'title', 'text', 'source_version', 'media_id', 'media_kind', 'score', 'lexical_score', 'vector_score', 'estimated_tokens', 'selection_reason', 'merged_ids', 'duplicate_count'}
        assert item['source_version'] == row['source_version'] and isinstance(item['score'], float)
        assert len(item['text']) <= 2000 and len(item['title']) <= 120
        if item['kind'] == 'text':
            assert item['media_id'] is None and item['media_kind'] is None
    assert not any(s in str(row) for s in ('storage_key', 'http:', 'private-images', '../'))
    with database.sessions() as db:
        assert db.scalar(select(DetailPageDocument)) is None


@pytest.mark.parametrize('params', [{'limit': 0}, {'limit': 31}, {'limit': -1}, {'q': 'x' * 201}])
def test_query_bounds(client, page, params):
    error(evidence(client, page, **params), 422, 'invalid_input')


@pytest.mark.parametrize('role', ['admin', 'member', 'viewer'])
def test_current_membership_required_even_after_success(client, page, register, role):
    c = page
    _, token, member = join(client, register, c['cw'] + '/catalog', c['ct'], role, role + '-evidence@example.com')
    auth(client, token)
    ok(evidence(client, c))
    auth(client, c['ct'])
    ok(client.delete(c['cw'] + '/members/' + member['id']))
    auth(client, token)
    assert evidence(client, c).status_code == 404


def test_workspace_task_and_current_cooperation_boundaries(client, page, database):
    from app.models import Cooperation, BrandDeliverable, CreatorProductionTask
    c = page
    for key in ('tid', 'pid', 'wid'):
        path = c['page'].replace({'tid': c['tid'], 'pid': c['p'].split('/')[-1], 'wid': c['cw'].split('/')[-1]}[key], str(uuid4()))
        assert client.get(path + '/evidence').status_code == 404
    auth(client, c['bt'])
    assert evidence(client, c).status_code == 404
    assert client.get(c['page'].replace(c['cw'], c['bw']) + '/evidence').status_code in {403, 404}
    auth(client, c['ct'])
    with database.sessions() as db:
        t = db.get(CreatorProductionTask, UUID(c['tid']))
        db.get(BrandDeliverable, t.deliverable_id).content_type = 'image'
        db.commit()
    error(evidence(client, c), 409, 'page_delivery_required')
    with database.sessions() as db:
        cooperation = db.get(Cooperation, UUID(c['row']['id']))
        cooperation.status = 'revoked'
        cooperation.project_id = cooperation.proposal_id = cooperation.confirmed_quote_id = None
        db.commit()
    assert evidence(client, c).status_code == 404
    client.cookies.clear()
    assert evidence(client, c).status_code == 401


def test_only_current_allowlisted_snapshot_not_old_live_or_private_metadata(client, page, database):
    from app.models import BrandProject, Product, Brand, CreatorProductionTask
    c = page
    assert ok(evidence(client, c, q='description'))['items'] == []
    share_facts(database, c)
    approve_source(database, c, 'Current approved material')
    with database.sessions() as db:
        p = db.get(BrandProject, UUID(c['p'].split('/')[-1]))
        source = deepcopy(p.current_source_snapshot)
        source['product']['private_costs'] = 'SECRET_COST'
        source['product']['metadata'] = {'description': 'SECRET_META'}
        source['sku']['parameters'][0]['private_costs'] = 'SECRET_PARAMETER'
        p.current_source_snapshot = source
        db.get(Product, UUID(source['product']['id'])).description = 'SECRET_LIVE'
        db.get(Brand, p.brand_id).guidelines = 'SECRET_BRAND'
        db.get(CreatorProductionTask, UUID(c['tid'])).draft_note = 'SECRET_DRAFT'
        db.commit()
    row = ok(evidence(client, c, q='approved'))
    assert [i['text'] for i in row['items']] == ['Current approved material']
    for q in ('SECRET_COST', 'SECRET_META', 'SECRET_PARAMETER', 'SECRET_LIVE', 'SECRET_BRAND', 'SECRET_DRAFT', 'description'):
        assert ok(evidence(client, c, q=q))['total'] == 0


def test_source_version_changes_fingerprint_and_old_page_conflicts(client, page, database):
    c = page
    share_facts(database, c)
    ok(save(client, c))
    before = ok(evidence(client, c))
    stale = command(client, c)
    approve_source(database, c, 'Replacement approved source')
    after = ok(evidence(client, c))
    assert after['source_version'] == before['source_version'] + 1
    assert after['source_fingerprint'] != before['source_fingerprint']
    assert all(i['source_version'] == after['source_version'] for i in after['items'])
    error(snapshot(client, c, {**stale, 'request_id': str(uuid4())}), 409, 'page_source_conflict')
    assert ok(evidence(client, c, q='description'))['items'] == []


def test_sharing_requires_both_current_grants_and_upload_project_scope(client, page, database):
    from app.models import Cooperation, CooperationMedia, CreatorProductionUpload, BrandProject
    c = page
    upload = ok(picture(client, c), 201)
    initial = ok(evidence(client, c, limit=30))
    with database.sessions() as db:
        grant = db.scalar(select(CooperationMedia).where(CooperationMedia.media_id == UUID(c['images'][0]['id'])))
        db.delete(grant)
        db.commit()
    after = ok(evidence(client, c, limit=30))
    assert after['source_fingerprint'] != initial['source_fingerprint']
    assert [(i['media_kind'], i['media_id']) for i in after['items'] if i['kind'] == 'image'] == [('upload', upload['id'])]
    # Another real project from the same brand is still outside this task.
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
    other = ok(client.post(bp + '/start-project', json={'version': brief['version'],
        'proposal_id': proposal['id'], 'proposal_version': proposal['version']}))
    with database.sessions() as db:
        db.get(CreatorProductionUpload, UUID(upload['id'])).project_id = UUID(other['id'])
        db.get(Cooperation, UUID(c['row']['id'])).shared_media_snapshot = []
        db.commit()
    auth(client, c['ct'])
    assert not [i for i in ok(evidence(client, c, limit=30))['items'] if i['kind'] == 'image']


def test_lexical_chinese_filename_rank_stable_ties_and_no_fabrication(client, page, database):
    from app.models import CreatorProductionTask, CreatorProductionUpload
    c = page
    upload = ok(picture(client, c), 201)
    with database.sessions() as db:
        t = db.get(CreatorProductionTask, UUID(c['tid']))
        t.title = '\u684c\u706f'
        t.specification = '\u684c\u706f\u771f\u5b9e\u6750\u8d28'
        db.get(CreatorProductionUpload, UUID(upload['id'])).filename = '\u684c\u706f.png'
        db.commit()
    row = ok(evidence(client, c, q='\u684c\u706f', limit=30))
    assert len(row['items']) == 3 and all(i['score'] > 0 for i in row['items'])
    assert [i['score'] for i in row['items']] == sorted([i['score'] for i in row['items']], reverse=True)
    assert row == ok(evidence(client, c, q='\u684c\u706f', limit=30))
    assert ok(evidence(client, c, q='\u684c\u706f', limit=1))['total'] == 3
    assert ok(evidence(client, c, q='zqxunknown'))['items'] == []
    assert ok(evidence(client, c, q='!!!'))['items'] == []
    assert ok(evidence(client, c, q='   ')) == ok(evidence(client, c))


def test_candidate_and_text_bounds(client, page, database):
    from app.models import BrandProject
    c = page
    share_facts(database, c)
    with database.sessions() as db:
        p = db.get(BrandProject, UUID(c['p'].split('/')[-1]))
        source = deepcopy(p.current_source_snapshot)
        source['product']['description'] = 'x' * 10000
        source['sku']['parameters'] = [{'key': 'k', 'value': 'v' * 10000, 'unit': ''}] * 1000
        p.current_source_snapshot = source
        db.commit()
    row = ok(evidence(client, c, limit=30))
    assert row['total'] <= 128 and len(row['items']) == 30
    assert all(len(i['text']) <= 2000 for i in row['items'])


@pytest.mark.parametrize('field', ['project.current_scope', 'shared_brief.requirements', 'task.specification'])
def test_long_requirements_tail_and_boundary_tokens_remain_searchable(client, page, database, field):
    from app.models import BrandProject, Cooperation, CreatorProductionTask
    c = page
    # The first marker straddles character 2000; the second is near the 4000 limit.
    value = 'x ' * 997 + 'boundarymarker ' + 'y ' * 970 + 'tailneedle'
    assert 3900 < len(value) <= 4000

    def update(text):
        with database.sessions() as db:
            if field == 'project.current_scope':
                db.get(BrandProject, UUID(c['p'].split('/')[-1])).current_scope = text
            elif field == 'task.specification':
                db.get(CreatorProductionTask, UUID(c['tid'])).specification = text
            else:
                cooperation = db.get(Cooperation, UUID(c['row']['id']))
                brief = deepcopy(cooperation.shared_brief)
                brief['requirements'] = text
                cooperation.shared_brief = brief
            db.commit()

    update(value)
    tail = ok(evidence(client, c, q='tailneedle'))
    assert [(i['id'], i['kind']) for i in tail['items']] == [(field + '.part3', 'text')]
    boundary = ok(evidence(client, c, q='boundarymarker'))
    assert [i['id'] for i in boundary['items']] == [field + '.part2']
    all_rows = ok(evidence(client, c, limit=30))
    chunks = {i['id']: i for i in all_rows['items'] if i['id'] == field or i['id'].startswith(field + '.part')}
    assert set(chunks) == {field, field + '.part2', field + '.part3'}
    assert chunks[field]['text'] == value[:2000]
    assert all(len(i['text']) <= 2000 and i['source_version'] == all_rows['source_version']
               and i['media_id'] is None and i['media_kind'] is None for i in chunks.values())
    assert tail == ok(evidence(client, c, q='tailneedle'))
    update(value.replace('tailneedle', 'revisedtail'))
    changed = ok(evidence(client, c, q='tailneedle'))
    assert changed['items'] == [] and changed['source_fingerprint'] != tail['source_fingerprint']


def test_maximum_query_token_across_chunk_boundary(client, page, database):
    from app.models import CreatorProductionTask
    token = 'b' * 200
    with database.sessions.begin() as db:
        db.get(CreatorProductionTask, UUID(page['tid'])).specification = 'x ' * 949 + ' ' + token + ' tail'
    result = ok(evidence(client, page, q=token))
    assert any(token in item['text'] for item in result['items'])


def test_confirmed_shared_brief_allowlist_is_separate_from_current_quote_scope(client, page, database):
    from app.models import Cooperation
    c = page
    result = ok(evidence(client, c, q='Launch'))
    assert [(i['id'], i['text']) for i in result['items']] == [('shared_brief.objective', 'Launch')]
    with database.sessions() as db:
        cooperation = db.get(Cooperation, UUID(c['row']['id']))
        brief = deepcopy(cooperation.shared_brief)
        brief['private_costs'] = 'HiddenBriefCost'
        brief['metadata'] = {'objective': 'HiddenBriefMetadata'}
        cooperation.shared_brief = brief
        db.commit()
    rows = {i['id']: i['text'] for i in ok(evidence(client, c, limit=30))['items']}
    assert {k: rows[k] for k in ('shared_brief.objective', 'shared_brief.requirements', 'shared_brief.audience', 'shared_brief.channel')} == {
        'shared_brief.objective': 'Launch', 'shared_brief.requirements': 'Three photographs',
        'shared_brief.audience': 'Customers', 'shared_brief.channel': 'website'}
    assert rows['project.current_scope'] == 'Three photographs'
    assert 'shared_brief.budget_minor' not in rows
    for query in ('HiddenBriefCost', 'HiddenBriefMetadata'):
        assert ok(evidence(client, c, q=query))['total'] == 0


def test_mixed_latin_chinese_filename_tokens_match_without_visual_claims(client, page, database):
    from app.models import CreatorProductionUpload
    c = page
    upload = ok(picture(client, c), 201)
    with database.sessions() as db:
        db.get(CreatorProductionUpload, UUID(upload['id'])).filename = 'abc\u684c\u706f.png'
        db.commit()
    row = ok(evidence(client, c, q='\u684c\u706f'))
    assert [(i['kind'], i['text']) for i in row['items']] == [('image', 'abc\u684c\u706f.png')]


@pytest.mark.parametrize('change_on_read', [1, 2])
def test_source_change_during_image_enumeration_rejects_mixed_response(client, page, database, monkeypatch, change_on_read):
    from app.services import detail_pages
    c = page
    original = detail_pages.shared_images
    reads = 0
    def concurrent_change(db, cooperation):
        nonlocal reads
        rows = original(db, cooperation)
        reads += 1
        if reads == change_on_read:
            approve_source(database, c, 'Concurrent approved source')
        return rows
    monkeypatch.setattr(detail_pages, 'shared_images', concurrent_change)
    error(evidence(client, c), 409, 'evidence_source_conflict')
