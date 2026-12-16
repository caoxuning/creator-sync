from uuid import uuid4
from uuid import UUID
from io import BytesIO
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from threading import Event
import time

import pytest
from PIL import Image
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from app.main import create_app
from app.models import Membership, MessagingConversation, MessagingMessage, AuditEvent

from test_brand import brand_api
from test_catalog import auth, catalog, error, join, ok
from test_cooperations import cooperation
from test_catalog_media import image_bytes
from test_marketplace import market, listing, publish


def send_text(client, path, text='hello', key=None):
    return client.post(path + '/messages', json={'request_id': key or str(uuid4()), 'text': text})


def path_for(c, row, side='bw'):
    return c[side] + '/messaging/conversations/' + row['id']


def opened(client, c):
    auth(client, c['bt'])
    return ok(client.post(c['bw'] + '/messaging/conversations', json={
        'source_kind': 'cooperation', 'source_id': c['row']['id']}), 201)


def test_bilateral_text_files_members_cursor_and_source_filter(client, cooperation, register):
    c = cooperation
    row = opened(client, c)
    bp = c['bw'] + '/messaging'
    cp = c['cw'] + '/messaging'
    thread = '/conversations/' + row['id']
    assert opened(client, c)['id'] == row['id']
    data = {'request_id': str(uuid4()), 'text': '  hello\n'}
    message = ok(client.post(bp + thread + '/messages', json=data), 201)
    assert message['sequence'] == 1 and message['text'] == data['text']
    assert ok(client.post(bp + thread + '/messages', json=data), 201) == message
    auth(client, c['ct'])
    assert ok(client.get(cp + '/unread')) == {'unread_count': 1, 'conversation_count': 1}
    assert ok(client.get(cp + thread + '/messages'))['items'] == [message]
    reply = ok(client.post(cp + thread + '/files', data={'request_id': str(uuid4()), 'text': ''},
        files={'file': ('note.txt', b'private note', 'text/plain')}), 201)
    assert reply['sequence'] == 2
    download = client.get(reply['attachment']['content_url'])
    assert download.content == b'private note' and download.headers['content-disposition'].startswith('attachment')
    assert ok(client.post(cp + thread + '/read', json={'up_to_sequence': 1}))['unread_count'] == 0
    _, mt, member = join(client, register, c['cb'], c['bt'], 'viewer')
    params = {'source_kind': 'cooperation', 'source_id': c['row']['id']}
    assert ok(client.get(bp + '/conversations', params=params)) == {'items': [], 'total': 0}
    auth(client, c['bt'])
    current = ok(client.get(bp + thread))
    participants = ok(client.put(bp + thread + '/participants', json={
        'version': current['version'], 'membership_ids': [member['id']]}))
    auth(client, mt)
    found = ok(client.get(bp + '/conversations', params=params))
    assert found['total'] == 1 and found['items'][0]['unread_count'] == 0
    assert client.get(bp + '/conversations', params={'source_id': c['row']['id']}).status_code == 422
    assert ok(client.get(bp + thread + '/messages'))['last_sequence'] == 2
    error(client.post(bp + thread + '/messages', json={'request_id': str(uuid4()), 'text': 'no'}), 403, 'forbidden')
    assert client.get(bp + thread + '/messages/' + reply['id'] + '/attachment').content == b'private note'
    auth(client, c['bt'])
    ok(client.put(bp + thread + '/participants', json={'version': participants['version'], 'membership_ids': []}))
    auth(client, mt)
    error(client.get(bp + thread), 404, 'messaging_not_found')
    error(client.get(bp + thread + '/messages/' + reply['id'] + '/attachment'), 404, 'messaging_not_found')


def test_pagination_and_monotone_cursor_count_only_other_sender(client, cooperation):
    c = cooperation
    row = opened(client, c)
    bp, cp = path_for(c, row), path_for(c, row, 'cw')
    for n in range(5):
        ok(send_text(client, bp, str(n)), 201)
    auth(client, c['ct'])
    ok(send_text(client, cp, 'own reply'), 201)
    latest = ok(client.get(cp + '/messages', params={'limit': 2}))
    assert [m['sequence'] for m in latest['items']] == [5, 6]
    assert latest['has_more'] is True and latest['last_sequence'] == 6
    earlier = ok(client.get(cp + '/messages', params={'before': 5, 'limit': 2}))
    assert [m['sequence'] for m in earlier['items']] == [3, 4] and earlier['has_more'] is True
    after = ok(client.get(cp + '/messages', params={'after': 1, 'limit': 2}))
    assert [m['sequence'] for m in after['items']] == [2, 3] and after['has_more'] is True
    assert ok(client.get(cp + '/messages', params={'after': 5}))['has_more'] is False
    assert client.get(cp + '/messages', params={'before': 4, 'after': 0}).status_code == 422
    assert ok(client.get(c['cw'] + '/messaging/unread'))['unread_count'] == 5
    assert ok(client.post(cp + '/read', json={'up_to_sequence': 3}))['unread_count'] == 2
    assert ok(client.post(cp + '/read', json={'up_to_sequence': 1}))['read_sequence'] == 3
    assert client.post(cp + '/read', json={'up_to_sequence': 7}).status_code == 422
    assert client.post(cp + '/read', json={'up_to_sequence': True}).status_code == 422


def test_precise_json_and_raw_file_replay(client, cooperation, database):
    c = cooperation
    p = path_for(c, opened(client, c))
    key = str(uuid4())
    ok(send_text(client, p, ' x ', key), 201)
    error(send_text(client, p, 'x', key), 409, 'messaging_request_conflict')
    data = {'request_id': str(uuid4()), 'text': ''}
    raw = image_bytes()
    response = ok(client.post(p + '/files', data=data, files={'file': ('x.png', raw, 'image/png')}), 201)
    assert ok(client.post(p + '/files', data=data, files={'file': ('x.png', raw, 'image/png')}), 201) == response
    error(client.post(p + '/files', data=data, files={'file': ('other.png', raw, 'image/png')}), 409, 'messaging_request_conflict')
    error(client.post(p + '/files', data=data, files={'file': ('x.png', raw, 'text/plain')}), 409, 'messaging_request_conflict')
    error(client.post(p + '/files', data=data, files={'file': ('x.png', b'broken image', 'image/png')}), 409, 'messaging_request_conflict')
    with database.sessions() as db:
        assert db.scalar(select(MessagingConversation.last_sequence)) == 2
        assert db.scalar(select(MessagingConversation.attachment_bytes)) == response['attachment']['size']
    preview = client.get(response['attachment']['preview_url'])
    with Image.open(BytesIO(preview.content)) as im:
        assert im.format == 'JPEG' and im.width <= 320 and im.height <= 240
    assert b'private-image-metadata' not in client.get(response['attachment']['content_url']).content
    assert all(secret not in str(response) for secret in ('storage_key', 'request_payload', '@example'))


def test_cross_side_grant_forbidden_and_regrant_resets_cursor(client, cooperation, register):
    c = cooperation
    row = opened(client, c)
    p = path_for(c, row)
    _, mt, member = join(client, register, c['cb'], c['bt'], 'member')
    _, _, other = join(client, register, c['cw'] + '/catalog', c['ct'], 'viewer', 'other-side@example.com')
    auth(client, c['bt'])
    error(client.put(p + '/participants', json={'version': 1, 'membership_ids': [other['id']]}), 403, 'forbidden')
    assert ok(client.get(p + '/participants'))['version'] == 1
    granted = ok(client.put(p + '/participants', json={'version': 1, 'membership_ids': [member['id']]}))
    ok(send_text(client, p), 201)
    auth(client, mt)
    assert ok(client.get(c['bw'] + '/messaging/unread'))['unread_count'] == 1
    assert ok(client.get(p + '/participants'))['eligible'] == []
    ok(send_text(client, p, 'member send'), 201)
    auth(client, c['bt'])
    removed = ok(client.put(p + '/participants', json={'version': ok(client.get(p))['version'], 'membership_ids': []}))
    ok(send_text(client, p), 201)
    ok(client.put(p + '/participants', json={'version': ok(client.get(p))['version'], 'membership_ids': [member['id']]}))
    auth(client, mt)
    assert ok(client.get(c['bw'] + '/messaging/unread'))['unread_count'] == 0
    assert len(ok(client.get(p + '/messages'))['items']) == 3


def test_old_membership_never_revives_and_manager_demotion_loses_auto(client, cooperation, register, database):
    c = cooperation
    row = opened(client, c)
    p = path_for(c, row)
    user, mt, member = join(client, register, c['cb'], c['bt'], 'member')
    auth(client, c['bt'])
    ok(client.put(p + '/participants', json={'version': 1, 'membership_ids': [member['id']]}))
    with database.sessions() as db:
        db.delete(db.get(Membership, UUID(member['id'])))
        db.flush()
        db.add(Membership(workspace_id=UUID(c['bw'].split('/')[-1]), user_id=UUID(user['id']), role='member'))
        db.commit()
    auth(client, mt)
    error(client.get(p), 404, 'messaging_not_found')
    with database.sessions() as db:
        m = db.scalar(select(Membership).where(Membership.user_id == UUID(user['id'])))
        m.role = 'admin'
        db.commit()
    assert ok(client.get(p))['can_manage'] is True
    with database.sessions() as db:
        m = db.scalar(select(Membership).where(Membership.user_id == UUID(user['id'])))
        m.role = 'viewer'
        db.commit()
    error(client.get(p), 404, 'messaging_not_found')


def test_source_termination_and_closed_state_allow_exact_receipt_not_new_send(client, cooperation, database):
    c = cooperation
    row = opened(client, c)
    p = path_for(c, row)
    key = str(uuid4())
    ok(send_text(client, p, key=key), 201)
    closed = ok(client.post(p + '/status', json={'version': ok(client.get(p))['version'], 'status': 'closed'}))
    assert ok(send_text(client, p, key=key), 201)['sequence'] == 1
    error(send_text(client, p), 409, 'messaging_locked')
    assert ok(client.post(p + '/status', json={'version': closed['version'], 'status': 'closed'}))['version'] == closed['version']
    error(client.post(p + '/status', json={'version': 1, 'status': 'active'}), 409, 'messaging_version_conflict')
    reopened = ok(client.post(p + '/status', json={'version': closed['version'], 'status': 'active'}))
    with database.engine.begin() as conn:
        conn.execute(text("UPDATE cooperations SET status='revoked'"))
    assert ok(client.get(p))['can_send'] is False
    assert ok(client.get(p + '/messages'))['last_sequence'] == 1
    assert ok(send_text(client, p, key=key), 201)['sequence'] == 1
    error(send_text(client, p), 409, 'messaging_locked')
    error(client.post(p + '/status', json={'version': reopened['version'], 'status': 'active'}), 409, 'messaging_locked')


def test_json_and_multipart_nul_are_422_and_send_bumps_version(client, cooperation):
    c = cooperation
    p = path_for(c, opened(client, c))
    error(send_text(client, p, 'bad\0text'), 422, 'invalid_input')
    error(client.post(p + '/files', data={'request_id': str(uuid4()), 'text': 'bad\0text'},
        files={'file': ('x.txt', b'x', 'text/plain')}), 422, 'invalid_input')
    ok(send_text(client, p), 201)
    assert ok(client.get(p))['version'] == 2
    error(client.post(p + '/status', json={'version': 1, 'status': 'closed'}), 409, 'messaging_version_conflict')


def test_consultation_shell_never_copies_private_brief(client, market):
    m = market
    path, service = listing(client, m)
    service = publish(client, path, service)
    auth(client, m['bt'])
    consult = ok(client.post(m['bw'] + '/marketplace/consultations', json=dict(service_id=service['id'],
        service_version=service['published_version'], brand_id=m['brand']['id'], title='TOP SECRET',
        requirements='SECRET PRIVATE DRAFT', due_date='2028-03-31', option_keys=[], request_id=str(uuid4()))), 201)
    data = {'source_kind': 'consultation', 'source_id': consult['id']}
    auth(client, m['ct'])
    error(client.post(m['cw'] + '/messaging/conversations', json=data), 404, 'messaging_not_found')
    assert ok(client.get(m['cw'] + '/messaging/sources', params={'kind': 'consultation'})) == {'items': [], 'total': 0}
    auth(client, m['bt'])
    row = ok(client.post(m['bw'] + '/messaging/conversations', json=data), 201)
    assert row['title'] == 'Public title'
    assert row['source_href'] == m['bw'].replace('/api/v1/workspaces/', '/app/') + '/marketplace?tab=consultations'
    auth(client, m['ct'])
    out = ok(client.get(m['cw'] + '/messaging/conversations/' + row['id']))
    assert out['source_href'] is None and 'SECRET' not in str(out)


@pytest.mark.parametrize('filename,content,mime,status', [
    ('x.txt', b'\xff', 'text/plain', 422), ('x.txt', b'a\0b', 'text/plain', 422),
    ('x.txt', b'ok', 'text/html', 422), ('x.pdf', b'%PDF', 'application/pdf', 422),
    ('x.png', b'bad', 'image/png', 422), ('x.png', b'x' * (5 * 1024 * 1024 + 1), 'image/png', 413),
    ('x.txt', b'x' * (1024 * 1024 + 1), 'text/plain', 413),
], ids=['invalid-utf8', 'nul', 'fake-mime', 'pdf', 'broken-image', 'image-budget', 'text-budget'])
def test_file_validation_does_not_advance_sequence(client, cooperation, filename, content, mime, status):
    p = path_for(cooperation, opened(client, cooperation))
    response = client.post(p + '/files', data={'request_id': str(uuid4()), 'text': ''}, files={'file': (filename, content, mime)})
    assert response.status_code == status, response.text
    assert ok(client.get(p))['last_sequence'] == 0


def test_unknown_commit_preserves_file_and_replay(client, cooperation, database, monkeypatch):
    from sqlalchemy.orm import Session
    c = cooperation
    p = path_for(c, opened(client, c))
    original = Session.commit
    armed = True
    def unknown(db):
        nonlocal armed
        original(db)
        if armed:
            armed = False
            raise RuntimeError('unknown commit')
    data = {'request_id': str(uuid4()), 'text': ''}
    monkeypatch.setattr(Session, 'commit', unknown)
    assert client.post(p + '/files', data=data, files={'file': ('x.txt', b'persisted', 'text/plain')}).status_code == 500
    monkeypatch.setattr(Session, 'commit', original)
    out = ok(client.post(p + '/files', data=data, files={'file': ('x.txt', b'persisted', 'text/plain')}), 201)
    assert out['sequence'] == 1 and client.get(out['attachment']['content_url']).content == b'persisted'


def test_audit_failure_rolls_back_message_and_file(client, cooperation, monkeypatch):
    from app.services import messaging
    c = cooperation
    p = path_for(c, opened(client, c))
    def failed(*args, **kwargs):
        raise RuntimeError('audit failure')
    monkeypatch.setattr(messaging, 'audit', failed)
    assert client.post(p + '/files', data={'request_id': str(uuid4()), 'text': ''}, files={'file': ('x.txt', b'x', 'text/plain')}).status_code == 500
    assert ok(client.get(p))['last_sequence'] == 0
    root = client.app.state.settings.finance_storage_dir / 'messaging'
    assert list(root.iterdir()) == []


def test_concurrent_same_key_creates_one_message(client, cooperation, database):
    c = cooperation
    p = path_for(c, opened(client, c))
    key = str(uuid4())
    def run(_):
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, c['bt'])
            return ok(send_text(other, p, key=key), 201)
    with ThreadPoolExecutor(max_workers=2) as pool:
        a, b = list(pool.map(run, range(2)))
    assert a == b and a['sequence'] == 1


def test_lock_wait_rechecks_membership_after_demotion(client, cooperation, register, database):
    c = cooperation
    p = path_for(c, opened(client, c))
    _, at, member = join(client, register, c['cb'], c['bt'], 'admin')
    wid = UUID(c['bw'].split('/')[-1])
    with database.engine.connect() as conn:
        tx = conn.begin()
        conn.execute(text('SELECT id FROM workspaces WHERE id=:wid FOR UPDATE'), {'wid': wid})
        entered = Event()
        def run():
            with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
                auth(other, at)
                entered.set()
                return send_text(other, p)
        with ThreadPoolExecutor(max_workers=1) as pool:
            future = pool.submit(run)
            assert entered.wait(3)
            time.sleep(0.2)
            assert not future.done()
            conn.execute(text("UPDATE memberships SET role='member' WHERE id=:mid"), {'mid': UUID(member['id'])})
            tx.commit()
            error(future.result(timeout=10), 404, 'messaging_not_found')
    auth(client, c['bt'])
    assert ok(client.get(p))['last_sequence'] == 0


def test_sequence_and_attachment_budget_do_not_mutate_on_limit(client, cooperation, database):
    c = cooperation
    p = path_for(c, opened(client, c))
    with database.engine.begin() as conn:
        conn.execute(text('UPDATE messaging_conversations SET attachment_bytes=67108864'))
    error(client.post(p + '/files', data={'request_id': str(uuid4()), 'text': ''}, files={'file': ('x.txt', b'x', 'text/plain')}), 409, 'messaging_limit')
    assert ok(client.get(p))['last_sequence'] == 0
    with database.engine.begin() as conn:
        conn.execute(text('UPDATE messaging_conversations SET last_sequence=10000'))
    error(send_text(client, p), 409, 'messaging_limit')


def test_multipart_duplicate_extra_and_body_budget(client, cooperation):
    c = cooperation
    p = path_for(c, opened(client, c))
    for files in [
        [('request_id', (None, str(uuid4()))), ('text', (None, '')), ('file', ('x.txt', b'x', 'text/plain')), ('text', (None, 'extra'))],
        [('request_id', (None, str(uuid4()))), ('text', (None, '')), ('file', ('x.txt', b'x', 'text/plain')), ('evil', (None, 'x'))],
        [('request_id', (None, str(uuid4()))), ('text', (None, '')), ('file', ('x.txt', b'x', 'text/plain')), ('file', ('y.txt', b'y', 'text/plain'))],
    ]:
        assert client.post(p + '/files', files=files).status_code == 422
    error(client.post(p + '/files', content=b'x' * (6 * 1024 * 1024 + 1)), 413, 'messaging_file_too_large')


def test_storage_reparse_and_digest_tamper_fail_closed(client, cooperation, tmp_path):
    c = cooperation
    p = path_for(c, opened(client, c))
    out = ok(client.post(p + '/files', data={'request_id': str(uuid4()), 'text': ''}, files={'file': ('x.txt', b'original', 'text/plain')}), 201)
    root = client.app.state.settings.finance_storage_dir / 'messaging'
    target = next(root.iterdir())
    target.write_bytes(b'tampered')
    error(client.get(out['attachment']['content_url']), 503, 'messaging_storage_unavailable')
    assert client.get(out['attachment']['preview_url'] or p + '/messages/' + out['id'] + '/preview').status_code == 404


def test_read_receipt_replay_rejects_current_viewer_even_with_grant(client, cooperation, register, database):
    c = cooperation
    p = path_for(c, opened(client, c))
    user, mt, member = join(client, register, c['cb'], c['bt'], 'member')
    auth(client, c['bt'])
    ok(client.put(p + '/participants', json={'version': 1, 'membership_ids': [member['id']]}))
    auth(client, mt)
    key = str(uuid4())
    ok(send_text(client, p, key=key), 201)
    with database.engine.begin() as conn:
        conn.execute(text("UPDATE memberships SET role='viewer' WHERE id=:id"), {'id': UUID(member['id'])})
    error(send_text(client, p, key=key), 403, 'forbidden')
    auth(client, c['bt'])
    ok(client.put(p + '/participants', json={'version': ok(client.get(p))['version'], 'membership_ids': []}))
    auth(client, mt)
    error(send_text(client, p, key=key), 404, 'messaging_not_found')


def test_raw_image_bytes_not_clean_pixels_determine_replay(client, cooperation):
    from PIL.PngImagePlugin import PngInfo
    c = cooperation
    p = path_for(c, opened(client, c))
    data = {'request_id': str(uuid4()), 'text': ''}
    raw = image_bytes()
    with Image.open(BytesIO(raw)) as im, BytesIO() as output:
        meta = PngInfo()
        meta.add_text('private', 'different raw metadata')
        im.save(output, format='PNG', pnginfo=meta)
        changed = output.getvalue()
    assert raw != changed
    ok(client.post(p + '/files', data=data, files={'file': ('x.png', raw, 'image/png')}), 201)
    error(client.post(p + '/files', data=data, files={'file': ('x.png', changed, 'image/png')}), 409, 'messaging_request_conflict')


def test_audit_database_rejection_rolls_back_all_counters(client, cooperation, database):
    c = cooperation
    p = path_for(c, opened(client, c))
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_messaging_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_messaging_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = 'messaging.send') EXECUTE FUNCTION reject_messaging_audit()"))
    error(client.post(p + '/files', data={'request_id': str(uuid4()), 'text': ''}, files={'file': ('x.txt', b'x', 'text/plain')}), 503, 'database_unavailable')
    row = ok(client.get(p))
    assert row['version'] == 1 and row['last_sequence'] == 0 and row['unread_count'] == 0
    with database.sessions() as db:
        assert db.scalar(select(MessagingConversation.attachment_bytes)) == 0
        assert list(db.scalars(select(MessagingMessage))) == []
    assert list((client.app.state.settings.finance_storage_dir / 'messaging').iterdir()) == []


def test_windows_junction_root_and_file_nodes_fail_closed(client, cooperation, tmp_path):
    import os
    import subprocess
    if os.name != 'nt':
        pytest.skip('Windows junction test')
    c = cooperation
    p = path_for(c, opened(client, c))
    root = client.app.state.settings.finance_storage_dir
    root.mkdir(parents=True, exist_ok=True)
    outside = tmp_path / 'outside'
    outside.mkdir()
    link = root / 'messaging'
    subprocess.run(['C:/Program Files/PowerShell/7/pwsh.exe', '-NoLogo', '-NoProfile', '-NonInteractive',
        '-Command', 'New-Item -ItemType Junction -Path $env:MSG_TEST_LINK -Target $env:MSG_TEST_TARGET | Out-Null'],
        env={**os.environ, 'MSG_TEST_LINK': str(link), 'MSG_TEST_TARGET': str(outside)}, check=True, capture_output=True)
    try:
        error(client.post(p + '/files', data={'request_id': str(uuid4()), 'text': ''}, files={'file': ('x.txt', b'x', 'text/plain')}), 503, 'messaging_storage_unavailable')
        assert list(outside.iterdir()) == []
    finally:
        link.rmdir()


@pytest.mark.parametrize('populated', [False, True])
def test_messaging_migration_four_tables_and_full_row_conservation(client, cooperation, database, populated):
    from sqlalchemy import inspect
    from _migration_head import current_head, run_revision
    with database.engine.begin() as conn:
        run_revision(conn, '0022_messaging', 'downgrade')
        tables = set(inspect(conn).get_table_names()) - {'alembic_version'}
        def fingerprints():
            return {name: conn.scalar(text('SELECT md5(coalesce(string_agg(to_jsonb(t)::text, chr(10) ORDER BY to_jsonb(t)::text), \'\')) FROM "' + name + '" t')) for name in tables}
        before = fingerprints()
        run_revision(conn, '0022_messaging', 'upgrade')
        assert fingerprints() == before
        assert set(inspect(conn).get_table_names()) == tables | {'alembic_version', 'messaging_conversations', 'messaging_participants', 'messaging_messages', 'messaging_read_cursors'}
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()
    if populated:
        row = opened(client, cooperation)
        message = ok(send_text(client, path_for(cooperation, row)), 201)
        with pytest.raises(RuntimeError, match='history'):
            with database.engine.begin() as conn:
                run_revision(conn, '0022_messaging', 'downgrade')
        assert ok(client.get(path_for(cooperation, row) + '/messages'))['items'] == [message]
    else:
        with database.engine.begin() as conn:
            run_revision(conn, '0022_messaging', 'downgrade')
            assert set(inspect(conn).get_table_names()) == tables | {'alembic_version'}
            assert fingerprints() == before
            run_revision(conn, '0022_messaging', 'upgrade')
            assert fingerprints() == before


@pytest.mark.parametrize('column', ['attachment_mime', 'attachment_size', 'attachment_width', 'attachment_height'])
def test_database_rejects_partial_attachment_metadata(client, cooperation, database, column):
    from sqlalchemy.exc import IntegrityError
    c = cooperation
    p = path_for(c, opened(client, c))
    ok(client.post(p + '/files', data={'request_id': str(uuid4()), 'text': ''}, files={'file': ('x.png', image_bytes(), 'image/png')}), 201)
    with pytest.raises(IntegrityError):
        with database.engine.begin() as conn:
            conn.execute(text('UPDATE messaging_messages SET ' + column + '=NULL'))


def test_source_uniqueness_and_new_key_sequences_under_race(client, cooperation, database):
    c = cooperation
    def create(_):
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            return opened(other, c)
    with ThreadPoolExecutor(max_workers=2) as pool:
        a, b = list(pool.map(create, range(2)))
    assert a['id'] == b['id']
    p = path_for(c, a)
    def send(n):
        with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, c['bt'])
            return ok(send_text(other, p, str(n)), 201)['sequence']
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(send, range(2))) == [1, 2]
    auth(client, c['bt'])
    assert ok(client.get(p))['version'] == 3


def test_source_filter_is_paired_nonexistent_and_foreign_do_not_leak(client, cooperation, register):
    c = cooperation
    row = opened(client, c)
    base = c['bw'] + '/messaging/conversations'
    for params in ({'source_kind': 'cooperation'}, {'source_id': str(uuid4())}):
        error(client.get(base, params=params), 422, 'invalid_input')
    assert ok(client.get(base, params={'source_kind': 'cooperation', 'source_id': str(uuid4())})) == {'items': [], 'total': 0}
    _, mt, _ = join(client, register, c['cb'], c['bt'], 'member')
    assert ok(client.get(base, params={'source_kind': 'cooperation', 'source_id': c['row']['id']})) == {'items': [], 'total': 0}
    error(client.get(path_for(c, row)), 404, 'messaging_not_found')
    error(client.get(c['bw'] + '/messaging/sources', params={'kind': 'cooperation'}), 403, 'forbidden')


def test_messages_capture_upper_bound_before_concurrent_new_message(client, cooperation, database):
    from sqlalchemy import event
    c = cooperation
    p = path_for(c, opened(client, c))
    ok(send_text(client, p), 201)
    armed = True
    def insert_when_reading(conn, cursor, statement, parameters, context, executemany):
        nonlocal armed
        if armed and statement.startswith('SELECT messaging_messages.'):
            armed = False
            with TestClient(create_app(database=database), headers={'Origin': 'http://127.0.0.1:3000'}) as other:
                auth(other, c['ct'])
                ok(send_text(other, path_for(c, {'id': p.split('/')[-1]}, 'cw')), 201)
    event.listen(database.engine, 'before_cursor_execute', insert_when_reading)
    try:
        result = ok(client.get(p + '/messages', params={'after': 0}))
    finally:
        event.remove(database.engine, 'before_cursor_execute', insert_when_reading)
    assert armed is False
    assert result['last_sequence'] == 1 and [v['sequence'] for v in result['items']] == [1]
    assert ok(client.get(p + '/messages', params={'after': 1}))['last_sequence'] == 2


def test_unknown_file_receipt_after_close_and_source_termination(client, cooperation, database):
    c = cooperation
    p = path_for(c, opened(client, c))
    data = {'request_id': str(uuid4()), 'text': ''}
    def upload():
        return client.post(p + '/files', data=data, files={'file': ('x.txt', b'original', 'text/plain')})
    sent = ok(upload(), 201)
    ok(client.post(p + '/status', json={'version': 2, 'status': 'closed'}))
    with database.engine.begin() as conn:
        conn.execute(text("UPDATE cooperations SET status='revoked'"))
    assert ok(upload(), 201) == sent
    error(client.post(p + '/files', data={**data, 'request_id': str(uuid4())}, files={'file': ('x.txt', b'new', 'text/plain')}), 409, 'messaging_locked')


def test_raw_configured_ancestor_junction_is_rejected(client, cooperation, database, tmp_path):
    import os
    import subprocess
    from app.config import Settings
    if os.name != 'nt':
        pytest.skip('Windows junction test')
    c = cooperation
    p = path_for(c, opened(client, c))
    target, link = tmp_path / 'actual-private-root', tmp_path / 'configured-link'
    target.mkdir()
    subprocess.run(['C:/Program Files/PowerShell/7/pwsh.exe', '-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
        'New-Item -ItemType Junction -Path $env:MSG_TEST_LINK -Target $env:MSG_TEST_TARGET | Out-Null'],
        env={**os.environ, 'MSG_TEST_LINK': str(link), 'MSG_TEST_TARGET': str(target)}, check=True, capture_output=True)
    try:
        with TestClient(create_app(settings=Settings(catalog_storage_dir=link / 'nested'), database=database),
                        headers={'Origin': 'http://127.0.0.1:3000'}) as other:
            auth(other, c['bt'])
            error(other.post(p + '/files', data={'request_id': str(uuid4()), 'text': ''}, files={'file': ('x.txt', b'x', 'text/plain')}), 503, 'messaging_storage_unavailable')
        assert list(target.iterdir()) == []
    finally:
        link.rmdir()


def test_archived_project_blocks_new_messages_but_keeps_receipts(client, cooperation, database):
    from test_cooperations import submitted, confirm
    c = cooperation
    confirmed = ok(confirm(client, c, submitted(client, c)))
    p = path_for(c, opened(client, c))
    key = str(uuid4())
    original = ok(send_text(client, p, key=key), 201)
    with database.engine.begin() as conn:
        conn.execute(text("UPDATE brand_projects SET status='archived' WHERE id=:id"), {'id': UUID(confirmed['project_id'])})
    assert ok(client.get(p))['can_send'] is False
    assert ok(send_text(client, p, key=key), 201) == original
    error(send_text(client, p), 409, 'messaging_locked')


def test_converted_consultation_cannot_bypass_terminated_cooperation(client, market, database):
    m = market
    path, listing_row = listing(client, m)
    listing_row = publish(client, path, listing_row)
    auth(client, m['bt'])
    consultation_path = m['bw'] + '/marketplace/consultations'
    consult = ok(client.post(consultation_path, json=dict(service_id=listing_row['id'],
        service_version=listing_row['published_version'], brand_id=m['brand']['id'], title='Private title',
        requirements='Private requirements', due_date='2028-03-31', option_keys=[], request_id=str(uuid4()))), 201)
    row = ok(client.post(m['bw'] + '/messaging/conversations', json={'source_kind': 'consultation', 'source_id': consult['id']}), 201)
    brief_path = m['bw'] + '/brand/briefs/' + consult['brief_id']
    brief = ok(client.get(brief_path))
    brief = ok(client.patch(brief_path, json={'version': brief['version'], 'status': 'ready'}))
    ok(client.post(consultation_path + '/' + consult['id'] + '/invite', json={'version': consult['version'], 'brief_version': brief['version']}))
    p = path_for(m, row)
    ok(send_text(client, p), 201)
    with database.engine.begin() as conn:
        conn.execute(text("UPDATE cooperations SET status='declined'"))
    error(send_text(client, p), 409, 'messaging_locked')
    auth(client, m['ct'])
    assert ok(client.get(path_for(m, row, 'cw')))['can_send'] is False


def test_real_symlink_attachment_read_is_rejected(client, cooperation, tmp_path):
    c = cooperation
    p = path_for(c, opened(client, c))
    out = ok(client.post(p + '/files', data={'request_id': str(uuid4()), 'text': ''}, files={'file': ('x.txt', b'original', 'text/plain')}), 201)
    target = next((client.app.state.settings.finance_storage_dir / 'messaging').iterdir())
    outside = tmp_path / 'outside-original.txt'
    outside.write_bytes(b'original')
    target.unlink()
    try:
        target.symlink_to(outside)
    except OSError as exc:
        if exc.winerror == 1314:
            pytest.skip('Real host symlink unavailable: WinError 1314 (no privilege escalation attempted)')
        raise
    try:
        assert target.is_symlink()
        error(client.get(out['attachment']['content_url']), 503, 'messaging_storage_unavailable')
        assert outside.read_bytes() == b'original'
    finally:
        target.unlink()


def test_streamed_body_budget_and_plain_text_download_headers(client, cooperation):
    c = cooperation
    p = path_for(c, opened(client, c))
    error(client.post(p + '/files', content=(b'x' * 65536 for _ in range(97))), 413, 'messaging_file_too_large')
    raw = b'<script>alert(1)</script>'
    out = ok(client.post(p + '/files', data={'request_id': str(uuid4()), 'text': ''}, files={'file': ('../note.txt', raw, 'text/plain')}), 201)
    assert out['attachment']['filename'] == 'note.txt'
    response = client.get(out['attachment']['content_url'])
    assert response.content == raw
    assert response.headers['content-type'].startswith('text/plain')
    assert response.headers['content-disposition'].startswith('attachment;')
    assert response.headers['x-content-type-options'] == 'nosniff'
    assert 'no-store' in response.headers['cache-control']


def test_unknown_before_commit_keeps_unclaimed_private_file(client, cooperation, monkeypatch):
    from sqlalchemy.orm import Session
    c = cooperation
    p = path_for(c, opened(client, c))
    def unknown(db):
        raise RuntimeError('unknown commit outcome')
    with monkeypatch.context() as patch:
        patch.setattr(Session, 'commit', unknown)
        error(client.post(p + '/files', data={'request_id': str(uuid4()), 'text': ''}, files={'file': ('x.txt', b'private', 'text/plain')}), 500, 'internal_error')
    assert ok(client.get(p))['last_sequence'] == 0
    files = list((client.app.state.settings.finance_storage_dir / 'messaging').iterdir())
    assert len(files) == 1 and files[0].read_bytes() == b'private'


def test_json_unpaired_surrogate_is_invalid_input_not_database_error(client, cooperation):
    c = cooperation
    p = path_for(c, opened(client, c))
    body = '{"request_id":"' + str(uuid4()) + '","text":"\\ud800"}'
    error(client.post(p + '/messages', content=body, headers={'Content-Type': 'application/json'}), 422, 'invalid_input')
    assert ok(client.get(p))['last_sequence'] == 0
