"""Pure offline helpers for the Q2 embedding pilot.

This module deliberately has no third-party dependencies so the script-level
regressions can run with the system Python before the dedicated model venv or
weights exist.
"""
from __future__ import annotations

import hashlib
import json
import math
import re
import struct
from pathlib import Path
from typing import Any

SCHEMA_VERSION = "q2-embedding-pilot-v1"
HEX40_RE = re.compile(r"[0-9a-f]{40}")
HEX64_RE = re.compile(r"[0-9a-f]{64}")
FAILURE_KINDS = {"oom", "error", "timeout"}
# Reduced-precision F.normalize in bf16/fp16 rounds each component, so the
# norm of the returned vector legitimately deviates slightly from 1.0.
NORM_TOLERANCES = {"bfloat16": 1e-2, "float16": 5e-3, "float32": 1e-4}
VECTOR_STAGES = {
    "single_image",
    "single_image_warm",
    "short_text",
    "short_text_warm",
    "small_batch",
    "batch_index",
    "query_batch",
    "renamed_image",
}
PREPROCESSING_FIELDS = (
    "model_repo",
    "model_revision",
    "official_script_sha256",
    "model_weight_sha256",
    "snapshot_manifest_sha256",
    "instruction",
    "max_length",
    "min_pixels",
    "max_pixels",
    "image_factor",
    "total_pixels",
    "fps",
    "num_frames",
    "max_frames",
    "pooling",
    "normalize",
    "dtype",
)
LEDGER_REQUIRED_KEYS = (
    "schema_version",
    "pilot_id",
    "generated_at",
    "host",
    "model",
    "preprocessing",
    "assets",
    "queries",
    "measurements",
    "retrieval",
    "rename_check",
    "limitations",
)
ASSET_REQUIRED_KEYS = ("name", "sha256", "content_key", "bytes")
QUERY_REQUIRED_KEYS = ("id", "text")
MEASUREMENT_REQUIRED_KEYS = (
    "stage",
    "status",
    "input_count",
    "elapsed_seconds",
    "device",
    "peak_memory",
)


class LedgerValidationError(ValueError):
    """Raised when a pilot measurement or ledger record is structurally invalid."""


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: str | Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def build_image_asset(
    path: str | Path,
    *,
    width: int | None = None,
    height: int | None = None,
    source: str | None = None,
    usage_limits: str | None = None,
) -> dict[str, Any]:
    """Build an asset record keyed by file content, never by filename."""
    file_path = Path(path)
    digest = sha256_file(file_path)
    record: dict[str, Any] = {
        "name": file_path.name,
        "sha256": digest,
        "content_key": f"sha256:{digest}",
        "bytes": file_path.stat().st_size,
    }
    if width is not None:
        record["width"] = int(width)
    if height is not None:
        record["height"] = int(height)
    if source is not None:
        record["source"] = source
    if usage_limits is not None:
        record["usage_limits"] = usage_limits
    return record


def canonical_json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=True, sort_keys=True, separators=(",", ":"))


def normalize(vector: list[float], *, expected_dimension: int | None = None) -> list[float]:
    if expected_dimension is not None and len(vector) != expected_dimension:
        raise ValueError(f"expected vector dimension {expected_dimension}, got {len(vector)}")
    if not vector:
        raise ValueError("cannot normalize an empty vector")
    values = [float(value) for value in vector]
    if any(not math.isfinite(value) for value in values):
        raise ValueError("cannot normalize a vector with NaN or infinity")
    norm = math.sqrt(sum(value * value for value in values))
    if not math.isfinite(norm) or norm <= 0:
        raise ValueError("cannot normalize a zero-norm vector")
    return [value / norm for value in values]


def vector_norm(vector: list[float]) -> float:
    return math.sqrt(sum(float(value) * float(value) for value in vector))


def norm_tolerance(dtype_name: str) -> float:
    return NORM_TOLERANCES.get(str(dtype_name).replace("torch.", ""), 1e-4)


def cosine_similarity(left: list[float], right: list[float]) -> float:
    if len(left) != len(right):
        raise ValueError(f"vector length mismatch: {len(left)} != {len(right)}")
    left_values = [float(value) for value in left]
    right_values = [float(value) for value in right]
    if any(not math.isfinite(value) for value in left_values + right_values):
        raise ValueError("cosine similarity requires finite vectors")
    left_norm = vector_norm(left_values)
    right_norm = vector_norm(right_values)
    if left_norm <= 0 or right_norm <= 0:
        raise ValueError("cosine similarity requires non-zero vectors")
    return sum(a * b for a, b in zip(left_values, right_values)) / (left_norm * right_norm)


def vector_summary(vector: list[float]) -> dict[str, Any]:
    values = [float(value) for value in vector]
    if any(not math.isfinite(value) for value in values):
        raise ValueError("vector_summary requires finite values")
    packed = b"".join(struct.pack("<f", value) for value in values)
    return {
        "dimension": len(values),
        "l2_norm": round(vector_norm(values), 9),
        "vector_sha256": hashlib.sha256(packed).hexdigest(),
    }


def _require_text(fields: dict[str, Any], key: str) -> str:
    value = fields.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"preprocessing field {key!r} must be a non-empty string")
    return value


def _require_positive_int(fields: dict[str, Any], key: str) -> int:
    value = fields.get(key)
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        raise ValueError(f"preprocessing field {key!r} must be a positive integer")
    return value


def preprocessing_record(**fields: Any) -> dict[str, Any]:
    missing = [key for key in PREPROCESSING_FIELDS if key not in fields]
    if missing:
        raise ValueError(f"missing preprocessing fields: {', '.join(missing)}")
    extra = [key for key in fields if key not in PREPROCESSING_FIELDS]
    if extra:
        raise ValueError(f"unknown preprocessing fields: {', '.join(sorted(extra))}")
    record: dict[str, Any] = {}
    for key in ("model_repo", "model_revision", "official_script_sha256", "model_weight_sha256",
                "snapshot_manifest_sha256", "instruction", "pooling", "dtype"):
        record[key] = _require_text(fields, key)
    if not HEX40_RE.fullmatch(record["model_revision"]):
        raise ValueError("model_revision must be a 40-character lowercase git revision")
    for key in ("official_script_sha256", "model_weight_sha256", "snapshot_manifest_sha256"):
        if not HEX64_RE.fullmatch(record[key]):
            raise ValueError(f"{key} must be a 64-character lowercase SHA-256")
    if not record["model_repo"].startswith("Qwen/"):
        raise ValueError("model_repo must name the frozen Qwen model repository")
    for key in ("max_length", "min_pixels", "max_pixels", "image_factor", "total_pixels", "num_frames", "max_frames"):
        record[key] = _require_positive_int(fields, key)
    if record["max_pixels"] < record["min_pixels"]:
        raise ValueError("max_pixels must be >= min_pixels")
    fps = fields.get("fps")
    if isinstance(fps, bool) or not isinstance(fps, (int, float)) or fps <= 0:
        raise ValueError("fps must be a positive number")
    record["fps"] = fps
    normalize_value = fields.get("normalize")
    if not isinstance(normalize_value, bool):
        raise ValueError("normalize must be a boolean")
    record["normalize"] = normalize_value
    return record


def config_fingerprint(record: dict[str, Any]) -> str:
    validated = preprocessing_record(**record)
    return hashlib.sha256(canonical_json(validated).encode("utf-8")).hexdigest()


def classify_failure(exc: BaseException) -> str:
    if isinstance(exc, TimeoutError):
        return "timeout"
    if isinstance(exc, MemoryError):
        return "oom"
    if any(cls.__name__.endswith("OutOfMemoryError") for cls in type(exc).__mro__):
        return "oom"
    message = str(exc).lower()
    if re.search(r"\boom\b|out of memory|outofmemory|mps allocated|not enough memory", message):
        return "oom"
    return "error"


def _is_number(value: Any) -> bool:
    return not isinstance(value, bool) and isinstance(value, (int, float)) and math.isfinite(float(value))


def validate_measurement(record: dict[str, Any]) -> None:
    if not isinstance(record, dict):
        raise LedgerValidationError("measurement must be an object")
    missing = [key for key in MEASUREMENT_REQUIRED_KEYS if key not in record]
    if missing:
        raise LedgerValidationError(f"measurement missing required fields: {', '.join(missing)}")
    stage = record["stage"]
    if not isinstance(stage, str) or not stage.strip():
        raise LedgerValidationError("measurement stage must be a non-empty string")
    status = record["status"]
    if status not in {"ok", "failed"}:
        raise LedgerValidationError(f"measurement status must be 'ok' or 'failed', got {status!r}")
    input_count = record["input_count"]
    if isinstance(input_count, bool) or not isinstance(input_count, int) or input_count < 0:
        raise LedgerValidationError("measurement input_count must be a non-negative integer")
    if not _is_number(record["elapsed_seconds"]) or float(record["elapsed_seconds"]) < 0:
        raise LedgerValidationError("measurement elapsed_seconds must be a non-negative number")
    if not isinstance(record["device"], str) or not record["device"].strip():
        raise LedgerValidationError("measurement device must be a non-empty string")
    if not isinstance(record["peak_memory"], dict):
        raise LedgerValidationError("measurement peak_memory must be an object")
    if status == "ok" and stage in VECTOR_STAGES:
        dimension = record.get("vector_dimension")
        if isinstance(dimension, bool) or not isinstance(dimension, int) or dimension <= 0:
            raise LedgerValidationError("ok vector measurement requires positive vector_dimension")
        norm = record.get("l2_norm")
        if not _is_number(norm) or float(norm) <= 0:
            raise LedgerValidationError("ok vector measurement requires positive l2_norm")
    if status == "failed":
        error = record.get("error")
        if not isinstance(error, str) or not error.strip():
            raise LedgerValidationError("failed measurement requires non-empty error")
        if record.get("failure_kind") not in FAILURE_KINDS:
            raise LedgerValidationError("failed measurement requires failure_kind in oom/error/timeout")


def validate_ledger(doc: dict[str, Any]) -> None:
    if not isinstance(doc, dict):
        raise LedgerValidationError("ledger must be an object")
    missing = [key for key in LEDGER_REQUIRED_KEYS if key not in doc]
    if missing:
        raise LedgerValidationError(f"ledger missing required fields: {', '.join(missing)}")
    if doc["schema_version"] != SCHEMA_VERSION:
        raise LedgerValidationError(f"unsupported schema_version: {doc['schema_version']!r}")
    if not isinstance(doc["pilot_id"], str) or not doc["pilot_id"].strip():
        raise LedgerValidationError("pilot_id must be a non-empty string")
    if not isinstance(doc["generated_at"], str) or not doc["generated_at"].strip():
        raise LedgerValidationError("generated_at must be a non-empty string")
    for key in ("host", "model", "preprocessing", "rename_check"):
        if not isinstance(doc[key], dict):
            raise LedgerValidationError(f"{key} must be an object")
    has_failed_stage = "failed_stage" in doc
    if has_failed_stage:
        failed_stage = doc["failed_stage"]
        if not isinstance(failed_stage, str) or not failed_stage.strip():
            raise LedgerValidationError("failed_stage must be a non-empty string")
    preprocessing = doc["preprocessing"]
    try:
        validated_preprocessing = preprocessing_record(
            **{key: value for key, value in preprocessing.items() if key != "config_fingerprint"}
        )
    except ValueError as exc:
        raise LedgerValidationError(f"invalid preprocessing record: {exc}") from exc
    if preprocessing.get("config_fingerprint") != config_fingerprint(validated_preprocessing):
        raise LedgerValidationError("preprocessing config_fingerprint does not match its fields")
    assets = doc["assets"]
    if not isinstance(assets, list) or not assets:
        raise LedgerValidationError("assets must be a non-empty list")
    for index, asset in enumerate(assets):
        if not isinstance(asset, dict):
            raise LedgerValidationError(f"asset[{index}] must be an object")
        missing_asset = [key for key in ASSET_REQUIRED_KEYS if key not in asset]
        if missing_asset:
            raise LedgerValidationError(f"asset[{index}] missing fields: {', '.join(missing_asset)}")
        sha256 = asset["sha256"]
        if not isinstance(sha256, str) or not HEX64_RE.fullmatch(sha256) or asset["content_key"] != f"sha256:{sha256}":
            raise LedgerValidationError(f"asset[{index}] has invalid content digest")
    queries = doc["queries"]
    if not isinstance(queries, list) or not queries:
        raise LedgerValidationError("queries must be a non-empty list")
    for index, query in enumerate(queries):
        if not isinstance(query, dict):
            raise LedgerValidationError(f"query[{index}] must be an object")
        missing_query = [key for key in QUERY_REQUIRED_KEYS if key not in query]
        if missing_query:
            raise LedgerValidationError(f"query[{index}] missing fields: {', '.join(missing_query)}")
    measurements = doc["measurements"]
    if not isinstance(measurements, list) or not measurements:
        raise LedgerValidationError("measurements must be a non-empty list")
    for measurement in measurements:
        validate_measurement(measurement)
    retrieval = doc["retrieval"]
    if not isinstance(retrieval, list):
        raise LedgerValidationError("retrieval must be a list")
    if has_failed_stage:
        last = measurements[-1]
        if last["status"] != "failed" or last["stage"] != doc["failed_stage"]:
            raise LedgerValidationError("failed ledger must end with a failed measurement for failed_stage")
    elif not retrieval:
        raise LedgerValidationError("retrieval must be a non-empty list")
    if not has_failed_stage and not doc["rename_check"]:
        raise LedgerValidationError("successful ledger requires rename_check data")
    limitations = doc["limitations"]
    if not isinstance(limitations, list) or not limitations or not all(isinstance(item, str) and item.strip() for item in limitations):
        raise LedgerValidationError("limitations must be a non-empty list of strings")
