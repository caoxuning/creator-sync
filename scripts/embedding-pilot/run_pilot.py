#!/usr/bin/env python3
"""Q2 offline image-text embedding pilot runner.

Run inside the dedicated model venv only:
  .runtime/q2-embedding-pilot/venv/bin/python scripts/embedding-pilot/run_pilot.py \
      --model-dir .runtime/q2-embedding-pilot/model \
      --output scripts/embedding-pilot/results/pilot-run-20261227.json

The runner never writes to the business database and never calls an external
API. It uses the official script frozen inside the model snapshot, measures
single image -> short text -> small batch -> 15-image index, runs the frozen
Q1-equivalent lexical baseline on the same assets/queries, and writes raw JSON.
"""
from __future__ import annotations

import argparse
import importlib.metadata
import json
import math
import os
import platform
import resource
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
import traceback
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

PILOT_DIR = Path(__file__).resolve().parent
ROOT = PILOT_DIR.parents[1]
sys.path.insert(0, str(PILOT_DIR))
# Pilot must run strictly from the frozen local snapshot; no hub calls.
os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")

import lexical_baseline as lb  # noqa: E402
import pilot_core as pc  # noqa: E402

MODEL_REPO = "Qwen/Qwen3-VL-Embedding-2B"
MODEL_REVISION = "9f2f7e710d6d81056aa5c0a4f04764fec6bb7bda"
MODEL_LICENSE = "apache-2.0"
MODEL_WEIGHT_SHA256 = "c73fa9caeddeb3ff831d46c085a7a5708343248ca777e90f2d486964464509c1"
MODEL_WEIGHT_BYTES = 4255140312
OFFICIAL_SCRIPT_SHA256 = "8ffa74a1a6bb759610c57865ea416fd4daf9936cb787520e1112a3e1d547f36a"
CONFIG_SHA256 = "9172f55b0b9cce70b7f67b10c58a408ccf3ec15c587e6efd4d5f41631237fded"
# Complete frozen snapshot manifest (every file listed by the HF API at the
# frozen revision). SHA-256 is used for LFS files; for plain files the same
# SHA-256 was recorded after matching the HF git blob id byte-for-byte.
SNAPSHOT_FILES: tuple[tuple[str, int, str], ...] = (
    (".gitattributes", 1570, "34448b82c17d60fec9b65b1f093c115ddbaadc04beb1b0140b6bfed2e012a930"),
    ("1_Pooling/config.json", 96, "de764e01a063fc5f2e96100099bf745695edaaf904107fb3d24fbf4b106f488b"),
    ("README.md", 24249, "0c01437645b55e91c0145f7f3d9d414d0091cefe53c5f17938949f4c4baad0f2"),
    ("added_tokens.json", 707, "c0284b582e14987fbd3d5a2cb2bd139084371ed9acbae488829a1c900833c680"),
    ("chat_template.jinja", 5519, "a47e6afb389f86f45be7810f17d2686fd42b2bec7ba6e6958abf85845af258c5"),
    ("config.json", 1570, "9172f55b0b9cce70b7f67b10c58a408ccf3ec15c587e6efd4d5f41631237fded"),
    ("config_sentence_transformers.json", 238, "ab0d95430e4a88750bf613c7bea69cf878818a77c4047150599e1b586a7e8ab0"),
    ("merges.txt", 1671853, "8831e4f1a044471340f7c0a83d7bd71306a5b867e95fd870f74d0c5308a904d5"),
    ("model.safetensors", 4255140312, "c73fa9caeddeb3ff831d46c085a7a5708343248ca777e90f2d486964464509c1"),
    ("modules.json", 429, "fa7d796a215e1b2416773062891923b191fc5a4849bc44e322997433c90f459c"),
    ("preprocessor_config.json", 783, "d75c1f9f474add87cb0188d43c4fbf5c232d2af64f156fcefc5311089049100d"),
    ("scripts/qwen3_vl_embedding.py", 13258, "8ffa74a1a6bb759610c57865ea416fd4daf9936cb787520e1112a3e1d547f36a"),
    ("sentence_bert_config.json", 770, "2c9dac0bf11e4282254502891eb84082debd7a68a775564c75303392f63787f8"),
    ("special_tokens_map.json", 613, "76862e765266b85aa9459767e33cbaf13970f327a0e88d1c65846c2ddd3a1ecd"),
    ("tokenizer.json", 11423705, "def76fb086971c7867b829c23a26261e38d9d74e02139253b38aeb9df8b4b50a"),
    ("tokenizer_config.json", 5404, "355f2b4e5bad7b01f11ef6cb68ebc176f61b95c3276092ea225b1bea0e01e95c"),
    ("video_preprocessor_config.json", 817, "59c5c9eb52182eb14c06ffb10ca9effd29adce5f238a95de23ca14a38dbd2cb1"),
    ("vocab.json", 2776833, "ca10d7e9fb3ed18575dd1e277a2579c16d108e32f27439684afa0e10b1440910"),
)
SNAPSHOT_MANIFEST_SHA256 = "35f092c9cae9e2a36919ba79dbf605e7764dce7069d78ca23d169a57e314c72c"
SUPPORTED_DTYPES = ("bfloat16", "float32", "auto")

INSTRUCTION = "Represent the user's input."
MAX_LENGTH = 8192
IMAGE_FACTOR = 32
MIN_PIXELS = 4 * IMAGE_FACTOR * IMAGE_FACTOR
MAX_PIXELS = 1800 * IMAGE_FACTOR * IMAGE_FACTOR
TOTAL_PIXELS = 10 * 768 * IMAGE_FACTOR * IMAGE_FACTOR
FPS = 1
NUM_FRAMES = 64
MAX_FRAMES = 64
POOLING = "last_token"
NORMALIZE = True
EXPECTED_DIMENSION = 2048
DEFAULT_BATCH_SIZE = 4
DEFAULT_ASSETS_DIR = ROOT / "docs/design-review/demo-assets-pack/jpg-upload"
DEFAULT_MODEL_DIR = ROOT / ".runtime/q2-embedding-pilot/model"
DEFAULT_QUERIES = PILOT_DIR / "queries.json"


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def sysctl_value(name: str) -> str | None:
    try:
        result = subprocess.run(["sysctl", "-n", name], capture_output=True, text=True, timeout=3, check=False)
        value = result.stdout.strip()
        return value or None
    except Exception:  # noqa: BLE001
        return None


def host_record() -> dict[str, Any]:
    mac_version = platform.mac_ver()[0] if platform.system() == "Darwin" else None
    memory_bytes = None
    try:
        memory_bytes = os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES")
    except (ValueError, OSError, AttributeError):
        pass
    return {
        "platform": platform.platform(),
        "system": platform.system(),
        "release": platform.release(),
        "machine": platform.machine(),
        "mac_version": mac_version or None,
        "cpu_brand": sysctl_value("machdep.cpu.brand_string"),
        "memory_bytes": int(memory_bytes) if memory_bytes else None,
        "python": platform.python_version(),
        "venv": str(Path(sys.prefix).relative_to(ROOT)) if Path(sys.prefix).is_relative_to(ROOT) else str(Path(sys.prefix).name),
    }


def package_versions() -> dict[str, str]:
    versions: dict[str, str] = {}
    for name in ("torch", "torchvision", "transformers", "qwen-vl-utils", "numpy", "pillow", "safetensors", "tokenizers", "huggingface-hub"):
        try:
            versions[name] = importlib.metadata.version(name)
        except importlib.metadata.PackageNotFoundError:
            versions[name] = "not-installed"
    return versions


def image_size(path: Path) -> tuple[int | None, int | None]:
    try:
        from PIL import Image

        with Image.open(path) as image:
            return int(image.width), int(image.height)
    except Exception:  # noqa: BLE001
        return None, None


def memory_snapshot(torch: Any, device: str) -> dict[str, Any]:
    rss = int(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss)
    rss_bytes = rss if sys.platform == "darwin" else rss * 1024
    snapshot: dict[str, Any] = {"process_max_rss_bytes": rss_bytes}
    if device == "mps":
        try:
            snapshot["mps_current_allocated_bytes"] = int(torch.mps.current_allocated_memory())
        except Exception:  # noqa: BLE001
            pass
        try:
            snapshot["mps_driver_allocated_bytes"] = int(torch.mps.driver_allocated_memory())
        except Exception:  # noqa: BLE001
            pass
        try:
            snapshot["mps_recommended_max_working_set_bytes"] = int(torch.mps.recommended_max_memory())
        except Exception:  # noqa: BLE001
            pass
    return snapshot


def sync_device(torch: Any, device: str) -> None:
    if device == "mps":
        try:
            torch.mps.synchronize()
        except Exception:  # noqa: BLE001
            pass
    elif device == "cuda":
        try:
            torch.cuda.synchronize()
        except Exception:  # noqa: BLE001
            pass


def resolve_dtype(torch: Any, dtype_name: str) -> Any:
    if dtype_name == "auto":
        return "auto"
    if dtype_name not in SUPPORTED_DTYPES:
        raise ValueError(f"unsupported dtype: {dtype_name}")
    return getattr(torch, dtype_name)


def to_vectors(tensor: Any, expected_dimension: int = EXPECTED_DIMENSION,
               norm_tolerance: float | None = None) -> list[list[float]]:
    dtype_name = str(getattr(tensor, "dtype", "")).replace("torch.", "") or "float32"
    tolerance = pc.norm_tolerance(dtype_name) if norm_tolerance is None else norm_tolerance
    rows = tensor.detach().float().cpu().tolist()
    vectors: list[list[float]] = []
    for row in rows:
        if len(row) != expected_dimension:
            raise ValueError(f"unexpected vector dimension: {len(row)} != {expected_dimension}")
        values = [float(value) for value in row]
        if any(not math.isfinite(value) for value in values):
            raise ValueError("model output contains non-finite values")
        norm = pc.vector_norm(values)
        if not math.isfinite(norm) or abs(norm - 1.0) > tolerance:
            raise ValueError(
                f"model output is not L2-normalized: norm={norm} (dtype={dtype_name}, tolerance={tolerance})"
            )
        vectors.append(values)
    return vectors


class StageFailure(RuntimeError):
    def __init__(self, stage: str, record: dict[str, Any], cause: BaseException):
        super().__init__(f"{stage} failed: {cause}")
        self.stage = stage
        self.record = record
        self.cause = cause


class Recorder:
    def __init__(self, torch: Any, device: str):
        self.torch = torch
        self.device = device
        self.measurements: list[dict[str, Any]] = []
        self.vectors: dict[str, list[float]] = {}
        self.vector_summaries: dict[str, dict[str, Any]] = {}
        self.partial: dict[str, Any] = {}

    def record_failure(self, stage: str, exc: BaseException, *,
                       input_count: int = 0, extra: dict[str, Any] | None = None) -> dict[str, Any]:
        record: dict[str, Any] = {
            "stage": stage,
            "status": "failed",
            "input_count": input_count,
            "device": self.device,
            "started_at": utc_now(),
            "elapsed_seconds": 0.0,
            "peak_memory": memory_snapshot(self.torch, self.device),
            "error": f"{type(exc).__name__}: {exc}",
            "failure_kind": pc.classify_failure(exc),
        }
        if extra:
            record.update(extra)
        self.measurements.append(record)
        return record

    def run(self, stage: str, input_count: int, fn: Any, *, vectors_out: list[str] | None = None,
            fail_fatal: bool = True, extra: dict[str, Any] | None = None) -> Any:
        sync_device(self.torch, self.device)
        started = time.perf_counter()
        record: dict[str, Any] = {
            "stage": stage,
            "status": "ok",
            "input_count": input_count,
            "device": self.device,
            "started_at": utc_now(),
        }
        if extra:
            record.update(extra)
        try:
            result = fn()
            sync_device(self.torch, self.device)
            elapsed = time.perf_counter() - started
            record["elapsed_seconds"] = round(elapsed, 4)
            record["peak_memory"] = memory_snapshot(self.torch, self.device)
            if vectors_out is not None:
                vectors = to_vectors(result)
                if len(vectors) != len(vectors_out):
                    raise ValueError(f"vector count mismatch: {len(vectors)} != {len(vectors_out)}")
                norms = [pc.vector_norm(vector) for vector in vectors]
                record["vector_dimension"] = len(vectors[0])
                record["l2_norm"] = round(sum(norms) / len(norms), 9)
                record["l2_norm_max_deviation"] = round(max(abs(norm - 1.0) for norm in norms), 9)
                record["vector_summaries"] = []
                for key, vector in zip(vectors_out, vectors):
                    summary = pc.vector_summary(vector)
                    summary["key"] = key
                    record["vector_summaries"].append(summary)
                    self.vectors[key] = vector
                    self.vector_summaries[key] = summary
                result = vectors
            self.measurements.append(record)
            return result
        except Exception as exc:  # noqa: BLE001
            elapsed = time.perf_counter() - started
            record["status"] = "failed"
            record["elapsed_seconds"] = round(elapsed, 4)
            record["peak_memory"] = memory_snapshot(self.torch, self.device)
            record["error"] = f"{type(exc).__name__}: {exc}"
            record["failure_kind"] = pc.classify_failure(exc)
            self.measurements.append(record)
            if fail_fatal:
                raise StageFailure(stage, record, exc) from exc
            return None


def verify_model_snapshot(model_dir: Path) -> dict[str, Any]:
    files: list[dict[str, Any]] = []
    for rel, expected_size, expected_sha in SNAPSHOT_FILES:
        path = model_dir / rel
        if not path.exists():
            raise FileNotFoundError(f"missing frozen model file: {path}")
        actual_size = path.stat().st_size
        actual_sha = pc.sha256_file(path)
        if actual_size != expected_size or actual_sha != expected_sha:
            raise ValueError(f"frozen model file mismatch for {rel}: size={actual_size}, sha256={actual_sha}")
        files.append({"path": rel, "bytes": actual_size, "sha256": actual_sha})
    manifest_sha = pc.sha256_bytes(pc.canonical_json(files).encode("utf-8"))
    if manifest_sha != SNAPSHOT_MANIFEST_SHA256:
        raise ValueError(f"snapshot manifest digest mismatch: {manifest_sha}")
    return {"repo": MODEL_REPO, "revision": MODEL_REVISION, "license": MODEL_LICENSE,
            "weight_bytes": MODEL_WEIGHT_BYTES, "weight_sha256": MODEL_WEIGHT_SHA256,
            "official_script_sha256": OFFICIAL_SCRIPT_SHA256,
            "snapshot_manifest_sha256": SNAPSHOT_MANIFEST_SHA256, "verified_files": files}


def build_preprocessing(dtype: str) -> dict[str, Any]:
    record = pc.preprocessing_record(
        model_repo=MODEL_REPO,
        model_revision=MODEL_REVISION,
        official_script_sha256=OFFICIAL_SCRIPT_SHA256,
        model_weight_sha256=MODEL_WEIGHT_SHA256,
        snapshot_manifest_sha256=SNAPSHOT_MANIFEST_SHA256,
        instruction=INSTRUCTION,
        max_length=MAX_LENGTH,
        min_pixels=MIN_PIXELS,
        max_pixels=MAX_PIXELS,
        image_factor=IMAGE_FACTOR,
        total_pixels=TOTAL_PIXELS,
        fps=FPS,
        num_frames=NUM_FRAMES,
        max_frames=MAX_FRAMES,
        pooling=POOLING,
        normalize=NORMALIZE,
        dtype=dtype,
    )
    record["config_fingerprint"] = pc.config_fingerprint(record)
    return record


def load_assets(assets_dir: Path) -> list[dict[str, Any]]:
    paths = sorted(assets_dir.glob("*.jpg"))
    if len(paths) != 15:
        raise ValueError(f"expected 15 pilot JPG assets in {assets_dir}, found {len(paths)}")
    assets: list[dict[str, Any]] = []
    for path in paths:
        width, height = image_size(path)
        record = pc.build_image_asset(
            path,
            width=width,
            height=height,
            source="docs/design-review/demo-assets-pack (ComfyUI 0.50.0 + RealVisXL V5.0 fp16, seed=42, synthetic)",
            usage_limits="仅本机 Q2 先导测量；不写业务库、不对外发布、不作为真实交付证据",
        )
        try:
            record["path"] = str(path.resolve().relative_to(ROOT))
        except ValueError:
            record["path"] = str(path)
        assets.append(record)
    return assets


def measure_after_load(args: argparse.Namespace, host: dict[str, Any], model_info: dict[str, Any],
                       preprocessing: dict[str, Any], embedder: Any, assets: list[dict[str, Any]],
                       asset_paths: dict[str, Path], asset_names: list[str], candidates: list[dict[str, Any]],
                       queries: list[dict[str, Any]], recorder: Recorder, torch: Any, device: str) -> dict[str, Any]:
    # Single image: cold then warm.
    single_name = "demo-tent-light-reference.jpg"
    cold_single = recorder.run("single_image", 1, lambda: embedder.process([{"image": str(asset_paths[single_name])}]),
                               vectors_out=[f"single:{single_name}"], extra={"label": "first inference after load", "asset": single_name})
    recorder.run("single_image_warm", 1, lambda: embedder.process([{"image": str(asset_paths[single_name])}]),
                 vectors_out=[f"warm:{single_name}"], extra={"label": "warm repeat", "asset": single_name})

    # Short text: first and warm repeat.
    first_query = queries[0]
    recorder.run("short_text", 1, lambda: embedder.process([{"text": first_query["text"]}]),
                 vectors_out=[f"query:{first_query['id']}"], extra={"label": "first short text", "query_id": first_query["id"]})
    recorder.run("short_text_warm", 1, lambda: embedder.process([{"text": first_query["text"]}]),
                 vectors_out=[f"query_warm:{first_query['id']}"], extra={"label": "warm short text", "query_id": first_query["id"]})

    # Small batch of 4 representative images.
    batch_names = [single_name, "demo-mug-daily-reference.jpg", "demo-headphone-reference.jpg", "demo-home-scene.jpg"]
    recorder.run("small_batch", len(batch_names),
                 lambda: embedder.process([{"image": str(asset_paths[name])} for name in batch_names]),
                 vectors_out=[f"small_batch:{name}" for name in batch_names],
                 extra={"assets": batch_names, "batch_size": len(batch_names)})

    # Full 15-image index in batches.
    index_vectors: dict[str, list[float]] = {}
    batch_size = max(1, args.batch_size)
    for batch_index, start in enumerate(range(0, len(asset_names), batch_size), 1):
        names = asset_names[start:start + batch_size]
        vectors = recorder.run(
            "batch_index",
            len(names),
            lambda names=names: embedder.process([{"image": str(asset_paths[name])} for name in names]),
            vectors_out=[f"asset:{name}" for name in names],
            extra={"batch_index": batch_index, "batch_size": batch_size, "assets": names},
        )
        for name, vector in zip(names, vectors):
            index_vectors[name] = vector

    # Rename invariance: same bytes under a random filename are encoded again.
    rename_dir = Path(tempfile.mkdtemp(prefix="q2-rename-"))
    renamed_name = f"rand-{secrets.token_hex(6)}.jpg"
    renamed_path = rename_dir / renamed_name
    shutil.copyfile(asset_paths[single_name], renamed_path)
    try:
        original_asset = pc.build_image_asset(asset_paths[single_name])
        renamed_asset = pc.build_image_asset(renamed_path)
        renamed_vec = recorder.run(
            "renamed_image", 1,
            lambda: embedder.process([{"image": str(renamed_path)}]),
            vectors_out=[f"renamed:{renamed_name}"],
            extra={"label": "content copied to random filename", "original_name": single_name, "renamed_name": renamed_name},
        )[0]
        original_vec = cold_single[0]
        rename_cosine = pc.cosine_similarity(original_vec, renamed_vec)
        original_summary = pc.vector_summary(original_vec)
        renamed_summary = pc.vector_summary(renamed_vec)
        rename_check = {
            "original_name": single_name,
            "renamed_name": renamed_name,
            "original_content_key": original_asset["content_key"],
            "renamed_content_key": renamed_asset["content_key"],
            "same_content_key": original_asset["content_key"] == renamed_asset["content_key"],
            "embedding_cosine": round(rename_cosine, 9),
            "vectors_exact_match": original_summary["vector_sha256"] == renamed_summary["vector_sha256"],
            "vector_sha256_original": original_summary["vector_sha256"],
            "vector_sha256_renamed": renamed_summary["vector_sha256"],
            "q1_filename_match_original": len(lb.q1_search("tent", lb.image_candidates([asset_paths[single_name]]))["items"]),
            "q1_filename_match_renamed": len(lb.q1_search("tent", lb.image_candidates([renamed_path]))["items"]),
        }
    finally:
        shutil.rmtree(rename_dir, ignore_errors=True)
    recorder.partial["rename_check"] = rename_check

    # Query batch for retrieval.
    query_batch = recorder.run(
        "query_batch", len(queries),
        lambda: embedder.process([{"text": row["text"]} for row in queries]),
        vectors_out=[f"query:{row['id']}" for row in queries],
        extra={"batch_size": len(queries)},
    )
    query_vectors = {row["id"]: query_batch[index] for index, row in enumerate(queries)}

    # Raw Q1 lexical vs vector rankings over the same 15 assets and 10 queries.
    content_keys = {row["name"]: row["content_key"] for row in assets}
    retrieval: list[dict[str, Any]] = []
    for query in queries:
        query_id = query["id"]
        query_vec = query_vectors[query_id]
        vector_rows = []
        for name in asset_names:
            score = pc.cosine_similarity(query_vec, index_vectors[name])
            vector_rows.append({
                "asset": name,
                "content_key": content_keys[name],
                "score": round(score, 6),
            })
        vector_rows.sort(key=lambda row: (-row["score"], row["asset"]))
        for rank, row in enumerate(vector_rows, 1):
            row["rank"] = rank
        retrieval.append({
            "query_id": query_id,
            "query": query["text"],
            "language": query.get("language"),
            "vector_ranking": vector_rows,
            "q1_lexical_returned": lb.q1_search(query["text"], candidates, limit=len(asset_names)),
            "q1_lexical_zero_filled": lb.zero_filled_ranking(query["text"], candidates, limit=len(asset_names)),
        })

    return {
        "schema_version": pc.SCHEMA_VERSION,
        "pilot_id": args.pilot_id,
        "generated_at": utc_now(),
        "host": host,
        "model": model_info,
        "preprocessing": preprocessing,
        "assets": assets,
        "queries": queries,
        "measurements": recorder.measurements,
        "rename_check": rename_check,
        "retrieval": retrieval,
        "limitations": [
            "Q2 仅离线先导：不接入业务 API/页面，不新增业务表，不产生业务写入或外部 API 调用。",
            "15 张合成图与 10 条固定查询仅用于先导原始记录；不是正式 10 开发/20 测试任务集，不据此宣称检索效果提升或核定 1680 次生成预算。",
            "Q1 词项基线对图像候选只能匹配文件名（task_evidence.py 的图像候选只以文件名作为 text）；向量基线使用图像内容，两者口径差异如实保留。",
            "单机单次实测：MPS/CPU 内存与延迟受系统状态影响；OOM/失败结果按失败记录保留，不自动加预算。",
        ],
    }


def finish_failed(args: argparse.Namespace, host: dict[str, Any], model_info: dict[str, Any],
                  assets: list[dict[str, Any]], queries: list[dict[str, Any]], recorder: Recorder,
                  failure: StageFailure, preprocessing: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    document = {
        "schema_version": pc.SCHEMA_VERSION,
        "pilot_id": args.pilot_id,
        "generated_at": utc_now(),
        "host": host,
        "model": model_info,
        "preprocessing": preprocessing,
        "assets": assets,
        "queries": queries,
        "measurements": recorder.measurements,
        "retrieval": [],
        "rename_check": recorder.partial.get("rename_check", {}),
        "limitations": [
            f"运行在阶段 {failure.stage} 失败：{type(failure.cause).__name__}: {failure.cause}",
            "失败记录保留；未自动重试、未自动加预算、未改用其他设备掩盖失败。",
        ],
        "failed_stage": failure.stage,
    }
    output = Path(args.output)
    try:
        pc.validate_ledger(document)
    except Exception as exc:
        document["validation_error"] = f"{type(exc).__name__}: {exc}"
        write_json(output, document, allow_nan=False)
        raise
    write_json(output, document, allow_nan=False)
    return 2, document


def write_json(path: Path, document: dict[str, Any], *, allow_nan: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(document, ensure_ascii=False, indent=2, sort_keys=False, allow_nan=allow_nan) + "\n",
                    encoding="utf-8")


def run(args: argparse.Namespace) -> tuple[int, dict[str, Any]]:
    run_started = utc_now()
    model_dir = Path(args.model_dir).resolve()
    assets_dir = Path(args.assets_dir).resolve()
    queries = json.loads(Path(args.queries).read_text(encoding="utf-8"))
    assets = load_assets(assets_dir)
    asset_paths = {
        Path(row["path"]).name: (Path(row["path"]) if Path(row["path"]).is_absolute() else ROOT / row["path"])
        for row in assets
    }
    asset_names = sorted(asset_paths)
    candidates = lb.image_candidates(asset_paths.values())

    import torch

    model_info = verify_model_snapshot(model_dir)
    device_requested = args.device
    if device_requested == "auto":
        device = "mps" if torch.backends.mps.is_available() else "cpu"
    else:
        device = device_requested
        if device not in {"mps", "cpu"}:
            raise ValueError(f"unsupported device: {device}")
        if device == "mps" and not torch.backends.mps.is_available():
            raise RuntimeError("MPS requested but torch.backends.mps.is_available() is False")
    host = host_record()
    host["device_requested"] = device_requested
    host["device_used"] = device
    host["packages"] = package_versions()
    host["run_started_at"] = run_started
    if str(model_dir) not in sys.path:
        sys.path.insert(0, str(model_dir))
    from scripts.qwen3_vl_embedding import Qwen3VLEmbedder

    recorder = Recorder(torch, device)
    embedder_holder: dict[str, Any] = {}

    def load_model() -> Any:
        kwargs: dict[str, Any] = {
            "max_length": MAX_LENGTH,
            "min_pixels": MIN_PIXELS,
            "max_pixels": MAX_PIXELS,
            "total_pixels": TOTAL_PIXELS,
            "fps": FPS,
            "num_frames": NUM_FRAMES,
            "max_frames": MAX_FRAMES,
            "default_instruction": INSTRUCTION,
            "dtype": resolve_dtype(torch, args.dtype),
        }
        if args.attn_implementation:
            kwargs["attn_implementation"] = args.attn_implementation
        embedder = Qwen3VLEmbedder(str(model_dir), **kwargs)
        if device != "cpu":
            embedder.model.to(device)
        embedder.model.eval()
        embedder_holder["embedder"] = embedder
        return embedder

    try:
        recorder.run("model_load", 0, load_model)
    except StageFailure as failure:
        requested_dtype = "auto" if args.dtype == "auto" else args.dtype
        return finish_failed(args, host, model_info, assets, queries, recorder, failure,
                             build_preprocessing(requested_dtype))

    embedder = embedder_holder["embedder"]
    actual_dtype = str(next(embedder.model.parameters()).dtype).replace("torch.", "")
    preprocessing = build_preprocessing(actual_dtype)
    host["device_name"] = "apple_mps" if device == "mps" else "cpu"
    host["dtype_requested"] = args.dtype
    host["dtype_actual"] = actual_dtype
    if args.attn_implementation:
        host["attn_implementation"] = args.attn_implementation

    try:
        document = measure_after_load(args, host, model_info, preprocessing, embedder, assets,
                                      asset_paths, asset_names, candidates, queries, recorder, torch, device)
    except StageFailure as failure:
        return finish_failed(args, host, model_info, assets, queries, recorder, failure, preprocessing)
    except Exception as exc:  # noqa: BLE001 - preserve earlier measurements as a failed ledger
        record = recorder.record_failure("runner_error", exc)
        failure = StageFailure("runner_error", record, exc)
        return finish_failed(args, host, model_info, assets, queries, recorder, failure, preprocessing)
    document["host"] = host
    try:
        pc.validate_ledger(document)
    except Exception as exc:  # noqa: BLE001 - keep raw measurements even if schema validation fails
        document["validation_error"] = f"{type(exc).__name__}: {exc}"
        write_json(Path(args.output), document, allow_nan=False)
        raise
    write_json(Path(args.output), document)
    return 0, document


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Q2 offline image-text embedding pilot")
    parser.add_argument("--model-dir", default=str(DEFAULT_MODEL_DIR))
    parser.add_argument("--assets-dir", default=str(DEFAULT_ASSETS_DIR))
    parser.add_argument("--queries", default=str(DEFAULT_QUERIES))
    parser.add_argument("--output", default=str(PILOT_DIR / "results/pilot-run.json"))
    parser.add_argument("--device", choices=["auto", "mps", "cpu"], default="auto")
    parser.add_argument("--dtype", choices=list(SUPPORTED_DTYPES), default="bfloat16",
                        help="model weight dtype; default bfloat16 matches the frozen checkpoint config")
    parser.add_argument("--batch-size", type=int, default=DEFAULT_BATCH_SIZE)
    parser.add_argument("--attn-implementation", choices=["sdpa", "eager"], default=None)
    parser.add_argument("--pilot-id", default="q2-embedding-pilot-20261227")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        code, document = run(args)
    except Exception as exc:  # noqa: BLE001
        traceback.print_exc()
        print(f"Q2 pilot failed before writing a complete ledger: {exc}", file=sys.stderr)
        return 1
    if code == 0:
        print(json.dumps({
            "status": "ok",
            "output": str(Path(args.output)),
            "device": document["host"]["device_used"],
            "dtype": document["preprocessing"]["dtype"],
            "config_fingerprint": document["preprocessing"]["config_fingerprint"],
            "measurements": [
                {"stage": row["stage"], "status": row["status"], "elapsed_seconds": row["elapsed_seconds"],
                 "vector_dimension": row.get("vector_dimension")}
                for row in document["measurements"]
            ],
        }, ensure_ascii=False, indent=2))
    else:
        print(json.dumps({"status": "failed", "output": str(Path(args.output)), "failed_stage": document.get("failed_stage")}, ensure_ascii=False))
    return code


if __name__ == "__main__":
    raise SystemExit(main())
