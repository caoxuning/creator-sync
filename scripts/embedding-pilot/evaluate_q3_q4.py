#!/usr/bin/env python3
"""Evaluate Q3 hybrid retrieval + Q4 selection on the fixed evaluation dataset.

Runs with the business venv (Pydantic/SQLAlchemy) and talks only to the local
loopback Q2 embedding service:
  .venv/bin/python scripts/embedding-pilot/evaluate_q3_q4.py \
      --split dev --embedding-url http://127.0.0.1:9311 --output scripts/embedding-pilot/results/q3-q4-eval-dev.json

The test split is frozen: it requires --final-acceptance and is meant to be
run exactly once at final acceptance after any dev-only tuning.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import mimetypes
import platform
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from typing import Any

PILOT_DIR = Path(__file__).resolve().parent
ROOT = PILOT_DIR.parents[1]
API_DIR = ROOT / "apps" / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))
if str(PILOT_DIR) not in sys.path:
    sys.path.insert(0, str(PILOT_DIR))

from app.config import Settings  # noqa: E402
from app.evidence_embedding_client import (  # noqa: E402
    DEFAULT_MODEL_FINGERPRINT, EmbeddingClient, EXPECTED_DIMENSION, MAX_IMAGE_REQUEST_BYTES,
)
from app.evidence_schemas import EvidenceItem  # noqa: E402
from app.services import evidence_selection  # noqa: E402
from app.services.task_evidence import tokens  # noqa: E402

DEFAULT_DATASET = PILOT_DIR / "evaluation" / "dataset.json"
MIME_BY_SUFFIX = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def sha256_text(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def build_candidates(task: dict[str, Any]) -> tuple[list[EvidenceItem], dict[str, dict[str, Any]]]:
    items: list[EvidenceItem] = []
    metadata: dict[str, dict[str, Any]] = {}
    for doc in task["documents"]:
        if doc["kind"] == "text":
            item = EvidenceItem(id=doc["id"], kind="text", title=doc["title"], text=doc["text"],
                                source_version=1, media_id=None, media_kind=None, score=0.0)
            metadata[item.id] = {"kind": "text", "content_sha256": sha256_text(doc["text"]), "text": doc["text"]}
        else:
            path = ROOT / doc["asset"]
            data = path.read_bytes()
            digest = hashlib.sha256(data).hexdigest()
            item = EvidenceItem(id=doc["id"], kind="image", title=doc["title"], text=doc["text"],
                                source_version=1, media_id=uuid.uuid5(uuid.NAMESPACE_URL, f"eval:{doc['id']}"),
                                media_kind="upload", score=0.0)
            metadata[item.id] = {"kind": "image", "content_sha256": digest, "data": data,
                                 "mime_type": MIME_BY_SUFFIX[path.suffix.lower()], "asset": doc["asset"]}
        items.append(item)
    return sorted(items, key=lambda item: item.id), metadata


def batched_images(images: list[tuple[bytes, str]], *, max_count: int = 8,
                   max_bytes: int = MAX_IMAGE_REQUEST_BYTES) -> list[list[tuple[bytes, str]]]:
    batches: list[list[tuple[bytes, str]]] = []
    batch: list[tuple[bytes, str]] = []
    raw_bytes = 0
    for image in images:
        length = len(image[0])
        if batch and (len(batch) >= max_count or raw_bytes + length > max_bytes):
            batches.append(batch)
            batch = []
            raw_bytes = 0
        batch.append(image)
        raw_bytes += length
    if batch:
        batches.append(batch)
    return batches


def encode_batches(client: EmbeddingClient, texts: list[str], images: list[tuple[bytes, str]]) -> tuple[dict[str, list[float]], dict[str, list[float]]]:
    text_vectors: dict[str, list[float]] = {}
    image_vectors: dict[str, list[float]] = {}
    for start in range(0, len(texts), 32):
        batch = texts[start:start + 32]
        vectors, _ = client.embed_texts(batch, index=True)
        for text, vector in zip(batch, vectors):
            text_vectors[sha256_text(text)] = vector
    for batch in batched_images(images):
        vectors, _ = client.embed_images(batch)
        for (data, _), vector in zip(batch, vectors):
            image_vectors[hashlib.sha256(data).hexdigest()] = vector
    return text_vectors, image_vectors


def mean(values: list[float]) -> float:
    return round(sum(values) / len(values), 6) if values else 0.0


def recall(expected: list[str], top: list[str]) -> float:
    return round(len(set(expected) & set(top)) / len(expected), 6) if expected else 0.0


def reciprocal_rank(expected: list[str], ranking: list[str]) -> float:
    for index, identifier in enumerate(ranking, 1):
        if identifier in expected:
            return round(1.0 / index, 6)
    return 0.0


def coverage_ratio(requirement_tokens: set[str], selected: list[EvidenceItem], metadata: dict[str, dict[str, Any]]) -> tuple[int, int, float]:
    covered: set[str] = set()
    for item in selected:
        covered.update(tokens(item.text) & requirement_tokens)
    total = len(requirement_tokens)
    return len(covered), total, round(len(covered) / total, 6) if total else 0.0


def evaluate_task(task: dict[str, Any], client: EmbeddingClient, settings: Settings,
                  text_pool: dict[str, list[float]], image_pool: dict[str, list[float]]) -> dict[str, Any]:
    items, metadata = build_candidates(task)
    requirement_texts = [task["title"], task["specification"], task.get("shared_requirements", "")]
    requirement_tokens: set[str] = set()
    for text in requirement_texts:
        if text:
            requirement_tokens.update(tokens(text))
    budget = int(task.get("token_budget", 500))
    limit = int(task.get("limit", 4))
    query_texts = [query["q"] for query in task["queries"]]
    query_result = []
    query_vectors: dict[str, list[float]] = {}
    for start in range(0, len(query_texts), 32):
        batch = query_texts[start:start + 32]
        vectors, _ = client.embed_texts(batch, index=True)
        for text, vector in zip(batch, vectors):
            query_vectors[sha256_text(text)] = vector

    for query in task["queries"]:
        q = query["q"]
        query_tokens = tokens(q)
        query_vector = query_vectors[sha256_text(q)]
        lexical_scores = {}
        for item in items:
            overlap = query_tokens & tokens(item.text)
            lexical_scores[item.id] = round(len(overlap) / len(query_tokens), 6) if overlap else 0.0
        vector_scores = {}
        fused_scores = {}
        vectors_by_id = {}
        content_keys = {}
        included_ids = []
        for item in items:
            meta = metadata[item.id]
            vector = (text_pool[meta["content_sha256"]] if meta["kind"] == "text"
                      else image_pool[meta["content_sha256"]])
            vectors_by_id[item.id] = vector
            content_keys[item.id] = meta["content_sha256"]
            lexical = lexical_scores[item.id]
            cosine = round(evidence_selection.cosine_similarity(query_vector, vector), 6)
            vector_scores[item.id] = cosine
            fused = round(settings.evidence_hybrid_lexical_weight * lexical
                          + settings.evidence_hybrid_vector_weight * max(0.0, cosine), 6)
            fused_scores[item.id] = fused
            if lexical > 0 or cosine >= settings.evidence_vector_min_similarity:
                included_ids.append(item.id)
        lexical_ranking_ids = sorted([item.id for item in items if lexical_scores[item.id] > 0],
                                     key=lambda identifier: (-lexical_scores[identifier], identifier))
        fused_ranking_ids = sorted(included_ids, key=lambda identifier: (
            -fused_scores[identifier], -lexical_scores[identifier], -vector_scores[identifier], identifier))
        raw_rows = []
        for identifier in sorted([item.id for item in items], key=lambda value: (-fused_scores[value], -lexical_scores[value], value)):
            meta = metadata[identifier]
            raw_rows.append({
                "doc_id": identifier,
                "kind": meta["kind"],
                "content_sha256": meta["content_sha256"],
                "title": next(item.title for item in items if item.id == identifier),
                "lexical_score": lexical_scores[identifier],
                "vector_score": vector_scores[identifier],
                "fused_score": fused_scores[identifier],
                "included_in_hybrid": identifier in included_ids,
            })

        def apply_query_layer(ranking_ids: list[str], *, hybrid: bool) -> dict[str, Any]:
            by_id = {item.id: item for item in items}
            ranked = []
            for identifier in ranking_ids:
                source = by_id[identifier].model_copy(deep=True)
                source.lexical_score = lexical_scores[identifier]
                source.vector_score = vector_scores[identifier] if hybrid else None
                source.score = fused_scores[identifier] if hybrid else lexical_scores[identifier]
                ranked.append(source)
            keys = ({identifier: content_keys[identifier] for identifier in ranking_ids} if hybrid
                    else {identifier: content_keys[identifier] for identifier in ranking_ids if metadata[identifier]["kind"] == "text"})
            vectors = ({identifier: vectors_by_id[identifier] for identifier in ranking_ids} if hybrid else {})
            deduped, merged = evidence_selection.merge_near_duplicates(ranked, vectors_by_id=vectors,
                content_keys=keys, threshold=settings.evidence_near_duplicate_similarity)
            selected, used = evidence_selection.select_items(deduped, requirement_texts=requirement_texts,
                token_budget=budget, limit=limit, tokenize=tokens, empty_query=False)
            covered_count, requirement_count, coverage = coverage_ratio(requirement_tokens, selected, metadata)
            return {
                "raw_ranking": [item.id for item in ranked],
                "deduped_ranking": [item.id for item in deduped],
                "duplicates_merged": merged,
                "selected": [{
                    "doc_id": item.id,
                    "kind": item.kind,
                    "title": item.title,
                    "lexical_score": item.lexical_score,
                    "vector_score": item.vector_score,
                    "fused_score": item.score,
                    "estimated_tokens": item.estimated_tokens,
                    "selection_reason": item.selection_reason,
                    "merged_ids": item.merged_ids,
                    "duplicate_count": item.duplicate_count,
                } for item in selected],
                "used_tokens": used,
                "token_budget": budget,
                "coverage": {"covered_requirement_tokens": covered_count,
                             "total_requirement_tokens": requirement_count,
                             "ratio": coverage},
                "expected_ids": list(query["expected_ids"]),
                "recall_at_limit_raw": recall(query["expected_ids"], [item.id for item in ranked[:limit]]),
                "recall_at_limit_deduped": recall(query["expected_ids"], [item.id for item in deduped[:limit]]),
                "selected_recall": recall(query["expected_ids"], [item.id for item in selected]),
                "mrr_raw": reciprocal_rank(query["expected_ids"], [item.id for item in ranked]),
            }

        lexical = apply_query_layer(lexical_ranking_ids, hybrid=False)
        hybrid = apply_query_layer(fused_ranking_ids, hybrid=True)
        query_result.append({
            "query_id": query["id"],
            "query": q,
            "kind": query["kind"],
            "rationale": query["rationale"],
            "lexical": lexical,
            "hybrid": hybrid,
            "raw_scores": raw_rows,
        })
    return {
        "task_id": task["id"],
        "domain": task["domain"],
        "title": task["title"],
        "specification": task["specification"],
        "shared_requirements": task.get("shared_requirements", ""),
        "token_budget": budget,
        "limit": limit,
        "documents": [{"id": item.id, "kind": item.kind, "title": item.title,
                       "content_sha256": metadata[item.id]["content_sha256"],
                       "asset": metadata[item.id].get("asset")} for item in items],
        "queries": query_result,
    }


def summarize(tasks: list[dict[str, Any]]) -> dict[str, Any]:
    rows = [query for task in tasks for query in task["queries"]]
    def metrics(mode: str) -> dict[str, Any]:
        return {
            "mean_recall_at_limit_raw": mean([row[mode]["recall_at_limit_raw"] for row in rows]),
            "mean_recall_at_limit_deduped": mean([row[mode]["recall_at_limit_deduped"] for row in rows]),
            "mean_selected_recall": mean([row[mode]["selected_recall"] for row in rows]),
            "mean_coverage_ratio": mean([row[mode]["coverage"]["ratio"] for row in rows]),
            "mean_mrr_raw": mean([row[mode]["mrr_raw"] for row in rows]),
            "top1_hits": sum(1 for row in rows if row[mode]["raw_ranking"] and row[mode]["raw_ranking"][0] in row[mode]["expected_ids"]),
            "duplicates_merged_total": sum(row[mode]["duplicates_merged"] for row in rows),
        }
    summary = {"tasks": len(tasks), "queries": len(rows),
               "documents": sum(len(task["documents"]) for task in tasks),
               "image_documents": sum(1 for task in tasks for doc in task["documents"] if doc["kind"] == "image"),
               "lexical": metrics("lexical"), "hybrid": metrics("hybrid")}
    for kind in ("exact", "semantic", "semantic-image"):
        subset = [row for row in rows if row["kind"] == kind]
        if subset:
            summary["by_kind_" + kind] = {
                "queries": len(subset),
                "lexical_recall_at_limit_raw": mean([row["lexical"]["recall_at_limit_raw"] for row in subset]),
                "hybrid_recall_at_limit_raw": mean([row["hybrid"]["recall_at_limit_raw"] for row in subset]),
                "lexical_selected_recall": mean([row["lexical"]["selected_recall"] for row in subset]),
                "hybrid_selected_recall": mean([row["hybrid"]["selected_recall"] for row in subset]),
            }
    summary["hybrid_selected_better_tasks"] = sum(
        1 for task in tasks
        if mean([q["hybrid"]["selected_recall"] for q in task["queries"]])
        > mean([q["lexical"]["selected_recall"] for q in task["queries"]]))
    return summary


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Q3/Q4 fixed retrieval evaluation")
    parser.add_argument("--split", choices=["dev", "test"], required=True)
    parser.add_argument("--final-acceptance", action="store_true",
                        help="required once for the frozen test split final acceptance run")
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--embedding-url", default="http://127.0.0.1:9311")
    parser.add_argument("--fingerprint", default=DEFAULT_MODEL_FINGERPRINT)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--lexical-weight", type=float, default=0.5)
    parser.add_argument("--vector-weight", type=float, default=0.5)
    parser.add_argument("--min-similarity", type=float, default=0.25)
    parser.add_argument("--near-duplicate-similarity", type=float, default=0.97)
    args = parser.parse_args(argv)
    if args.split == "test" and not args.final_acceptance:
        parser.error("test split is frozen; pass --final-acceptance only for the single final acceptance run")
    return args


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    dataset_path = args.dataset.expanduser().resolve()
    dataset_bytes = dataset_path.read_bytes()
    dataset = json.loads(dataset_bytes)
    if dataset.get("schema_version") != "q3-q4-eval-v1" or args.split not in dataset.get("splits", {}):
        raise SystemExit("invalid evaluation dataset")
    tasks = dataset["splits"][args.split]
    settings = Settings(
        evidence_embedding_url=args.embedding_url,
        evidence_embedding_fingerprint=args.fingerprint,
        evidence_hybrid_lexical_weight=args.lexical_weight,
        evidence_hybrid_vector_weight=args.vector_weight,
        evidence_vector_min_similarity=args.min_similarity,
        evidence_near_duplicate_similarity=args.near_duplicate_similarity,
    )
    client = EmbeddingClient(settings)
    health = client.health()
    texts: dict[str, str] = {}
    images: dict[str, tuple[bytes, str]] = {}
    for task in tasks:
        _, metadata = build_candidates(task)
        for meta in metadata.values():
            if meta["kind"] == "text":
                texts.setdefault(meta["content_sha256"], meta["text"])
            else:
                images.setdefault(meta["content_sha256"], (meta["data"], meta["mime_type"]))
    text_pool, image_pool = encode_batches(client, list(texts.values()), list(images.values()))
    results = [evaluate_task(task, client, settings, text_pool, image_pool) for task in tasks]
    summary = summarize(results)
    output = {
        "schema_version": "q3-q4-eval-results-v1",
        "generated_at": utc_now(),
        "split": args.split,
        "frozen_test_split": args.split == "test",
        "dataset": {"path": str(dataset_path.relative_to(ROOT)), "sha256": hashlib.sha256(dataset_bytes).hexdigest(),
                    "schema_version": dataset["schema_version"]},
        "embedding_service": {**health, "url": args.embedding_url},
        "settings": {
            "lexical_weight": args.lexical_weight,
            "vector_weight": args.vector_weight,
            "min_similarity": args.min_similarity,
            "near_duplicate_similarity": args.near_duplicate_similarity,
            "expected_dimension": EXPECTED_DIMENSION,
        },
        "host": {"python": platform.python_version(), "platform": platform.platform()},
        "summary": summary,
        "tasks": results,
    }
    output_path = args.output.expanduser()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(output, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps({"split": args.split, "output": str(output_path), "summary": summary}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
