"""Offline regressions for the pure function layer of the Q2 embedding pilot."""
from __future__ import annotations

import hashlib
import json
import math
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pilot_core as pc  # noqa: E402


def preprocessing_kwargs(**overrides):
    values = {
        "model_repo": "Qwen/Qwen3-VL-Embedding-2B",
        "model_revision": "9f2f7e710d6d81056aa5c0a4f04764fec6bb7bda",
        "official_script_sha256": "8ffa74a1a6bb759610c57865ea416fd4daf9936cb787520e1112a3e1d547f36a",
        "model_weight_sha256": "c73fa9caeddeb3ff831d46c085a7a5708343248ca777e90f2d486964464509c1",
        "snapshot_manifest_sha256": "35f092c9cae9e2a36919ba79dbf605e7764dce7069d78ca23d169a57e314c72c",
        "instruction": "Represent the user's input.",
        "max_length": 8192,
        "min_pixels": 4096,
        "max_pixels": 1843200,
        "image_factor": 32,
        "total_pixels": 10 * 768 * 32 * 32,
        "fps": 1,
        "num_frames": 64,
        "max_frames": 64,
        "pooling": "last_token",
        "normalize": True,
        "dtype": "bfloat16",
    }
    values.update(overrides)
    return values


class ContentKeyTests(unittest.TestCase):
    def test_same_content_different_filename_has_same_content_key(self):
        with tempfile.TemporaryDirectory() as tmp:
            first = Path(tmp) / "demo-tent-light-reference.jpg"
            second = Path(tmp) / "rand-9f3a1c.jpg"
            payload = b"same-image-content"
            first.write_bytes(payload)
            second.write_bytes(payload)
            a = pc.build_image_asset(first)
            b = pc.build_image_asset(second)
            self.assertEqual(a["sha256"], hashlib.sha256(payload).hexdigest())
            self.assertEqual(a["content_key"], f"sha256:{a['sha256']}")
            self.assertEqual(a["content_key"], b["content_key"])
            self.assertEqual(a["sha256"], b["sha256"])
            self.assertEqual(a["bytes"], b["bytes"])
            self.assertNotEqual(a["name"], b["name"])

    def test_different_content_changes_content_key(self):
        with tempfile.TemporaryDirectory() as tmp:
            first = Path(tmp) / "a.jpg"
            second = Path(tmp) / "b.jpg"
            first.write_bytes(b"one")
            second.write_bytes(b"two")
            self.assertNotEqual(pc.build_image_asset(first)["content_key"], pc.build_image_asset(second)["content_key"])


class VectorTests(unittest.TestCase):
    def test_normalize_returns_unit_l2_vector_with_same_dimension(self):
        vector = pc.normalize([3.0, 4.0, 0.0])
        self.assertEqual(len(vector), 3)
        self.assertTrue(math.isclose(sum(x * x for x in vector), 1.0, rel_tol=1e-9, abs_tol=1e-9))
        self.assertTrue(math.isclose(vector[0], 0.6, rel_tol=1e-9))
        self.assertTrue(math.isclose(vector[1], 0.8, rel_tol=1e-9))
        with self.assertRaises(ValueError):
            pc.normalize([1.0, 2.0], expected_dimension=3)

    def test_normalize_rejects_empty_zero_and_non_finite_vectors(self):
        for bad in ([], [0.0, 0.0], [float("nan"), 1.0], [float("inf"), 1.0]):
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    pc.normalize(bad)

    def test_vector_summary_is_stable_and_reports_dimension(self):
        vector = pc.normalize([1.0, 2.0, 3.0, 4.0])
        first = pc.vector_summary(vector)
        second = pc.vector_summary(list(vector))
        self.assertEqual(first, second)
        self.assertEqual(first["dimension"], 4)
        self.assertTrue(math.isclose(first["l2_norm"], 1.0, rel_tol=1e-9))
        self.assertEqual(len(first["vector_sha256"]), 64)

    def test_cosine_similarity_of_identical_vectors_is_one(self):
        vector = pc.normalize([0.1, 0.2, 0.7])
        self.assertTrue(math.isclose(pc.cosine_similarity(vector, vector), 1.0, rel_tol=1e-9))
        self.assertTrue(math.isclose(pc.cosine_similarity([1.0, 0.0], [0.0, 1.0]), 0.0, abs_tol=1e-12))


class FingerprintTests(unittest.TestCase):
    def test_preprocessing_record_keeps_frozen_fields(self):
        record = pc.preprocessing_record(**preprocessing_kwargs())
        for key in ("model_repo", "model_revision", "official_script_sha256", "model_weight_sha256",
                    "snapshot_manifest_sha256", "instruction", "max_length", "min_pixels", "max_pixels", "image_factor",
                    "total_pixels", "fps", "num_frames", "max_frames", "pooling", "normalize", "dtype"):
            self.assertIn(key, record)
        self.assertEqual(record["max_length"], 8192)
        self.assertEqual(record["max_pixels"], 1843200)
        self.assertIs(record["normalize"], True)

    def test_preprocessing_record_requires_all_fields(self):
        values = preprocessing_kwargs()
        del values["max_length"]
        with self.assertRaises(ValueError):
            pc.preprocessing_record(**values)

    def test_preprocessing_record_rejects_bad_hash_or_nonpositive_values(self):
        with self.assertRaises(ValueError):
            pc.preprocessing_record(**preprocessing_kwargs(model_revision="main"))
        with self.assertRaises(ValueError):
            pc.preprocessing_record(**preprocessing_kwargs(max_length=0))
        with self.assertRaises(ValueError):
            pc.preprocessing_record(**preprocessing_kwargs(instruction="  "))

    def test_config_fingerprint_is_stable_and_sensitive(self):
        base = pc.preprocessing_record(**preprocessing_kwargs())
        same = pc.preprocessing_record(**preprocessing_kwargs())
        changed_revision = pc.preprocessing_record(**preprocessing_kwargs(model_revision="0" * 40))
        changed_pixels = pc.preprocessing_record(**preprocessing_kwargs(max_pixels=1310720))
        fingerprint = pc.config_fingerprint(base)
        self.assertEqual(len(fingerprint), 64)
        self.assertEqual(fingerprint, pc.config_fingerprint(same))
        self.assertNotEqual(fingerprint, pc.config_fingerprint(changed_revision))
        self.assertNotEqual(fingerprint, pc.config_fingerprint(changed_pixels))


class LedgerValidationTests(unittest.TestCase):
    def ok_record(self, **overrides):
        record = {
            "stage": "single_image",
            "status": "ok",
            "input_count": 1,
            "elapsed_seconds": 1.25,
            "device": "mps",
            "peak_memory": {"mps_driver_bytes": 123, "process_max_rss_bytes": 456},
            "vector_dimension": 2048,
            "l2_norm": 1.0,
        }
        record.update(overrides)
        return record

    def minimal_ledger(self):
        preprocessing = pc.preprocessing_record(**preprocessing_kwargs())
        preprocessing["config_fingerprint"] = pc.config_fingerprint(preprocessing)
        return {
            "schema_version": pc.SCHEMA_VERSION,
            "pilot_id": "q2-embedding-pilot-test",
            "generated_at": "2026-12-27T00:00:00Z",
            "host": {"platform": "test"},
            "model": {"repo": "Qwen/Qwen3-VL-Embedding-2B", "revision": "9f2f7e710d6d81056aa5c0a4f04764fec6bb7bda"},
            "preprocessing": preprocessing,
            "assets": [{"name": "a.jpg", "sha256": "b" * 64, "content_key": "sha256:" + "b" * 64, "bytes": 1}],
            "queries": [{"id": "q1", "text": "tent"}],
            "measurements": [self.ok_record()],
            "retrieval": [{"query_id": "q1", "vector": [], "q1_lexical": []}],
            "rename_check": {"same_content_key": True},
            "limitations": ["pilot only"],
        }

    def test_valid_ok_measurement_passes(self):
        pc.validate_measurement(self.ok_record())

    def test_valid_failed_measurement_is_preserved(self):
        failed = {
            "stage": "single_image",
            "status": "failed",
            "input_count": 1,
            "elapsed_seconds": 0.4,
            "device": "mps",
            "peak_memory": {},
            "error": "MPS backend out of memory",
            "failure_kind": "oom",
        }
        pc.validate_measurement(failed)
        ledger = self.minimal_ledger()
        ledger["measurements"].append(failed)
        pc.validate_ledger(ledger)
        self.assertEqual(ledger["measurements"][-1]["status"], "failed")
        self.assertEqual(ledger["measurements"][-1]["failure_kind"], "oom")

    def test_missing_required_measurement_field_raises(self):
        record = self.ok_record()
        del record["elapsed_seconds"]
        with self.assertRaises(pc.LedgerValidationError):
            pc.validate_measurement(record)
        record = self.ok_record()
        del record["vector_dimension"]
        with self.assertRaises(pc.LedgerValidationError):
            pc.validate_measurement(record)

    def test_failure_record_without_error_raises(self):
        failed = {
            "stage": "single_image",
            "status": "failed",
            "input_count": 1,
            "elapsed_seconds": 0.4,
            "device": "mps",
            "peak_memory": {},
            "error": "",
            "failure_kind": "error",
        }
        with self.assertRaises(pc.LedgerValidationError):
            pc.validate_measurement(failed)

    def test_model_load_stage_does_not_require_vector_fields(self):
        record = self.ok_record(stage="model_load", input_count=0, vector_dimension=None, l2_norm=None)
        record.pop("vector_dimension")
        record.pop("l2_norm")
        pc.validate_measurement(record)

    def test_minimal_ledger_passes_and_missing_top_key_raises(self):
        ledger = self.minimal_ledger()
        pc.validate_ledger(ledger)
        del ledger["retrieval"]
        with self.assertRaises(pc.LedgerValidationError):
            pc.validate_ledger(ledger)

    def test_classify_failure_kind(self):
        self.assertEqual(pc.classify_failure(RuntimeError("MPS backend out of memory (MPS allocated: 1)")), "oom")
        self.assertEqual(pc.classify_failure(RuntimeError("unsupported architecture: bloom")), "error")
        self.assertEqual(pc.classify_failure(RuntimeError("zoom room mismatch")), "error")
        self.assertEqual(pc.classify_failure(TimeoutError("timed out")), "timeout")
        self.assertEqual(pc.classify_failure(ValueError("shape mismatch")), "error")
        torch_oom = type("OutOfMemoryError", (RuntimeError,), {})("allocation failed")
        self.assertEqual(pc.classify_failure(torch_oom), "oom")

    def test_revision_and_hash_validation_uses_fullmatch(self):
        with self.assertRaises(ValueError):
            pc.preprocessing_record(**preprocessing_kwargs(model_revision="a" * 40 + "\n"))
        with self.assertRaises(ValueError):
            pc.preprocessing_record(**preprocessing_kwargs(model_weight_sha256="b" * 64 + "\n"))
        ledger = self.minimal_ledger()
        ledger["assets"][0]["sha256"] = "b" * 64 + "\n"
        ledger["assets"][0]["content_key"] = "sha256:" + "b" * 64 + "\n"
        with self.assertRaises(pc.LedgerValidationError):
            pc.validate_ledger(ledger)
        ledger = self.minimal_ledger()
        ledger["assets"][0]["content_key"] = "sha256:" + "c" * 64
        with self.assertRaises(pc.LedgerValidationError):
            pc.validate_ledger(ledger)

    def test_preprocessing_fingerprint_must_match_fields(self):
        ledger = self.minimal_ledger()
        ledger["preprocessing"]["config_fingerprint"] = "a" * 64
        with self.assertRaises(pc.LedgerValidationError):
            pc.validate_ledger(ledger)
        ledger = self.minimal_ledger()
        del ledger["preprocessing"]["max_length"]
        with self.assertRaises(pc.LedgerValidationError):
            pc.validate_ledger(ledger)

    def test_failed_ledger_shape_is_valid_only_with_matching_failed_stage(self):
        ledger = self.minimal_ledger()
        ledger["measurements"].append({
            "stage": "single_image",
            "status": "failed",
            "input_count": 1,
            "elapsed_seconds": 0.4,
            "device": "mps",
            "peak_memory": {},
            "error": "MPS backend out of memory",
            "failure_kind": "oom",
        })
        ledger["retrieval"] = []
        ledger["rename_check"] = {}
        ledger["failed_stage"] = "single_image"
        pc.validate_ledger(ledger)
        ledger["failed_stage"] = "short_text"
        with self.assertRaises(pc.LedgerValidationError):
            pc.validate_ledger(ledger)

    def test_vector_summary_and_cosine_reject_non_finite_values(self):
        with self.assertRaises(ValueError):
            pc.vector_summary([1.0, float("nan")])
        with self.assertRaises(ValueError):
            pc.cosine_similarity([1.0, float("nan")], [1.0, 0.0])
        self.assertEqual(pc.norm_tolerance("torch.bfloat16"), 1e-2)
        self.assertEqual(pc.norm_tolerance("torch.float32"), 1e-4)


class FrozenQuerySetTests(unittest.TestCase):
    def test_queries_file_has_unique_nonempty_frozen_queries(self):
        queries = json.loads((Path(__file__).resolve().parents[1] / "queries.json").read_text(encoding="utf-8"))
        self.assertEqual(len(queries), 10)
        ids = [row["id"] for row in queries]
        self.assertEqual(len(ids), len(set(ids)))
        for row in queries:
            self.assertTrue(row["id"].strip())
            self.assertTrue(row["text"].strip())


if __name__ == "__main__":
    unittest.main()
