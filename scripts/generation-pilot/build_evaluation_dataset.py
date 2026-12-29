#!/usr/bin/env python3
"""Derive the frozen Q5 evaluation dataset from the Q3/Q4 fixed dataset and results.

The 30 tasks (10 dev / 20 test) reuse the Q3/Q4 task requirements and the
selected evidence lists from each task's first query under both retrieval
modes. Target block types are distributed deterministically (dev 4/3/3,
test 7/7/6). No real or private workspace data is used.
"""
from __future__ import annotations

import hashlib
import json
import re
import uuid
from pathlib import Path

PILOT_DIR = Path(__file__).resolve().parent
ROOT = PILOT_DIR.parents[1]
Q3_DATASET = ROOT / "scripts/embedding-pilot/evaluation/dataset.json"
Q3_RESULTS = {
    "dev": ROOT / "scripts/embedding-pilot/results/q3-q4-eval-dev.json",
    "test": ROOT / "scripts/embedding-pilot/results/q3-q4-eval-test.json",
}
OUTPUT = PILOT_DIR / "evaluation" / "dataset.json"
TYPE_PATTERNS = {
    "dev": ["heading", "text", "image", "heading", "text", "image", "heading", "text", "image", "heading"],
    "test": ["heading", "text", "image", "heading", "text", "image", "heading", "text", "image",
             "heading", "text", "image", "heading", "text", "image", "heading", "text", "image",
             "heading", "text"],
}
FORBIDDEN_KEYWORDS = ["国家级认证", "100%防水", "永久保修", "全网最低价", "第一品牌", "绝对安全"]


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def feature_terms(specification: str) -> list[str]:
    match = re.search(r"重点呈现([^，。]+)", specification)
    if not match:
        return []
    parts = [part.strip() for part in re.split(r"[与和、及]", match.group(1)) if part.strip()]
    return parts[:2]


def evidence_for(result: dict, documents: dict[str, dict], mode: str) -> list[dict]:
    selected = result["queries"][0][mode]["selected"]
    items: list[dict] = []
    seen: set[str] = set()
    for row in selected:
        doc_id = row["doc_id"]
        if doc_id in seen:
            continue
        seen.add(doc_id)
        doc = documents.get(doc_id)
        if doc is None:
            raise ValueError(f"Missing Q3 document {doc_id} in {result['task_id']}")
        items.append({"id": doc_id, "kind": doc["kind"], "title": doc["title"], "text": doc["text"]})
    if not items:
        raise ValueError(f"No evidence selected for {result['task_id']} {mode}")
    return items


def target_block(task_id: str, domain: str, target_type: str) -> tuple[dict, str]:
    identifier = str(uuid.uuid5(uuid.NAMESPACE_URL, f"q5-eval:{task_id}:block"))
    if target_type == "heading":
        block = {"id": identifier, "type": "heading", "text": f"{domain}产品详情", "level": 2}
        instruction = (f"请依据可用证据改写标题，使其简洁准确，保留商品名称「{domain}」，"
                       "去掉空泛表达，不要编造证据之外的信息。")
    elif target_type == "text":
        block = {"id": identifier, "type": "text",
                 "text": f"本页用于展示{domain}的主要信息，请结合任务要求与已确认资料进行介绍。"}
        instruction = (f"请依据可用证据改写这段正文，突出已确认的产品特点与使用场景，"
                       f"保留「{domain}」等关键信息，不得编造证据之外的事实。")
    else:
        media_id = str(uuid.uuid5(uuid.NAMESPACE_URL, f"q5-eval:{task_id}:media"))
        block = {"id": identifier, "type": "image", "kind": "shared", "media_id": media_id,
                 "alt": f"{domain}参考图", "caption": "展示产品外观与使用场景"}
        instruction = (f"请依据可用证据改写图片的替代文本和说明，准确描述{domain}的外观与使用场景，"
                       "必须保持 kind 与 media_id 不变，不要编造证据之外的事实。")
    return block, instruction


def build() -> dict:
    dataset = json.loads(Q3_DATASET.read_text(encoding="utf-8"))
    split_tasks = dataset["splits"]
    results = {split: json.loads(path.read_text(encoding="utf-8")) for split, path in Q3_RESULTS.items()}
    tasks: list[dict] = []
    for split in ("dev", "test"):
        source_tasks = split_tasks[split]
        result_by_id = {task["task_id"]: task for task in results[split]["tasks"]}
        pattern = TYPE_PATTERNS[split]
        if len(pattern) != len(source_tasks):
            raise ValueError(f"Type pattern length mismatch for {split}")
        for index, source in enumerate(source_tasks):
            task_id = source["id"]
            result = result_by_id.get(task_id)
            if result is None:
                raise ValueError(f"Missing Q3 result for {task_id}")
            documents = {doc["id"]: doc for doc in source["documents"]}
            target_type = pattern[index]
            block, instruction = target_block(task_id, source["domain"], target_type)
            terms = feature_terms(source["specification"])
            keywords = [source["domain"], *terms]
            evidence = {
                "lexical_baseline": evidence_for(result, documents, "lexical"),
                "hybrid": evidence_for(result, documents, "hybrid"),
            }
            tasks.append({
                "id": f"q5-{task_id}",
                "split": split,
                "source_task_id": task_id,
                "query_id": result["queries"][0]["query_id"],
                "query": result["queries"][0]["query"],
                "domain": source["domain"],
                "title": source["title"],
                "specification": source["specification"],
                "shared_requirements": source["shared_requirements"],
                "target_type": target_type,
                "instruction": instruction,
                "original_block": block,
                "check_keywords": keywords,
                "forbidden_keywords": list(FORBIDDEN_KEYWORDS),
                "evidence": evidence,
                "selected_doc_ids": {
                    "lexical_baseline": [item["id"] for item in evidence["lexical_baseline"]],
                    "hybrid": [item["id"] for item in evidence["hybrid"]],
                },
            })
    for split in ("dev", "test"):
        subset = [task for task in tasks if task["split"] == split]
        counts = {kind: sum(1 for task in subset if task["target_type"] == kind)
                  for kind in ("heading", "text", "image")}
        expected = {"dev": {"heading": 4, "text": 3, "image": 3},
                    "test": {"heading": 7, "text": 7, "image": 6}}[split]
        if counts != expected:
            raise ValueError(f"Target type distribution mismatch for {split}: {counts}")
    return {
        "schema_version": "q5-generation-eval-v1",
        "created_at": "2026-12-28",
        "description": "Q5 local block generation automatic checks; derived from frozen Q3/Q4 evaluation tasks and first-query evidence.",
        "sources": {
            "q3_dataset": {"path": str(Q3_DATASET.relative_to(ROOT)), "sha256": sha256_file(Q3_DATASET)},
            "q3_results": {split: {"path": str(path.relative_to(ROOT)), "sha256": sha256_file(path)}
                           for split, path in Q3_RESULTS.items()},
        },
        "splits": {"dev": 10, "test": 20},
        "target_type_distribution": {"dev": {"heading": 4, "text": 3, "image": 3},
                                      "test": {"heading": 7, "text": 7, "image": 6}},
        "tasks": tasks,
    }


def main() -> int:
    if OUTPUT.exists():
        print(f"Refusing to overwrite existing frozen dataset: {OUTPUT}")
        return 2
    value = build()
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {OUTPUT} with {len(value['tasks'])} tasks")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
