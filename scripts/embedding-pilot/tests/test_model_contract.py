"""Model-dependent contract assertions for the Q2 pilot.

Skipped with an explicit reason until the dedicated model environment and
weights are ready. Run inside the dedicated venv with:
  Q2_RUN_MODEL_TESTS=1 Q2_MODEL_DIR=.runtime/q2-embedding-pilot/model \
    .runtime/q2-embedding-pilot/venv/bin/python -m unittest discover -s scripts/embedding-pilot/tests -p 'test_model_contract.py' -v
"""
from __future__ import annotations

import math
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

PILOT_DIR = Path(__file__).resolve().parents[1]
ROOT = Path(__file__).resolve().parents[3]
MODEL_DIR = Path(os.environ.get("Q2_MODEL_DIR", str(ROOT / ".runtime/q2-embedding-pilot/model")))
RUN_MODEL_TESTS = os.environ.get("Q2_RUN_MODEL_TESTS") == "1"
WEIGHTS_READY = (MODEL_DIR / "model.safetensors").exists() and (MODEL_DIR / "scripts/qwen3_vl_embedding.py").exists()
ASSET = ROOT / "docs/design-review/demo-assets-pack/jpg-upload/demo-tent-light-reference.jpg"
os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")


@unittest.skipUnless(
    RUN_MODEL_TESTS and WEIGHTS_READY,
    f"模型断言未执行：需要 Q2_RUN_MODEL_TESTS=1 且权重就绪（{MODEL_DIR}）",
)
class ModelContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import torch

        sys.path.insert(0, str(MODEL_DIR))
        sys.path.insert(0, str(PILOT_DIR))
        from scripts.qwen3_vl_embedding import Qwen3VLEmbedder
        import pilot_core as pc

        cls.torch = torch
        cls.pc = pc
        requested = os.environ.get("Q2_DEVICE", "auto")
        if requested == "auto":
            requested = "mps" if torch.backends.mps.is_available() else "cpu"
        cls.device = requested
        dtype_name = os.environ.get("Q2_DTYPE", "bfloat16")
        cls.dtype_name = dtype_name
        cls.dtype = "auto" if dtype_name == "auto" else getattr(torch, dtype_name)
        cls.embedder = Qwen3VLEmbedder(str(MODEL_DIR), dtype=cls.dtype)
        if cls.device != "cpu":
            cls.embedder.model.to(cls.device)

    def test_model_uses_requested_dtype(self):
        actual = str(next(self.embedder.model.parameters()).dtype).replace("torch.", "")
        if self.dtype_name != "auto":
            self.assertEqual(actual, self.dtype_name)

    def test_image_and_text_vectors_have_expected_dimension_and_norm(self):
        image_tensor = self.embedder.process([{"image": str(ASSET)}])
        text_tensor = self.embedder.process([{"text": "户外露营的帐篷和营地"}])
        dtype_name = str(image_tensor.dtype).replace("torch.", "")
        tolerance = self.pc.norm_tolerance(dtype_name)
        for tensor in (image_tensor, text_tensor):
            vec = tensor[0].detach().float().cpu().tolist()
            self.assertEqual(len(vec), 2048)
            self.assertTrue(all(math.isfinite(x) for x in vec))
            norm = math.sqrt(sum(x * x for x in vec))
            self.assertTrue(math.isclose(norm, 1.0, rel_tol=0.0, abs_tol=tolerance),
                            f"norm={norm} dtype={dtype_name} tolerance={tolerance}")

    def test_renamed_copy_keeps_content_key_and_embedding(self):
        with tempfile.TemporaryDirectory() as tmp:
            renamed = Path(tmp) / "rand-7c1e9b.jpg"
            shutil.copyfile(ASSET, renamed)
            original_asset = self.pc.build_image_asset(ASSET)
            renamed_asset = self.pc.build_image_asset(renamed)
            self.assertEqual(original_asset["content_key"], renamed_asset["content_key"])
            original_vec = self.embedder.process([{"image": str(ASSET)}])[0].detach().float().cpu().tolist()
            renamed_vec = self.embedder.process([{"image": str(renamed)}])[0].detach().float().cpu().tolist()
            cosine = self.pc.cosine_similarity(original_vec, renamed_vec)
            self.assertGreaterEqual(cosine, 0.999999)
            self.assertLessEqual(abs(cosine - 1.0), 1e-5)
            self.assertEqual(self.pc.vector_summary(original_vec), self.pc.vector_summary(renamed_vec))


if __name__ == "__main__":
    unittest.main()
