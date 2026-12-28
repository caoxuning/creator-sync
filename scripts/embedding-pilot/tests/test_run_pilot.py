"""Offline runner regressions using fake tensors/embedders (no torch or weights)."""
from __future__ import annotations

import hashlib
import json
import math
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

PILOT_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PILOT_DIR))

import lexical_baseline as lb  # noqa: E402
import pilot_core as pc  # noqa: E402
import run_pilot as rp  # noqa: E402


class FakeTensor:
    def __init__(self, rows, dtype="torch.float32"):
        self.rows = rows
        self.dtype = dtype

    def detach(self):
        return self

    def float(self):
        return self

    def cpu(self):
        return self

    def tolist(self):
        return self.rows


def unit_row(norm=1.0):
    row = [0.0] * 2048
    row[0] = norm
    return row


class ToVectorsTests(unittest.TestCase):
    def test_accepts_bf16_rounding_but_rejects_out_of_tolerance_for_float32(self):
        row = unit_row(0.9980)
        self.assertEqual(len(rp.to_vectors(FakeTensor([row], dtype="torch.bfloat16"))[0]), 2048)
        with self.assertRaises(ValueError):
            rp.to_vectors(FakeTensor([row], dtype="torch.float32"))
        with self.assertRaises(ValueError):
            rp.to_vectors(FakeTensor([unit_row(0.5)], dtype="torch.bfloat16"))

    def test_rejects_wrong_dimension_and_non_finite_values(self):
        with self.assertRaises(ValueError):
            rp.to_vectors(FakeTensor([[1.0, 0.0]], dtype="torch.float32"))
        nan_row = unit_row(1.0)
        nan_row[5] = float("nan")
        with self.assertRaises(ValueError):
            rp.to_vectors(FakeTensor([nan_row], dtype="torch.float32"))
        inf_row = unit_row(1.0)
        inf_row[5] = float("inf")
        with self.assertRaises(ValueError):
            rp.to_vectors(FakeTensor([inf_row], dtype="torch.float32"))

    def test_resolve_dtype_maps_names(self):
        class FakeTorch:
            bfloat16 = "bf16"
            float32 = "fp32"

        self.assertEqual(rp.resolve_dtype(FakeTorch, "bfloat16"), "bf16")
        self.assertEqual(rp.resolve_dtype(FakeTorch, "auto"), "auto")
        self.assertEqual(rp.resolve_dtype(FakeTorch, "float32"), "fp32")
        with self.assertRaises(ValueError):
            rp.resolve_dtype(FakeTorch, "float16")


class RecorderTests(unittest.TestCase):
    def test_ok_vector_stage_records_summary(self):
        recorder = rp.Recorder(object(), "cpu")
        result = recorder.run("short_text", 1, lambda: FakeTensor([unit_row(1.0)], dtype="torch.float32"),
                              vectors_out=["query:q1"])
        self.assertEqual(result[0][0], 1.0)
        record = recorder.measurements[-1]
        self.assertEqual(record["status"], "ok")
        self.assertEqual(record["vector_dimension"], 2048)
        self.assertEqual(record["vector_summaries"][0]["key"], "query:q1")
        self.assertEqual(recorder.vectors["query:q1"][0], 1.0)

    def test_failure_is_preserved_and_classified(self):
        recorder = rp.Recorder(object(), "cpu")

        def boom():
            raise RuntimeError("MPS backend out of memory (MPS allocated: 1)")

        with self.assertRaises(rp.StageFailure) as caught:
            recorder.run("single_image", 1, boom, vectors_out=["asset:a"])
        record = recorder.measurements[-1]
        self.assertEqual(record["status"], "failed")
        self.assertEqual(record["failure_kind"], "oom")
        self.assertIn("out of memory", record["error"])
        self.assertIs(caught.exception.record, record)
        self.assertIsNone(recorder.run("single_image", 1, boom, fail_fatal=False, vectors_out=["asset:a"]))
        self.assertEqual(len(recorder.measurements), 2)
        self.assertEqual(recorder.measurements[-1]["status"], "failed")

    def test_finish_failed_writes_valid_ledger_with_partial_rename(self):
        with tempfile.TemporaryDirectory() as tmp:
            asset_path = Path(tmp) / "a.jpg"
            asset_path.write_bytes(b"asset-bytes")
            assets = [pc.build_image_asset(asset_path)]
            queries = [{"id": "q1", "text": "tent"}]
            recorder = rp.Recorder(object(), "cpu")
            recorder.partial["rename_check"] = {"same_content_key": True}
            cause = RuntimeError("MPS backend out of memory")
            record = recorder.record_failure("single_image", cause, input_count=1)
            failure = rp.StageFailure("single_image", record, cause)
            preprocessing = rp.build_preprocessing("bfloat16")
            args = SimpleNamespace(output=str(Path(tmp) / "out.json"), pilot_id="q2-test")
            code, document = rp.finish_failed(args, {"platform": "test"}, {"repo": "test"},
                                              assets, queries, recorder, failure, preprocessing)
            self.assertEqual(code, 2)
            written = json.loads((Path(tmp) / "out.json").read_text(encoding="utf-8"))
            pc.validate_ledger(written)
            self.assertEqual(written["failed_stage"], "single_image")
            self.assertEqual(written["rename_check"], {"same_content_key": True})
            self.assertEqual(document["schema_version"], pc.SCHEMA_VERSION)

    def test_write_json_rejects_non_finite_values(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / "out.json"
            with self.assertRaises(ValueError):
                rp.write_json(target, {"value": float("nan")})
            self.assertFalse(target.exists())


class SnapshotVerificationTests(unittest.TestCase):
    def test_manifest_verifies_and_detects_mismatch(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            files = []
            for rel, payload in (("a.json", b"alpha"), ("sub/b.bin", b"beta")):
                path = root / rel
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(payload)
                files.append((rel, len(payload), hashlib.sha256(payload).hexdigest()))
            files.sort()
            manifest_digest = pc.sha256_bytes(pc.canonical_json([
                {"path": rel, "bytes": size, "sha256": sha} for rel, size, sha in files
            ]).encode("utf-8"))
            with mock.patch.object(rp, "SNAPSHOT_FILES", tuple(files)), \
                    mock.patch.object(rp, "SNAPSHOT_MANIFEST_SHA256", manifest_digest):
                info = rp.verify_model_snapshot(root)
                self.assertEqual(info["snapshot_manifest_sha256"], manifest_digest)
                self.assertEqual(len(info["verified_files"]), 2)
                with mock.patch.object(rp, "SNAPSHOT_MANIFEST_SHA256", "0" * 64):
                    with self.assertRaises(ValueError):
                        rp.verify_model_snapshot(root)
                (root / "a.json").write_bytes(b"tampered")
                with self.assertRaises(ValueError):
                    rp.verify_model_snapshot(root)
                (root / "a.json").unlink()
                with self.assertRaises(FileNotFoundError):
                    rp.verify_model_snapshot(root)


class FakeEmbedder:
    def process(self, inputs):
        rows = []
        for item in inputs:
            if "image" in item:
                seed = Path(item["image"]).read_bytes()
            else:
                seed = item["text"].encode("utf-8")
            digest = hashlib.sha256(seed).digest()
            a, b = 1.0, digest[0] / 255.0
            norm = math.sqrt(a * a + b * b)
            row = [0.0] * 2048
            row[0], row[1] = a / norm, b / norm
            rows.append(row)
        return FakeTensor(rows, dtype="torch.float32")


class MeasureAfterLoadTests(unittest.TestCase):
    def test_offline_measurement_assembles_retrieval_and_rename_check(self):
        required = [
            "demo-tent-light-reference.jpg",
            "demo-mug-daily-reference.jpg",
            "demo-headphone-reference.jpg",
            "demo-home-scene.jpg",
        ]
        with tempfile.TemporaryDirectory() as tmp:
            assets_dir = Path(tmp) / "assets"
            assets_dir.mkdir()
            names = required + [f"demo-extra-{index:02d}.jpg" for index in range(11)]
            asset_paths = {}
            assets = []
            for name in sorted(names):
                path = assets_dir / name
                path.write_bytes(f"synthetic:{name}".encode("utf-8"))
                asset_paths[name] = path
                assets.append(pc.build_image_asset(path, width=64, height=64))
            asset_names = sorted(asset_paths)
            candidates = lb.image_candidates(asset_paths.values())
            queries = [
                {"id": "zh-tent", "text": "户外露营的帐篷和营地", "language": "zh"},
                {"id": "en-tent", "text": "tent", "language": "en"},
            ]
            recorder = rp.Recorder(object(), "cpu")
            args = SimpleNamespace(batch_size=4, pilot_id="q2-test")
            document = rp.measure_after_load(
                args, {"platform": "test"}, {"repo": "test"}, rp.build_preprocessing("float32"),
                FakeEmbedder(), assets, asset_paths, asset_names, candidates, queries,
                recorder, object(), "cpu",
            )
            pc.validate_ledger(document)
            self.assertEqual(document["pilot_id"], "q2-test")
            self.assertEqual(len(document["retrieval"]), 2)
            for row in document["retrieval"]:
                self.assertEqual(len(row["vector_ranking"]), 15)
                self.assertEqual([item["rank"] for item in row["vector_ranking"]], list(range(1, 16)))
            self.assertTrue(document["rename_check"]["same_content_key"])
            self.assertTrue(document["rename_check"]["vectors_exact_match"])
            self.assertEqual(document["rename_check"]["q1_filename_match_original"], 1)
            self.assertEqual(document["rename_check"]["q1_filename_match_renamed"], 0)
            self.assertEqual(document["rename_check"]["embedding_cosine"], 1.0)
            stages = [row["stage"] for row in document["measurements"]]
            self.assertIn("single_image", stages)
            self.assertIn("single_image_warm", stages)
            self.assertIn("short_text", stages)
            self.assertIn("small_batch", stages)
            self.assertIn("query_batch", stages)
            self.assertIn("renamed_image", stages)
            self.assertEqual(stages.count("batch_index"), 4)


if __name__ == "__main__":
    unittest.main()
