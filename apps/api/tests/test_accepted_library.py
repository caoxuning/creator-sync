import io
import json
import zipfile
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select
from PIL import Image

from test_brand import brand_api
from test_catalog import auth, catalog, error, join, ok
from test_cooperations import cooperation
from test_creator_production import production, task, picture, save, send, review


def body(sid, **extra):
    return dict(request_id=str(uuid4()), submission_id=sid, title='Accepted photo',
        category='photography', tags=['hero'], usage_scope='Own website only',
        allowed_channels=['website'], rights_confirmed=True, **extra)


@pytest.fixture
def accepted(client, production):
    c = production
    t = task(client, c)
    image = ok(picture(client, c), 201)
    t = ok(send(client, c, ok(save(client, c, t, [image]))))
    ok(review(client, c, t, 'accepted'))
    auth(client, c['bt'])
    return c, t['submissions'][-1]['id']


def test_minimal_accepted_sources(client, accepted):
    c, sid = accepted
    result = ok(client.get(c['bw'] + '/library/sources'))
    assert [r['submission_id'] for r in result['items']] == [sid]
    assert result['items'][0]['registered_asset_id'] is None


def test_minimal_register(client, accepted):
    c, sid = accepted
    path = c['bw'] + '/library'
    data = body(sid)
    a = ok(client.post(path + '/assets', json=data), 201)
    assert a['submission_id'] == sid and a['resource_count'] == 1
    assert ok(client.post(path + '/assets', json=data), 201) == a
    assert len(ok(client.get(path + '/assets'))['items']) == 1


def request_body(a, target, **extra):
    return dict(request_id=str(uuid4()), asset_id=a['id'], asset_version=a['version'],
        target_kind=target['kind'], target_id=target['id'], target_version=target['version'],
        channel=target['channel'], purpose='Campaign', **extra)


def registered(client, c, sid):
    path = c['bw'] + '/library'
    a = ok(client.post(path + '/assets', json=body(sid)), 201)
    target = next(t for t in ok(client.get(path + '/targets?kind=project'))['items'] if t['id'] == c['pp'].split('/')[-1])
    return path, a, target


def approve(client, path, a, r):
    return client.post(path + '/reuses/' + r['id'] + '/decision', json=dict(
        version=r['version'], asset_version=a['version'], decision='approved', reason='Checked', scope_confirmed=True))


def test_approval_policy_metadata_history_and_export(client, accepted):
    c, sid = accepted
    path, a, target = registered(client, c, sid)
    b = request_body(a, target)
    r = ok(client.post(path + '/reuses', json=b), 201)
    error(client.get(path + '/reuses/' + r['id'] + '/download'), 409, 'library_locked')
    r = ok(approve(client, path, a, r))
    a = ok(client.patch(path + '/assets/' + a['id'], json={'version': a['version'], 'title': 'Renamed'}))
    assert ok(client.get(path + '/reuses/' + r['id']))['can_download']
    preview = client.get(a['preview_url'])
    assert preview.status_code == 200 and preview.headers['content-type'] == 'image/jpeg'
    assert Image.open(io.BytesIO(preview.content)).width <= 320
    z = client.get(path + '/reuses/' + r['id'] + '/download')
    assert z.status_code == 200
    with zipfile.ZipFile(io.BytesIO(z.content)) as archive:
        assert {'usage.json', 'manifest.json'} <= set(archive.namelist())
        assert not any('..' in n or n.startswith('/') for n in archive.namelist())
        assert json.loads(archive.read('usage.json'))['reuse_id'] == r['id']
    error(client.patch(path + '/assets/' + a['id'], json={'version': a['version'], 'usage_scope': 'New scope'}), 422, 'invalid_input')
    a = ok(client.patch(path + '/assets/' + a['id'], json={'version': a['version'], 'usage_scope': 'New scope', 'rights_confirmed': True}))
    error(client.get(path + '/reuses/' + r['id'] + '/download'), 409, 'library_scope_conflict')
    assert not ok(client.get(path + '/reuses/' + r['id']))['scope_current']
    assert ok(client.post(path + '/reuses', json=b), 201)['id'] == r['id']
    assert ok(client.get(path + '/assets/' + a['id'] + '/history'))['total'] == 3


@pytest.mark.parametrize('side', ['brand', 'creator'])
@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_eight_roles_and_party_isolation(client, accepted, register, side, role):
    c, sid = accepted
    path, original, _ = registered(client, c, sid)
    wid, token = (c['bw'], c['bt']) if side == 'brand' else (c['cw'], c['ct'])
    auth(client, token)
    if role != 'owner':
        _, token, _ = join(client, register, wid + '/catalog', token, role)
        auth(client, token)
    path = wid + '/library'
    assert ok(client.get(path + '/sources'))['total'] == 1
    if side == 'creator':
        error(client.get(path + '/assets/' + original['id']), 404, 'library_not_found')
    response = client.post(path + '/assets', json=body(sid))
    assert response.status_code == (409 if side == 'brand' and role in ('owner', 'admin') else 201 if role in ('owner', 'admin') else 403)
    if side == 'creator' and role not in ('owner', 'admin'):
        return
    a = original if side == 'brand' else ok(response, 201)
    target = ok(client.get(path + '/targets?kind=project'))['items'][0]
    result = client.post(path + '/reuses', json=request_body(a, target))
    assert result.status_code == (403 if role == 'viewer' else 201)
    if role == 'viewer':
        return
    r = ok(result, 201)
    assert approve(client, path, a, r).status_code == (403 if role == 'member' else 200)
    if role == 'member':
        ok(client.post(path + '/reuses/' + r['id'] + '/cancel', json={'version': 1, 'reason': 'No longer needed'}))


def test_exact_replay_duplicates_scope_and_source_integrity(client, accepted, database):
    from app.models import BrandProject, BrandSubmissionMedia, Media
    c, sid = accepted
    path, a, target = registered(client, c, sid)
    error(client.post(path + '/assets', json=body(sid)), 409, 'library_source_conflict')
    b = request_body(a, target)
    r = ok(client.post(path + '/reuses', json=b), 201)
    error(client.post(path + '/reuses', json={**b, 'purpose': ' Campaign '}), 409, 'library_request_conflict')
    error(client.post(path + '/reuses', json={**b, 'request_id': str(uuid4())}), 409, 'library_duplicate')
    error(client.post(path + '/reuses', json={**b, 'request_id': str(uuid4()), 'channel': 'douyin'}), 409, 'library_scope_conflict')
    ok(approve(client, path, a, r))
    with database.sessions() as db:
        project = db.get(BrandProject, UUID(target['id']))
        project.title = 'Unrelated title'
        project.status = 'archived'
        project.version += 1
        db.commit()
    assert client.get(path + '/reuses/' + r['id'] + '/download').status_code == 200
    with database.sessions() as db:
        project = db.get(BrandProject, UUID(target['id']))
        project.scope_snapshot = {**project.scope_snapshot, 'brief': {**project.scope_snapshot['brief'], 'channel': 'douyin'}}
        db.commit()
    error(client.get(path + '/reuses/' + r['id'] + '/download'), 409, 'library_scope_conflict')
    with database.sessions() as db:
        media = db.scalar(select(Media).join(BrandSubmissionMedia, BrandSubmissionMedia.media_id == Media.id).where(BrandSubmissionMedia.submission_id == UUID(sid)))
        root = client.app.state.settings.finance_storage_dir
        (root / media.storage_key).write_bytes(b'x' * media.size)
    error(client.get(a['preview_url']), 409, 'library_resource_invalid')


def test_source_loss_blocks_new_and_pending_reuse_but_allows_cancel(client, accepted, database):
    from app.models import BrandSubmissionMedia, Media
    c, sid = accepted
    path, a, target = registered(client, c, sid)
    pending = ok(client.post(path + '/reuses', json=request_body(a, target)), 201)
    with database.sessions() as db:
        media = db.scalar(select(Media).join(BrandSubmissionMedia, BrandSubmissionMedia.media_id == Media.id)
            .where(BrandSubmissionMedia.submission_id == UUID(sid)))
        (client.app.state.settings.finance_storage_dir / media.storage_key).unlink()
    error(client.post(path + '/reuses', json=request_body(a, target)), 503, 'library_storage_unavailable')
    error(approve(client, path, a, pending), 503, 'library_storage_unavailable')
    cancelled = ok(client.post(path + '/reuses/' + pending['id'] + '/cancel', json={'version': 1, 'reason': 'Source unavailable'}))
    assert cancelled['status'] == 'cancelled'


def test_replay_returns_original_even_after_terminal_or_metadata(client, accepted):
    c, sid = accepted
    path = c['bw'] + '/library'
    b = body(sid)
    a = ok(client.post(path + '/assets', json=b), 201)
    target = ok(client.get(path + '/targets?kind=project'))['items'][0]
    rb = request_body(a, target)
    r = ok(client.post(path + '/reuses', json=rb), 201)
    ok(client.post(path + '/reuses/' + r['id'] + '/cancel', json={'version': 1, 'reason': 'Changed'}))
    ok(client.patch(path + '/assets/' + a['id'], json={'version': 1, 'archived': True}))
    assert ok(client.post(path + '/assets', json=b), 201) == a
    assert ok(client.post(path + '/reuses', json=rb), 201) == r


def test_reverting_identical_policy_restores_same_approval_without_new_history(client, accepted):
    c, sid = accepted
    path, a, target = registered(client, c, sid)
    r = ok(client.post(path + '/reuses', json=request_body(a, target)), 201)
    approved = ok(approve(client, path, a, r))
    b = ok(client.patch(path + '/assets/' + a['id'], json={'version': 1, 'usage_scope': 'Different policy', 'rights_confirmed': True}))
    error(client.get(path + '/reuses/' + r['id'] + '/download'), 409, 'library_scope_conflict')
    restored = ok(client.patch(path + '/assets/' + a['id'], json={'version': b['version'], 'usage_scope': a['usage_scope'], 'rights_confirmed': True}))
    assert client.get(path + '/reuses/' + r['id'] + '/download').status_code == 200
    current = ok(client.get(path + '/reuses/' + r['id']))
    assert current == approved
    assert current['policy_version'] == a['version'] == 1
    error(client.post(path + '/reuses', json=request_body(restored, target)), 409, 'library_duplicate')
    assert ok(client.get(path + '/reuses'))['total'] == 1


def test_plan_item_targets_scope_pagination_cancel_other_and_viewer_download(client, accepted, database, register):
    from test_content_plans import plan_data, item_data
    from app.models import BrandProject
    c, sid = accepted
    path, a, _ = registered(client, c, sid)
    with database.sessions() as db:
        p = db.get(BrandProject, UUID(a['source_project_id']))
        product = p.current_source_snapshot['product']['id']
    base = c['bw'] + '/content-plans'
    plan = ok(client.post(base, json=plan_data({'id': a['brand_id']})), 201)
    item = ok(client.post(base + '/' + plan['id'] + '/items', json=item_data(product_id=product)), 201)
    target = next(t for t in ok(client.get(path + '/targets?kind=plan_item'))['items'] if t['id'] == item['id'])
    expected_href = '/app/' + c['bw'].split('/')[-1] + '/plans?plan=' + plan['id'] + '&item=' + item['id']
    assert target['href'] == expected_href
    r = ok(client.post(path + '/reuses', json=request_body(a, target)), 201)
    assert r['target_href'] == expected_href
    _, member, _ = join(client, register, c['bw'] + '/catalog', c['bt'], 'member')
    auth(client, member)
    error(client.post(path + '/reuses/' + r['id'] + '/cancel', json={'version': 1, 'reason': 'Not mine'}), 403, 'forbidden')
    auth(client, c['bt'])
    ok(approve(client, path, a, r))
    _, viewer, _ = join(client, register, c['bw'] + '/catalog', c['bt'], 'viewer', 'viewer-library@example.com')
    auth(client, viewer)
    assert client.get(path + '/reuses/' + r['id'] + '/download').status_code == 200
    assert ok(client.get(path + '/reuses?target_kind=project'))['total'] == 0
    assert ok(client.get(path + '/reuses?target_id=' + item['id'] + '&offset=1')) == {'items': [], 'total': 1}


@pytest.mark.parametrize('case', ['pending', 'mapping', 'cooperation'])
def test_source_authority_revocation(client, accepted, database, case):
    from app.models import BrandSubmission, Cooperation, CreatorProductionSubmission
    c, sid = accepted
    path, a, _ = registered(client, c, sid)
    auth(client, c['ct'])
    ca = ok(client.post(c['cw'] + '/library/assets', json=body(sid)), 201)
    with database.sessions() as db:
        if case == 'pending':
            row = db.get(BrandSubmission, UUID(sid))
            row.decision, row.reviewed_at, row.reviewed_by = 'pending', None, None
        elif case == 'mapping':
            db.delete(db.scalar(select(CreatorProductionSubmission).where(CreatorProductionSubmission.brand_submission_id == UUID(sid))))
        else:
            row = db.scalar(select(Cooperation).where(Cooperation.project_id == UUID(a['source_project_id'])))
            row.status = 'revoked'
            row.project_id = row.proposal_id = row.confirmed_quote_id = None
        db.commit()
    assert ok(client.get(c['cw'] + '/library/sources'))['total'] == 0
    error(client.get(ca['preview_url']), 404, 'library_not_found')


def test_html_uses_frozen_exporter(client, page, monkeypatch):
    from test_page_artifacts import prepared, send as page_send
    c = page
    t = ok(page_send(client, c, prepared(client, c)))
    ok(review(client, c, t, 'accepted'))
    auth(client, c['bt'])
    from app.services import detail_page_exporter
    monkeypatch.setattr(detail_page_exporter, 'MAX_IMAGE_BYTES', 1)
    path, a, target = registered(client, c, t['submissions'][-1]['id'])
    assert a['content_type'] == 'detail_page'
    r = ok(client.post(path + '/reuses', json=request_body(a, target)), 201)
    ok(approve(client, path, a, r))
    z = client.get(path + '/reuses/' + r['id'] + '/download')
    assert z.status_code == 200
    with zipfile.ZipFile(io.BytesIO(z.content)) as archive:
        html = archive.read('index.html').decode()
        assert '&lt;script&gt;' in html and '<script>' not in html
        assert 'assets/resource-0.png' in html
        assert 'usage.json' in archive.namelist()


from test_detail_pages import page


@pytest.mark.parametrize('link_type', ['is_symlink', 'is_junction', 'reparse'])
@pytest.mark.parametrize('node', ['file', 'root', 'ancestor'])
def test_raw_storage_link_rejection(client, accepted, database, monkeypatch, link_type, node):
    import stat
    from pathlib import Path
    from types import SimpleNamespace
    from app.models import Media, BrandSubmissionMedia
    c, sid = accepted
    _, a, _ = registered(client, c, sid)
    root = client.app.state.settings.finance_storage_dir
    with database.sessions() as db:
        key = db.scalar(select(Media.storage_key).join(BrandSubmissionMedia, Media.id == BrandSubmissionMedia.media_id).where(BrandSubmissionMedia.submission_id == UUID(sid)))
    linked = {'file': root / key, 'root': root, 'ancestor': root.parent}[node]
    if link_type == 'reparse':
        original = Path.lstat
        def lstat(self, *args, **kwargs):
            if self == linked:
                return SimpleNamespace(st_mode=stat.S_IFDIR, st_file_attributes=stat.FILE_ATTRIBUTE_REPARSE_POINT)
            return original(self, *args, **kwargs)
        monkeypatch.setattr(Path, 'lstat', lstat)
    else:
        original = getattr(Path, link_type)
        monkeypatch.setattr(Path, link_type, lambda self: self == linked or original(self))
    error(client.get(a['preview_url']), 503, 'library_storage_unavailable')


@pytest.mark.parametrize('same_key', [True, False])
def test_pg_concurrent_registration(client, accepted, database, same_key):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from fastapi.testclient import TestClient
    from app.main import create_app
    c, sid = accepted
    data = body(sid)
    gate = Barrier(2)
    def run(i):
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, c['bt'])
            gate.wait(10)
            return other.post(c['bw'] + '/library/assets', json=data if same_key or i == 0 else {**data, 'request_id': str(uuid4())})
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(run, range(2)))
    assert sorted(r.status_code for r in results) == ([201, 201] if same_key else [201, 409])
    if same_key:
        assert results[0].json() == results[1].json()


@pytest.mark.parametrize('operation', ['reuse', 'decision'])
def test_pg_concurrent_reuse_and_decision(client, accepted, database, operation):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from fastapi.testclient import TestClient
    from app.main import create_app
    c, sid = accepted
    path, a, t = registered(client, c, sid)
    r = ok(client.post(path + '/reuses', json=request_body(a, t)), 201) if operation == 'decision' else None
    gate = Barrier(2)
    def run(_):
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, c['bt'])
            gate.wait(10)
            return approve(other, path, a, r) if r else other.post(path + '/reuses', json=request_body(a, t))
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(run, range(2)))
    assert sorted(r.status_code for r in results) == ([200, 409] if r else [201, 409])


def test_pg_waiting_writer_rechecks_demotion(client, accepted, database, register):
    from concurrent.futures import ThreadPoolExecutor
    import time
    from fastapi.testclient import TestClient
    from sqlalchemy import text
    from app.main import create_app
    from app.models import Workspace, Membership
    c, sid = accepted
    user, token, _ = join(client, register, c['bw'] + '/catalog', c['bt'], 'admin')
    wid = UUID(c['bw'].split('/')[-1])
    def run():
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, token)
            return other.post(c['bw'] + '/library/assets', json=body(sid))
    with database.sessions() as locker, ThreadPoolExecutor(max_workers=1) as pool:
        locker.scalar(select(Workspace).where(Workspace.id == wid).with_for_update())
        future = pool.submit(run)
        deadline = time.monotonic() + 10
        waiting = False
        while time.monotonic() < deadline:
            with database.engine.connect() as conn:
                waiting = bool(conn.scalar(text("SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE pid != pg_backend_pid() AND wait_event_type='Lock' AND query LIKE '%workspaces%FOR UPDATE%')")))
            if waiting:
                break
            time.sleep(.05)
        assert waiting
        member = locker.scalar(select(Membership).where(Membership.workspace_id == wid, Membership.user_id == UUID(user['id'])))
        member.role = 'viewer'
        locker.commit()
        error(future.result(15), 403, 'forbidden')


def test_audit_rollback_and_unknown_commit(client, accepted, database, monkeypatch):
    from sqlalchemy import text, func
    from app.models import LibraryAsset, LibraryAssetRevision
    c, sid = accepted
    path = c['bw'] + '/library/assets'
    data = body(sid)
    commit = database.sessions.class_.commit
    def lost(session):
        commit(session)
        raise RuntimeError('lost reply')
    with monkeypatch.context() as patch:
        patch.setattr(database.sessions.class_, 'commit', lost)
        error(client.post(path, json=data), 500, 'internal_error')
    a = ok(client.post(path, json=data), 201)
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_library_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_library_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = 'library.asset_update') EXECUTE FUNCTION reject_library_audit()"))
    error(client.patch(path + '/' + a['id'], json={'version': 1, 'title': 'Rollback'}), 503, 'database_unavailable')
    assert ok(client.get(path + '/' + a['id'])) == a
    with database.sessions() as db:
        assert db.scalar(select(func.count()).select_from(LibraryAsset)) == 1
        assert db.scalar(select(func.count()).select_from(LibraryAssetRevision)) == 1


@pytest.mark.parametrize('populated', [True, False])
def test_0021_revision_body_only_three_tables_and_original_rows_unchanged(client, accepted, database, populated):
    from _migration_head import current_head, run_revision
    from sqlalchemy import inspect, text
    c, sid = accepted
    library_tables = {'library_assets', 'library_asset_revisions', 'library_reuses'}
    with database.engine.begin() as conn:
        tables = set(inspect(conn).get_table_names()) - {'alembic_version'} - library_tables
        def fingerprints():
            return {name: conn.execute(text('SELECT md5(coalesce(string_agg(to_jsonb(t)::text, chr(10) ORDER BY to_jsonb(t)::text), \'\')) FROM "' + name + '" t')).scalar() for name in tables}
        before = fingerprints()
        # A historical revision-body test, not a head-to-0020 chain downgrade.
        run_revision(conn, '0021_accepted_library', 'downgrade')
        assert set(inspect(conn).get_table_names()) == tables | {'alembic_version'}
        assert fingerprints() == before
        run_revision(conn, '0021_accepted_library', 'upgrade')
        assert fingerprints() == before
        assert set(inspect(conn).get_table_names()) == tables | {'alembic_version'} | library_tables
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()
    if populated:
        path, asset, target = registered(client, c, sid)
        reuse = ok(client.post(path + '/reuses', json=request_body(asset, target)), 201)
        ok(approve(client, path, asset, reuse))
        with database.engine.connect() as conn:
            tables |= library_tables
            before = fingerprints()
        with pytest.raises(RuntimeError, match='populated'):
            with database.engine.begin() as conn:
                run_revision(conn, '0021_accepted_library', 'downgrade')
        with database.engine.connect() as conn:
            assert fingerprints() == before
            assert set(inspect(conn).get_table_names()) == tables | {'alembic_version'}
            assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()
        assert client.get(path + '/reuses/' + reuse['id'] + '/download').status_code == 200
    else:
        with database.engine.begin() as conn:
            run_revision(conn, '0021_accepted_library', 'downgrade')
            run_revision(conn, '0021_accepted_library', 'upgrade')
            assert fingerprints() == before


@pytest.mark.parametrize('bad', [{'version': True}, {'title': None}, {}, {'usage_scope': 'Changed', 'rights_confirmed': 'true'}, {'submission_id': str(uuid4())}])
def test_patch_strict_input(client, accepted, bad):
    c, sid = accepted
    path, a, _ = registered(client, c, sid)
    error(client.patch(path + '/assets/' + a['id'], json={'version': 1, **bad}), 422, 'invalid_input')


def test_registration_budget_and_private_submission_id_denied(client, accepted, database, monkeypatch):
    from app.models import CreatorProductionSubmission
    from app.services import accepted_library as service
    c, sid = accepted
    path = c['bw'] + '/library/assets'
    with database.sessions() as db:
        private_id = db.scalar(select(CreatorProductionSubmission.id).where(CreatorProductionSubmission.brand_submission_id == UUID(sid)))
    error(client.post(path, json=body(str(private_id))), 404, 'library_not_found')
    monkeypatch.setattr(service, 'MAX_BYTES', 1)
    error(client.post(path, json=body(sid)), 413, 'library_export_limit')
    assert ok(client.get(path))['total'] == 0


def test_empty_0021_revision_body_roundtrip_keeps_head(database):
    from _migration_head import current_head, run_revision
    from sqlalchemy import inspect, text
    with database.engine.begin() as conn:
        tables = set(inspect(conn).get_table_names())
        run_revision(conn, '0021_accepted_library', 'downgrade')
        assert set(inspect(conn).get_table_names()) == tables - {'library_assets', 'library_asset_revisions', 'library_reuses'}
        run_revision(conn, '0021_accepted_library', 'upgrade')
        assert set(inspect(conn).get_table_names()) == tables
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()


def test_registration_rejects_mismatched_real_image_type(client, accepted, database):
    from app.models import Media, BrandSubmissionMedia
    c, sid = accepted
    with database.sessions() as db:
        image = db.scalar(select(Media).join(BrandSubmissionMedia, Media.id == BrandSubmissionMedia.media_id).where(BrandSubmissionMedia.submission_id == UUID(sid)))
        image.mime_type = 'image/jpeg'
        db.commit()
    error(client.post(c['bw'] + '/library/assets', json=body(sid)), 409, 'library_resource_invalid')


def test_storage_helper_errors_are_library_scoped(client, accepted, monkeypatch):
    from app.services import catalog_media
    from app.errors import ApiError
    c, sid = accepted
    _, a, _ = registered(client, c, sid)
    def unavailable(*args):
        raise ApiError(503, 'storage_unavailable', 'unavailable')
    monkeypatch.setattr(catalog_media, 'path_for', unavailable)
    error(client.get(a['preview_url']), 503, 'library_storage_unavailable')


def test_asset_archive_preserves_approved_package_and_blocks_new_approval(client, accepted):
    c, sid = accepted
    path, a, target = registered(client, c, sid)
    r = ok(client.post(path + '/reuses', json=request_body(a, target)), 201)
    ok(approve(client, path, a, r))
    a = ok(client.patch(path + '/assets/' + a['id'], json={'version': 1, 'archived': True}))
    assert client.get(path + '/reuses/' + r['id'] + '/download').status_code == 200
    assert ok(client.get(path + '/assets'))['total'] == 0
    assert ok(client.get(path + '/assets?archived=true'))['total'] == 1
    error(client.post(path + '/reuses', json=request_body(a, target)), 409, 'library_locked')


@pytest.mark.parametrize('change', ['null_product', 'missing_product', 'foreign_brand'])
def test_target_effective_product_scope_is_strict(client, accepted, database, change):
    from app.models import BrandProject
    c, sid = accepted
    path, a, t = registered(client, c, sid)
    r = ok(client.post(path + '/reuses', json=request_body(a, t)), 201)
    ok(approve(client, path, a, r))
    with database.sessions() as db:
        p = db.get(BrandProject, UUID(t['id']))
        snapshot = dict(p.current_source_snapshot)
        if change == 'null_product':
            snapshot['product'] = None
        elif change == 'missing_product':
            del snapshot['product']
        else:
            snapshot['brand'] = {**snapshot['brand'], 'id': str(uuid4())}
        p.current_source_snapshot = snapshot
        db.commit()
    error(client.get(path + '/reuses/' + r['id'] + '/download'), 409, 'library_scope_conflict')


def test_registration_decodes_entire_jpeg_not_only_header(client, accepted, database):
    from app.models import Media, BrandSubmissionMedia
    c, sid = accepted
    stream = io.BytesIO()
    Image.new('RGB', (100, 100), 'red').save(stream, 'JPEG')
    truncated = stream.getvalue()[:-25]
    with database.sessions() as db:
        image = db.scalar(select(Media).join(BrandSubmissionMedia, Media.id == BrandSubmissionMedia.media_id).where(BrandSubmissionMedia.submission_id == UUID(sid)))
        image.width = image.height = 100
        image.size, image.mime_type = len(truncated), 'image/jpeg'
        (client.app.state.settings.finance_storage_dir / image.storage_key).write_bytes(truncated)
        db.commit()
    error(client.post(c['bw'] + '/library/assets', json=body(sid)), 409, 'library_resource_invalid')


def test_creator_source_requires_exact_published_upload_mapping(client, accepted, database):
    from app.models import CreatorProductionSubmission
    c, sid = accepted
    auth(client, c['ct'])
    with database.sessions() as db:
        link = db.scalar(select(CreatorProductionSubmission).where(CreatorProductionSubmission.brand_submission_id == UUID(sid)))
        link.media_ids = [str(uuid4())]
        db.commit()
    assert ok(client.get(c['cw'] + '/library/sources')) == {'items': [], 'total': 0}
    error(client.post(c['cw'] + '/library/assets', json=body(sid)), 404, 'library_not_found')


def test_registry_and_download_do_not_mutate_source_business_rows(client, accepted, database):
    from sqlalchemy import text
    c, sid = accepted
    tables = ('brand_projects', 'brand_tasks', 'brand_submissions', 'brand_submission_media',
        'creator_production_tasks', 'creator_production_submissions', 'creator_production_uploads', 'catalog_media', 'page_artifacts')
    def fingerprints():
        with database.engine.connect() as conn:
            return {name: conn.execute(text('SELECT md5(coalesce(string_agg(to_jsonb(t)::text, chr(10) ORDER BY to_jsonb(t)::text), \'\')) FROM "' + name + '" t')).scalar() for name in tables}
    before = fingerprints()
    path, a, t = registered(client, c, sid)
    r = ok(client.post(path + '/reuses', json=request_body(a, t)), 201)
    ok(approve(client, path, a, r))
    assert client.get(path + '/reuses/' + r['id'] + '/download').status_code == 200
    auth(client, c['ct'])
    ok(client.post(c['cw'] + '/library/assets', json=body(sid)), 201)
    assert fingerprints() == before


def test_library_openapi_has_exact_public_fields_and_prefixed_dtos():
    from app.main import create_app
    definitions = create_app().openapi()['components']['schemas']
    expected = {
        'LibraryAssetOut': 'id version title category tags content_type usage_scope allowed_channels policy_hash brand_id product_id source_project_id source_task_id submission_id sequence accepted_at archived resource_count preview_url created_at updated_at',
        'LibraryRevisionOut': 'version title category tags usage_scope allowed_channels policy_hash actor_name created_at',
        'LibraryTargetOut': 'id kind title version brand_id product_id channel href',
        'LibraryReuseOut': 'id version asset_id asset_title target_kind target_id target_title target_href channel purpose status policy_version policy_hash usage_scope allowed_channels scope_current can_download created_by created_by_name decision_reason decided_by_name decided_at created_at updated_at',
    }
    for name, keys in expected.items():
        assert set(definitions[name]['properties']) == set(keys.split())
    assert 'ProjectOut' in definitions and 'ProjectPage' in definitions


@pytest.mark.parametrize('link_type', ['is_symlink', 'is_junction', 'reparse'])
def test_library_checks_pre_resolution_configured_root(client, accepted, database, monkeypatch, tmp_path, link_type):
    import stat
    from pathlib import Path
    from types import SimpleNamespace
    from fastapi.testclient import TestClient
    from app.config import Settings
    from app.main import create_app
    c, sid = accepted
    _, a, _ = registered(client, c, sid)
    real_root = client.app.state.settings.catalog_storage_dir
    configured = tmp_path / 'startup-alias'
    resolve = Path.resolve
    def alias(self, *args, **kwargs):
        if self == configured or configured in self.parents:
            return real_root / self.relative_to(configured)
        return resolve(self, *args, **kwargs)
    monkeypatch.setattr(Path, 'resolve', alias)
    if link_type == 'reparse':
        original = Path.lstat
        def lstat(self, *args, **kwargs):
            if self == configured:
                return SimpleNamespace(st_mode=stat.S_IFDIR, st_file_attributes=stat.FILE_ATTRIBUTE_REPARSE_POINT)
            return original(self, *args, **kwargs)
        monkeypatch.setattr(Path, 'lstat', lstat)
    else:
        original = getattr(Path, link_type)
        monkeypatch.setattr(Path, link_type, lambda self: self == configured or original(self))
    monkeypatch.setenv('CATALOG_STORAGE_DIR', str(configured))
    settings = Settings()
    assert settings.catalog_storage_dir == real_root and settings.finance_storage_dir == configured
    with TestClient(create_app(settings=settings, database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
        auth(other, c['bt'])
        error(other.get(a['preview_url']), 503, 'library_storage_unavailable')


@pytest.mark.parametrize('case', ['changed_product', 'missing_history'])
def test_registration_binds_formal_source_version_not_current_product(client, accepted, database, case):
    from app.models import BrandProject, BrandSubmission, BrandSourceVersion
    c, sid = accepted
    with database.sessions() as db:
        formal = db.get(BrandSubmission, UUID(sid))
        p = db.get(BrandProject, formal.project_id)
        original_product = p.current_source_snapshot['product']['id']
        if case == 'missing_history':
            formal.source_version = 999
        else:
            p.current_source_snapshot = {**p.current_source_snapshot, 'product': None, 'sku': None}
            p.source_version += 1
        db.commit()
    response = client.post(c['bw'] + '/library/assets', json=body(sid))
    if case == 'missing_history':
        error(response, 409, 'library_resource_invalid')
    else:
        assert ok(response, 201)['product_id'] == original_product
