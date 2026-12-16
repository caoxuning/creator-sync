import asyncio
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import json
from pathlib import Path
from uuid import uuid4

import pytest
from PIL import Image, PngImagePlugin
from sqlalchemy import text

from app.main import create_app
from test_catalog import auth, catalog, error, join, ok


def image_bytes(fmt="PNG", size=(16, 12)):
    output = BytesIO()
    image = Image.new("RGB", size, (180, 50, 75))
    if fmt == "PNG":
        metadata = PngImagePlugin.PngInfo()
        metadata.add_text("Comment", "private-image-metadata")
        image.save(output, format=fmt, pnginfo=metadata)
    else:
        exif = Image.Exif()
        exif[270] = "private-image-metadata"
        image.save(output, format=fmt, exif=exif)
    return output.getvalue()


def upload(client, base, brand, product=None, sku=None, content=None, filename="photo.png", mime="image/png", **fields):
    data = {"brand_id": brand["id"], **fields}
    if product:
        data["product_id"] = product["id"]
    if sku:
        data["sku_id"] = sku["id"]
    return client.post(base + "/media", data=data, files={"file": (filename, image_bytes() if content is None else content, mime)})


@pytest.mark.parametrize("fmt,mime,extension", [("JPEG", "image/jpeg", "jpg"), ("PNG", "image/png", "png"), ("WEBP", "image/webp", "webp")])
def test_images_decode_reencode_private_serve_and_cleanup(client, catalog, tmp_path, fmt, mime, extension):
    base, brand, _, product, sku, owner, token = catalog
    original = image_bytes(fmt)
    media = ok(upload(client, base, brand, product, sku, content=original, filename="../../photo." + extension, mime="application/octet-stream"), 201)
    assert set(media) == {"id", "brand_id", "product_id", "sku_id", "uploaded_by", "filename", "mime_type", "size", "width", "height", "created_at", "content_url"}
    assert media["mime_type"] == mime and (media["width"], media["height"]) == (16, 12)
    assert media["uploaded_by"] == owner["id"]
    assert media["content_url"] == base + f"/media/{media['id']}/content"
    assert "/" not in media["filename"] and "\\" not in media["filename"]
    assert str(tmp_path) not in str(media)
    files = list((tmp_path / "private-images").iterdir())
    assert len(files) == 1 and files[0].suffix == "." + extension
    assert files[0].name != media["filename"]
    response = client.get(media["content_url"])
    assert response.status_code == 200 and response.headers["content-type"] == mime
    assert "no-store" in response.headers["cache-control"]
    assert response.headers["x-content-type-options"] == "nosniff"
    assert len(response.content) == media["size"]
    assert b"private-image-metadata" not in response.content
    assert response.content != original
    decoded = Image.open(BytesIO(response.content))
    decoded.load()
    assert decoded.format == fmt and decoded.size == (16, 12)
    assert not decoded.getexif() and "Comment" not in decoded.info
    error(client.delete(base + f"/products/{product['id']}/skus/{sku['id']}"), 409, "sku_in_use")
    client.cookies.clear()
    error(client.get(media["content_url"]), 401, "unauthenticated")
    auth(client, token)
    ok(client.delete(base + f"/media/{media['id']}"))
    assert not list((tmp_path / "private-images").iterdir())
    error(client.get(media["content_url"]), 404, "media_not_found")
    ok(client.delete(base + f"/products/{product['id']}/skus/{sku['id']}"))


def test_media_exact_scope_and_parent_validation(client, catalog):
    base, brand, _, product, sku, *_ = catalog
    brand_image = ok(upload(client, base, brand), 201)
    product_image = ok(upload(client, base, brand, product), 201)
    sku_image = ok(upload(client, base, brand, product, sku), 201)
    other_product = ok(client.post(base + "/products", json={"brand_id": brand["id"], "name": "Other"}), 201)
    other_brand = ok(client.post(base + "/brands", json={"name": "Other"}), 201)
    def listed(**params):
        return {m["id"] for m in ok(client.get(base + "/media", params={"brand_id": brand["id"], **params}))["items"]}
    assert listed() == {brand_image["id"]}
    assert listed(product_id=product["id"]) == {product_image["id"], sku_image["id"]}
    assert listed(product_id=product["id"], sku_id=sku["id"]) == {sku_image["id"]}
    error(upload(client, base, other_brand, product), 404, "product_not_found")
    error(upload(client, base, brand, other_product, sku), 404, "sku_not_found")
    error(upload(client, base, brand, sku=sku), 422, "invalid_input")
    error(client.get(base + "/media", params={"brand_id": brand["id"], "sku_id": sku["id"]}), 422, "invalid_input")
    error(client.get(base + "/media", params={"brand_id": other_brand["id"], "product_id": product["id"]}), 404, "product_not_found")
    error(client.get(base + "/media", params={"brand_id": brand["id"], "product_id": other_product["id"], "sku_id": sku["id"]}), 404, "sku_not_found")
    error(client.get(base + "/media"), 422, "invalid_input")


@pytest.mark.parametrize("role", ["admin", "member", "viewer"])
def test_media_permission_uploader_and_membership_checks(client, catalog, register, role):
    base, brand, _, product, _, _, owner_token = catalog
    owned = ok(upload(client, base, brand, product), 201)
    _, token, member = join(client, register, base, owner_token, role)
    assert client.get(owned["content_url"]).status_code == 200
    if role == "viewer":
        error(upload(client, base, brand, product), 403, "forbidden")
        error(client.delete(base + f"/media/{owned['id']}"), 403, "forbidden")
    else:
        own = ok(upload(client, base, brand, product), 201)
        ok(client.delete(base + f"/media/{own['id']}"))
        if role == "member":
            error(client.delete(base + f"/media/{owned['id']}"), 403, "forbidden")
        else:
            ok(client.delete(base + f"/media/{owned['id']}"))
            owned = ok(upload(client, base, brand, product), 201)
    auth(client, owner_token)
    ok(client.delete(f"/api/v1/workspaces/{base.split('/')[4]}/members/{member['id']}"))
    auth(client, token)
    error(client.get(owned["content_url"]), 404, "workspace_not_found")
    error(client.delete(base + f"/media/{owned['id']}"), 404, "workspace_not_found")


def test_media_cross_workspace_and_archived_mutations(client, catalog):
    base, brand, _, product, sku, *_ = catalog
    media = ok(upload(client, base, brand, product, sku), 201)
    other = ok(client.post("/api/v1/workspaces", json={"name": "Other", "kind": "client"}))
    ob = f"/api/v1/workspaces/{other['id']}/catalog"
    error(client.get(ob + f"/media/{media['id']}/content"), 404, "media_not_found")
    error(client.delete(ob + f"/media/{media['id']}"), 404, "media_not_found")
    error(upload(client, ob, brand, product, sku), 404, "brand_not_found")
    ok(client.patch(base + f"/products/{product['id']}", json={"version": 1, "archived": True}))
    assert client.get(media["content_url"]).status_code == 200
    error(upload(client, base, brand, product), 409, "catalog_archived")
    error(client.delete(base + f"/media/{media['id']}"), 409, "catalog_archived")
    ok(client.patch(base + f"/products/{product['id']}", json={"version": 2, "archived": False}))
    ok(client.patch(base + f"/brands/{brand['id']}", json={"version": 1, "archived": True}))
    error(upload(client, base, brand), 409, "catalog_archived")
    error(client.delete(base + f"/media/{media['id']}"), 409, "catalog_archived")


@pytest.mark.parametrize("kind", ["empty", "text", "gif", "truncated", "bad_dimensions", "too_many_pixels", "too_many_bytes", "filename_nul"])
def test_image_validation_rejects_invalid_without_files(client, catalog, tmp_path, kind):
    base, brand, *_ = catalog
    raw = b""
    filename = "photo.png"
    status, code = 422, "invalid_image"
    if kind == "text":
        raw = b"not a real image"
    elif kind == "gif":
        raw = image_bytes("GIF")
    elif kind == "truncated":
        raw = image_bytes()[:45]
    elif kind == "bad_dimensions":
        raw = image_bytes()[:16] + b"\xff" * 8 + image_bytes()[24:]
    elif kind == "too_many_pixels":
        raw = image_bytes(size=(4000, 3001))
        status, code = 413, "image_too_large"
    elif kind == "too_many_bytes":
        raw = b"x" * (10 * 1024 * 1024 + 1)
        status, code = 413, "image_too_large"
    elif kind == "filename_nul":
        raw, filename = image_bytes(), "bad\x00.png"
        code = "invalid_input"
    response = upload(client, base, brand, content=raw, filename=filename)
    error(response, status, code)
    assert str(tmp_path) not in response.text
    assert not list((tmp_path / "private-images").glob("*"))
    assert ok(client.get(base + "/media", params={"brand_id": brand["id"]}))["items"] == []


def test_missing_or_malformed_media_fields_are_deterministic(client, catalog):
    base, brand, *_ = catalog
    for fields in [{}, {"brand_id": "bad"}, {"brand_id": brand["id"], "product_id": "null"}, {"brand_id": brand["id"], "unexpected": "x"}]:
        error(client.post(base + "/media", data=fields, files={"file": ("photo.png", image_bytes(), "image/png")}), 422, "invalid_input")
    error(client.post(base + "/media", data={"brand_id": brand["id"]}), 422, "invalid_input")


@pytest.mark.parametrize("declared", [True, False])
def test_request_size_limit_happens_before_multipart_parser(database, declared):
    app = create_app(database=database)
    boundary = 11 * 1024 * 1024
    received = 0
    sent = []
    async def receive():
        nonlocal received
        received += 1
        return {"type": "http.request", "body": b"x" * 65536, "more_body": True}
    async def send(message):
        sent.append(message)
    headers = [(b"origin", b"http://127.0.0.1:3000"), (b"content-type", b"multipart/form-data; boundary=broken")]
    if declared:
        headers.append((b"content-length", str(boundary + 1).encode()))
    scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "POST", "scheme": "http", "path": f"/api/v1/workspaces/{uuid4()}/catalog/media", "raw_path": b"/", "query_string": b"", "headers": headers, "client": ("127.0.0.1", 1000), "server": ("testserver", 80)}
    asyncio.run(app(scope, receive, send))
    assert sent[0]["status"] == 413
    assert b'image_too_large' in sent[-1]["body"]
    assert received == (0 if declared else 177)


def test_new_image_cleaned_up_on_database_audit_failure(client, catalog, database, tmp_path):
    base, brand, *_ = catalog
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_media_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_media_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = 'catalog.media.create') EXECUTE FUNCTION reject_media_audit()"))
    error(upload(client, base, brand), 503, "database_unavailable")
    assert not list((tmp_path / "private-images").glob("*"))
    assert ok(client.get(base + "/media", params={"brand_id": brand["id"]}))["items"] == []


def test_storage_errors_and_missing_files_never_leak_paths(client, catalog, tmp_path):
    base, brand, *_ = catalog
    storage = tmp_path / "private-images"
    storage.write_bytes(b"not a directory")
    response = upload(client, base, brand)
    error(response, 503, "storage_unavailable")
    assert str(tmp_path) not in response.text
    storage.unlink()
    media = ok(upload(client, base, brand), 201)
    next(storage.iterdir()).unlink()
    response = client.get(media["content_url"])
    error(response, 503, "storage_unavailable")
    assert str(tmp_path) not in response.text


def test_failed_delete_transaction_preserves_image(client, catalog, database, tmp_path):
    base, brand, *_ = catalog
    media = ok(upload(client, base, brand), 201)
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_delete_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unavailable'; END $$"))
        conn.execute(text("CREATE TRIGGER reject_delete_audit BEFORE INSERT ON audit_events FOR EACH ROW WHEN (NEW.action = 'catalog.media.delete') EXECUTE FUNCTION reject_delete_audit()"))
    error(client.delete(base + f"/media/{media['id']}"), 503, "database_unavailable")
    assert client.get(media["content_url"]).status_code == 200
    assert len(list((tmp_path / "private-images").iterdir())) == 1


@pytest.mark.parametrize("body,content_type", [
    (b"bad", "multipart/form-data"),
    (b"--x\r\ninvalid-header\r\n\r\ncontent\r\n--x--\r\n", "multipart/form-data; boundary=x"),
])
def test_malformed_multipart_is_redacted_invalid_input(client, catalog, body, content_type):
    error(client.post(catalog[0] + "/media", content=body, headers={"Content-Type": content_type}), 422, "invalid_input")


@pytest.mark.parametrize("action", ["create", "delete"])
def test_commit_failure_restores_file_database_consistency(client, catalog, database, tmp_path, action):
    base, brand, *_ = catalog
    media = ok(upload(client, base, brand), 201) if action == "delete" else None
    with database.engine.begin() as conn:
        conn.execute(text("CREATE FUNCTION reject_late_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'commit unavailable'; END $$"))
        conn.execute(text(f"CREATE CONSTRAINT TRIGGER reject_late_audit AFTER INSERT ON audit_events DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.action = 'catalog.media.{action}') EXECUTE FUNCTION reject_late_audit()"))
    response = upload(client, base, brand) if action == "create" else client.delete(base + f"/media/{media['id']}")
    error(response, 503, "database_unavailable")
    stored = list((tmp_path / "private-images").glob("*"))
    listed = ok(client.get(base + "/media", params={"brand_id": brand["id"]}))["items"]
    assert len(stored) == len(listed) == (0 if action == "create" else 1)
    if media:
        assert client.get(media["content_url"]).status_code == 200
        assert stored[0].suffix == ".png"


def test_media_duplicate_fields_are_rejected(client, catalog):
    base, brand, *_ = catalog
    files = [("brand_id", (None, brand["id"])), ("brand_id", (None, brand["id"])), ("file", ("a.png", image_bytes(), "image/png"))]
    error(client.post(base + "/media", files=files), 422, "invalid_input")


def test_animated_image_is_flattened_and_metadata_removed(client, catalog):
    output = BytesIO()
    first = Image.new("RGB", (16, 12), (255, 0, 0))
    second = Image.new("RGB", (16, 12), (0, 255, 0))
    first.save(output, format="PNG", save_all=True, append_images=[second], duration=50, loop=0)
    base, brand, *_ = catalog
    media = ok(upload(client, base, brand, content=output.getvalue()), 201)
    image = Image.open(BytesIO(client.get(media["content_url"]).content))
    assert image.n_frames == 1
    assert image.getpixel((0, 0)) == (255, 0, 0)


@pytest.mark.parametrize("role", ["admin", "member", "viewer"])
def test_brand_only_upload_requires_manager(client, catalog, register, role):
    base, brand, _, _, _, _, owner_token = catalog
    join(client, register, base, owner_token, role)
    response = upload(client, base, brand)
    if role == "admin":
        media = ok(response, 201)
        ok(client.delete(base + f"/media/{media['id']}"))
    else:
        error(response, 403, "forbidden")


def test_brand_only_original_uploader_loses_delete_right_on_demotion(client, catalog, register):
    base, brand, _, _, _, _, owner_token = catalog
    _, token, member = join(client, register, base, owner_token, "admin")
    media = ok(upload(client, base, brand), 201)
    auth(client, owner_token)
    ok(client.patch(f"/api/v1/workspaces/{base.split('/')[4]}/members/{member['id']}", json={"role": "member"}))
    auth(client, token)
    error(client.delete(base + f"/media/{media['id']}"), 403, "forbidden")
    assert client.get(media["content_url"]).status_code == 200


@pytest.mark.parametrize('payload', [
    {'version': 1, 'keys': ['../outside.png']},
    {'version': 1, 'keys': ['a' * 32 + '.png'], 'secret': 'must-not-be-logged'},
    {'version': True, 'keys': ['a' * 32 + '.png']},
    {'version': 1, 'keys': 'a' * 32 + '.png'},
    {'version': 1, 'keys': ['a' * 32 + '.png'] * 1001},
    b'x' * 65537,
    b'{must-not-be-logged',
], ids=['traversal', 'extra-field', 'version-type', 'keys-type', 'key-limit', 'byte-limit', 'malformed'])
def test_cleanup_journal_rejects_unsafe_or_unbounded_payload(database, tmp_path, caplog, payload):
    from sqlalchemy import func, select
    from app.models import MediaCleanup
    from app.services.catalog_media import retry_cleanup_best_effort

    root = tmp_path / 'journal-images'
    root.mkdir()
    original = root / ('a' * 32 + '.png')
    original.write_bytes(b'preserved')
    outside = tmp_path / 'outside.png'
    outside.write_bytes(b'outside preserved')
    raw = payload if isinstance(payload, bytes) else json.dumps(payload).encode()
    journal = root / '.cleanup-journal.json'
    journal.write_bytes(raw)
    with database.sessions() as db:
        assert retry_cleanup_best_effort(db, root) is None
        assert db.scalar(select(func.count()).select_from(MediaCleanup)) == 0
    assert journal.read_bytes() == raw
    assert original.read_bytes() == b'preserved' and outside.read_bytes() == b'outside preserved'
    assert 'must-not-be-logged' not in caplog.text and str(root) not in caplog.text


@pytest.mark.parametrize('target', ['root', 'journal', 'lock'])
@pytest.mark.parametrize('link_type', ['is_symlink', 'is_junction'])
def test_cleanup_journal_rejects_reported_symlink(database, tmp_path, monkeypatch, target, link_type):
    from app.errors import ApiError
    from app.services import catalog_cleanup_journal as journal
    from app.services.catalog_media import retry_cleanup_best_effort

    root = tmp_path / 'journal-images'
    root.mkdir()
    document = root / journal.JOURNAL_NAME
    raw = json.dumps({'version': 1, 'keys': ['a' * 32 + '.png']}).encode()
    document.write_bytes(raw)
    blocked = {'root': root, 'journal': document, 'lock': root / journal.LOCK_NAME}[target]
    original = getattr(Path, link_type)
    monkeypatch.setattr(Path, link_type, lambda path: path == blocked or original(path))
    with database.sessions() as db:
        assert retry_cleanup_best_effort(db, root) is None
    with pytest.raises(ApiError):
        journal.record(root, {'b' * 32 + '.png'})
    assert document.read_bytes() == raw


def test_cleanup_journal_ignores_other_files_and_merges_concurrent_records(database, tmp_path):
    from app.services import catalog_cleanup_journal as journal
    from app.services.catalog_media import retry_cleanup_best_effort

    root = tmp_path / 'journal-images'
    root.mkdir()
    ignored = root / '.cleanup-journal-other.json'
    ignored.write_bytes(b'must not be scanned')
    keys = [uuid4().hex + '.png' for _ in range(8)]
    for key in keys:
        (root / key).write_bytes(b'pending cleanup')
    with database.sessions() as db:
        assert retry_cleanup_best_effort(db, root) == {'processed': 0, 'completed': 0, 'pending': 0}
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(lambda key: journal.record(root, {key}), keys))
    assert set(json.loads((root / journal.JOURNAL_NAME).read_bytes())['keys']) == set(keys)
    with database.sessions() as db:
        assert retry_cleanup_best_effort(db, root) == {'processed': 8, 'completed': 8, 'pending': 0}
    assert all(not (root / key).exists() for key in keys)
    assert ignored.read_bytes() == b'must not be scanned'


def test_cleanup_journal_atomic_replace_failure_preserves_previous_record(database, tmp_path, monkeypatch):
    from app.errors import ApiError
    from app.services import catalog_cleanup_journal as journal
    from app.services.catalog_media import retry_cleanup_best_effort

    root = tmp_path / 'journal-images'
    root.mkdir()
    first, second = [uuid4().hex + '.png' for _ in range(2)]
    journal.record(root, {first})
    previous = (root / journal.JOURNAL_NAME).read_bytes()

    def unavailable(*args):
        raise OSError('Private journal replacement unavailable')

    with monkeypatch.context() as failure:
        failure.setattr(journal.os, 'replace', unavailable)
        with pytest.raises(ApiError):
            journal.record(root, {second})
    assert (root / journal.JOURNAL_NAME).read_bytes() == previous
    assert not list(root.glob('*.tmp'))
    with database.sessions() as db:
        assert retry_cleanup_best_effort(db, root) == {'processed': 1, 'completed': 1, 'pending': 0}
