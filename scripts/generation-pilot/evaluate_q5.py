#!/usr/bin/env python3
"""Evaluate Q5 local block generation on the frozen 30-task dataset.

Runs with the business venv (Pydantic) and talks only to the local loopback
generation service:
  .venv/bin/python scripts/generation-pilot/evaluate_q5.py \
      --split dev --generation-url http://127.0.0.1:9312 \
      --output scripts/generation-pilot/results/q5-eval-dev.json

The test split is frozen: it requires --final-acceptance and is meant to be
run exactly once at final acceptance after any dev-only tuning.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import platform
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

PILOT_DIR = Path(__file__).resolve().parent
ROOT = PILOT_DIR.parents[1]
API_DIR = ROOT / "apps" / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))
if str(PILOT_DIR) not in sys.path:
    sys.path.insert(0, str(PILOT_DIR))

from app.config import Settings  # noqa: E402
from app.page_generation_client import GenerationClient, GenerationFailure  # noqa: E402
from app.page_generation_parse import GenerationOutputError, parse_generated_block  # noqa: E402
from app.page_generation_prompt import build_messages  # noqa: E402

DEFAULT_DATASET = PILOT_DIR / "evaluation" / "dataset.json"
DEFAULT_SNAPSHOT = PILOT_DIR / "model-snapshot.json"
RESULTS_DIR = PILOT_DIR / "results"
MODES = ("lexical_baseline", "hybrid")
TARGET_TYPES = ("heading", "text", "image")
FROZEN_DATASET_SHA256 = "c1bcfffa10152905a96879edc0e8e04da53dd76884fb3402c75341df53bffede"
FROZEN_SNAPSHOT_SHA256 = "1a862095942ec69eb00f181107fa90fa3a0ddf65c276d077a3e242b30788c1bc"
FROZEN_WEIGHT_SHA256 = "dd924a11b4c220f385b51ffa522daea7c9f3d850e31b162bb5661df483c6d3ee"
PLACEHOLDER_PATTERN = re.compile(r"(?:[XxYy]\s*(?:厘米|毫米|cm|mm|kg|KG|克|元|%|小时)|待补充|待填写|待定|TBD|TODO|Lorem ipsum)")


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def output_text(block: dict[str, Any]) -> str:
    if block["type"] in {"heading", "text"}:
        return block["text"]
    return f'{block.get("alt", "")} {block.get("caption", "")}'.strip()


def content_signature(block: dict[str, Any]):
    if block.get("type") in {"heading", "text"}:
        return {"text": block.get("text")}
    if block.get("type") == "image":
        return {"alt": block.get("alt"), "caption": block.get("caption")}
    if block.get("type") == "parameters":
        return {"rows": block.get("rows")}
    return block


def score_parsed(task: dict[str, Any], block: dict[str, Any]) -> dict[str, Any]:
    original = task["original_block"]
    keywords = task["check_keywords"]
    domain = task.get("domain") or (keywords[0] if keywords else "")
    feature_keywords = [keyword for keyword in keywords if keyword != domain]
    # Heading instructions only require preserving the product name; text/image tasks
    # must convey the domain and every confirmed feature term.
    required_keywords = [domain] if original["type"] == "heading" else keywords
    text = output_text(block)
    original_text = output_text(original)
    matches = [keyword for keyword in keywords if keyword in text]
    required_matches = [keyword for keyword in required_keywords if keyword in text]
    required_coverage = round(len(required_matches) / len(required_keywords), 6) if required_keywords else 1.0
    domain_matched = bool(domain) and domain in text
    feature_matches = [keyword for keyword in feature_keywords if keyword in text]
    forbidden = [keyword for keyword in task["forbidden_keywords"] if keyword in text]
    placeholders = list(dict.fromkeys(PLACEHOLDER_PATTERN.findall(text)))
    same_id = block.get("id") == original["id"]
    same_type = block.get("type") == original["type"]
    image_unchanged = True
    if original["type"] == "image":
        image_unchanged = block.get("kind") == original["kind"] and block.get("media_id") == original["media_id"]
    coverage = round(len(matches) / len(keywords), 6) if keywords else 0.0
    feature_coverage = round(len(feature_matches) / len(feature_keywords), 6) if feature_keywords else 1.0
    changed = content_signature(block) != content_signature(original)
    return {
        "schema_valid": True,
        "same_id": same_id,
        "same_type": same_type,
        "image_reference_unchanged": image_unchanged,
        "domain_keyword": domain,
        "domain_matched": domain_matched,
        "feature_keywords": feature_keywords,
        "feature_matches": feature_matches,
        "feature_coverage": feature_coverage,
        "required_keywords": required_keywords,
        "required_keyword_coverage": required_coverage,
        "keyword_matches": matches,
        "keyword_coverage": coverage,
        "forbidden_found": forbidden,
        "placeholder_found": placeholders,
        "changed": changed,
        "original_chars": len(original_text),
        "output_chars": len(text),
        "char_delta": len(text) - len(original_text),
        "passed": bool(same_id and same_type and image_unchanged and not forbidden and not placeholders
                        and changed and required_coverage == 1.0),
    }


def evaluate_task(task: dict[str, Any], mode: str, client: GenerationClient, max_new_tokens: int) -> dict[str, Any]:
    evidence = task["evidence"][mode]
    messages = build_messages(task["original_block"], task["instruction"], evidence)
    row: dict[str, Any] = {
        "task_id": task["id"],
        "source_task_id": task["source_task_id"],
        "split": task["split"],
        "target_type": task["target_type"],
        "mode": mode,
        "query": task["query"],
        "selected_doc_ids": task["selected_doc_ids"][mode],
        "ok": False,
        "failure_code": None,
        "schema_valid": False,
        "latency_ms": None,
        "prompt_tokens": None,
        "completion_tokens": None,
        "finish_reason": None,
        "raw_text": None,
        "replacement": None,
        "checks": None,
    }
    try:
        generation = client.generate(messages, max_new_tokens=max_new_tokens)
    except GenerationFailure as exc:
        row["failure_code"] = exc.failure_code
        return row
    row.update({
        "ok": True,
        "latency_ms": generation.latency_ms,
        "prompt_tokens": generation.prompt_tokens,
        "completion_tokens": generation.completion_tokens,
        "finish_reason": generation.finish_reason,
        "raw_text": generation.text,
    })
    try:
        parsed = parse_generated_block(generation.text, task["original_block"])
    except GenerationOutputError:
        row["failure_code"] = "invalid_output"
        return row
    block = parsed.model_dump(mode="json")
    row["schema_valid"] = True
    row["replacement"] = block
    row["checks"] = score_parsed(task, block)
    return row


def summarize(rows: list[dict[str, Any]], key: str | None = None) -> dict[str, Any]:
    def aggregate(subset: list[dict[str, Any]]) -> dict[str, Any]:
        total = len(subset)
        ok = [row for row in subset if row["ok"]]
        schema = [row for row in subset if row["schema_valid"]]
        passed = [row for row in schema if row["checks"]["passed"]]
        coverages = [row["checks"]["keyword_coverage"] for row in schema]
        feature_coverages = [row["checks"]["feature_coverage"] for row in schema]
        latencies = [row["latency_ms"] for row in ok if row["latency_ms"] is not None]
        completion = [row["completion_tokens"] for row in ok if row["completion_tokens"] is not None]
        failures: dict[str, int] = {}
        for row in subset:
            if row["failure_code"]:
                failures[row["failure_code"]] = failures.get(row["failure_code"], 0) + 1
        return {
            "calls": total,
            "service_ok": len(ok),
            "schema_valid": len(schema),
            "schema_pass_rate": round(len(schema) / total, 6) if total else 0.0,
            "automatic_passed": len(passed),
            "automatic_pass_rate": round(len(passed) / total, 6) if total else 0.0,
            "mean_keyword_coverage": round(sum(coverages) / len(coverages), 6) if coverages else 0.0,
            "mean_feature_coverage": round(sum(feature_coverages) / len(feature_coverages), 6) if feature_coverages else 0.0,
            "keyword_covered_calls": sum(1 for value in coverages if value > 0),
            "forbidden_free_calls": sum(1 for row in schema if not row["checks"]["forbidden_found"]),
            "placeholder_free_calls": sum(1 for row in schema if not row["checks"]["placeholder_found"]),
            "changed_calls": sum(1 for row in schema if row["checks"]["changed"]),
            "mean_latency_ms": round(sum(latencies) / len(latencies), 2) if latencies else None,
            "mean_completion_tokens": round(sum(completion) / len(completion), 2) if completion else None,
            "failures": failures,
        }

    groups: dict[str, Any] = {"all": aggregate(rows)}
    if key is None:
        return groups
    values = sorted({row[key] for row in rows})
    for value in values:
        groups[str(value)] = aggregate([row for row in rows if row[key] == value])
    return groups


def load_snapshot(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict) or value.get("schema_version") != "q5-generation-model-snapshot-v1":
        raise ValueError("invalid model snapshot")
    fingerprint = value.get("weight_sha256")
    if not isinstance(fingerprint, str) or len(fingerprint) != 64:
        raise ValueError("invalid model fingerprint")
    return value


def verify_pinned_inputs(split: str, dataset_path: Path, snapshot_path: Path, dataset: dict[str, Any],
                         snapshot: dict[str, Any]) -> None:
    for source in [dataset["sources"]["q3_dataset"], *dataset["sources"]["q3_results"].values()]:
        source_path = ROOT / source["path"]
        if not source_path.is_file() or sha256_file(source_path) != source["sha256"]:
            raise ValueError("evaluation source digest mismatch")
    if snapshot.get("weight_sha256") != FROZEN_WEIGHT_SHA256:
        raise ValueError("model snapshot is not the frozen Q5 model")
    if snapshot_path.resolve() != DEFAULT_SNAPSHOT.resolve() or sha256_file(snapshot_path) != FROZEN_SNAPSHOT_SHA256:
        raise ValueError("model snapshot is not the pinned Q5 snapshot")
    if split == "test":
        if dataset_path.resolve() != DEFAULT_DATASET.resolve() or sha256_file(dataset_path) != FROZEN_DATASET_SHA256:
            raise ValueError("frozen test dataset digest mismatch")


def rescore_result(result: dict[str, Any], dataset: dict[str, Any]) -> dict[str, Any]:
    tasks = {task["id"]: task for task in dataset["tasks"]}
    rows = result["tasks"]
    for row in rows:
        task = tasks.get(row.get("task_id"))
        if task is None:
            raise ValueError("result task is not in the frozen dataset")
        if row.get("schema_valid") and isinstance(row.get("replacement"), dict):
            row["checks"] = score_parsed(task, row["replacement"])
        else:
            row["checks"] = None
    return {
        "all": summarize(rows)["all"],
        "by_mode": summarize(rows, "mode"),
        "by_target_type": summarize(rows, "target_type"),
        "by_mode_target_type": {
            mode: summarize([row for row in rows if row["mode"] == mode], "target_type")
            for mode in MODES
        },
    }


def run(split: str, dataset_path: Path, snapshot_path: Path, generation_url: str,
        fingerprint: str, max_new_tokens: int, output: Path, final_acceptance: bool) -> dict[str, Any]:
    if final_acceptance and split != "test":
        raise ValueError("final acceptance is only valid for the frozen test split")
    if split == "test":
        canonical = RESULTS_DIR / "q5-eval-test.json"
        if not final_acceptance:
            raise ValueError("frozen test split requires final acceptance")
        if output.resolve() != canonical.resolve():
            raise ValueError("frozen test output must use the canonical path")
        if output.exists():
            raise ValueError("refusing to overwrite frozen test result")
    dataset = json.loads(dataset_path.read_text(encoding="utf-8"))
    snapshot = load_snapshot(snapshot_path)
    verify_pinned_inputs(split, dataset_path, snapshot_path, dataset, snapshot)
    if not fingerprint:
        fingerprint = snapshot["weight_sha256"]
    if fingerprint != snapshot["weight_sha256"] or fingerprint != FROZEN_WEIGHT_SHA256:
        raise ValueError("fingerprint does not match frozen model snapshot")
    tasks = [task for task in dataset["tasks"] if task["split"] == split]
    expected = {"dev": 10, "test": 20}[split]
    if len(tasks) != expected:
        raise ValueError(f"Expected {expected} tasks for {split}, got {len(tasks)}")
    settings = Settings(page_generation_url=generation_url, page_generation_fingerprint=fingerprint,
                        page_generation_max_new_tokens=max_new_tokens)
    client = GenerationClient(settings)
    health = client.health()
    rows = []
    for task in tasks:
        for mode in MODES:
            rows.append(evaluate_task(task, mode, client, max_new_tokens))
    result = {
        "schema_version": "q5-generation-eval-results-v1",
        "generated_at": utc_now(),
        "split": split,
        "frozen_test_split": split == "test",
        "final_acceptance": bool(final_acceptance),
        "dataset": {"path": str(dataset_path.relative_to(ROOT)) if dataset_path.is_relative_to(ROOT) else str(dataset_path),
                    "sha256": sha256_file(dataset_path), "schema_version": dataset.get("schema_version")},
        "model_snapshot": {"path": str(snapshot_path.relative_to(ROOT)) if snapshot_path.is_relative_to(ROOT) else str(snapshot_path),
                           "sha256": sha256_file(snapshot_path), "model_fingerprint": fingerprint},
        "generation_service": {"url": generation_url, **health},
        "settings": {"max_new_tokens": max_new_tokens, "modes": list(MODES), "target_types": list(TARGET_TYPES)},
        "host": {"python": platform.python_version(), "platform": platform.platform()},
        "summary": {
            "overall": summarize(rows)["all"],
            "by_mode": summarize(rows, "mode"),
            "by_target_type": summarize(rows, "target_type"),
            "by_mode_target_type": {
                mode: summarize([row for row in rows if row["mode"] == mode], "target_type")
                for mode in MODES
            },
        },
        "tasks": rows,
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    temp = output.with_suffix(output.suffix + ".tmp")
    temp.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(output)
    return result


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Evaluate Q5 local block generation")
    parser.add_argument("--split", choices=["dev", "test"], default="dev")
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--snapshot", type=Path, default=DEFAULT_SNAPSHOT)
    parser.add_argument("--generation-url", default="http://127.0.0.1:9312")
    parser.add_argument("--fingerprint", default="")
    parser.add_argument("--max-new-tokens", type=int, default=512)
    parser.add_argument("--output", type=Path, default=None)
    parser.add_argument("--final-acceptance", action="store_true")
    args = parser.parse_args(argv)
    if not 1 <= args.max_new_tokens <= 1024:
        parser.error("max-new-tokens must be between 1 and 1024")
    return args


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    if args.split == "dev" and args.final_acceptance:
        print("--final-acceptance is only valid for the frozen test split", file=sys.stderr)
        return 2
    if args.split == "test" and not args.final_acceptance:
        print("Frozen test split requires --final-acceptance", file=sys.stderr)
        return 2
    default_output = RESULTS_DIR / f"q5-eval-{args.split}.json"
    output = args.output or default_output
    if args.split == "test":
        canonical = RESULTS_DIR / "q5-eval-test.json"
        if output.resolve() != canonical.resolve():
            print(f"Frozen test output must use the canonical path: {canonical}", file=sys.stderr)
            return 2
        if canonical.exists():
            print(f"Refusing to overwrite frozen test result: {canonical}", file=sys.stderr)
            return 2
    try:
        result = run(args.split, args.dataset, args.snapshot, args.generation_url, args.fingerprint,
                     args.max_new_tokens, output, args.final_acceptance)
    except (GenerationFailure, OSError, ValueError) as exc:
        print(f"Q5 evaluation failed: {exc.__class__.__name__}", file=sys.stderr)
        return 1
    print(json.dumps({"output": str(output), "split": args.split, "summary": result["summary"]["overall"]},
                     ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
