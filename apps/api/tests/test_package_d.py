from test_catalog import catalog, ok, error, join
from test_catalog_media import upload
from test_brand import brand_api, brief_data
from test_content_plans import plan_data, item_data
from test_accepted_library import accepted, body, production, cooperation
import pytest
from pathlib import Path
from alembic import command
from alembic.config import Config
from sqlalchemy import text


def test_effective_media_lifecycle_preserves_bytes_and_filters_current_sources(client, catalog):
    base, brand, _, product, sku, *_ = catalog
    image = ok(upload(client, base, brand, product, sku), 201)
    path = base + f"/media/{image['id']}/effectivity"
    assert ok(client.get(path)) == {"media_id": image['id'], "effective": True, "version": 1}
    current = base + f"/products/{product['id']}/current-sources?sku_id={sku['id']}"
    assert [m['id'] for m in ok(client.get(current))['media']] == [image['id']]
    assert ok(client.patch(path, json={"version": 1, "effective": False}))['version'] == 2
    error(client.patch(path, json={"version": 1, "effective": True}), 409, 'version_conflict')
    assert ok(client.get(current))['media'] == []
    assert ok(client.get(base+'/media', params={'brand_id':brand['id'],'product_id':product['id'],'effective_only':True}))['items'] == []
    assert client.get(image['content_url']).status_code == 200
    assert ok(client.get(base + '/media', params={'brand_id': brand['id'], 'product_id': product['id']}))['items'] == [image]
    assert ok(client.patch(path, json={"version": 2, "effective": True}))['version'] == 3
    assert len(ok(client.get(current))['media']) == 1
    ok(client.patch(base + f"/products/{product['id']}", json={'version': 1, 'archived': True}))
    error(client.get(current), 409, 'catalog_archived')
    error(client.patch(path, json={'version': 3, 'effective': False}), 409, 'catalog_archived')


def test_current_sources_inherits_general_media_not_other_sku(client, catalog):
    base, brand, _, product, sku, *_ = catalog
    general = ok(upload(client, base, brand), 201)
    own = ok(upload(client, base, brand, product, sku), 201)
    other = ok(client.post(base + f"/products/{product['id']}/skus", json={'code': 'OTHER', 'name': 'Other'}), 201)
    ok(upload(client, base, brand, product, other), 201)
    path = base + f"/products/{product['id']}/current-sources"
    assert {m['id'] for m in ok(client.get(path))['media']} == {general['id']}
    result = ok(client.get(path, params={'sku_id': sku['id']}))
    assert {m['id'] for m in result['media']} == {general['id'], own['id']}
    assert result['sku']['parameters'] == sku['parameters']


def test_effectivity_permissions_and_cross_workspace(client, catalog, register):
    base, brand, _, product, _, _, token = catalog
    image = ok(upload(client, base, brand, product), 201)
    path = base + f"/media/{image['id']}/effectivity"
    join(client, register, base, token, 'viewer')
    error(client.patch(path, json={'version': 1, 'effective': False}), 403, 'forbidden')
    assert ok(client.get(path))['effective'] is True


def test_product_relations_are_scoped_and_read_only(client, catalog):
    base, _, _, product, *_ = catalog
    assert ok(client.get(base + f"/products/{product['id']}/relations")) == {'plans': [], 'projects': [], 'results': []}


def test_retired_media_cannot_enter_new_brief_but_existing_facts_stay_frozen(client, brand_api):
    base, cb, brand, product, sku, *_ = brand_api
    image = ok(upload(client, cb, brand, product, sku), 201)
    data = brief_data(brand, product_id=product['id'], sku_id=sku['id'], reference_media_ids=[image['id']])
    brief = ok(client.post(base+'/briefs', json=data), 201)
    ok(client.patch(cb+f"/media/{image['id']}/effectivity", json={'version':1,'effective':False}))
    error(client.post(base+'/briefs', json=data), 409, 'media_not_effective')
    existing = ok(client.patch(base+'/briefs/'+brief['id'], json={'version':1,'title':'Text edit'}))
    assert existing['source_snapshot'] == brief['source_snapshot']
    assert client.get(image['content_url']).status_code == 200
    error(client.delete(cb+'/media/'+image['id']), 409, 'media_in_use')


@pytest.mark.parametrize('role', ['member', 'admin'])
def test_other_uploaders_effectivity_authority(client, catalog, register, role):
    base, brand, _, product, _, _, token = catalog
    image = ok(upload(client, base, brand, product), 201)
    join(client, register, base, token, role)
    result = client.patch(base+f"/media/{image['id']}/effectivity", json={'version':1,'effective':False})
    if role == 'member':
        error(result, 403, 'forbidden')
    else:
        assert ok(result)['effective'] is False


def test_relations_include_persisted_plan_item(client, catalog):
    base, brand, _, product, sku, *_ = catalog
    pb = base.removesuffix('/catalog')+'/content-plans'
    plan = ok(client.post(pb, json=plan_data(brand)), 201)
    ok(client.post(pb+f"/{plan['id']}/items", json=item_data(product_id=product['id'], sku_id=sku['id'])), 201)
    relations = ok(client.get(base+f"/products/{product['id']}/relations"))
    assert [row['id'] for row in relations['plans']] == [plan['id']]
    assert relations['plans'][0]['href'].endswith('/plans?plan='+plan['id'])


def test_relations_use_real_accepted_asset_and_frozen_project_sources(client, accepted):
    c, sid = accepted
    asset = ok(client.post(c['bw']+'/library/assets', json=body(sid)), 201)
    pid = c['brief']['product_id']
    path = c['cb']+f'/products/{pid}/relations'
    result = ok(client.get(path))
    assert [row['id'] for row in result['projects']] == [c['pp'].split('/')[-1]]
    assert [row['id'] for row in result['results']] == [asset['id']]
    before = ok(client.get(c['pp']))
    image = c['images'][0]
    ok(client.patch(c['cb']+f"/media/{image['id']}/effectivity", json={'version':1,'effective':False}))
    assert ok(client.get(c['pp'])) == before
    assert client.get(image['content_url']).status_code == 200
    ok(client.patch(c['cb']+f'/products/{pid}', json={'version':1,'archived':True}))
    assert ok(client.get(path)) == result


def test_effectivity_cannot_cross_workspace_or_expose_other_sources(client, catalog):
    base, brand, _, product, *_ = catalog
    image = ok(upload(client, base, brand, product), 201)
    other = ok(client.post('/api/v1/workspaces', json={'name':'Other','kind':'client'}))
    cb = f"/api/v1/workspaces/{other['id']}/catalog"
    error(client.patch(cb+f"/media/{image['id']}/effectivity", json={'version':1,'effective':False}), 404, 'media_not_found')
    error(client.get(cb+f"/products/{product['id']}/current-sources"), 404, 'product_not_found')
    error(client.get(cb+f"/products/{product['id']}/relations"), 404, 'product_not_found')


def test_effectivity_downgrade_refuses_to_discard_lifecycle(client, catalog, database):
    base, brand, _, product, *_ = catalog
    image = ok(upload(client, base, brand, product), 201)
    ok(client.patch(base+f"/media/{image['id']}/effectivity", json={'version':1,'effective':False}))
    config = Config(str(Path(__file__).parents[1]/'alembic.ini'))
    config.set_main_option('script_location', str(Path(__file__).parents[1]/'migrations'))
    with database.engine.connect() as conn:
        before = dict(conn.execute(text('SELECT * FROM catalog_media')).mappings().one())
        conn.rollback()
        with pytest.raises(RuntimeError, match='effectivity history'):
            with conn.begin():
                config.attributes['connection'] = conn
                command.downgrade(config, '0027_invitation_decline')
        after = dict(conn.execute(text('SELECT * FROM catalog_media')).mappings().one())
        assert after == before
