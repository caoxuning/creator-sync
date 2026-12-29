"""Frozen Q5 evaluation dataset and pure scoring checks (no model load)."""
from __future__ import annotations

import copy
import json
import sys
import unittest
from pathlib import Path

PILOT_DIR = Path(__file__).resolve().parents[1]
ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(PILOT_DIR))
sys.path.insert(0, str(ROOT / "apps" / "api"))

import build_evaluation_dataset as builder  # noqa: E402
import evaluate_q5 as ev  # noqa: E402
from app.page_schemas import PageContent  # noqa: E402


class DatasetTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.path = PILOT_DIR / "evaluation" / "dataset.json"
        cls.dataset = json.loads(cls.path.read_text(encoding="utf-8"))
        cls.q3 = json.loads((ROOT / "scripts/embedding-pilot/evaluation/dataset.json").read_text(encoding="utf-8"))
        cls.q3_results = {
            split: json.loads((ROOT / "scripts/embedding-pilot/results" / f"q3-q4-eval-{split}.json").read_text(encoding="utf-8"))
            for split in ("dev", "test")
        }

    def test_dataset_is_reproducible_from_frozen_sources(self):
        rebuilt = builder.build()
        self.assertEqual(rebuilt, self.dataset)
        self.assertEqual(self.dataset["schema_version"], "q5-generation-eval-v1")
        self.assertEqual(len(self.dataset["tasks"]), 30)
        self.assertEqual(self.dataset["splits"], {"dev": 10, "test": 20})
        for source in [self.dataset["sources"]["q3_dataset"], *self.dataset["sources"]["q3_results"].values()]:
            self.assertEqual(ev.sha256_file(ROOT / source["path"]), source["sha256"])

    def test_split_counts_target_types_and_unique_ids(self):
        tasks = self.dataset["tasks"]
        self.assertEqual(len({task["id"] for task in tasks}), 30)
        self.assertEqual(len({task["original_block"]["id"] for task in tasks}), 30)
        self.assertEqual(len({task["original_block"].get("media_id") for task in tasks if task["target_type"] == "image"}), 9)
        for split, expected in (("dev", {"heading": 4, "text": 3, "image": 3}),
                                ("test", {"heading": 7, "text": 7, "image": 6})):
            subset = [task for task in tasks if task["split"] == split]
            self.assertEqual(len(subset), self.dataset["splits"][split])
            counts = {kind: sum(1 for task in subset if task["target_type"] == kind) for kind in ("heading", "text", "image")}
            self.assertEqual(counts, expected)
            self.assertEqual(self.dataset["target_type_distribution"][split], expected)
        self.assertEqual(len([task for task in tasks if task["split"] == "dev"]) + len([task for task in tasks if task["split"] == "test"]), 30)

    def test_every_task_derives_first_query_evidence_for_both_modes(self):
        for task in self.dataset["tasks"]:
            self.assertEqual(task["original_block"]["type"], task["target_type"])
            self.assertTrue(task["instruction"].strip())
            self.assertTrue(task["check_keywords"])
            self.assertTrue(all(isinstance(kw, str) and kw for kw in task["check_keywords"]))
            PageContent.model_validate({"title": "校验", "blocks": [task["original_block"]]})
            q3_task = next(t for t in self.q3["splits"][task["split"]] if t["id"] == task["source_task_id"])
            docs = {doc["id"]: doc for doc in q3_task["documents"]}
            result = next(t for t in self.q3_results[task["split"]]["tasks"] if t["task_id"] == task["source_task_id"])
            self.assertEqual(task["query_id"], result["queries"][0]["query_id"])
            self.assertEqual(task["query"], result["queries"][0]["query"])
            for mode, q3_mode in (("lexical_baseline", "lexical"), ("hybrid", "hybrid")):
                expected_ids = [row["doc_id"] for row in result["queries"][0][q3_mode]["selected"]]
                # Builder keeps first occurrence order and Q3 selections are already unique.
                self.assertEqual(task["selected_doc_ids"][mode], expected_ids)
                items = task["evidence"][mode]
                self.assertEqual([item["id"] for item in items], expected_ids)
                for item in items:
                    doc = docs[item["id"]]
                    self.assertEqual(item, {"id": doc["id"], "kind": doc["kind"], "title": doc["title"], "text": doc["text"]})
                    self.assertNotIn("asset", item)

    def test_score_parsed_reports_keywords_forbidden_and_identity(self):
        task = copy.deepcopy(self.dataset["tasks"][0])
        block = copy.deepcopy(task["original_block"])
        block["text"] = "空标题"
        self.assertEqual(ev.score_parsed(task, block)["keyword_coverage"], 0.0)
        self.assertFalse(ev.score_parsed(task, block)["passed"])
        block["text"] = "露营灯：暖光照明与防水灯罩"
        checks = ev.score_parsed(task, block)
        self.assertTrue(checks["passed"] and checks["changed"] and checks["keyword_coverage"] == 1.0)
        self.assertEqual(checks["forbidden_found"], [])
        self.assertEqual(checks["placeholder_found"], [])
        block["text"] += " 国家级认证"
        checks = ev.score_parsed(task, block)
        self.assertEqual(checks["forbidden_found"], ["国家级认证"])
        self.assertFalse(checks["passed"])
        block = copy.deepcopy(task["original_block"])
        block["id"] = "00000000-0000-4000-8000-000000000000"
        self.assertFalse(ev.score_parsed(task, block)["same_id"])
        image_task = copy.deepcopy(next(t for t in self.dataset["tasks"] if t["target_type"] == "image"))
        image = copy.deepcopy(image_task["original_block"])
        image["kind"] = "upload"
        self.assertFalse(ev.score_parsed(image_task, image)["image_reference_unchanged"])
        self.assertEqual(ev.output_text({"type": "image", "alt": "图", "caption": "说明"}), "图 说明")

    def test_score_parsed_requires_target_content_change_feature_coverage_and_no_placeholders(self):
        task = copy.deepcopy(next(t for t in self.dataset["tasks"] if t["target_type"] == "text"))
        original = copy.deepcopy(task["original_block"])
        domain_only = {**original, "text": task["domain"]}
        checks = ev.score_parsed(task, domain_only)
        self.assertTrue(checks["domain_matched"])
        self.assertTrue(checks["changed"])
        self.assertEqual(checks["feature_matches"], [])
        self.assertEqual(checks["feature_coverage"], 0.0)
        self.assertFalse(checks["passed"])
        full_text = "：".join(task["check_keywords"])
        task["original_block"] = {**original, "text": full_text}
        unchanged = ev.score_parsed(task, copy.deepcopy(task["original_block"]))
        self.assertFalse(unchanged["changed"])
        self.assertTrue(unchanged["keyword_coverage"] == 1.0)
        self.assertFalse(unchanged["passed"])
        placeholder = {**original, "text": full_text + "，长宽高分别为X厘米"}
        checks = ev.score_parsed(task, placeholder)
        self.assertEqual(checks["placeholder_found"], ["X厘米"])
        self.assertFalse(checks["passed"])
        heading = copy.deepcopy(next(t for t in self.dataset["tasks"] if t["target_type"] == "heading"))
        shortened = {**heading["original_block"], "text": heading["domain"]}
        self.assertTrue(ev.score_parsed(heading, shortened)["passed"])
        level_only = {**heading["original_block"], "level": 3}
        self.assertFalse(ev.score_parsed(heading, level_only)["changed"])

    def test_test_split_guard_refuses_without_final_acceptance_and_dev_final_flag(self):
        self.assertEqual(ev.main(["--split", "test"]), 2)
        self.assertEqual(ev.main(["--split", "dev", "--final-acceptance"]), 2)
        self.assertEqual(ev.main(["--split", "test", "--final-acceptance", "--output", "/tmp/q5-other.json"]), 2)
        self.assertEqual(builder.main(), 2)

    def test_rescore_result_recomputes_strict_checks_without_model_calls(self):
        task = next(t for t in self.dataset["tasks"] if t["target_type"] == "text")
        result = {"tasks": [{"task_id": task["id"], "mode": "hybrid", "target_type": task["target_type"],
                             "ok": True, "schema_valid": True, "failure_code": None,
                             "latency_ms": 1, "completion_tokens": 1,
                             "replacement": {**task["original_block"], "text": task["domain"]},
                             "checks": {"passed": True, "keyword_coverage": 1.0, "changed": True,
                                         "feature_coverage": 1.0}}]}
        summary = ev.rescore_result(result, self.dataset)
        self.assertEqual(summary["all"]["automatic_passed"], 0)
        self.assertEqual(result["tasks"][0]["checks"]["feature_coverage"], 0.0)


if __name__ == "__main__":
    unittest.main()
