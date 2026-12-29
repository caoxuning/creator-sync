#!/usr/bin/env python3
"""Verify the frozen Q5 model snapshot and optionally run one fixed smoke prompt.

Usage (inside the dedicated model venv):
  .runtime/q5-generation-pilot/venv/bin/python scripts/generation-pilot/run_generation.py --smoke
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

PILOT_DIR = Path(__file__).resolve().parent
if str(PILOT_DIR) not in sys.path:
    sys.path.insert(0, str(PILOT_DIR))

import generation_server as gs  # noqa: E402


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Verify Q5 model snapshot and run a fixed smoke generation")
    parser.add_argument("--model-dir", type=Path, default=gs.DEFAULT_MODEL_DIR)
    parser.add_argument("--snapshot", type=Path, default=gs.DEFAULT_SNAPSHOT)
    parser.add_argument("--device", choices=["auto", "mps", "cpu"], default="auto")
    parser.add_argument("--dtype", choices=["auto", "float16", "bfloat16", "float32"], default="auto")
    parser.add_argument("--smoke", action="store_true")
    args = parser.parse_args(argv)
    info = gs.verify_snapshot(args.model_dir, args.snapshot)
    if not args.smoke:
        print(json.dumps({"snapshot_verified": True, **info}), flush=True)
        return 0
    engine = gs.GenerationEngine(args.model_dir, args.snapshot, args.device, args.dtype)
    result = engine.generate({"messages": [
        {"role": "system", "content": "只输出 JSON 对象，不要解释。"},
        {"role": "user", "content": "输出 {\"ok\": true}"},
    ], "max_new_tokens": 24})
    print(json.dumps({"snapshot_verified": True, "health": engine.health(),
                      "smoke": {k: v for k, v in result.items() if k != "text"},
                      "text_length": len(result["text"])}), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
