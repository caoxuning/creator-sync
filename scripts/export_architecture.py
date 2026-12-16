"""Reproducible source inventory. No requests, lifespan, sessions or DB introspection."""
from __future__ import annotations

import argparse
import hashlib
import importlib
import inspect
import json
from pathlib import Path, PureWindowsPath
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "apps/api"))
HTTP_METHODS = frozenset({"get", "put", "post", "delete", "options", "head", "patch", "trace"})
NOTICE = ("Generated from current source, not business acceptance. No database was connected; "
          "metadata is model design, not verified deployed DDL. Migration heads are read from files, "
          "not alembic_version. No credential values or business rows are read.")


def canonical(value):
    return json.dumps(value, ensure_ascii=True, sort_keys=True, separators=(",", ":"))


def digest(value):
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def relative(path):
    return Path(path).resolve().relative_to(ROOT).as_posix()


def sql(value):
    from sqlalchemy.dialects.postgresql import dialect
    if hasattr(value, "compile"):
        return str(value.compile(dialect=dialect()))
    if isinstance(value, (list, tuple)):
        return [sql(item) for item in value]
    if isinstance(value, dict):
        return {str(key): sql(item) for key, item in sorted(value.items())}
    if value is None or isinstance(value, (str, int, bool, float)):
        return value
    raise TypeError(f"Unsupported metadata value type: {type(value).__name__}")


def callable_name(value):
    return f"{value.__module__}.{value.__qualname__}"


def default_record(default, sensitive=False):
    if default is None:
        return None
    if sensitive:
        return {"kind": "redacted-design-default"}
    arg = default.arg
    if callable(arg):
        return {"kind": "callable", "value": callable_name(arg)}
    return {"kind": "sql" if hasattr(arg, "compile") else "scalar", "value": sql(arg)}


def column_record(column):
    from sqlalchemy.dialects.postgresql import dialect
    sensitive = any(word in column.name.lower() for word in ("password", "token", "secret", "credential"))
    return {"name": column.name, "type": str(column.type.compile(dialect=dialect())), "nullable": column.nullable,
            "primary_key": column.primary_key, "unique": bool(column.unique), "index": bool(column.index),
            "default": default_record(column.default, sensitive),
            "server_default": default_record(column.server_default, sensitive),
            "sensitive_design": sensitive,
            "foreign_keys": sorted(({"target": fk.target_fullname, "ondelete": fk.ondelete,
                                     "onupdate": fk.onupdate} for fk in column.foreign_keys), key=canonical)}


def table_record(table):
    from sqlalchemy import CheckConstraint, ForeignKeyConstraint
    constraints = []
    for constraint in table.constraints:
        row = {"kind": type(constraint).__name__, "name": constraint.name,
               "columns": [c.name for c in constraint.columns],
               "deferrable": constraint.deferrable, "initially": constraint.initially,
               "dialect_options": {key: sql(value) for key, value in sorted(constraint.dialect_kwargs.items())}}
        if isinstance(constraint, CheckConstraint):
            row["expression"] = sql(constraint.sqltext)
        if isinstance(constraint, ForeignKeyConstraint):
            row.update(targets=[fk.target_fullname for fk in constraint.elements],
                       ondelete=constraint.ondelete, onupdate=constraint.onupdate, match=constraint.match)
        constraints.append(row)
    indexes = [{"name": i.name, "unique": i.unique, "expressions": [sql(e) for e in i.expressions],
                "columns": [c.name for c in i.columns],
                "dialect_options": {key: sql(value) for key, value in sorted(i.dialect_kwargs.items())}}
               for i in table.indexes]
    return {"name": table.fullname, "fields": [column_record(c) for c in table.columns],
            "constraints": sorted(constraints, key=canonical), "indexes": sorted(indexes, key=canonical)}


def api_routes(app):
    from fastapi.routing import APIRoute
    for route in app.routes:
        if isinstance(route, APIRoute):
            yield route.path_format, route
        elif hasattr(route, "effective_route_contexts"):
            # FastAPI 0.162 keeps included routers lazy; retain effective prefixes.
            for context in route.effective_route_contexts():
                if isinstance(context.original_route, APIRoute):
                    yield context.path_format, context.original_route


def collect_pages():
    base = ROOT / "apps/web/src/app"
    result = []
    for file in sorted(base.rglob("page.tsx")):
        segments = file.relative_to(base).parts[:-1]
        path = "/" + "/".join(part for part in segments if not (part.startswith("(") and part.endswith(")")))
        classification = "public"
        boundary = "No protected route-group layout; endpoint authorization still applies"
        if "(protected)" in segments:
            classification = "protected"
            boundary = "apps/web/src/app/(protected)/layout.tsx -> components/session Protected; backend authorization is authoritative"
        elif path.startswith("/dev/"):
            classification = "dev"
            boundary = relative(file) + " -> server-only development/loopback allowlist gate; not a customer portal"
        elif path == "/design-lab":
            classification = "dev"
            boundary = "Design-only sample route; dev classification is purpose, not an auth gate; publicly routable"
        result.append({"path": path, "source_file": relative(file), "classification": classification,
                       "auth_boundary": boundary})
    return sorted(result, key=lambda p: (p["path"], p["source_file"]))


def content_hash(inventory):
    payload = {**inventory, "revision": {k: v for k, v in inventory["revision"].items() if k != "content_hash"}}
    return digest(canonical(payload))


def schema_record(value, sensitive=False):
    """Keep schema structure, not sample payloads or sensitive default values."""
    if isinstance(value, list):
        return [schema_record(item, sensitive) for item in value]
    if not isinstance(value, dict):
        return value
    sensitive = sensitive or value.get("format") == "password" or value.get("writeOnly", False)
    result = {}
    for key, item in sorted(value.items()):
        if key in {"example", "examples"} or (sensitive and key in {"default", "const", "enum"}):
            continue
        if key in {"properties", "$defs", "definitions", "patternProperties", "dependentSchemas"}:
            result[key] = {name: schema_record(definition, sensitive or any(
                word in name.lower() for word in ("password", "token", "secret", "credential")))
                for name, definition in sorted(item.items())}
        else:
            result[key] = schema_record(item, sensitive)
    return result


def openapi_object(value, document):
    while "$ref" in value:
        ref = value["$ref"]
        if not ref.startswith("#/"):
            raise ValueError("Only local OpenAPI references can be inventoried")
        value = document
        for part in ref[2:].split("/"):
            value = value[part.replace("~1", "/").replace("~0", "~")]
    return value


def operation_contract(operation, path_item, document):
    parameters = {}
    for parameter in [*path_item.get("parameters", []), *operation.get("parameters", [])]:
        parameter = openapi_object(parameter, document)
        name, location = parameter["name"], parameter["in"]
        parameters[location, name] = {"name": name, "location": location,
                                      "required": parameter.get("required", False),
                                      "schema": schema_record(parameter.get("schema"), any(
                                          word in name.lower() for word in ("password", "token", "secret", "credential")))}
    body = operation.get("requestBody")
    if body is not None:
        body = openapi_object(body, document)
        body = {"required": body.get("required", False), "content": {
            mime: schema_record(media.get("schema")) for mime, media in sorted(body.get("content", {}).items())}}
    responses = {}
    for status, response in sorted(operation["responses"].items()):
        response = openapi_object(response, document)
        responses[status] = {mime: schema_record(media.get("schema"))
                             for mime, media in sorted(response.get("content", {}).items())}
    return {"parameters": [parameters[key] for key in sorted(parameters)],
            "request_body": body, "response_schemas": responses}


def collect_inventory():
    from alembic.script import ScriptDirectory
    from app.main import app
    from app.models import Base
    # Register every model module, including resource_models (not re-exported by models).
    model_files = sorted((ROOT / "apps/api/app").glob("*models.py"))
    for file in model_files:
        importlib.import_module(f"app.{file.stem}")
    schema = app.openapi()
    endpoints = {(method.lower(), path): route.endpoint for path, route in api_routes(app)
                 for method in route.methods}
    operations = []
    for path, item in sorted(schema["paths"].items()):
        for method, operation in sorted(item.items()):
            if method not in HTTP_METHODS:
                continue
            endpoint = inspect.unwrap(endpoints[method, path])
            operations.append({"id": "api-" + digest(f"{method.upper()} {path}")[:16],
                               "method": method.upper(), "path": path,
                               "tags": sorted(operation.get("tags", [])),
                               "response_codes": sorted(operation["responses"]),
                               "summary": operation.get("summary", ""),
                               "operation_id": operation.get("operationId"),
                               "classification": "health" if path.startswith("/health/") else "business",
                               "source_file": relative(inspect.getsourcefile(endpoint)),
                               "source_callable": callable_name(endpoint),
                               **operation_contract(operation, item, schema)})
    tables = [table_record(t) for t in sorted(Base.metadata.tables.values(), key=lambda t: t.fullname)]
    pages = collect_pages()
    source_files = set((ROOT / "apps/api/app").rglob("*.py"))
    source_files.update((ROOT / "apps/api/migrations").rglob("*.py"))
    source_files.update((ROOT / "apps/web/src/app").rglob("*.tsx"))
    source_files.update((ROOT / "apps/web/src/app").rglob("*.ts"))
    source_files.add(Path(__file__).resolve())
    sources = {relative(file): hashlib.sha256(file.read_bytes()).hexdigest() for file in sorted(source_files)}
    inventory = {"schema_version": 1, "notice": NOTICE, "apis": operations, "pages": pages, "tables": tables,
                 "components": {"schemas": {name: schema_record(definition) for name, definition in
                                             sorted(schema.get("components", {}).get("schemas", {}).items())}},
                 "counts": {"api_operations": len(operations), "business_operations": sum(o["classification"] == "business" for o in operations),
                            "health_operations": sum(o["classification"] == "health" for o in operations),
                            "pages": len(pages), "tables": len(tables), "fields": sum(len(t["fields"]) for t in tables),
                            "foreign_key_constraints": sum(c["kind"] == "ForeignKeyConstraint" for t in tables for c in t["constraints"])},
                 "revision": {"migration_heads": sorted(ScriptDirectory(str(ROOT / "apps/api/migrations")).get_heads()),
                              "source_hash": digest(canonical(sources))}}
    inventory["revision"]["content_hash"] = content_hash(inventory)
    return inventory


def cell(value):
    if not isinstance(value, str):
        value = canonical(value)
    return value.replace("|", "&#124;").replace("\n", "<br>").replace("\r", "")


def md_table(headers, rows):
    return ["| " + " | ".join(headers) + " |", "| " + " | ".join("---" for _ in headers) + " |"] + [
        "| " + " | ".join(cell(v) for v in row) + " |" for row in rows]


def schema_brief(schema):
    if schema is None:
        return "unspecified"
    if not isinstance(schema, dict):
        return canonical(schema)
    if "$ref" in schema:
        return schema["$ref"].rsplit("/", 1)[-1]
    for keyword in ("anyOf", "oneOf", "allOf"):
        if keyword in schema:
            return (" & " if keyword == "allOf" else " or ").join(schema_brief(s) for s in schema[keyword])
    if schema.get("type") == "array":
        return "array<" + schema_brief(schema.get("items")) + ">"
    kind = schema.get("type", "object" if "properties" in schema else "any")
    return str(kind) + ("/" + schema["format"] if "format" in schema else "")


def input_brief(operation):
    parts = [f'{p["name"]} ({p["location"]}, {"required" if p["required"] else "optional"}): {schema_brief(p["schema"])}'
             for p in operation["parameters"]]
    body = operation["request_body"]
    if body is not None:
        parts += [f'body ({"required" if body["required"] else "optional"}) {mime}: {schema_brief(schema)}'
                  for mime, schema in body["content"].items()]
    return "; ".join(parts) or "No declared parameters or body"


def output_brief(operation):
    groups = {}
    for status, content in operation["response_schemas"].items():
        for mime, schema in content.items():
            groups.setdefault((mime, schema_brief(schema)), []).append(status)
        if not content:
            groups.setdefault(("no declared content", ""), []).append(status)
    return "; ".join(",".join(statuses) + " " + mime + (": " + schema if schema else "")
                     for (mime, schema), statuses in groups.items())


def render_outputs(inventory):
    header = [NOTICE, "", "Content SHA256: `" + inventory["revision"]["content_hash"] + "`", ""]
    pages = ["# Current Page Map", "", *header,
             "Backend authorization is authoritative. Classification is routing/purpose evidence, not role acceptance. "
             "Protected pages inherit the session layout; dev gates are source-specific. /design-lab is a public sample, not a security boundary.", "",
             f'Total page.tsx files: {inventory["counts"]["pages"]}. Route groups are excluded; dynamic segments stay literal.', ""]
    pages += md_table(["Path Template", "Class", "Auth Boundary", "Source"],
                      [[p["path"], p["classification"], p["auth_boundary"], p["source_file"]] for p in inventory["pages"]])
    apis = ["# Current API Operation Map", "", *header,
            "All current OpenAPI HTTP operations, including runtime health. Swagger/OpenAPI documentation handlers are not business operations. "
            "Response codes are declared contract codes, not proof every runtime error is enumerated. "
            "Stable ID = api- + first 16 hex characters of SHA256(UPPER_METHOD + space + path).", "",
            "Request Input lists parameter name/location/required/type and body content types with schema reference names. "
            "Response Output groups statuses sharing content type and schema. Full parameter/body/response schemas and "
            "components.schemas definitions are in inventory.json; examples and sensitive defaults are excluded. "
            "Schema names describe contracts, not actual credentials or configured values.", "",
            f'Counts: {canonical(inventory["counts"])}', ""]
    apis += md_table(["ID", "Method", "Path", "Class", "Tags", "Responses", "Request Input", "Response Output", "Summary", "Endpoint Source"],
                     [[o["id"], o["method"], o["path"], o["classification"], o["tags"], o["response_codes"],
                       input_brief(o), output_brief(o), o["summary"], o["source_file"] + ":" + o["source_callable"]] for o in inventory["apis"]])
    data = ["# Current Model Data Dictionary", "", *header,
            "Migration script heads: " + canonical(inventory["revision"]["migration_heads"]), "",
            "Defaults describe definitions only; callables are named, never executed. Sensitive fields describe storage design, "
            "not credential values. Composite constraints retain ordered column/target pairs; partial indexes retain PostgreSQL predicates.", ""]
    for table in inventory["tables"]:
        data += ["## " + table["name"], ""]
        data += md_table(["Field", "Type", "Nullable", "PK", "Default", "Server Default", "FK", "Unique", "Index", "Sensitive Design"],
                         [[f["name"], f["type"], f["nullable"], f["primary_key"], f["default"], f["server_default"],
                           f["foreign_keys"], f["unique"], f["index"], f["sensitive_design"]] for f in table["fields"]])
        data += ["", "### Constraints", "", *["- `" + canonical(c) + "`" for c in table["constraints"]],
                 "", "### Indexes", "", *(["- `" + canonical(i) + "`" for i in table["indexes"]] or ["None."]), ""]
    er = ["# Domain Foreign-Key Relations", "", *header,
          "Literal table/column names; edges are actual model FK constraints only. Domains organize reading, not ownership enforcement. "
          "No cardinality/business acceptance is inferred. Full constraints and fields are authoritative in the dictionary.", ""]
    groups = {}
    for table in inventory["tables"]:
        name = table["name"]
        domain = ("identity" if name in {"users", "sessions", "workspaces", "memberships", "invitations", "audit_events"} or name.startswith("platform_")
                  else "delivery-assets-finance" if name.startswith(("finance_", "library_", "creator_production_", "detail_page_", "resource_", "team_resource", "submission_"))
                  else "demand-cooperation-and-support")
        groups.setdefault(domain, []).append(table)
    for domain, tables in sorted(groups.items()):
        er += ["## " + domain, "", "```mermaid", "flowchart LR"]
        for table in tables:
            for constraint in table["constraints"]:
                if constraint["kind"] == "ForeignKeyConstraint":
                    for column, target in zip(constraint["columns"], constraint["targets"]):
                        target_table, target_column = target.rsplit(".", 1)
                        er.append(f'  {table["name"]} -->|"{column} to {target_column}"| {target_table}')
        er += ["```", ""]
    return {"inventory.json": json.dumps(inventory, indent=2, ensure_ascii=True, sort_keys=True) + "\n",
            "02-page-map.md": "\n".join(pages) + "\n", "03-api-map.md": "\n".join(apis) + "\n",
            "04-data-dictionary.md": "\n".join(data) + "\n", "05-domain-er.md": "\n".join(er) + "\n"}


def output_directory(value, project_root=ROOT):
    path = Path(value)
    if path.is_absolute() or PureWindowsPath(value).drive or ".." in path.parts:
        raise ValueError("Output must be project-relative inside docs/architecture/generated")
    allowed = (project_root / "docs/architecture/generated").absolute()
    target = project_root / path
    if not target.absolute().is_relative_to(allowed) or not target.resolve().is_relative_to(allowed):
        raise ValueError("Output must stay inside docs/architecture/generated, without escaping links")
    return target.resolve()


def write_outputs(outputs, directory, check=False):
    drift = []
    for name, value in sorted(outputs.items()):
        target = directory / name
        if target.is_symlink() or target.resolve().parent != directory.resolve():
            raise ValueError("Output file escapes target directory")
        expected = value.encode("utf-8")
        if check:
            if not target.is_file() or target.read_bytes() != expected:
                drift.append(name)
        else:
            directory.mkdir(parents=True, exist_ok=True)
            target.write_bytes(expected)
    if drift:
        print("Architecture inventory drift: " + ", ".join(drift))
    return int(bool(drift))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--output", default="docs/architecture/generated")
    args = parser.parse_args()
    try:
        directory = output_directory(args.output)
        inventory = collect_inventory()
        status = write_outputs(render_outputs(inventory), directory, check=args.check)
    except ValueError as exc:
        parser.error(str(exc))
    print(canonical(inventory["counts"]))
    return status


if __name__ == "__main__":
    raise SystemExit(main())
