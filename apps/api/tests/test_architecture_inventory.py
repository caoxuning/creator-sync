"""Offline inventory contract: never request the database/client fixtures."""
import hashlib
import importlib.util
import json
from pathlib import Path

import pytest
from sqlalchemy.engine import Engine

ROOT = Path(__file__).resolve().parents[3]


def test_offline_generator_exists():
    assert (ROOT / "scripts/export_architecture.py").is_file(), "Offline architecture generator has not been implemented"


@pytest.fixture
def exporter(monkeypatch):
    def forbidden(*args, **kwargs):
        pytest.fail("Inventory must not connect to a database")
    monkeypatch.setattr(Engine, "connect", forbidden)
    path = ROOT / "scripts/export_architecture.py"
    assert path.is_file(), "Offline architecture generator has not been implemented"
    spec = importlib.util.spec_from_file_location("architecture_export", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_exact_runtime_coverage(exporter):
    from app.main import app
    from app.models import Base
    from app import resource_models  # noqa: F401
    from alembic.script import ScriptDirectory
    inventory = exporter.collect_inventory()
    expected = {(method.upper(), path) for path, item in app.openapi()["paths"].items()
                for method in item if method in exporter.HTTP_METHODS}
    assert {(op["method"], op["path"]) for op in inventory["apis"]} == expected
    assert len(inventory["apis"]) == len(expected)
    assert {t["name"] for t in inventory["tables"]} == set(Base.metadata.tables)
    assert "team_resources" in {t["name"] for t in inventory["tables"]}
    pages = list((ROOT / "apps/web/src/app").rglob("page.tsx"))
    assert {p["source_file"] for p in inventory["pages"]} == {p.relative_to(ROOT).as_posix() for p in pages}
    expected_paths = {p.relative_to(ROOT).as_posix(): "/" + "/".join(
        part for part in p.relative_to(ROOT / "apps/web/src/app").parts[:-1]
        if not (part.startswith("(") and part.endswith(")"))) for p in pages}
    assert {p["source_file"]: p["path"] for p in inventory["pages"]} == expected_paths
    assert len(pages) == 50
    for table in inventory["tables"]:
        metadata = Base.metadata.tables[table["name"]]
        assert {f["name"] for f in table["fields"]} == set(metadata.columns.keys())
        assert len(table["constraints"]) == len(metadata.constraints)
        assert len(table["indexes"]) == len(metadata.indexes)
        from sqlalchemy import CheckConstraint, ForeignKeyConstraint
        for constraint in metadata.constraints:
            row = next(c for c in table["constraints"] if c["kind"] == type(constraint).__name__
                       and c["name"] == constraint.name and c["columns"] == list(constraint.columns.keys()))
            if isinstance(constraint, CheckConstraint):
                assert row["expression"] == str(constraint.sqltext)
            if isinstance(constraint, ForeignKeyConstraint):
                assert row["targets"] == [fk.target_fullname for fk in constraint.elements]
                assert row["ondelete"] == constraint.ondelete
                assert row["onupdate"] == constraint.onupdate
        for field in table["fields"]:
            column = metadata.c[field["name"]]
            assert field["nullable"] == column.nullable
            assert field["primary_key"] == column.primary_key
            assert len(field["foreign_keys"]) == len(column.foreign_keys)
            assert field["type"]
            assert (field["default"] is None) == (column.default is None)
            assert (field["server_default"] is None) == (column.server_default is None)
            for key in ("default", "server_default"):
                default = getattr(column, key)
                if default is not None and not field["sensitive_design"]:
                    if callable(default.arg):
                        assert field[key] == {"kind": "callable", "value": f"{default.arg.__module__}.{default.arg.__qualname__}"}
                    elif isinstance(default.arg, (str, int, bool, float, dict, list)):
                        assert field[key]["value"] == default.arg
                    else:
                        assert field[key]["value"] == exporter.sql(default.arg)
    assert inventory["revision"]["migration_heads"] == sorted(ScriptDirectory(str(ROOT / "apps/api/migrations")).get_heads())
    for operation in inventory["apis"]:
        assert operation["id"] == "api-" + hashlib.sha256(f'{operation["method"]} {operation["path"]}'.encode()).hexdigest()[:16]
        assert (ROOT / operation["source_file"]).is_file()
        assert operation["source_callable"]
        assert operation["tags"] == sorted(app.openapi()["paths"][operation["path"]][operation["method"].lower()].get("tags", []))
        assert operation["response_codes"] == sorted(app.openapi()["paths"][operation["path"]][operation["method"].lower()]["responses"])


def test_deterministic_artifacts_and_check_detects_drift(exporter, tmp_path):
    first = exporter.collect_inventory()
    assert first == exporter.collect_inventory()
    assert exporter.content_hash(first) == first["revision"]["content_hash"]
    rendered = exporter.render_outputs(first)
    assert set(rendered) >= {"inventory.json", "02-page-map.md", "03-api-map.md", "04-data-dictionary.md"}
    output = exporter.output_directory("docs/architecture/generated/test", project_root=tmp_path)
    assert exporter.write_outputs(rendered, output, check=False) == 0
    assert exporter.write_outputs(rendered, output, check=True) == 0
    path = output / "inventory.json"
    path.write_text(path.read_text(encoding="utf-8") + " ", encoding="utf-8")
    assert exporter.write_outputs(rendered, output, check=True) == 1
    assert path.read_text(encoding="utf-8").endswith(" ")
    assert "generated_at" not in first
    assert "generated_at" not in first["revision"]


@pytest.mark.parametrize("path", ["../outside", "/outside", "C:/outside", "docs/../../outside", "apps/api", "docs/architecture/generated/../../elsewhere"])
def test_output_cannot_escape_owned_docs(exporter, tmp_path, path):
    with pytest.raises(ValueError):
        exporter.output_directory(path, project_root=tmp_path)


def test_routes_auth_defaults_and_markdown(exporter):
    inventory = exporter.collect_inventory()
    pages = {p["path"]: p for p in inventory["pages"]}
    assert pages["/app/[workspaceId]"]["classification"] == "protected"
    assert pages["/login"]["classification"] == "public"
    assert pages["/dev/project"]["classification"] == "dev"
    assert "not an auth gate" in pages["/design-lab"]["auth_boundary"]
    assert "layout.tsx" in pages["/app/[workspaceId]"]["auth_boundary"]
    assert sum(op["classification"] == "health" for op in inventory["apis"]) == 2
    tables = {t["name"]: t for t in inventory["tables"]}
    assert any(c["kind"] == "CheckConstraint" and c["expression"] for c in tables["users"]["constraints"])
    assert any(i["unique"] and i["dialect_options"].get("postgresql_where") for i in tables["memberships"]["indexes"])
    assert next(f for f in tables["users"]["fields"] if f["name"] == "password_hash")["sensitive_design"]
    rendered = exporter.render_outputs(inventory)
    assert "Backend authorization is authoritative" in rendered["02-page-map.md"]
    for page in inventory["pages"]:
        assert page["source_file"] in rendered["02-page-map.md"]
    for op in inventory["apis"]:
        assert op["id"] in rendered["03-api-map.md"]
    for table in inventory["tables"]:
        assert f'## {table["name"]}' in rendered["04-data-dictionary.md"]
    from sqlalchemy import Column, String
    secret = Column("secret_token", String, default="SENTINEL_CREDENTIAL_VALUE", server_default="SENTINEL_CREDENTIAL_VALUE")
    assert "SENTINEL_CREDENTIAL_VALUE" not in json.dumps(exporter.column_record(secret))


def test_postgres_types_preserve_timezone_and_constraint_options(exporter):
    from sqlalchemy import Column, DateTime, Integer, MetaData, Table, UniqueConstraint
    column = Column("created_at", DateTime(timezone=True))
    assert exporter.column_record(column)["type"] == "TIMESTAMP WITH TIME ZONE"
    table = Table("example", MetaData(), Column("value", Integer),
                  UniqueConstraint("value", postgresql_nulls_not_distinct=True))
    constraint = next(c for c in exporter.table_record(table)["constraints"] if c["kind"] == "UniqueConstraint")
    assert constraint["dialect_options"] == {"postgresql_nulls_not_distinct": True}


@pytest.mark.parametrize("path", [
    "/api/v1/auth/login",
    "/api/v1/workspaces/{workspace_id}/cooperations",
    "/api/v1/workspaces/{workspace_id}/production/projects/{project_id}/uploads",
])
def test_request_response_schemas_match_runtime_openapi(exporter, path):
    from app.main import app
    schema = app.openapi()
    actual = schema["paths"][path]["post"]
    inventory = exporter.collect_inventory()
    operation = next(o for o in inventory["apis"] if o["path"] == path and o["method"] == "POST")
    assert operation["parameters"] == sorted([
        {"name": p["name"], "location": p["in"], "required": p.get("required", False), "schema": p.get("schema")}
        for p in actual.get("parameters", [])], key=lambda p: (p["location"], p["name"]))
    assert operation["request_body"] == {
        "required": actual["requestBody"].get("required", False),
        "content": {mime: media.get("schema") for mime, media in actual["requestBody"]["content"].items()},
    }
    assert operation["response_schemas"] == {
        status: {mime: media.get("schema") for mime, media in response.get("content", {}).items()}
        for status, response in actual["responses"].items()
    }
    def verify_refs(node):
        if isinstance(node, dict):
            if "$ref" in node:
                name = node["$ref"].removeprefix("#/components/schemas/")
                assert inventory["components"]["schemas"][name] == schema["components"]["schemas"][name]
            for value in node.values():
                verify_refs(value)
        elif isinstance(node, list):
            for value in node:
                verify_refs(value)
    verify_refs(operation)
    markdown = exporter.render_outputs(inventory)["03-api-map.md"]
    assert "Request Input" in markdown and "Response Output" in markdown
    for mime in operation["request_body"]["content"]:
        assert mime in markdown


def test_schema_examples_and_sensitive_defaults_are_not_exported(exporter):
    schema = {"type": "object", "examples": [{"password": "SENTINEL_EXAMPLE"}], "properties": {
        "password": {"type": "string", "format": "password", "default": "SENTINEL_DEFAULT"},
        "examples": {"type": "string", "example": "SENTINEL_EXAMPLE"},
    }}
    exported = exporter.schema_record(schema)
    assert "SENTINEL" not in json.dumps(exported)
    assert exported["properties"]["password"]["type"] == "string"
    assert exported["properties"]["examples"]["type"] == "string"
