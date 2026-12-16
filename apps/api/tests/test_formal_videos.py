"""Video uses real MP4, PostgreSQL and the existing cooperation authority."""
from io import BytesIO
from uuid import UUID, uuid4

import av
import pytest

from test_brand import brand_api
from test_catalog import auth, catalog, error, join, ok
from test_cooperations import cooperation
from test_creator_production import production, task, review
from test_detail_pages import page


def mp4():
    out = BytesIO()
    with av.open(out, 'w', format='mp4') as container:
        stream = container.add_stream('libx264', rate=10)
        stream.width, stream.height, stream.pix_fmt = 160, 96, 'yuv420p'
        for i in range(20):
            frame = av.VideoFrame(160, 96, 'yuv420p')
            for index, plane in enumerate(frame.planes):
                plane.update(bytes([40 + i * 7 if index == 0 else 128]) * plane.buffer_size)
            for packet in stream.encode(frame):
                container.mux(packet)
        for packet in stream.encode():
            container.mux(packet)
    return out.getvalue()


@pytest.fixture
def video_task(client, production, database):
    from app.models import BrandDeliverable
    c = production
    p = ok(client.get(c['p']))
    with database.sessions() as db:
        delivery = db.get(BrandDeliverable, UUID(p['deliverables'][0]['id']))
        delivery.content_type = 'short_video'
        db.commit()
    t = task(client, c)
    return c, t, c['p'] + '/tasks/' + t['id'] + '/videos'


def upload(client, base, content=None):
    return client.post(base, files={'file': ('clip.mp4', mp4() if content is None else content, 'video/mp4')})


def test_video_upload_formal_playback_timestamp_and_quantity(client, video_task):
    c, t, base = video_task
    response = upload(client, base)
    assert response.status_code == 201, response.text
    video = response.json()
    assert 1900 <= video['duration_ms'] <= 2100
    assert 'storage_key' not in video
    auth(client, c['bt'])
    assert ok(client.get(c['pp'] + '/tasks'))['items'] == []
    auth(client, c['ct'])
    body = {'version': t['version'], 'video_id': video['id'], 'note': 'Video proof'}
    t = ok(client.post(base + '/submit', json=body))
    sid = t['submissions'][-1]['id']
    formal = c['pp'] + '/tasks/' + t['brand_task_id'] + '/submissions/' + sid
    auth(client, c['bt'])
    w = ok(client.get(formal + '/feedback'))
    assert w['videos'][0]['duration_ms'] == video['duration_ms']
    target = {'kind': 'video', 'resource_id': w['videos'][0]['id'], 'timestamp_ms': 500}
    payload = {k: w[k] for k in ('task_version', 'project_version')}
    payload.update(request_id=str(uuid4()), target=target, comment='Revise this frame')
    result = ok(client.post(formal + '/feedback', json=payload))
    assert result['items'][0]['target'] == target
    playback = formal + '/videos/' + target['resource_id']
    r = client.get(playback, headers={'Range': 'bytes=0-31'})
    assert r.status_code == 206 and len(r.content) == 32
    assert 'private' in r.headers['cache-control'] and 'no-store' in r.headers['cache-control']
    assert 'public' not in r.headers['cache-control']
    assert client.get(playback, headers={'Range': 'bytes=999999-'}).status_code == 416
    for stamp in (-1, True, '1', 999999):
        current = ok(client.get(formal + '/feedback'))
        invalid = {**payload, 'request_id': str(uuid4()), 'task_version': current['task_version'],
                   'project_version': current['project_version'], 'target': {**target, 'timestamp_ms': stamp}}
        assert client.post(formal + '/feedback', json=invalid).status_code in (409, 422)
    auth(client, c['ct'])
    assert ok(client.get(c['p']))['deliverables'][0]['accepted_quantity'] == 0
    ok(review(client, c, t, 'accepted'))
    assert ok(client.get(c['p']))['deliverables'][0]['accepted_quantity'] == 1
    auth(client, c['bt'])
    assert client.post(formal + '/feedback', json=payload).status_code in (200, 409)
    assert client.get(playback.replace(target['resource_id'], str(uuid4()))).status_code == 404
    client.cookies.clear()
    assert client.get(playback).status_code == 401


def test_video_rejects_fake_oversize_and_wrong_scope(client, video_task):
    c, t, base = video_task
    assert upload(client, base, b'not an mp4').status_code == 422
    assert upload(client, base, b'x' * (32 * 1024 * 1024 + 1)).status_code == 413
    video = ok(upload(client, base), 201)
    assert client.post(base + '/submit', json={'version': 999, 'video_id': video['id']}).status_code == 409
    assert client.post(base + '/submit', json={'version': t['version'], 'video_id': str(uuid4())}).status_code == 404
    auth(client, c['bt'])
    assert client.get(base).status_code in (403, 404)


def test_video_exact_version_history_reuse_and_stale_writes(client, video_task):
    c, t, base = video_task
    video = ok(upload(client, base), 201)
    t = ok(client.post(base + '/submit', json={'version': t['version'], 'video_id': video['id']}))
    old_sid = t['submissions'][0]['id']
    old_base = c['pp'] + '/tasks/' + t['brand_task_id'] + '/submissions/' + old_sid
    ok(review(client, c, t, 'changes_requested', 'Revise video'))
    t = ok(client.get(c['p']))['tasks'][0]
    t = ok(client.post(base + '/submit', json={'version': t['version'], 'video_id': video['id']}))
    auth(client, c['bt'])
    old = ok(client.get(old_base + '/feedback'))
    current_base = c['pp'] + '/tasks/' + t['brand_task_id'] + '/submissions/' + t['submissions'][-1]['id']
    current = ok(client.get(current_base + '/feedback'))
    assert old['videos'][0]['id'] != current['videos'][0]['id']
    body = {'request_id': str(uuid4()), 'task_version': current['task_version'], 'project_version': current['project_version'],
            'comment': 'Wrong version', 'target': {'kind': 'video', 'resource_id': old['videos'][0]['id'], 'timestamp_ms': 0}}
    assert client.post(current_base + '/feedback', json=body).status_code == 404
    assert client.post(old_base + '/feedback', json=body).status_code == 409
    assert client.get(current_base + '/videos/' + old['videos'][0]['id']).status_code == 404
    auth(client, c['ct'])
    ok(review(client, c, t, 'accepted'))
    new_task = task(client, c, title='Second video task')
    new_base = c['p'] + '/tasks/' + new_task['id'] + '/videos'
    duplicated = ok(upload(client, new_base), 201)
    error(client.post(new_base + '/submit', json={'version': new_task['version'], 'video_id': duplicated['id']}),
          409, 'video_proof_reused')


def test_video_migration_downgrade_empty_roundtrip(database):
    from alembic import command
    from sqlalchemy import inspect
    from test_multi_cooperation import migration_config
    with database.engine.begin() as conn:
        assert 'formal_video_uploads' in inspect(conn).get_table_names()
        command.downgrade(migration_config(conn), '0032_quote_line_items')
        assert 'formal_video_uploads' not in inspect(conn).get_table_names()
        command.upgrade(migration_config(conn), 'head')


def test_video_migration_keeps_page_artifact_image_exclusion(client, page, database):
    from sqlalchemy import text
    from sqlalchemy.exc import IntegrityError
    from test_page_artifacts import prepared, send
    t = ok(send(client, page, prepared(client, page)))
    with database.sessions() as db:
        with pytest.raises(IntegrityError) as rejected:
            db.execute(text("UPDATE creator_production_submissions SET media_ids = CAST(:media AS jsonb) WHERE brand_submission_id = :sid"),
                {'media': '["' + str(uuid4()) + '"]', 'sid': UUID(t['submissions'][-1]['id'])})
            db.commit()
        assert rejected.value.orig.diag.constraint_name == 'creator_submission_limits'
        db.rollback()


def test_same_video_cannot_be_pending_for_two_tasks(client, video_task):
    c, t, base = video_task
    video = ok(upload(client, base), 201)
    ok(client.post(base + '/submit', json={'version': t['version'], 'video_id': video['id']}))
    second = task(client, c)
    second_base = c['p'] + '/tasks/' + second['id'] + '/videos'
    duplicate = ok(upload(client, second_base), 201)
    error(client.post(second_base + '/submit', json={'version': second['version'], 'video_id': duplicate['id']}),
          409, 'video_proof_reused')


def test_decoder_timeout_cleanup_stops_windows_launcher_tree():
    import subprocess
    import sys
    from app.services import formal_video_probe
    stop = getattr(formal_video_probe, 'stop_decoder', None)
    assert callable(stop), 'A timed-out Windows venv launcher must not leave its decoder child running'
    process = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(120)'],
        stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        stop(process)
        process.communicate(timeout=5)
        assert process.poll() is not None
    finally:
        if process.poll() is None:
            subprocess.run(['taskkill', '/PID', str(process.pid), '/T', '/F'], capture_output=True)


@pytest.mark.parametrize('side', ['brand', 'creator'])
@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_video_formal_roles_and_revoked_membership(client, video_task, register, side, role):
    c, t, base = video_task
    video = ok(upload(client, base), 201)
    t = ok(client.post(base + '/submit', json={'version': t['version'], 'video_id': video['id']}))
    prefix, owner = (c['bw'], c['bt']) if side == 'brand' else (c['cw'], c['ct'])
    member = None
    token = owner
    if role != 'owner':
        _, token, member = join(client, register, prefix + '/catalog', owner, role, side+role+'@video.example.com')
    auth(client, token)
    formal = (c['pp'] + '/tasks/' + t['brand_task_id'] if side == 'brand' else c['p'] + '/tasks/' + t['id'])
    formal += '/submissions/' + t['submissions'][0]['id']
    w = ok(client.get(formal + '/feedback'))
    player = formal + '/videos/' + w['videos'][0]['id']
    assert client.get(player).status_code == 200
    body = {'task_version': w['task_version'], 'project_version': w['project_version'], 'request_id': str(uuid4()),
        'comment': 'Frame feedback', 'target': {'kind': 'video', 'resource_id': w['videos'][0]['id'], 'timestamp_ms': 0}}
    assert client.post(formal + '/feedback', json=body).status_code == (403 if role == 'viewer' else 200)
    if member:
        auth(client, owner)
        ok(client.delete(prefix + '/members/' + member['id']))
        auth(client, token)
        assert client.get(player).status_code in (403, 404)
        assert client.post(formal + '/feedback', json={**body, 'request_id': str(uuid4())}).status_code in (403, 404)


def test_video_terminated_cooperation_retains_reads_but_rejects_writes(client, video_task):
    from test_package_e_termination import endpoint
    c, t, base = video_task
    video = ok(upload(client, base), 201)
    t = ok(client.post(base + '/submit', json={'version': t['version'], 'video_id': video['id']}))
    ok(review(client, c, t, 'changes_requested', 'Stop remaining work'))
    t = ok(client.get(c['p']))['tasks'][0]
    row = ok(client.post(endpoint(c, 'creator'), json={'base_terms_version': 1, 'reason': 'Mutual stop'}), 201)
    row = ok(client.post(endpoint(c, 'creator') + '/confirm', json={'version': row['version']}))
    auth(client, c['bt'])
    row = ok(client.post(endpoint(c) + '/confirm', json={'version': row['version']}))
    assert row['status'] == 'terminated'
    formal = c['pp'] + '/tasks/' + t['brand_task_id'] + '/submissions/' + t['submissions'][0]['id']
    w = ok(client.get(formal + '/feedback'))
    assert not w['can_write']
    body = {'task_version': w['task_version'], 'project_version': w['project_version'], 'request_id': str(uuid4()),
        'comment': 'Forbidden after termination', 'target': {'kind': 'video', 'resource_id': w['videos'][0]['id'], 'timestamp_ms': 0}}
    assert client.post(formal + '/feedback', json=body).status_code == 409
    assert client.get(formal + '/videos/' + w['videos'][0]['id']).status_code == 200
    auth(client, c['ct'])
    assert upload(client, base).status_code == 409
    assert client.post(base + '/submit', json={'version': t['version'], 'video_id': video['id']}).status_code == 409
