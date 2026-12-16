from uuid import UUID

import pytest
from sqlalchemy import func, select

from app.models import Brand, Category, Media, Product, Sku


@pytest.fixture
def demo_workspace(client):
    response = client.post('/api/v1/auth/register', json={'email': 'seed@example.com', 'name': 'Seed test', 'password': 'Private-password-234'})
    assert response.status_code == 200
    space = client.post('/api/v1/workspaces', json={'name': 'Seed space', 'kind': 'client'}).json()
    return space, response.json()


def test_demo_catalog_is_repeatable_and_preserves_user_edits(database, demo_workspace):
    from app.catalog_demo import populate, DEMO_PRODUCTS

    space, actor = demo_workspace
    with database.sessions() as db:
        result = populate(db, UUID(space['id']), UUID(actor['id']))
        assert result == {'brands': 3, 'categories': 5, 'products': 10, 'skus': 20}
        product = db.scalar(select(Product).where(Product.workspace_id == UUID(space['id'])))
        product.name = '作者自己修改后的名称'
        product.description = '保留手动编辑'
        product.version += 1
        db.commit()
        again = populate(db, UUID(space['id']), UUID(actor['id']))
        assert again == dict.fromkeys(result, 0)
        db.refresh(product)
        assert product.name == '作者自己修改后的名称'
        assert product.description == '保留手动编辑'
        assert db.scalar(select(func.count()).select_from(Product)) == len(DEMO_PRODUCTS)
        assert db.scalar(select(func.count()).select_from(Sku)) == 20
        assert db.scalar(select(func.count()).select_from(Brand)) == 3
        assert db.scalar(select(func.count()).select_from(Category)) == 5


def test_demo_only_writes_the_requested_workspace(database, demo_workspace, client):
    from app.catalog_demo import populate

    space, actor = demo_workspace
    other = client.post('/api/v1/workspaces', json={'name': '不应填充的空间', 'kind': 'creator'}).json()
    with database.sessions() as db:
        populate(db, UUID(space['id']), UUID(actor['id']))
        assert db.scalar(select(func.count()).select_from(Product).where(Product.workspace_id == UUID(other['id']))) == 0
        assert db.scalar(select(func.count()).select_from(Brand).where(Brand.workspace_id == UUID(other['id']))) == 0


def test_demo_images_use_private_storage_without_duplicates(database, demo_workspace, tmp_path):
    from PIL import Image
    from app.catalog_demo import populate, add_images, DEMO_PRODUCTS
    from app.config import Settings
    from app.services.catalog_media import read

    space, actor = demo_workspace
    assets = tmp_path / 'sources'
    assets.mkdir()
    for name in {p['image'] for p in DEMO_PRODUCTS}:
        Image.new('RGB', (40, 30), 'white').save(assets / name, format='JPEG')
    settings = Settings(catalog_storage_dir=tmp_path / 'private-images')
    with database.sessions() as db:
        wid, uid = UUID(space['id']), UUID(actor['id'])
        populate(db, wid, uid)
        assert add_images(db, settings, wid, uid, assets) == {'images': 9}
        assert add_images(db, settings, wid, uid, assets) == {'images': 0}
        rows = db.scalars(select(Media)).all()
        assert len(rows) == 9
        assert all(len(read(row, settings.catalog_storage_dir)) == row.size for row in rows)


def test_demo_command_rejects_non_development(monkeypatch):
    from app.catalog_demo import main

    monkeypatch.setattr('sys.argv', ['catalog-demo', '--workspace', '00000000-0000-4000-8000-000000000000', '--confirm-development'])
    with pytest.raises(SystemExit) as result:
        main()
    assert result.value.code == 2
