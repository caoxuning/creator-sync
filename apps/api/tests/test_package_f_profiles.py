from test_marketplace import market, listing, publish, payload
from test_catalog import auth, ok
from test_catalog import join
import pytest


def test_explicit_profile_snapshot_revision_privacy_and_withdraw(client, market):
    m = market
    auth(client, m['ct'])
    path = m['cw'] + '/marketplace/profile'
    public = '/api/v1/marketplace/profiles/' + m['creator']['id']
    assert client.get(public).status_code == 404
    draft = {'display_name': 'Independent studio', 'description': 'Public expertise', 'specialties': ['Photography']}
    row = ok(client.put(path, json={'version': 0, 'payload': draft}))
    assert client.get(public).status_code == 404
    assert client.post(path + '/publish', json={'version': row['version'], 'rights_confirmed': False}).status_code == 422
    row = ok(client.post(path + '/publish', json={'version': row['version'], 'rights_confirmed': True}))
    row = ok(client.put(path, json={'version': row['version'], 'payload': {**draft, 'description': 'PRIVATE EDIT'}}))
    client.cookies.clear()
    out = ok(client.get(public))
    assert out['payload'] == draft
    assert 'PRIVATE EDIT' not in str(out) and '@' not in str(out)
    assert ok(client.get('/api/v1/marketplace/profiles?kind=creator'))['total'] == 1
    auth(client, m['bt'])
    assert client.put(path, json={'version': row['version'], 'payload': draft}).status_code == 404
    auth(client, m['ct'])
    assert client.post(path + '/unpublish', json={'version': 1}).status_code == 409
    ok(client.post(path + '/unpublish', json={'version': row['version']}))
    assert client.get(public).status_code == 404


def test_brand_profile_is_independent_of_private_brand(client, market):
    auth(client, market['bt'])
    path = market['bw'] + '/marketplace/profile'
    row = ok(client.put(path, json={'version': 0, 'payload': {'display_name': 'Public brand', 'description': 'Approved introduction', 'specialties': []}}))
    ok(client.post(path + '/publish', json={'version': row['version'], 'rights_confirmed': True}))
    rows = ok(client.get('/api/v1/marketplace/profiles?kind=client'))
    assert rows['total'] == 1
    assert 'Private brand' not in str(rows)
    assert client.put(path, json={'version': 0, 'payload': {'display_name': 'x', 'description': '', 'specialties': [], 'email': 'private@example.com'}}).status_code == 422


def test_service_category_filter_uses_published_not_draft(client, market):
    cats = ok(client.get('/api/v1/marketplace/service-categories'))['items']
    assert len(cats) >= 2
    path, row = listing(client, market, category_id=cats[0]['id'])
    row = publish(client, path, row)
    row = ok(client.patch(path, json={'version': row['version'], 'payload': payload(), 'category_id': cats[1]['id']}))
    base = '/api/v1/marketplace/listings?kind=service&category_id='
    assert ok(client.get(base + cats[0]['id']))['total'] == 1
    assert ok(client.get(base + cats[1]['id']))['total'] == 0
    row = publish(client, path, row)
    assert ok(client.get(base + cats[0]['id']))['total'] == 0
    assert ok(client.get(base + cats[1]['id']))['total'] == 1
    ok(client.post(path + '/unpublish', json={'version': row['version']}))
    assert ok(client.get(base + cats[1]['id']))['total'] == 0


@pytest.mark.parametrize('role', ['member', 'viewer'])
def test_profile_writes_are_manager_only_and_recheck_revoked_membership(client, market, register, role):
    m = market
    _, token, member = join(client, register, m['cw'] + '/catalog', m['ct'], role)
    path = m['cw'] + '/marketplace/profile'
    assert ok(client.get(path))['version'] == 0
    data = {'version': 0, 'payload': {'display_name': 'Public', 'description': '', 'specialties': []}}
    assert client.put(path, json=data).status_code == 403
    assert client.post(path + '/publish', json={'version': 1, 'rights_confirmed': True}).status_code == 403
    assert client.post(path + '/unpublish', json={'version': 1}).status_code == 403
    auth(client, m['ct'])
    ok(client.delete(m['cw'] + '/members/' + member['id']))
    auth(client, token)
    assert client.get(path).status_code == 404
    assert client.put(path, json=data).status_code == 404


def test_profile_republish_is_explicit_and_filters_only_published_snapshots(client, market):
    auth(client, market['ct'])
    path = market['cw'] + '/marketplace/profile'
    payload = {'display_name': 'Initial', 'description': 'approved', 'specialties': []}
    row = ok(client.put(path, json={'version': 0, 'payload': payload}))
    row = ok(client.post(path + '/publish', json={'version': row['version'], 'rights_confirmed': True}))
    old = row['published']
    row = ok(client.put(path, json={'version': row['version'], 'payload': {**payload, 'display_name': 'Republished'}}))
    assert ok(client.get('/api/v1/marketplace/profiles?q=Republished'))['total'] == 0
    assert ok(client.get('/api/v1/marketplace/profiles/' + market['creator']['id'])) == old
    row = ok(client.post(path + '/publish', json={'version': row['version'], 'rights_confirmed': True}))
    assert row['published']['version'] > old['version']
    assert ok(client.get('/api/v1/marketplace/profiles?q=Republished'))['total'] == 1


def test_taxonomy_rejects_foreign_unknown_and_nonservice_categories(client, market):
    cats = ok(client.get('/api/v1/marketplace/service-categories'))['items']
    auth(client, market['ct'])
    path = market['cw'] + '/marketplace/listings'
    assert client.post(path, json={'kind': 'work', 'payload': payload(), 'category_id': cats[0]['id']}).status_code == 422
    assert client.post(path, json={'kind': 'service', 'payload': payload(), 'category_id': 'invented'}).status_code == 422
    assert client.post('/api/v1/marketplace/service-categories', json={'id': 'invented', 'name': 'Private'}).status_code == 405


def migration_config(database):
    from pathlib import Path
    from alembic.config import Config
    root = Path(__file__).parents[1]
    cfg = Config(str(root / 'alembic.ini'))
    cfg.set_main_option('script_location', str(root / 'migrations'))
    return cfg


def test_migration_only_seeds_static_categories_and_conserves_existing_rows(database, market):
    from alembic import command
    from sqlalchemy import inspect, text
    new_tables = {'public_profiles', 'service_categories', 'listing_service_categories'}
    cfg = migration_config(database)
    with database.engine.begin() as conn:
        tables = set(inspect(conn).get_table_names()) - new_tables - {'alembic_version'}
        def snapshot():
            return {name: conn.execute(text(f'SELECT to_jsonb(t) FROM "{name}" t ORDER BY to_jsonb(t)::text')).scalars().all() for name in tables}
        before = snapshot()
        assert conn.scalar(text('SELECT count(*) FROM public_profiles')) == 0
        assert conn.scalar(text('SELECT count(*) FROM listing_service_categories')) == 0
        assert conn.scalar(text('SELECT count(*) FROM service_categories')) == 4
        cfg.attributes['connection'] = conn
        command.downgrade(cfg, '0029_cooperation_termination')
        assert new_tables.isdisjoint(inspect(conn).get_table_names())
        assert snapshot() == before
        command.upgrade(cfg, '0030_public_profiles_categories')
        assert snapshot() == before
        assert conn.scalar(text('SELECT count(*) FROM public_profiles')) == 0


def test_nonempty_profile_downgrade_refuses_data_loss(client, market, database):
    from alembic import command
    auth(client, market['ct'])
    ok(client.put(market['cw'] + '/marketplace/profile', json={'version': 0, 'payload': {'display_name': 'Preserve', 'description': '', 'specialties': []}}))
    cfg = migration_config(database)
    with pytest.raises(RuntimeError, match='preserve public profile'):
        with database.engine.begin() as conn:
            cfg.attributes['connection'] = conn
            command.downgrade(cfg, '0029_cooperation_termination')
    assert ok(client.get(market['cw'] + '/marketplace/profile'))['draft']['display_name'] == 'Preserve'
