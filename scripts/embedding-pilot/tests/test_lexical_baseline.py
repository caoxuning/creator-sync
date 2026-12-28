"""Offline regressions for the Q1-equivalent lexical baseline used only in the pilot."""
from __future__ import annotations

import ast
import hashlib
import re
import sys
import unittest
from pathlib import Path

PILOT_DIR = Path(__file__).resolve().parents[1]
ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(PILOT_DIR))

import lexical_baseline as lb  # noqa: E402
import pilot_core as pc  # noqa: E402


def load_q1_tokens():
    source = (ROOT / "apps/api/app/services/task_evidence.py").read_text(encoding="utf-8")
    tree = ast.parse(source)
    function = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == "tokens")
    module = ast.Module(body=[function], type_ignores=[])
    ast.fix_missing_locations(module)
    namespace = {"re": re}
    exec(compile(module, "task_evidence.py", "exec"), namespace)
    constants = {}
    for node in tree.body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            if node.targets[0].id in {"MAX_TEXT", "TEXT_OVERLAP", "MAX_CANDIDATES", "MAX_TITLE"}:
                constants[node.targets[0].id] = ast.literal_eval(node.value)
    return namespace["tokens"], constants


class TokenParityTests(unittest.TestCase):
    def test_constants_match_q1_task_evidence(self):
        _, constants = load_q1_tokens()
        self.assertEqual(lb.MAX_TEXT, constants["MAX_TEXT"])
        self.assertEqual(lb.TEXT_OVERLAP, constants["TEXT_OVERLAP"])
        self.assertEqual(lb.MAX_CANDIDATES, constants["MAX_CANDIDATES"])
        self.assertEqual(lb.MAX_TITLE, constants["MAX_TITLE"])

    def test_tokens_match_q1_for_mixed_chinese_ascii_inputs(self):
        q1_tokens, _ = load_q1_tokens()
        samples = [
            "户外露营的帐篷",
            "周三下午 3D 打印机 demo-tent-light-reference.jpg",
            "Tent CAMPING 2026",
            "白瓷杯碟、红茶与书",
            "a b c 12 abc123",
            "",
        ]
        for sample in samples:
            with self.subTest(sample=sample):
                self.assertEqual(lb.tokens(sample), q1_tokens(sample))

    def test_tokens_known_values(self):
        self.assertEqual(lb.tokens("demo-tent-light-reference.jpg"), {"demo", "tent", "light", "reference", "jpg"})
        self.assertEqual(lb.tokens("Tent 3D 2026"), {"tent", "3d", "2026"})
        chinese = lb.tokens("帐篷")
        self.assertEqual(chinese, {"帐", "篷", "帐篷"})


class ChunkingTests(unittest.TestCase):
    def test_chunk_bounds_match_q1_loop(self):
        self.assertEqual(lb.chunk_bounds(""), [])
        self.assertEqual(lb.chunk_bounds("a" * 2000), [(0, 2000)])
        self.assertEqual(lb.chunk_bounds("a" * 2001), [(0, 2000), (1800, 2001)])
        self.assertEqual(lb.chunk_bounds("a" * 3600), [(0, 2000), (1800, 3600)])
        chunks = lb.chunk_text("a" * 2001)
        self.assertEqual(chunks[0], "a" * 2000)
        self.assertEqual(len(chunks[1]), 201)
        self.assertEqual(len(chunks[0]) - lb.TEXT_OVERLAP, 1800)


class LexicalSearchTests(unittest.TestCase):
    def items(self):
        return [
            {"id": "image.pilot.demo-tent-light-reference.jpg", "text": "demo-tent-light-reference.jpg", "title": "demo-tent-light-reference.jpg", "kind": "image"},
            {"id": "image.pilot.demo-mug-daily-reference.jpg", "text": "demo-mug-daily-reference.jpg", "title": "demo-mug-daily-reference.jpg", "kind": "image"},
            {"id": "image.pilot.demo-home-scene.jpg", "text": "demo-home-scene.jpg", "title": "demo-home-scene.jpg", "kind": "image"},
        ]

    def test_image_candidates_use_only_filename_as_text(self):
        candidates = lb.image_candidates([Path("/tmp/demo-tent-light-reference.jpg"), Path("/tmp/" + "x" * 200 + ".jpg")])
        self.assertEqual(candidates[0]["id"], "image.pilot.demo-tent-light-reference.jpg")
        self.assertEqual(candidates[0]["text"], "demo-tent-light-reference.jpg")
        self.assertEqual(len(candidates[1]["title"]), lb.MAX_TITLE)

    def test_q1_search_scores_overlap_ratio_and_filters_zero_for_nonempty_query(self):
        result = lb.q1_search("tent", self.items())
        self.assertEqual(result["total"], 1)
        self.assertEqual(result["items"][0]["id"], "image.pilot.demo-tent-light-reference.jpg")
        self.assertEqual(result["items"][0]["score"], 1.0)
        result = lb.q1_search("tent camping", self.items())
        self.assertEqual(result["items"][0]["score"], 0.5)
        result = lb.q1_search("帐篷", self.items())
        self.assertEqual(result["total"], 0)
        self.assertEqual(result["items"], [])

    def test_q1_search_ties_break_by_id_and_empty_query_returns_all(self):
        result = lb.q1_search("demo", self.items())
        self.assertEqual([row["id"] for row in result["items"]], sorted(row["id"] for row in self.items()))
        self.assertTrue(all(row["score"] == 1.0 for row in result["items"]))
        empty = lb.q1_search("", self.items())
        self.assertEqual(empty["total"], len(self.items()))
        self.assertTrue(all(row["score"] == 0.0 for row in empty["items"]))
        limited = lb.q1_search("", self.items(), limit=2)
        self.assertEqual(len(limited["items"]), 2)
        self.assertEqual(limited["total"], 3)

    def test_zero_filled_ranking_keeps_all_items_and_respects_limit(self):
        ranking = lb.zero_filled_ranking("tent camping", self.items())
        self.assertEqual(len(ranking), 3)
        self.assertEqual(ranking[0]["id"], "image.pilot.demo-tent-light-reference.jpg")
        self.assertEqual(ranking[0]["score"], 0.5)
        self.assertTrue(all(row["score"] == 0.0 for row in ranking[1:]))
        self.assertEqual([row["rank"] for row in ranking], [1, 2, 3])
        self.assertEqual(len(lb.zero_filled_ranking("tent", self.items(), limit=2)), 2)

    def test_rename_changes_q1_filename_match_but_not_content_key(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            original = Path(tmp) / "demo-tent-light-reference.jpg"
            renamed = Path(tmp) / "rand-8a7b.jpg"
            original.write_bytes(b"image-bytes")
            renamed.write_bytes(b"image-bytes")
            self.assertEqual(pc.build_image_asset(original)["content_key"], pc.build_image_asset(renamed)["content_key"])
            before = lb.q1_search("tent", lb.image_candidates([original]))
            after = lb.q1_search("tent", lb.image_candidates([renamed]))
            self.assertEqual(before["total"], 1)
            self.assertEqual(after["total"], 0)
            self.assertEqual(hashlib.sha256(original.read_bytes()).hexdigest(), hashlib.sha256(renamed.read_bytes()).hexdigest())


if __name__ == "__main__":
    unittest.main()
