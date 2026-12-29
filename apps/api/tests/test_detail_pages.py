from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
import hashlib
from io import BytesIO
import json
import time
from pathlib import PurePosixPath
from threading import Barrier
from uuid import UUID, uuid4
import zipfile

import pytest
from sqlalchemy import select, text

from test_brand import brand_api
from test_catalog import auth, catalog, error, join, ok
from test_cooperations import cooperation
from test_creator_production import production, task, picture


@pytest.fixture
def page(client, production, database):
    c = production
    from app.models import BrandDeliverable
    with database.sessions() as db:
        delivery = db.scalar(select(BrandDeliverable))
        delivery.content_type = 'detail_page'
        db.commit()
    t = task(client, c)
    c['tid'] = t['id']
    c['page'] = c['p'] + '/tasks/' + t['id'] + '/page'
    return c


def content(c):
    return {'title': '<script>Private & title</script>', 'blocks': [
        {'id': str(uuid4()), 'type': 'heading', 'text': '<b>Heading</b>', 'level': 2},
        {'id': str(uuid4()), 'type': 'text', 'text': '<script>alert("x")</script> & text'},
        {'id': str(uuid4()), 'type': 'image', 'kind': 'shared', 'media_id': c['images'][0]['id'],
         'alt': '" onerror="alert(1)', 'caption': '<img src=x>'},
        {'id': str(uuid4()), 'type': 'parameters', 'rows': [{'key': '<key>', 'value': '<value>', 'unit': '&'}]},
    ]}


def view(client, c):
    return ok(client.get(c['page']))


def command(client, c):
    return {k: v for k, v in view(client, c).items() if k in {'version', 'task_version', 'project_version', 'source_version'}}


def save(client, c, value=None, **changes):
    return client.post(c['page'] + '/draft', json={**command(client, c), 'content': value or content(c), **changes})


def snapshot(client, c, data=None):
    return client.post(c['page'] + '/versions', json=data or {**command(client, c), 'request_id': str(uuid4())})


def export(client, c, vid, kind='zip'):
    return client.get(c['page'] + '/versions/' + vid + '/export/' + kind)


def test_private_workspace_lifecycle_manifest_and_offline_exports(client, page, database):
    c = page
    before = ok(client.get(c['p']))
    row = view(client, c)
    assert set(row) == {'project_id', 'task_id', 'cooperation_id', 'version', 'task_version', 'project_version',
                        'source_version', 'draft_source_version', 'draft', 'versions', 'can_edit', 'can_snapshot', 'can_submit', 'locked', 'evidence_closed'}
    assert row['version'] == 0 and row['draft'] is None and row['versions'] == []
    assert row['can_edit'] and row['can_snapshot'] and not row['locked'] and not row['evidence_closed']
    value = content(c)
    upload = ok(picture(client, c), 201)
    value['blocks'].extend([{**value['blocks'][2], 'id': str(uuid4()), 'kind': 'upload', 'media_id': upload['id']},
                            {**value['blocks'][2], 'id': str(uuid4())}])
    saved = ok(save(client, c, value))
    assert saved['version'] == 1 and saved['task_version'] == row['task_version'] + 1
    assert saved['project_version'] == row['project_version'] + 1 and saved['draft'] == value
    first = ok(snapshot(client, c))['versions'][0]
    assert set(first) == {'id', 'sequence', 'content', 'source_version', 'manifest', 'created_at'}
    assert len(first['manifest']) == 2
    assert all(set(m) == {'kind', 'id', 'name', 'mime_type', 'size', 'sha256'} for m in first['manifest'])
    html = export(client, c, first['id'], 'html')
    assert html.status_code == 200 and 'attachment;' in html.headers['content-disposition']
    assert html.headers['x-content-type-options'] == 'nosniff' and 'no-store' in html.headers['cache-control']
    assert '&lt;script&gt;' in html.text and '&lt;key&gt;' in html.text and '&lt;value&gt;' in html.text
    assert '<script' not in html.text and '<b>' not in html.text and 'data:image/png;base64,' in html.text
    assert '<form' not in html.text and '/api/' not in html.text and 'storage_key' not in html.text
    response = export(client, c, first['id'])
    assert response.status_code == 200
    with zipfile.ZipFile(BytesIO(response.content)) as archive:
        names = archive.namelist()
        assert len(names) == 5 and {'index.html', 'README.txt', 'manifest.json'} <= set(names)
        assert all(not PurePosixPath(n).is_absolute() and '..' not in PurePosixPath(n).parts and '\\' not in n for n in names)
        manifest = json.loads(archive.read('manifest.json'))
        assert manifest == first['manifest']
        for item in manifest:
            data = archive.read('assets/' + item['name'])
            assert hashlib.sha256(data).hexdigest() == item['sha256'] and len(data) == item['size']
            assert 'assets/' + item['name'] in archive.read('index.html').decode()
    changed = deepcopy(value)
    changed['title'] = 'Later'
    ok(save(client, c, changed))
    history = ok(snapshot(client, c))['versions']
    assert history[1] == first and history[0]['sequence'] == 2
    ok(save(client, c, first['content']))
    assert view(client, c)['versions'] == history
    after = ok(client.get(c['p']))
    assert after['deliverables'] == before['deliverables']
    assert after['tasks'][0]['draft'] == before['tasks'][0]['draft']
    assert after['tasks'][0]['status'] == before['tasks'][0]['status']
    assert after['tasks'][0]['submissions'] == []


@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_roles_current_assignee_and_brand_privacy(client, page, register, database, role):
    from app.models import CreatorProductionTask
    c = page
    ok(save(client, c))
    vid = ok(snapshot(client, c))['versions'][0]['id']
    user, token, member = (c['creator'], c['ct'], None) if role == 'owner' else join(
        client, register, c['cw'] + '/catalog', c['ct'], role, role + '-page@example.com')
    auth(client, token)
    assert export(client, c, vid).status_code == 200
    if role == 'member':
        assert not view(client, c)['can_edit']
        error(save(client, c), 403, 'forbidden')
        with database.sessions() as db:
            db.get(CreatorProductionTask, UUID(c['tid'])).assignee_id = UUID(user['id'])
            db.commit()
    assert view(client, c)['can_snapshot'] == (role != 'viewer')
    assert save(client, c).status_code == (403 if role == 'viewer' else 200)
    assert snapshot(client, c).status_code == (403 if role == 'viewer' else 200)
    if role == 'member':
        with database.sessions() as db:
            db.get(CreatorProductionTask, UUID(c['tid'])).assignee_id = UUID(c['creator']['id'])
            db.commit()
        error(snapshot(client, c), 403, 'forbidden')
    auth(client, c['bt'])
    assert client.get(c['page']).status_code == 404
    assert export(client, c, vid).status_code == 404
    assert client.get(c['page'].replace(c['cw'], c['bw'])).status_code in {403, 404}
    if member:
        auth(client, c['ct'])
        ok(client.delete(c['cw'] + '/members/' + member['id']))
        auth(client, token)
        assert client.get(c['page']).status_code == 404


def test_strict_blocks_and_commands(client, page):
    c = page
    base = content(c)
    bad = [dict(base, title=' '), dict(base, title='x' * 121), dict(base, blocks=base['blocks'] * 21),
           dict(base, blocks=base['blocks'] * 2), dict(base, url='https://invalid.test')]
    for index, field, value in [(0, 'level', True), (0, 'level', 4), (0, 'text', ''), (0, 'text', 'x' * 121),
                                (1, 'text', 'x' * 4001), (1, 'text', 'bad\x00text'),
                                (2, 'kind', 'remote'), (2, 'alt', 'x' * 201), (2, 'caption', 'x' * 501),
                                (2, 'url', 'https://invalid.test'), (2, 'media_id', 'bad'),
                                (3, 'rows', [{'key': ' ', 'value': '', 'unit': ''}]),
                                (3, 'rows', [{'key': 'k', 'value': '', 'unit': ''}] * 31)]:
        value_content = deepcopy(base)
        value_content['blocks'][index][field] = value
        bad.append(value_content)
    bad.append(dict(base, blocks=[dict(base['blocks'][2], id=str(uuid4())) for _ in range(21)]))
    bad.append(dict(base, blocks=[{'id': str(uuid4()), 'type': 'text', 'text': '\u4e2d' * 4000} for _ in range(20)]))
    for value in bad:
        error(save(client, c, value), 422, 'invalid_input')
    for field, value in [('version', True), ('version', -1), ('task_version', 0), ('project_version', 0), ('source_version', 0), ('extra', 'x')]:
        error(save(client, c, **{field: value}), 422, 'invalid_input')
    error(snapshot(client, c), 409, 'page_empty')
    ok(save(client, c, {'title': 'Empty', 'blocks': []}))
    error(snapshot(client, c), 409, 'page_empty')


def test_versions_source_and_reference_scopes(client, page, database):
    from app.models import BrandProject, CreatorProductionTask
    c = page
    for field in ('version', 'task_version', 'project_version'):
        error(save(client, c, **{field: 999}), 409, 'page_version_conflict')
    error(save(client, c, source_version=999), 409, 'page_source_conflict')
    for kind, mid in [('shared', c['images'][1]['id']), ('upload', c['images'][0]['id']), ('shared', str(uuid4()))]:
        value = content(c)
        value['blocks'][2].update(kind=kind, media_id=mid)
        error(save(client, c, value), 409, 'page_reference_invalid')
    saved = ok(save(client, c))
    with database.sessions() as db:
        db.get(BrandProject, UUID(saved['project_id'])).source_version += 1
        db.commit()
    error(snapshot(client, c), 409, 'page_source_conflict')
    ok(save(client, c))
    vid = ok(snapshot(client, c))['versions'][0]['id']
    data = command(client, c)
    unknown = c['page'].replace(c['tid'], str(uuid4()))
    assert client.get(unknown).status_code == 404
    assert client.post(unknown + '/draft', json={**command(client, c), 'content': content(c)}).status_code == 404
    with database.sessions() as db:
        from app.models import BrandDeliverable
        t = db.get(CreatorProductionTask, UUID(c['tid']))
        db.get(BrandDeliverable, t.deliverable_id).content_type = 'image'
        db.commit()
    error(client.get(c['page']), 409, 'page_delivery_required')
    error(client.get(c['page'] + '/images'), 409, 'page_delivery_required')
    error(client.post(c['page'] + '/draft', json={**data, 'content': content(c)}), 409, 'page_delivery_required')
    error(client.post(c['page'] + '/versions', json={**data, 'request_id': str(uuid4())}), 409, 'page_delivery_required')
    for kind in ('html', 'zip'):
        error(export(client, c, vid, kind), 409, 'page_delivery_required')


@pytest.mark.parametrize('state', ['task', 'project', 'completed', 'brand'])
def test_read_only_after_closure(client, page, database, state):
    from app.models import Brand, BrandProject, CreatorProductionTask, now
    c = page
    ok(save(client, c))
    vid = ok(snapshot(client, c))['versions'][0]['id']
    with database.sessions() as db:
        p = db.get(BrandProject, UUID(view(client, c)['project_id']))
        if state == 'task':
            db.get(CreatorProductionTask, UUID(c['tid'])).status = 'submitted'
        elif state == 'project':
            p.status = 'archived'
        elif state == 'completed':
            p.creator_completed_at = now()
        else:
            db.get(Brand, p.brand_id).archived = True
        db.commit()
    row = view(client, c)
    assert row['locked'] and not row['can_edit'] and not row['can_snapshot']
    code = 'task_locked' if state == 'task' else 'project_locked'
    error(save(client, c), 409, code)
    error(snapshot(client, c), 409, code)
    assert export(client, c, vid).status_code == 200


def test_images_metadata_stable_pagination(client, page, monkeypatch):
    from app.services import catalog_media
    c = page
    uploads = [ok(picture(client, c), 201) for _ in range(3)]
    def no_read(*args):
        raise AssertionError('Image listing must not read files')
    monkeypatch.setattr(catalog_media, 'read', no_read)
    expected = [c['images'][0]['id'], *[r['id'] for r in reversed(uploads)]]
    for offset, identifier in enumerate(expected):
        row = ok(client.get(c['page'] + '/images', params={'limit': 1, 'offset': offset}))
        assert row['total'] == 4 and row['items'][0]['id'] == identifier
        assert set(row['items'][0]) == {'id', 'kind', 'filename', 'width', 'height', 'mime_type'}
    assert ok(client.get(c['page'] + '/images', params={'kind': 'shared'}))['total'] == 1
    assert ok(client.get(c['page'] + '/images', params={'kind': 'upload', 'offset': 3})) == {'items': [], 'total': 3}
    for params in ({'limit': 0}, {'limit': 101}, {'offset': -1}, {'kind': 'remote'}):
        error(client.get(c['page'] + '/images', params=params), 422, 'invalid_input')


@pytest.mark.parametrize('same_key', [True, False])
def test_snapshot_concurrent_idempotency(client, page, database, same_key):
    from fastapi.testclient import TestClient
    from app.main import create_app
    c = page
    ok(save(client, c))
    data = {**command(client, c), 'request_id': str(uuid4())}
    barrier = Barrier(2)
    def write(index):
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, c['ct'])
            barrier.wait(timeout=10)
            return other.post(c['page'] + '/versions', json={**data, 'request_id': data['request_id'] if same_key or index == 0 else str(uuid4())})
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(write, range(2)))
    assert sorted(r.status_code for r in responses) == ([200, 200] if same_key else [200, 409])
    assert len(view(client, c)['versions']) == 1
    winning = next(r for r in responses if r.status_code == 200)
    from app.models import DetailPageVersion
    with database.sessions() as db:
        payload = db.get(DetailPageVersion, UUID(winning.json()['versions'][0]['id'])).request_payload
    ok(save(client, c))
    current = view(client, c)
    assert ok(snapshot(client, c, payload)) == current
    error(snapshot(client, c, {**payload, 'version': current['version']}), 409, 'page_request_conflict')


@pytest.mark.parametrize('damage', ['missing', 'tamper', 'revoke'])
def test_export_revalidates_real_files_and_current_scope(client, page, database, damage):
    from app.models import Cooperation, Media
    from app.services.catalog_media import path_for
    c = page
    ok(save(client, c))
    vid = ok(snapshot(client, c))['versions'][0]['id']
    with database.sessions() as db:
        media = db.get(Media, UUID(c['images'][0]['id']))
        path = path_for(client.app.state.settings.catalog_storage_dir, media.storage_key)
        if damage == 'revoke':
            db.get(Cooperation, UUID(c['row']['id'])).shared_media_snapshot = []
            db.commit()
        elif damage == 'missing':
            path.unlink()
        else:
            data = path.read_bytes()
            path.write_bytes(bytes([data[0] ^ 1]) + data[1:])
    for kind in ('html', 'zip'):
        response = export(client, c, vid, kind)
        assert response.status_code in {409, 503}
        assert response.json()['error']['code'] in {'page_reference_invalid', 'storage_unavailable'}
        assert 'content-disposition' not in response.headers


@pytest.mark.parametrize('operation', ['draft', 'snapshot'])
def test_atomic_audit_rollback(client, page, database, operation):
    c = page
    ok(save(client, c))
    before = view(client, c)
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_page_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_page_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action LIKE 'page.%') EXECUTE FUNCTION reject_page_audit()"))
    error(save(client, c) if operation == 'draft' else snapshot(client, c), 503, 'database_unavailable')
    assert view(client, c) == before


@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_brand_four_roles_never_access_private_content(client, page, register, role):
    c = page
    ok(save(client, c))
    vid = ok(snapshot(client, c))['versions'][0]['id']
    data = command(client, c)
    token = c['bt'] if role == 'owner' else join(client, register, c['bw'] + '/catalog', c['bt'], role, 'brand-page-' + role + '@example.com')[1]
    auth(client, token)
    for base in (c['page'], c['page'].replace(c['cw'], c['bw'])):
        for suffix in ('', '/images', '/versions/' + vid + '/export/html', '/versions/' + vid + '/export/zip'):
            response = client.get(base + suffix)
            assert response.status_code in {403, 404}
            assert 'Private & title' not in response.text
        for suffix, body in [('/draft', {**data, 'content': content(c)}), ('/versions', {**data, 'request_id': str(uuid4())})]:
            response = client.post(base + suffix, json=body)
            assert response.status_code in {403, 404}


def test_lost_snapshot_response_replay_and_identifier_only_audit(client, page, database, monkeypatch):
    from app.errors import ApiError
    from app.models import AuditEvent, DetailPageVersion
    from app.services import detail_pages as service
    c = page
    ok(save(client, c))
    data = {**command(client, c), 'request_id': str(uuid4())}
    finish = service.finish
    def lost(*args, **kwargs):
        finish(*args, **kwargs)
        raise ApiError(503, 'response_unavailable', 'Committed response unavailable')
    with monkeypatch.context() as fault:
        fault.setattr(service, 'finish', lost)
        error(snapshot(client, c, data), 503, 'response_unavailable')
    committed = view(client, c)
    ok(save(client, c))
    current = view(client, c)
    assert ok(snapshot(client, c, data)) == current
    assert current['versions'] == committed['versions']
    with database.sessions() as db:
        row = db.scalar(select(DetailPageVersion))
        assert row.request_payload == data
        events = list(db.scalars(select(AuditEvent).where(AuditEvent.action.like('page.%'))))
        assert [e.action for e in events].count('page.snapshot') == 1
        assert len(events) == 3
        assert all(set(e.details) <= {'project_id', 'task_id', 'document_id', 'version_id'} for e in events)


def test_origin_session_and_foreign_version(client, page):
    c = page
    ok(save(client, c))
    assert export(client, c, str(uuid4())).status_code == 404
    for suffix in ('/draft', '/versions'):
        assert client.post(c['page'] + suffix, json={}, headers={'Origin': 'https://untrusted.invalid'}).status_code == 403
    client.cookies.clear()
    assert client.get(c['page']).status_code == 401
    assert client.get(c['page'] + '/images').status_code == 401


def test_repeated_image_html_checks_expansion_before_render(monkeypatch):
    from app import page_schemas as schemas
    from app.errors import ApiError
    from app.services import detail_page_exporter as exporter
    mid = str(uuid4())
    value = schemas.PageContent.model_validate({'title': 'Repeated', 'blocks': [
        {'id': str(uuid4()), 'type': 'image', 'kind': 'upload', 'media_id': mid, 'alt': '', 'caption': ''} for _ in range(20)]})
    data = b'x' * (2 * 1024 * 1024)
    manifest = [{'kind': 'upload', 'id': mid, 'name': 'upload-' + mid + '.png', 'mime_type': 'image/png', 'size': len(data), 'sha256': hashlib.sha256(data).hexdigest()}]
    def no_render(*args):
        raise AssertionError('Reject base64 expansion before allocating rendered HTML')
    monkeypatch.setattr(exporter, 'render', no_render)
    with pytest.raises(ApiError, match='page_export_limit'):
        exporter.build(value, manifest, {('upload', mid): data}, 'html')


@pytest.mark.parametrize('damage', ['name', 'hash', 'size', 'extra'])
def test_stored_manifest_cannot_control_zip_paths_or_hide_changes(client, page, database, damage):
    from app.models import DetailPageVersion
    c = page
    ok(save(client, c))
    vid = ok(snapshot(client, c))['versions'][0]['id']
    with database.sessions() as db:
        row = db.get(DetailPageVersion, UUID(vid))
        value = deepcopy(row.manifest)
        if damage == 'name':
            value[0]['name'] = '../../index.html'
        elif damage == 'hash':
            value[0]['sha256'] = '0' * 64
        elif damage == 'size':
            value[0]['size'] += 1
        else:
            value.append({**value[0], 'id': str(uuid4())})
        row.manifest = value
        db.commit()
    for kind in ('html', 'zip'):
        error(export(client, c, vid, kind), 409, 'page_reference_invalid')


def test_24mib_resource_boundary_and_preflight_no_partial_snapshot(client, page, database, monkeypatch):
    from app.models import CreatorProductionUpload
    from app.services import catalog_media
    c = page
    uploads = [ok(picture(client, c), 201) for _ in range(3)]
    value = {'title': 'Boundary', 'blocks': [dict(content(c)['blocks'][2], id=str(uuid4()), kind='upload', media_id=u['id']) for u in uploads]}
    ok(save(client, c, value))
    root = client.app.state.settings.catalog_storage_dir
    size = 8 * 1024 * 1024
    with database.sessions() as db:
        for item in uploads:
            row = db.get(CreatorProductionUpload, UUID(item['id']))
            path = catalog_media.path_for(root, row.storage_key)
            original = path.read_bytes()
            path.write_bytes(original + b'\0' * (size - len(original)))
            row.size = size
        db.commit()
    first = ok(snapshot(client, c))['versions'][0]
    assert sum(m['size'] for m in first['manifest']) == 24 * 1024 * 1024
    assert export(client, c, first['id']).status_code == 200
    html = export(client, c, first['id'], 'html')
    assert html.status_code == 200
    with database.sessions() as db:
        row = db.get(CreatorProductionUpload, UUID(uploads[0]['id']))
        path = catalog_media.path_for(root, row.storage_key)
        with path.open('ab') as file:
            file.write(b'x')
        row.size += 1
        db.commit()
    before = view(client, c)
    def no_read(*args):
        raise AssertionError('Reject oversized metadata before reading files')
    monkeypatch.setattr(catalog_media, 'read', no_read)
    error(snapshot(client, c), 409, 'page_export_limit')
    error(export(client, c, first['id']), 409, 'page_export_limit')
    assert view(client, c) == before


def test_missing_file_snapshot_fails_atomically_and_limit_is_50(client, page, database):
    from app.models import DetailPageDocument, DetailPageVersion, Media
    from app.services.catalog_media import path_for
    c = page
    ok(save(client, c))
    with database.sessions() as db:
        row = db.get(Media, UUID(c['images'][0]['id']))
        path_for(client.app.state.settings.catalog_storage_dir, row.storage_key).unlink()
    before = view(client, c)
    error(snapshot(client, c), 503, 'storage_unavailable')
    assert view(client, c) == before
    ok(save(client, c, {'title': 'No images', 'blocks': [{'id': str(uuid4()), 'type': 'text', 'text': 'Body'}]}))
    with database.sessions() as db:
        document = db.scalar(select(DetailPageDocument))
        for i in range(50):
            db.add(DetailPageVersion(document_id=document.id, sequence=i + 1, request_id=uuid4(), request_payload={},
                                    content=document.draft, source_version=1, manifest=[]))
        db.commit()
    assert len(view(client, c)['versions']) == 50
    error(snapshot(client, c), 409, 'page_snapshot_limit')


def test_migration_empty_roundtrip(database):
    from alembic import command as migration
    from sqlalchemy import inspect
    from test_multi_cooperation import migration_config
    from _migration_head import current_head
    with database.engine.begin() as conn:
        migration.downgrade(migration_config(conn), '0014_creative_planning')
        assert 'detail_page_documents' not in inspect(conn).get_table_names()
        assert 'detail_page_versions' not in inspect(conn).get_table_names()
        migration.upgrade(migration_config(conn), 'head')
        assert {'detail_page_documents', 'detail_page_versions'} <= set(inspect(conn).get_table_names())
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()


def test_0015_revision_body_nonempty_downgrade_refused(client, page, database):
    from _migration_head import current_head, run_revision
    before = ok(save(client, page))
    with pytest.raises(RuntimeError, match='Detail page data exists'):
        with database.engine.begin() as conn:
            run_revision(conn, '0015_detail_pages', 'downgrade')
    with database.engine.connect() as conn:
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()
    assert view(client, page) == before


def test_foreign_project_task_upload_and_version_are_not_reused(client, page, database):
    from app.models import DetailPageDocument, DetailPageVersion
    from test_brand import brief_data
    from test_cooperations import confirm, submitted
    c = page
    ok(save(client, c))
    vid = ok(snapshot(client, c))['versions'][0]['id']
    auth(client, c['bt'])
    brief = ok(client.post(c['base'] + '/briefs', json=brief_data({'id': c['brief']['brand_id']}, title='Other page', content_type='detail_page')), 201)
    brief = ok(client.patch(c['base'] + '/briefs/' + brief['id'], json={'version': 1, 'status': 'ready'}))
    invitation = ok(client.post(c['bw'] + '/cooperations', json={**c['data'], 'brief_id': brief['id'], 'brief_version': brief['version'], 'shared_media_ids': []}), 201)
    other = {**c, 'brief': brief, 'row': invitation}
    confirmed = ok(confirm(client, other, submitted(client, other)))
    other_id = UUID(confirmed['project_id'])
    other['p'] = c['production'] + '/' + str(other_id)
    auth(client, c['ct'])
    foreign_tid = task(client, other)['id']
    upload = ok(picture(client, other), 201)
    foreign_path = c['page'].replace(c['tid'], foreign_tid)
    assert client.get(foreign_path).status_code == 404
    assert client.get(foreign_path + '/images').status_code == 404
    data = {**command(client, c), 'content': content(c)}
    assert client.post(foreign_path + '/draft', json=data).status_code == 404
    assert client.post(foreign_path + '/versions', json={**command(client, c), 'request_id': str(uuid4())}).status_code == 404
    assert client.get(foreign_path + '/versions/' + vid + '/export/html').status_code == 404
    value = content(c)
    value['blocks'][2].update(kind='upload', media_id=upload['id'])
    error(save(client, c, value), 409, 'page_reference_invalid')
    assert ok(client.get(c['page'] + '/images', params={'kind': 'upload'}))['total'] == 0
    with database.sessions() as db:
        document = db.scalar(select(DetailPageDocument))
        other_document = DetailPageDocument(task_id=UUID(foreign_tid), project_id=other_id, creator_workspace_id=UUID(c['cw'].split('/')[4]), draft=document.draft, draft_source_version=1)
        db.add(other_document)
        db.flush()
        version = DetailPageVersion(document_id=other_document.id, sequence=1, request_id=uuid4(), request_payload={}, content=document.draft, source_version=1, manifest=[])
        db.add(version)
        db.flush()
        foreign_vid = str(version.id)
        db.commit()
    error(export(client, c, foreign_vid), 404, 'page_not_found')


@pytest.mark.parametrize('change', ['removed', 'viewer', 'assignee', 'closed', 'source'])
def test_lock_order_and_permissions_rechecked_after_wait(client, page, database, register, change):
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.models import BrandProject, CreatorProductionTask, Membership, Workspace, now
    c = page
    user, token, _ = join(client, register, c['cw'] + '/catalog', c['ct'], 'member', 'wait-page@example.com')
    auth(client, c['ct'])
    with database.sessions() as db:
        db.get(CreatorProductionTask, UUID(c['tid'])).assignee_id = UUID(user['id'])
        db.commit()
    ok(save(client, c))
    before = view(client, c)
    data = {**command(client, c), 'request_id': str(uuid4())}
    brand_id, creator_id = (UUID(c[k].split('/')[4]) for k in ('bw', 'cw'))
    with database.sessions() as controller, ThreadPoolExecutor(max_workers=1) as pool:
        controller.scalar(select(Workspace).where(Workspace.id == brand_id).with_for_update())
        blocker = controller.scalar(text('SELECT pg_backend_pid()'))
        def write():
            with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
                auth(other, token)
                return other.post(c['page'] + '/versions', json=data)
        future = pool.submit(write)
        try:
            blocked = False
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                with database.engine.connect() as observer:
                    blocked = observer.scalar(text('SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE :pid = ANY(pg_blocking_pids(pid)))'), {'pid': blocker})
                if blocked:
                    break
                time.sleep(0.02)
            assert blocked
            with database.sessions() as observer:
                assert observer.scalar(select(Workspace).where(Workspace.id == creator_id).with_for_update(nowait=True))
            member = controller.scalar(select(Membership).where(Membership.workspace_id == creator_id, Membership.user_id == UUID(user['id'])))
            if change == 'removed':
                controller.delete(member)
            elif change == 'viewer':
                member.role = 'viewer'
            elif change == 'assignee':
                controller.get(CreatorProductionTask, UUID(c['tid'])).assignee_id = UUID(c['creator']['id'])
            else:
                project = controller.get(BrandProject, UUID(before['project_id']))
                if change == 'closed':
                    project.creator_completed_at = now()
                else:
                    project.source_version += 1
        finally:
            controller.commit()
        assert future.result(timeout=10).status_code == {'removed': 404, 'viewer': 403, 'assignee': 403, 'closed': 409, 'source': 409}[change]
    assert view(client, c)['versions'] == []
