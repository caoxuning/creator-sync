from datetime import datetime, timezone, timedelta
from uuid import UUID, uuid4

import pytest
from sqlalchemy import event, select, text

from app.models import (AuditEvent, MediaCleanup, Membership, PlatformAccountAction, PlatformAccountStatus,
                        PlatformAdministrator, PlatformSecurityEvent)
from test_catalog import auth, catalog, ok
from test_brand import brand_api
from test_cooperations import cooperation
from test_creator_production import production

BASE = '/api/v1/platform/operations'
SOURCES = ['catalog', 'production', 'marketplace', 'finance_receipts', 'message_attachments']


@pytest.fixture
def administrator(client, register, database):
    user, token = register('operations-admin@example.com')
    with database.sessions.begin() as db:
        db.add(PlatformAdministrator(user_id=UUID(user['id']), active=True))
    return user, token


def test_unauthenticated(client):
    for endpoint in ('cleanup', 'usage', 'security-events'):
        assert client.get(BASE + '/' + endpoint).status_code == 401


@pytest.mark.parametrize('kind', ['client', 'creator'])
@pytest.mark.parametrize('role', ['owner', 'admin', 'member', 'viewer'])
def test_workspace_roles_forbidden(client, register, database, kind, role):
    user, _ = register()
    ok(client.post('/api/v1/workspaces', json={'name': 'Private team', 'kind': kind}))
    with database.sessions.begin() as db:
        db.scalar(select(Membership).where(Membership.user_id == UUID(user['id']))).role = role
    for endpoint in ('cleanup', 'usage', 'security-events'):
        assert client.get(BASE + '/' + endpoint).status_code == 403


def test_current_grant_revoked(client, administrator, database):
    for endpoint in ('cleanup', 'usage', 'security-events'):
        assert client.get(BASE + '/' + endpoint).status_code == 200
    with database.sessions.begin() as db:
        db.get(PlatformAdministrator, UUID(administrator[0]['id'])).active = False
    for endpoint in ('cleanup', 'usage', 'security-events'):
        assert client.get(BASE + '/' + endpoint).status_code == 403


def test_empty(client, administrator):
    assert ok(client.get(BASE + '/cleanup')) == {'items': [], 'total': 0, 'pending': 0, 'failed': 0}
    assert ok(client.get(BASE + '/security-events')) == {'items': [], 'total': 0, 'retention_days': 90}
    result = ok(client.get(BASE + '/usage'))
    assert datetime.fromisoformat(result.pop('captured_at').replace('Z', '+00:00')).tzinfo
    assert result == {
        'users': {'total': 1, 'suspended': 0},
        'workspaces': {'total': 0, 'client': 0, 'creator': 0},
        'listings': {'total': 0, 'draft': 0, 'published': 0, 'work': 0, 'service': 0, 'demand': 0},
        'files': {'records': 0, 'bytes': 0, 'sources': [
            {'source': source, 'records': 0, 'bytes': 0} for source in SOURCES]},
        'ai': {
            'embedding': {'runs': 0, 'succeeded': 0, 'failed': 0, 'total_latency_ms': 0},
            'generation': {'requests': 0, 'succeeded': 0, 'failed': 0, 'pending': 0,
                           'total_latency_ms': 0, 'prompt_tokens': 0, 'completion_tokens': 0},
        },
    }


def test_cleanup_filters_order_privacy_and_page_past_end(client, administrator, database):
    stamp = datetime(2026, 1, 1, tzinfo=timezone.utc)
    cases = [(0, '', None), (0, 'private/path@example.com', 'unclassified'),
             (2, '', 'unclassified'), (2, 'storage_unavailable', 'storage_unavailable'),
             (2, 'storage_unavailable:secret', 'unclassified'),
             (2, 'STORAGE_UNAVAILABLE', 'unclassified')]
    with database.sessions.begin() as db:
        for i, (attempts, error, _) in enumerate(cases, 1):
            db.add(MediaCleanup(id=UUID(int=i), storage_key='secret-key-' + str(i),
                attempts=attempts, last_error=error, created_at=stamp + timedelta(days=i == 3)))
    expected = [3, 6, 5, 4, 2, 1]
    page = ok(client.get(BASE + '/cleanup'))
    assert [UUID(row['id']).int for row in page['items']] == expected
    assert {k: page[k] for k in ('total', 'pending', 'failed')} == {'total': 6, 'pending': 1, 'failed': 5}
    for row in page['items']:
        assert set(row) == {'id', 'created_at', 'attempts', 'error_code'}
        assert datetime.fromisoformat(row['created_at'].replace('Z', '+00:00')).tzinfo
        assert row['error_code'] == cases[UUID(row['id']).int - 1][2]
    totals = {}
    for state, ids in [('all', expected), ('pending', [1]), ('failed', expected[:-1])]:
        totals[state] = []
        for offset in range(len(ids) + 2):
            result = ok(client.get(BASE + '/cleanup', params={'state': state, 'limit': 2, 'offset': offset}))
            assert [UUID(row['id']).int for row in result['items']] == ids[offset:offset + 2]
            assert (result['pending'], result['failed']) == (1, 5)
            totals[state].append(result['total'])
            if state == 'all':
                assert result['total'] == result['pending'] + result['failed']
    # Matching totals survive empty and past-end pages, independently of global summaries.
    assert totals == {'all': [6]*8, 'pending': [1]*3, 'failed': [5]*7}
    assert 'secret' not in str(page) and 'path@' not in str(page)


@pytest.mark.parametrize('query', ['state=unknown', 'state=', 'limit=0', 'limit=101', 'limit=1.5', 'offset=-1', 'offset=x'])
def test_invalid_cleanup_query(client, administrator, query):
    assert client.get(BASE + '/cleanup?' + query).status_code == 422


def test_default_limit(client, administrator, database):
    with database.sessions.begin() as db:
        db.add_all([MediaCleanup(storage_key=str(uuid4())) for _ in range(26)])
    assert len(ok(client.get(BASE + '/cleanup'))['items']) == 24
    assert len(ok(client.get(BASE + '/cleanup?limit=100'))['items']) == 26


def test_get_zero_writes_and_single_business_snapshot(client, administrator, database, monkeypatch):
    from app.services import catalog_media
    from test_reporting import snapshot
    with database.sessions.begin() as db:
        db.add(MediaCleanup(storage_key='untouched', attempts=1, last_error='private'))
    before = snapshot(database)
    def forbidden(*args, **kwargs):
        pytest.fail('GET invoked cleanup or filesystem access')
    monkeypatch.setattr(catalog_media, 'retry_cleanup', forbidden)
    monkeypatch.setattr(catalog_media, 'retry_cleanup_best_effort', forbidden)
    monkeypatch.setattr(catalog_media, 'path_for', forbidden)
    statements = []
    def capture(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement.lower())
        assert statement.lstrip().lower().startswith(('select', 'with'))
    event.listen(database.engine, 'before_cursor_execute', capture)
    try:
        for endpoint, table in [('cleanup', 'media_cleanup'), ('usage', 'catalog_media')]:
            statements.clear()
            ok(client.get(BASE + '/' + endpoint))
            business = [sql for sql in statements if table in sql]
            assert len(business) == 1
            assert not any(word in business[0] for word in ('storage_key', 'filename', 'description', 'request_payload', 'amount_minor'))
    finally:
        event.remove(database.engine, 'before_cursor_execute', capture)
    assert snapshot(database) == before


def test_usage_registered_rows_mixed_sources_and_bigint(client, production, administrator, database):
    from app.models import (CreatorProductionUpload, FinanceReceipt, MarketListing, MarketplaceMedia,
                            Media, MessagingConversation, MessagingMessage, PlatformAccountStatus)
    from test_finance import add, settlement
    c = production
    auth(client, c['ct'])
    entry = add(client, c['cw'] + '/finance/projects/' + c['p'].split('/')[-1], kind='receivable')
    paid = ok(client.post(c['cw'] + '/finance/entries/' + entry['id'] + '/settlements', json=settlement()), 201)['entries'][0]
    uid, wid = UUID(c['creator']['id']), UUID(c['cw'].split('/')[-1])
    with database.sessions.begin() as db:
        db.add(PlatformAccountStatus(user_id=uid, suspended=True, version=1))
        # Count registered rows even when two sources refer to the same stored object.
        for row in db.scalars(select(Media)):
            row.size = 100
        for i in range(3):
            db.add(MarketListing(workspace_id=wid, kind=['work', 'service', 'demand'][i],
                status='published' if i == 1 else 'draft', draft={},
                published={} if i == 1 else None, published_version=1 if i == 1 else None,
                brief_id=UUID(c['brief']['id']) if i == 2 else None))
        db.add(CreatorProductionUpload(project_id=UUID(c['p'].split('/')[-1]), uploaded_by=uid,
            filename='private', storage_key='shared-object', mime_type='image/png', size=300, width=1, height=1))
        db.add_all([MarketplaceMedia(workspace_id=wid, uploaded_by=uid, filename='private',
            storage_key='shared-object' if i == 0 else str(uuid4()), mime_type='image/png',
            size=10485760, width=1, height=1) for i in range(210)])
        db.add(FinanceReceipt(workspace_id=wid, entry_id=UUID(entry['id']),
            settlement_id=UUID(paid['settlements'][0]['id']), request_id=uuid4(), request_payload={},
            filename='private', mime_type='image/png', size=400, width=1, height=1,
            sha256='a'*64, storage_key='receipt', notes='private', created_by=uid))
        conversation = MessagingConversation(source_kind='cooperation', source_id=UUID(c['row']['id']),
            brand_workspace_id=UUID(c['bw'].split('/')[-1]), creator_workspace_id=wid,
            title='private', created_by=uid)
        db.add(conversation)
        db.flush()
        for i, size in enumerate([None, 0, 500], 1):
            db.add(MessagingMessage(conversation_id=conversation.id, sequence=i,
                sender_workspace_id=wid, sender_user_id=uid, sender_name='private', request_id=uuid4(),
                request_payload={}, text='private', attachment_size=size,
                attachment_filename='private' if size is not None else None,
                attachment_storage_key=str(uuid4()) if size is not None else None,
                attachment_mime='text/plain' if size is not None else None,
                attachment_sha256='b'*64 if size is not None else None))
    auth(client, administrator[1])
    from test_reporting import snapshot
    before = snapshot(database)
    result = ok(client.get(BASE + '/usage'))
    assert snapshot(database) == before
    assert result['users'] == {'total': 3, 'suspended': 1}
    assert result['workspaces'] == {'total': 2, 'client': 1, 'creator': 1}
    assert result['listings'] == {'total': 3, 'draft': 2, 'published': 1, 'work': 1, 'service': 1, 'demand': 1}
    assert result['files'] == {'records': 216, 'bytes': 2202011000, 'sources': [
        {'source': 'catalog', 'records': 2, 'bytes': 200},
        {'source': 'production', 'records': 1, 'bytes': 300},
        {'source': 'marketplace', 'records': 210, 'bytes': 2202009600},
        {'source': 'finance_receipts', 'records': 1, 'bytes': 400},
        {'source': 'message_attachments', 'records': 2, 'bytes': 500}]}


def test_openapi_explicit_safe_schemas(client):
    spec = client.app.openapi()
    schemas = spec['components']['schemas']
    for endpoint in ('cleanup', 'usage', 'security-events'):
        operation = spec['paths'][BASE + '/' + endpoint]['get']
        assert operation['security'] == [{'SessionCookie': []}]
        ref = operation['responses']['200']['content']['application/json']['schema']['$ref']
        assert ref.rsplit('/', 1)[1] in schemas
    cleanup = schemas['PlatformCleanupItem']
    assert set(cleanup['properties']) == {'id', 'created_at', 'attempts', 'error_code'}
    assert set(cleanup['required']) == set(cleanup['properties'])
    assert cleanup['properties']['id']['format'] == 'uuid'
    assert cleanup['properties']['created_at']['format'] == 'date-time'
    assert cleanup['properties']['error_code']['anyOf'][0]['enum'] == ['storage_unavailable', 'unclassified']
    params = {p['name']: p['schema'] for p in spec['paths'][BASE + '/cleanup']['get']['parameters']}
    assert params['state']['enum'] == ['all', 'pending', 'failed'] and params['state']['default'] == 'all'
    assert params['limit']['default'] == 24 and params['limit']['maximum'] == 100
    assert params['offset']['default'] == 0 and params['offset']['minimum'] == 0
    security = schemas['PlatformSecurityEventItem']
    assert set(security['properties']) == {'id', 'created_at', 'action', 'effect', 'actor_id',
                                           'target_id', 'operation_id'}
    assert set(security['required']) == set(security['properties'])
    security_params = {p['name']: p['schema'] for p in spec['paths'][BASE + '/security-events']['get']['parameters']}
    assert security_params['action']['anyOf'][0]['enum'] == [
        'platform.administrator.grant', 'platform.administrator.revoke', 'platform.account.status',
        'platform.content.restriction', 'platform.complaint.action']
    assert security_params['limit']['default'] == 24 and security_params['limit']['maximum'] == 100
    assert security_params['offset']['default'] == 0 and security_params['offset']['minimum'] == 0
    for name, keys in {
        'PlatformSecurityEventPage': {'items', 'total', 'retention_days'},
        'PlatformCleanupPage': {'items', 'total', 'pending', 'failed'},
        'PlatformUsage': {'captured_at', 'users', 'workspaces', 'listings', 'files', 'ai'},
        'PlatformUsageUsers': {'total', 'suspended'},
        'PlatformUsageWorkspaces': {'total', 'client', 'creator'},
        'PlatformUsageListings': {'total', 'draft', 'published', 'work', 'service', 'demand'},
        'PlatformUsageFiles': {'records', 'bytes', 'sources'},
        'PlatformUsageSource': {'source', 'records', 'bytes'},
        'PlatformUsageAi': {'embedding', 'generation'},
        'PlatformUsageAiEmbedding': {'runs', 'succeeded', 'failed', 'total_latency_ms'},
        'PlatformUsageAiGeneration': {'requests', 'succeeded', 'failed', 'pending',
                                      'total_latency_ms', 'prompt_tokens', 'completion_tokens'},
    }.items():
        assert set(schemas[name]['properties']) == keys
        assert set(schemas[name]['required']) == keys
    assert schemas['PlatformUsageSource']['properties']['source']['enum'] == SOURCES


def test_security_events_order_filter_pagination_retention_and_zero_writes(client, administrator, database, monkeypatch):
    from test_reporting import snapshot
    admin_id = UUID(administrator[0]['id'])
    current = datetime.now(timezone.utc)
    stamps = [current - timedelta(days=days) for days in (85, 80, 20, 5)]
    kinds = [
        ('platform.administrator.grant', 'granted'),
        ('platform.account.status', 'suspended'),
        ('platform.content.restriction', 'restricted'),
        ('platform.complaint.action', 'resolved'),
    ]
    with database.sessions.begin() as db:
        for uid, (created, (action, effect)) in enumerate(zip(stamps, kinds), 1):
            db.add(PlatformSecurityEvent(id=UUID(int=uid), created_at=created, actor_id=admin_id,
                                         action=action, effect=effect, target_id=uuid4(),
                                         operation_id=None if uid == 1 else uuid4()))
        db.add(PlatformSecurityEvent(id=UUID(int=9), created_at=current - timedelta(days=95), actor_id=admin_id,
                                     action='platform.account.status', effect='restored', target_id=uuid4()))
    before = snapshot(database)
    page = ok(client.get(BASE + '/security-events'))
    assert page['total'] == 4 and page['retention_days'] == 90
    assert [UUID(item['id']).int for item in page['items']] == [4, 3, 2, 1]
    for item in page['items']:
        assert set(item) == {'id', 'created_at', 'action', 'effect', 'actor_id', 'target_id', 'operation_id'}
        assert datetime.fromisoformat(item['created_at'].replace('Z', '+00:00')).tzinfo
    filtered = ok(client.get(BASE + '/security-events', params={'action': 'platform.account.status'}))
    assert [UUID(item['id']).int for item in filtered['items']] == [2] and filtered['total'] == 1
    second = ok(client.get(BASE + '/security-events', params={'limit': 2, 'offset': 2}))
    assert [UUID(item['id']).int for item in second['items']] == [2, 1] and second['total'] == 4
    past_end = ok(client.get(BASE + '/security-events', params={'offset': 4}))
    assert past_end == {'items': [], 'total': 4, 'retention_days': 90}
    monkeypatch.setattr(client.app.state.settings, 'security_log_retention_days', 30)
    narrowed = ok(client.get(BASE + '/security-events'))
    assert narrowed['total'] == 2 and narrowed['retention_days'] == 30
    assert [UUID(item['id']).int for item in narrowed['items']] == [4, 3]
    assert snapshot(database) == before
    for query in ('action=unknown', 'limit=0', 'limit=101', 'offset=-1', 'offset=x'):
        assert client.get(BASE + '/security-events?' + query).status_code == 422


def test_security_status_event_replay_privacy_and_cleanup(client, administrator, register, database):
    from app.services.security_log import run_cleanup
    target, _ = register('security-target@example.com')
    auth(client, administrator[1])
    body = {'request_id': str(uuid4()), 'version': 0, 'suspended': True, 'reason': 'PRIVATE-REASON-NEVER-IN-LOG'}
    path = '/api/v1/platform/users/' + target['id'] + '/status'
    first = ok(client.post(path, json=body))
    assert ok(client.post(path, json=body)) == first
    restore = ok(client.post(path, json={'request_id': str(uuid4()), 'version': 1, 'suspended': False,
                                         'reason': 'PRIVATE-RESTORE-REASON'}))
    page = ok(client.get(BASE + '/security-events', params={'action': 'platform.account.status'}))
    assert page['total'] == 2 and page['retention_days'] == 90
    assert [item['effect'] for item in page['items']] == ['restored', 'suspended']
    assert all(item['target_id'] == target['id'] and item['actor_id'] == administrator[0]['id']
               for item in page['items'])
    assert page['items'][0]['operation_id'] == restore['operation']['id']
    text = str(page)
    assert 'PRIVATE-REASON' not in text and 'PRIVATE-RESTORE' not in text and 'reason' not in text
    with database.sessions.begin() as db:
        assert len(db.scalars(select(PlatformSecurityEvent)).all()) == 2
        old = db.scalars(select(PlatformSecurityEvent)).all()
        for row in old:
            row.created_at = datetime(2020, 1, 1, tzinfo=timezone.utc)
        db.add(PlatformSecurityEvent(created_at=datetime.now(timezone.utc), actor_id=UUID(administrator[0]['id']),
                                     action='platform.administrator.grant', effect='granted', target_id=uuid4()))
    assert ok(client.get(BASE + '/security-events'))['total'] == 1
    assert run_cleanup(database, 90, 1) == {'deleted': 1}
    assert run_cleanup(database, 90, 100) == {'deleted': 1}
    assert run_cleanup(database, 90, 100) == {'deleted': 0}
    for bad in (0, -1, True, '90'):
        with pytest.raises(ValueError, match='invalid_security_retention_days'):
            run_cleanup(database, bad, 100)
    for bad in (0, 101, True, '100'):
        with pytest.raises(ValueError, match='invalid_security_cleanup_limit'):
            run_cleanup(database, 90, bad)


def test_security_event_failure_rolls_back_status_action(client, administrator, register, database):
    from sqlalchemy import text
    target, _ = register('security-rollback@example.com')
    auth(client, administrator[1])
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_security_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_security_event BEFORE INSERT ON platform_security_events FOR EACH ROW EXECUTE FUNCTION reject_security_event()"))
    response = client.post('/api/v1/platform/users/' + target['id'] + '/status', json={
        'request_id': str(uuid4()), 'version': 0, 'suspended': True, 'reason': 'Atomic event check'})
    assert response.status_code == 503
    with database.sessions() as db:
        assert db.get(PlatformAccountStatus, UUID(target['id'])) is None
        assert len(db.scalars(select(PlatformAccountAction)).all()) == 0
        assert len(db.scalars(select(AuditEvent).where(AuditEvent.action == 'platform.account.status')).all()) == 0
        assert len(db.scalars(select(PlatformSecurityEvent)).all()) == 0


def test_migration_backfills_prior_grants_and_guards_security_events(client, register, database):
    from alembic import command
    from test_multi_cooperation import migration_config
    from _migration_head import current_head
    user, _ = register('backfill-admin@example.com')
    uid = UUID(user['id'])
    with database.engine.begin() as conn:
        command.downgrade(migration_config(conn), '0038_evidence_index_runs')
        for n, action, created in [
            (1, 'platform.administrator.grant', datetime(2026, 12, 1, tzinfo=timezone.utc)),
            (2, 'platform.administrator.revoke', datetime(2026, 12, 2, tzinfo=timezone.utc)),
        ]:
            conn.execute(text("""INSERT INTO audit_events(id, created_at, actor_id, action, details)
                VALUES (:id, :created, :actor, :action, CAST(:details AS jsonb))"""),
                {'id': uuid4(), 'created': created, 'actor': uid, 'action': action,
                 'details': '{"target_user_id": "' + str(uid) + '"}'})
        command.upgrade(migration_config(conn), '0039_platform_security_events')
        assert conn.scalar(text('SELECT version_num FROM alembic_version')) == current_head()
        rows = conn.execute(text("""SELECT action, effect, actor_id, target_id, operation_id
            FROM platform_security_events ORDER BY created_at""")).all()
        assert [(r.action, r.effect, r.actor_id, r.target_id, r.operation_id) for r in rows] == [
            ('platform.administrator.grant', 'granted', None, uid, None),
            ('platform.administrator.revoke', 'revoked', None, uid, None),
        ]
        with pytest.raises(RuntimeError, match='Preserve platform security events before downgrade'), conn.begin_nested():
            command.downgrade(migration_config(conn), '0038_evidence_index_runs')
        conn.execute(text('DELETE FROM platform_security_events'))
        command.downgrade(migration_config(conn), '0038_evidence_index_runs')
        command.upgrade(migration_config(conn), '0039_platform_security_events')
        assert conn.scalar(text('SELECT count(*) FROM platform_security_events')) == 2
