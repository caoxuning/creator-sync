"""N acceptance on the existing disposable PostgreSQL fixture only."""
from uuid import UUID

import pytest

from test_catalog import auth, catalog, join, ok
from test_brand import brand_api
from test_cooperations import cooperation
from test_creator_production import production
from test_accepted_library import accepted, registered, request_body, approve
from test_content_plans import plan_data, item_data


def test_n_revision_body_refuses_nonisolated_schema(database):
    from _migration_head import run_revision
    from sqlalchemy import inspect, text
    with database.engine.begin() as conn:
        tables = set(inspect(conn).get_table_names())
        with conn.begin_nested() as savepoint:
            conn.execute(text('SET LOCAL search_path TO pg_catalog'))
            with pytest.raises(ValueError, match='isolated test schema'):
                run_revision(conn, '0021_accepted_library', 'downgrade')
            savepoint.rollback()
        assert set(inspect(conn).get_table_names()) == tables


def test_n_filter_new_plan_policy_and_removed_member(client, accepted, register):
    c, sid = accepted
    path, asset, project = registered(client, c, sid)
    assert asset['submission_id'] == sid
    assert project['id'] == asset['source_project_id']
    assert ok(client.get(path + '/assets?category=photography&q=hero'))['total'] == 1
    assert ok(client.get(path + '/assets?category=detail_page'))['total'] == 0
    plan = ok(client.post(c['bw'] + '/content-plans', json=plan_data({'id': asset['brand_id']})), 201)
    item = ok(client.post(c['bw'] + '/content-plans/' + plan['id'] + '/items',
        json=item_data(product_id=asset['product_id'])), 201)
    target = next(t for t in ok(client.get(path + '/targets?kind=plan_item'))['items'] if t['id'] == item['id'])
    reuse = ok(client.post(path + '/reuses', json=request_body(asset, target)), 201)
    download = path + '/reuses/' + reuse['id'] + '/download'
    assert client.get(download).status_code == 409
    ok(approve(client, path, asset, reuse))
    _, token, membership = join(client, register, c['bw'] + '/catalog', c['bt'], 'viewer')
    auth(client, token)
    assert client.get(download).status_code == 200
    auth(client, c['bt'])
    ok(client.delete(c['bw'] + '/members/' + membership['id']))
    auth(client, token)
    assert client.get(download).status_code == 404
    auth(client, c['bt'])
    ok(client.patch(path + '/assets/' + asset['id'], json={
        'version': asset['version'], 'allowed_channels': ['douyin'], 'rights_confirmed': True}))
    assert client.get(download).status_code == 409
    assert not ok(client.get(path + '/reuses/' + reuse['id']))['can_download']
    assert ok(client.get(path + '/assets'))['total'] == 1
