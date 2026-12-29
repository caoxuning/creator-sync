"""Model-dependent contract assertions for the Q5 pilot.

Skipped with an explicit reason until the dedicated model environment and
weights are ready. Run inside the dedicated venv with:
  Q5_RUN_MODEL_TESTS=1 Q5_MODEL_DIR=.runtime/q5-generation-pilot/model \
    .runtime/q5-generation-pilot/venv/bin/python -m unittest discover -s scripts/generation-pilot/tests -p 'test_model_contract.py' -v
"""
from __future__ import annotations

import os
import sys
import unittest
from pathlib import Path

PILOT_DIR = Path(__file__).resolve().parents[1]
ROOT = Path(__file__).resolve().parents[3]
MODEL_DIR = Path(os.environ.get("Q5_MODEL_DIR", str(ROOT / ".runtime/q5-generation-pilot/model")))
SNAPSHOT = Path(os.environ.get("Q5_SNAPSHOT", str(PILOT_DIR / "model-snapshot.json")))
RUN_MODEL_TESTS = os.environ.get("Q5_RUN_MODEL_TESTS") == "1"
WEIGHTS_READY = (MODEL_DIR / "model.safetensors").exists() and SNAPSHOT.exists()
sys.path.insert(0, str(PILOT_DIR))


@unittest.skipUnless(
    RUN_MODEL_TESTS and WEIGHTS_READY,
    f"模型断言未执行：需要 Q5_RUN_MODEL_TESTS=1 且权重与快照就绪（{MODEL_DIR}）",
)
class ModelContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import generation_server as gs
        cls.gs = gs
        cls.engine = gs.GenerationEngine(MODEL_DIR, SNAPSHOT,
                                         os.environ.get("Q5_DEVICE", "auto"),
                                         os.environ.get("Q5_DTYPE", "auto"))
        cls.snapshot = gs.load_snapshot(SNAPSHOT)

    def test_health_matches_frozen_snapshot_metadata(self):
        health = self.engine.health()
        self.assertEqual(health["status"], "ok")
        self.assertEqual(health["model_fingerprint"], self.snapshot["weight_sha256"])
        self.assertEqual(health["model_family"], "Qwen2.5-1.5B-Instruct")
        self.assertEqual(health["context_length"], 32768)
        self.assertIn(health["device"], {"cpu", "mps"})
        self.assertTrue(health["dtype"])

    def test_greedy_generation_is_deterministic_and_has_bounded_metadata(self):
        payload = {"messages": [
            {"role": "system", "content": "你是中文商品详情页编辑，只输出一个 JSON 对象，不要解释。"},
            {"role": "user", "content": "将正文改写为更简洁的版本，保留事实。原始区块：{\"id\":\"11111111-1111-4111-8111-111111111111\",\"type\":\"text\",\"text\":\"这款灯采用暖光照明，在夜间帐篷营地中清晰可见，同时具备防水灯罩与金属质感。\"}"},
        ], "max_new_tokens": 64}
        first = self.engine.generate(payload)
        second = self.engine.generate(payload)
        self.assertEqual(set(first), {"model_fingerprint", "text", "prompt_tokens", "completion_tokens",
                                      "latency_ms", "finish_reason"})
        self.assertEqual({k: v for k, v in first.items() if k != "latency_ms"},
                         {k: v for k, v in second.items() if k != "latency_ms"})
        self.assertTrue(first["text"].strip())
        self.assertEqual(first["model_fingerprint"], self.snapshot["weight_sha256"])
        self.assertGreater(first["prompt_tokens"], 0)
        self.assertGreaterEqual(first["completion_tokens"], 0)
        self.assertLessEqual(first["completion_tokens"], 64)
        self.assertGreaterEqual(first["latency_ms"], 0)
        self.assertIn(first["finish_reason"], {"stop", "length"})

    def test_invalid_requests_are_rejected_before_model_execution(self):
        for payload in ({"messages": [], "max_new_tokens": 8},
                        {"messages": [{"role": "user", "content": "x"}], "max_new_tokens": True},
                        {"messages": [{"role": "user", "content": "x"}], "max_new_tokens": 8, "extra": 1}):
            with self.assertRaises(self.gs.InputError):
                self.engine.generate(payload)


if __name__ == "__main__":
    unittest.main()
