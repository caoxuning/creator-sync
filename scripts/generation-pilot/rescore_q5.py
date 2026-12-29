#!/usr/bin/env python3
"""Offline rescore of a saved Q5 evaluation result without calling the model again."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

PILOT_DIR = Path(__file__).resolve().parent
if str(PILOT_DIR) not in sys.path:
    sys.path.insert(0, str(PILOT_DIR))

import evaluate_q5 as ev  # noqa: E402


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Rescore saved Q5 evaluation outputs without model calls")
    parser.add_argument("--input", type=Path, default=ev.RESULTS_DIR / "q5-eval-test.json")
    parser.add_argument("--output", type=Path, default=ev.RESULTS_DIR / "q5-eval-test-rescore.json")
    parser.add_argument("--dataset", type=Path, default=ev.DEFAULT_DATASET)
    args = parser.parse_args(argv)
    if args.input.resolve() == args.output.resolve():
        print("Rescore must not overwrite the original result", file=sys.stderr)
        return 2
    if not args.input.is_file() or not args.dataset.is_file():
        print("Input result or dataset is missing", file=sys.stderr)
        return 2
    if ev.sha256_file(args.dataset) != ev.FROZEN_DATASET_SHA256:
        print("Dataset is not the frozen Q5 dataset", file=sys.stderr)
        return 1
    result = json.loads(args.input.read_text(encoding="utf-8"))
    if result.get("dataset", {}).get("sha256") != ev.FROZEN_DATASET_SHA256:
        print("Saved result was not produced from the frozen Q5 dataset", file=sys.stderr)
        return 1
    dataset = json.loads(args.dataset.read_text(encoding="utf-8"))
    original_summary = result.get("summary")
    result["summary"] = ev.rescore_result(result, dataset)
    result["rescore"] = {
        "source_path": str(args.input),
        "source_sha256": ev.sha256_file(args.input),
        "scoring_version": "strict-v2",
        "model_calls": 0,
        "original_summary": original_summary,
    }
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"output": str(args.output), "summary": result["summary"]["all"]}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
