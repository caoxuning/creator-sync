from pathlib import Path
from uuid import uuid4

from alembic import command
from alembic.config import Config
import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from test_brand import brand_api, brief_data, partner_data
from test_catalog import catalog, error, join, ok
from test_catalog_media import upload
from test_content_plans import item_data, plan_data


def bound_brief(client, api, **changes):
    base, cb, brand, product, sku, *_ = api
    return ok(client.post(base + "/briefs", json=brief_data(brand, product_id=product["id"], sku_id=sku["id"], **changes)), 201)


def test_create_captures_selected_sources_and_order(client, brand_api):
    base, cb, brand, product, sku, *_ = brand_api
    images = [ok(upload(client, cb, brand, product, sku), 201), ok(upload(client, cb, brand), 201)]
    brief = bound_brief(client, brand_api, reference_media_ids=[i["id"] for i in images])
    assert brief["product_id"] == product["id"] and brief["sku_id"] == sku["id"]
    assert brief["reference_media_ids"] == [i["id"] for i in images]
    assert brief["source_snapshot"] == {"brand": brand, "product": {**product, "sku_count": 1}, "sku": sku, "media": images}
    assert ok(client.get(base + "/briefs/" + brief["id"])) == brief
    assert ok(client.get(base + "/briefs"))["items"] == [brief]


def test_text_patch_preserves_snapshot_explicit_source_patch_recaptures(client, brand_api):
    base, cb, brand, product, sku, *_ = brand_api
    brief = bound_brief(client, brand_api)
    path = base + "/briefs/" + brief["id"]
    ok(client.patch(cb + "/products/" + product["id"], json={"version": 1, "description": "Revised facts"}))
    ok(client.patch(cb + f"/products/{product['id']}/skus/{sku['id']}", json={"version": 1, "parameters": [{"key": "Color", "value": "Red"}]}))
    ok(client.patch(cb + "/brands/" + brand["id"], json={"version": 1, "guidelines": "New guidelines"}))
    edited = ok(client.patch(path, json={"version": 1, "title": "Edited", "status": "ready"}))
    assert edited["source_snapshot"] == brief["source_snapshot"]
    recaptured = ok(client.patch(path, json={"version": 2, "reference_media_ids": []}))
    assert recaptured["source_snapshot"]["product"]["description"] == "Revised facts"
    assert recaptured["source_snapshot"]["sku"]["parameters"] == [{"key": "Color", "value": "Red", "unit": ""}]
    assert recaptured["source_snapshot"]["brand"]["guidelines"] == "New guidelines"


def test_patch_effective_sources_reject_inconsistent_references_atomically(client, brand_api):
    base, cb, brand, product, sku, *_ = brand_api
    image = ok(upload(client, cb, brand, product, sku), 201)
    brief = bound_brief(client, brand_api, reference_media_ids=[image["id"]])
    path = base + "/briefs/" + brief["id"]
    other = ok(client.post(cb + "/products", json={"name": "Other", "brand_id": brand["id"]}), 201)
    for patch, status, code in [({"product_id": None}, 422, "invalid_input"), ({"product_id": other["id"]}, 404, "sku_not_found"), ({"sku_id": None}, 404, "media_not_found"), ({"product_id": other["id"], "sku_id": None}, 404, "media_not_found")]:
        error(client.patch(path, json={"version": 1, "title": "Must roll back", **patch}), status, code)
        assert ok(client.get(path)) == brief
    cleared = ok(client.patch(path, json={"version": 1, "product_id": None, "sku_id": None, "reference_media_ids": []}))
    assert cleared["product_id"] is None and cleared["sku_id"] is None
    assert cleared["source_snapshot"]["product"] is None and cleared["source_snapshot"]["sku"] is None
    ok(client.delete(cb + "/media/" + image["id"]))
    ok(client.delete(cb + f"/products/{product['id']}/skus/{sku['id']}"))


@pytest.mark.parametrize("fields", [{"reference_media_ids": None}, {"reference_media_ids": [str(uuid4())] * 2}, {"reference_media_ids": [str(uuid4()) for _ in range(11)]}, {"source_snapshot": {}}, {"title": None}])
def test_invalid_source_inputs_cannot_mutate_brief(client, brand_api, fields):
    base, _, brand, *_ = brand_api
    brief = ok(client.post(base + "/briefs", json=brief_data(brand)), 201)
    error(client.post(base + "/briefs", json=brief_data(brand, **fields)), 422, "invalid_input")
    path = base + "/briefs/" + brief["id"]
    error(client.patch(path, json={"version": 1, **fields}), 422, "invalid_input")
    assert ok(client.get(path)) == brief


@pytest.mark.parametrize("external_workspace", [False, True])
def test_sources_cannot_cross_brand_or_workspace(client, brand_api, external_workspace):
    base, cb, brand, product, sku, *_ = brand_api
    target = cb
    if external_workspace:
        ws = ok(client.post("/api/v1/workspaces", json={"name": "Elsewhere", "kind": "client"}))
        target = f"/api/v1/workspaces/{ws['id']}/catalog"
    other_brand = ok(client.post(target + "/brands", json={"name": "Other"}), 201)
    other_product = ok(client.post(target + "/products", json={"brand_id": other_brand["id"], "name": "Other"}), 201)
    other_sku = ok(client.post(target + f"/products/{other_product['id']}/skus", json={"code": "O", "name": "Other"}), 201)
    image = ok(upload(client, target, other_brand), 201)
    brief = bound_brief(client, brand_api)
    path = base + "/briefs/" + brief["id"]
    for fields, code in [({"product_id": other_product["id"]}, "product_not_found"), ({"product_id": product["id"], "sku_id": other_sku["id"]}, "sku_not_found"), ({"reference_media_ids": [image["id"]]}, "media_not_found")]:
        error(client.post(base + "/briefs", json=brief_data(brand, **fields)), 404, code)
        error(client.patch(path, json={"version": 1, **fields}), 404, code)
        assert ok(client.get(path)) == brief


def test_inactive_product_blocks_binding_and_confirmation_not_text_updates(client, brand_api):
    base, cb, brand, product, sku, *_ = brand_api
    brief = bound_brief(client, brand_api)
    path = base + "/briefs/" + brief["id"]
    ok(client.patch(cb + "/products/" + product["id"], json={"version": 1, "archived": True}))
    error(client.post(base + "/briefs", json=brief_data(brand, product_id=product["id"])), 409, "catalog_archived")
    error(client.patch(path, json={"version": 1, "product_id": product["id"]}), 409, "catalog_archived")
    ready = ok(client.patch(path, json={"version": 1, "status": "ready"}))
    assert ready["source_snapshot"] == brief["source_snapshot"]
    partner = ok(client.post(base + "/partners", json=partner_data()), 201)
    proposal = ok(client.post(path + "/proposals", json={"partner_id": partner["id"], "amount_minor": 1, "due_date": "2028-03-31"}), 201)
    error(client.post(path + "/start-project", json={"version": 2, "proposal_id": proposal["id"], "proposal_version": 1}), 409, "catalog_archived")
    assert ok(client.get(path)) == ready


def test_plan_transfer_is_independent_idempotent_and_protects_unlinked_sources(client, brand_api):
    base, cb, brand, product, sku, *_ = brand_api
    image = ok(upload(client, cb, brand), 201)
    pb = cb.removesuffix("/catalog") + "/content-plans"
    plan = ok(client.post(pb, json=plan_data(brand)), 201)
    path = pb + "/" + plan["id"]
    item = ok(client.post(path + "/items", json=item_data(product_id=product["id"], sku_id=sku["id"], reference_media_ids=[image["id"]])), 201)
    ok(client.patch(path, json={"version": 2, "status": "active"}))
    brief = ok(client.post(base + "/briefs/from-plan-item", json={"item_id": item["id"]}))
    assert brief["source_snapshot"] == {"brand": brand, "product": {**product, "sku_count": 1}, "sku": sku, "media": [image]}
    assert brief["product_id"] == product["id"] and brief["sku_id"] == sku["id"] and brief["reference_media_ids"] == [image["id"]]
    error(client.patch(path + "/items/" + item["id"], json={"version": 1, "product_id": None, "sku_id": None, "reference_media_ids": [], "title": "Changed"}), 409, 'plan_item_brief_linked')
    frozen = ok(client.get(path + '/items'))['items'][0]
    assert frozen['version'] == 1 and frozen['title'] == item['title']
    assert frozen['product_id'] == product['id'] and frozen['reference_media_ids'] == [image['id']]
    ok(client.patch(cb + "/products/" + product["id"], json={"version": 1, "description": "Changed"}))
    assert ok(client.post(base + "/briefs/from-plan-item", json={"item_id": item["id"]})) == brief
    error(client.delete(cb + "/media/" + image["id"]), 409, "media_in_use")
    error(client.delete(cb + f"/products/{product['id']}/skus/{sku['id']}"), 409, "sku_in_use")
    assert client.get(image["content_url"]).status_code == 200


def test_project_freezes_original_source_facts_and_converted_sources_are_locked(client, brand_api):
    base, cb, brand, product, sku, *_ = brand_api
    brief = bound_brief(client, brand_api)
    path = base + "/briefs/" + brief["id"]
    ok(client.patch(cb + "/products/" + product["id"], json={"version": 1, "description": "Later facts"}))
    ready = ok(client.patch(path, json={"version": 1, "status": "ready"}))
    partner = ok(client.post(base + "/partners", json=partner_data()), 201)
    proposal = ok(client.post(path + "/proposals", json={"partner_id": partner["id"], "amount_minor": 1, "due_date": "2028-03-31"}), 201)
    request = {"version": ready["version"], "proposal_id": proposal["id"], "proposal_version": 1}
    project = ok(client.post(path + "/start-project", json=request))
    assert project["scope_snapshot"]["brief"]["source_snapshot"] == brief["source_snapshot"]
    ok(client.patch(cb + "/products/" + product["id"], json={"version": 2, "description": "Even later facts"}))
    assert ok(client.get(base + "/projects/" + project["id"]))["scope_snapshot"] == project["scope_snapshot"]
    error(client.patch(path, json={"version": 3, "product_id": None, "sku_id": None}), 409, "brief_converted")
    assert ok(client.post(path + "/start-project", json=request)) == project


def test_readonly_and_outsider_cannot_gain_access_through_sources(client, brand_api, register):
    base, cb, brand, product, sku, _, token = brand_api
    image = ok(upload(client, cb, brand), 201)
    brief = bound_brief(client, brand_api, reference_media_ids=[image["id"]])
    path = base + "/briefs/" + brief["id"]
    join(client, register, cb, token, "viewer")
    assert ok(client.get(path)) == brief
    error(client.patch(path, json={"version": 1, "sku_id": None}), 403, "forbidden")
    error(client.post(base + "/briefs", json=brief_data(brand, product_id=product["id"])), 403, "forbidden")
    register("outsider@example.com")
    assert client.get(path).status_code == 404
    assert client.get(image["content_url"]).status_code == 404


def test_migration_keeps_legacy_briefs_without_fabricated_sources(client, brand_api, database):
    base, cb, brand, *_ = brand_api
    brief = ok(client.post(base + "/briefs", json=brief_data(brand)), 201)
    config = Config(str(Path(__file__).parents[1] / "alembic.ini"))
    config.set_main_option("script_location", str(Path(__file__).parents[1] / "migrations"))
    with database.engine.begin() as conn:
        config.attributes["connection"] = conn
        command.downgrade(config, "0005_partner_identity")
        before = dict(conn.execute(text("SELECT * FROM brand_briefs")).mappings().one())
        command.upgrade(config, "head")
        after = dict(conn.execute(text("SELECT * FROM brand_briefs")).mappings().one())
        assert {k: after[k] for k in before} == before
        assert after["product_id"] is None and after["sku_id"] is None and after["source_snapshot"] == {}
    legacy = ok(client.get(base + "/briefs/" + brief["id"]))
    assert legacy["reference_media_ids"] == [] and legacy["source_snapshot"] == {}
    patched = ok(client.patch(base + "/briefs/" + brief["id"], json={"version": 1, "title": "Legacy"}))
    assert patched["source_snapshot"] == {}


def test_unbound_defaults_and_generic_product_and_sku_image_rules(client, brand_api):
    base, cb, brand, product, sku, *_ = brand_api
    brief = ok(client.post(base + "/briefs", json=brief_data(brand, product_id=None, sku_id=None)), 201)
    assert brief["product_id"] is None and brief["sku_id"] is None and brief["reference_media_ids"] == []
    assert brief["source_snapshot"] == {"brand": brand, "product": None, "sku": None, "media": []}
    generic = ok(upload(client, cb, brand), 201)
    product_image = ok(upload(client, cb, brand, product), 201)
    sku_image = ok(upload(client, cb, brand, product, sku), 201)
    for fields in [{"sku_id": sku["id"]}, {"product_id": None, "sku_id": sku["id"]}]:
        error(client.post(base + "/briefs", json=brief_data(brand, **fields)), 422, "invalid_input")
    for fields in [{"reference_media_ids": [product_image["id"]]}, {"product_id": product["id"], "reference_media_ids": [sku_image["id"]]}]:
        error(client.post(base + "/briefs", json=brief_data(brand, **fields)), 404, "media_not_found")
    references = [generic["id"], product_image["id"], sku_image["id"]]
    bound = bound_brief(client, brand_api, reference_media_ids=references)
    reordered = ok(client.patch(base + "/briefs/" + bound["id"], json={"version": 1, "reference_media_ids": references[::-1]}))
    assert reordered["reference_media_ids"] == references[::-1]
    assert [i["id"] for i in reordered["source_snapshot"]["media"]] == references[::-1]


def test_archived_brief_keeps_source_protection_and_requires_standalone_restore(client, brand_api):
    base, cb, brand, product, sku, *_ = brand_api
    image = ok(upload(client, cb, brand), 201)
    brief = bound_brief(client, brand_api, reference_media_ids=[image["id"]])
    path = base + "/briefs/" + brief["id"]
    archived = ok(client.patch(path, json={"version": 1, "status": "archived"}))
    error(client.patch(path, json={"version": 2, "product_id": None, "sku_id": None}), 409, "brief_archived")
    error(client.patch(path, json={"version": 2, "status": "draft", "reference_media_ids": []}), 409, "brief_archived")
    error(client.delete(cb + "/media/" + image["id"]), 409, "media_in_use")
    error(client.delete(cb + f"/products/{product['id']}/skus/{sku['id']}"), 409, "sku_in_use")
    assert ok(client.get(path)) == archived
    assert ok(client.patch(path, json={"version": 2, "status": "draft"}))["source_snapshot"] == brief["source_snapshot"]


def test_source_update_and_join_replace_roll_back_on_audit_failure(client, brand_api, database):
    base, cb, brand, product, sku, *_ = brand_api
    image = ok(upload(client, cb, brand), 201)
    brief = bound_brief(client, brand_api, reference_media_ids=[image["id"]])
    path = base + "/briefs/" + brief["id"]
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_brief_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_brief_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = 'brand.brief.update') EXECUTE FUNCTION reject_brief_audit()"))
    error(client.patch(path, json={"version": 1, "title": "No commit", "sku_id": None, "reference_media_ids": []}), 503, "database_unavailable")
    assert ok(client.get(path)) == brief
    error(client.delete(cb + "/media/" + image["id"]), 409, "media_in_use")


def test_database_enforces_scoped_sources_and_reference_deletion(client, brand_api, database):
    base, cb, brand, product, sku, *_ = brand_api
    image = ok(upload(client, cb, brand), 201)
    brief = bound_brief(client, brand_api, reference_media_ids=[image["id"]])
    other_brand = ok(client.post(cb + "/brands", json={"name": "Foreign brand"}), 201)
    other_product = ok(client.post(cb + "/products", json={"brand_id": other_brand["id"], "name": "Foreign product"}), 201)
    other_image = ok(upload(client, cb, other_brand), 201)
    statements = [
        ("UPDATE brand_briefs SET product_id=:other, sku_id=NULL WHERE id=:brief", {"other": other_product["id"]}),
        ("UPDATE brand_briefs SET product_id=NULL WHERE id=:brief", {}),
        ("UPDATE brand_brief_media SET media_id=:other WHERE brief_id=:brief", {"other": other_image["id"]}),
        ("DELETE FROM catalog_media WHERE id=:image", {}),
        ("DELETE FROM catalog_skus WHERE id=:sku", {}),
    ]
    for statement, parameters in statements:
        with pytest.raises(IntegrityError), database.engine.begin() as conn:
            conn.execute(text(statement), {"brief": brief["id"], "image": image["id"], "sku": sku["id"], **parameters})
    assert ok(client.get(base + "/briefs/" + brief["id"])) == brief


def test_plan_conversion_rejects_now_inactive_product(client, brand_api):
    base, cb, brand, product, sku, *_ = brand_api
    pb = cb.removesuffix("/catalog") + "/content-plans"
    plan = ok(client.post(pb, json=plan_data(brand)), 201)
    path = pb + "/" + plan["id"]
    item = ok(client.post(path + "/items", json=item_data(product_id=product["id"])), 201)
    ok(client.patch(path, json={"version": 2, "status": "active"}))
    ok(client.patch(cb + "/products/" + product["id"], json={"version": 1, "archived": True}))
    error(client.post(base + "/briefs/from-plan-item", json={"item_id": item["id"]}), 409, "catalog_archived")
    assert ok(client.get(base + "/briefs"))["total"] == 0
