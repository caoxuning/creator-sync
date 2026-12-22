import os
import uuid
from pathlib import Path

import pytest


def pytest_configure(config):
    if config.option.basetemp is None:
        basetemp = Path(__file__).parents[1] / ".pytest_cache" / ("tmp_" + uuid.uuid4().hex)
        basetemp.mkdir(parents=True, exist_ok=True)
        config.option.basetemp = str(basetemp)


@pytest.fixture(autouse=True)
def isolated_app_settings(monkeypatch, tmp_path):
    monkeypatch.setenv("APP_ORIGINS", "http://127.0.0.1:3000")
    monkeypatch.setenv("COOKIE_SECURE", "false")
    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setenv("CATALOG_STORAGE_DIR", str(tmp_path / "private-images"))


@pytest.fixture
def database():
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        pytest.skip("TEST_DATABASE_URL not configured; real PostgreSQL integration not run")
    from sqlalchemy import create_engine, text
    from sqlalchemy.engine import make_url
    from alembic import command
    from alembic.config import Config
    from app.db import Database
    parsed = make_url(url)
    if parsed.get_backend_name() != "postgresql":
        pytest.fail("TEST_DATABASE_URL must be real PostgreSQL")
    schema = "test_" + uuid.uuid4().hex
    admin = create_engine(parsed.set(drivername="postgresql+psycopg"), hide_parameters=True, connect_args={"connect_timeout": 3})
    try:
        with admin.begin() as conn:
            conn.execute(text(f'CREATE SCHEMA "{schema}"'))
        db = Database(url, schema=schema)
        config = Config(str(Path(__file__).parents[1] / "alembic.ini"))
        config.set_main_option("script_location", str(Path(__file__).parents[1] / "migrations"))
        with db.engine.begin() as conn:
            config.attributes["connection"] = conn
            command.upgrade(config, "head")
        yield db
        db.engine.dispose()
    finally:
        with admin.begin() as conn:
            conn.execute(text(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE'))
        admin.dispose()


@pytest.fixture
def client(database):
    from fastapi.testclient import TestClient
    from app.main import create_app
    with TestClient(create_app(database=database), base_url="http://testserver", headers={"Origin": "http://127.0.0.1:3000"}) as client:
        yield client


@pytest.fixture
def register(client):
    def make(email="owner@example.com", name="Owner"):
        response = client.post("/api/v1/auth/register", json={"email": email, "name": name, "password": "Private-password-234"})
        assert response.status_code == 200, response.text
        return response.json(), client.cookies.get("bcp_session")
    return make


@pytest.fixture
def workspace(client, register):
    user, token = register()
    response = client.post("/api/v1/workspaces", json={"name": "Brand", "kind": "client"})
    assert response.status_code == 200, response.text
    return response.json(), user, token
