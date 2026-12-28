#!/usr/bin/env python3
"""Local loopback Q3 embedding service for the frozen Q2 model snapshot.

Run only inside the dedicated model venv:
  .runtime/q2-embedding-pilot/venv/bin/python scripts/embedding-pilot/embedding_server.py \
      --model-dir .runtime/q2-embedding-pilot/model --port 9311

It binds 127.0.0.1 only, verifies the frozen snapshot before loading, serializes
inference behind one lock and never logs or persists input content/filenames.
"""
from __future__ import annotations

import argparse
import base64
import io
import json
import logging
import os
import signal
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

PILOT_DIR = Path(__file__).resolve().parent
ROOT = PILOT_DIR.parents[1]
sys.path.insert(0, str(PILOT_DIR))
os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_VERBOSITY", "error")
os.environ.setdefault("HF_HUB_DISABLE_PROGRESS_BARS", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

import pilot_core as pc  # noqa: E402
import run_pilot as rp  # noqa: E402

MAX_BODY_BYTES = 64 * 1024 * 1024
MAX_INPUTS = 32
MAX_TEXT = 2000
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 12_000_000
ALLOWED_MIME_TYPES = ("image/jpeg", "image/png", "image/webp")


class InputError(ValueError):
    pass


def decode_inputs(payload: Any) -> list[dict[str, Any]]:
    from PIL import Image, ImageOps, UnidentifiedImageError

    if not isinstance(payload, dict) or not isinstance(payload.get("inputs"), list):
        raise InputError("inputs")
    raw_inputs = payload["inputs"]
    if not raw_inputs or len(raw_inputs) > MAX_INPUTS:
        raise InputError("batch")
    prepared: list[dict[str, Any]] = []
    for entry in raw_inputs:
        if not isinstance(entry, dict):
            raise InputError("entry")
        if entry.get("kind") == "text":
            if set(entry) != {"kind", "text"}:
                raise InputError("text_fields")
            text = entry.get("text")
            if not isinstance(text, str) or not text.strip() or len(text) > MAX_TEXT:
                raise InputError("text")
            prepared.append({"text": text})
        elif entry.get("kind") == "image":
            if set(entry) != {"kind", "mime_type", "data_base64"}:
                raise InputError("image_fields")
            if entry.get("mime_type") not in ALLOWED_MIME_TYPES or not isinstance(entry.get("data_base64"), str):
                raise InputError("image")
            try:
                data = base64.b64decode(entry["data_base64"], validate=True)
                if not data or len(data) > MAX_IMAGE_BYTES:
                    raise InputError("image_size")
                with Image.open(io.BytesIO(data)) as probe:
                    if probe.width * probe.height > MAX_PIXELS or probe.width < 1 or probe.height < 1:
                        raise InputError("image_pixels")
                    probe.verify()
                with Image.open(io.BytesIO(data)) as decoded:
                    decoded.load()
                    oriented = ImageOps.exif_transpose(decoded)
                    mode = "RGBA" if ("A" in oriented.getbands() or "transparency" in oriented.info) else "RGB"
                    prepared.append({"image": oriented.convert(mode).copy()})
            except InputError:
                raise
            except (ValueError, OSError, UnidentifiedImageError, Image.DecompressionBombError,
                    Image.DecompressionBombWarning, EOFError, OverflowError):
                raise InputError("image") from None
        else:
            raise InputError("kind")
    return prepared


class EmbeddingEngine:
    def __init__(self, model_dir: Path, device_requested: str, dtype_name: str, attn_implementation: str | None = None):
        rp.verify_model_snapshot(model_dir)
        import torch

        if device_requested == "auto":
            device = "mps" if torch.backends.mps.is_available() else "cpu"
        else:
            device = device_requested
            if device not in {"mps", "cpu"}:
                raise ValueError("unsupported device")
            if device == "mps" and not torch.backends.mps.is_available():
                raise RuntimeError("MPS unavailable")
        if str(model_dir) not in sys.path:
            sys.path.insert(0, str(model_dir))
        from scripts.qwen3_vl_embedding import Qwen3VLEmbedder

        kwargs: dict[str, Any] = {
            "max_length": rp.MAX_LENGTH,
            "min_pixels": rp.MIN_PIXELS,
            "max_pixels": rp.MAX_PIXELS,
            "total_pixels": rp.TOTAL_PIXELS,
            "fps": rp.FPS,
            "num_frames": rp.NUM_FRAMES,
            "max_frames": rp.MAX_FRAMES,
            "default_instruction": rp.INSTRUCTION,
            "dtype": rp.resolve_dtype(torch, dtype_name),
        }
        if attn_implementation:
            kwargs["attn_implementation"] = attn_implementation
        self.embedder = Qwen3VLEmbedder(str(model_dir), **kwargs)
        if device != "cpu":
            self.embedder.model.to(device)
        self.embedder.model.eval()
        self.device = device
        self.torch = torch
        actual_dtype = str(next(self.embedder.model.parameters()).dtype).replace("torch.", "")
        self.dtype = actual_dtype
        self.preprocessing = rp.build_preprocessing(actual_dtype)
        self.model_fingerprint = self.preprocessing["config_fingerprint"]
        self.lock = threading.Lock()

    def embed(self, payload: Any) -> dict[str, Any]:
        prepared = decode_inputs(payload)
        with self.lock:
            try:
                tensor = self.embedder.process(prepared)
                vectors = rp.to_vectors(tensor, expected_dimension=rp.EXPECTED_DIMENSION)
            except Exception:
                raise RuntimeError("embedding_failed") from None
        return {"model_fingerprint": self.model_fingerprint, "dimension": rp.EXPECTED_DIMENSION, "vectors": vectors}


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def make_handler(engine: EmbeddingEngine):
    class Handler(BaseHTTPRequestHandler):
        server_version = "BCPLocalEmbedding/1"
        sys_version = ""

        def log_message(self, *args):
            return

        def _send(self, status: int, body: dict[str, Any]):
            raw = json.dumps(body, ensure_ascii=False, allow_nan=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self):
            if self.path != "/health":
                self._send(404, {"error": "not_found"})
                return
            self._send(200, {"status": "ok", "model_fingerprint": engine.model_fingerprint,
                             "dimension": rp.EXPECTED_DIMENSION, "device": engine.device, "dtype": engine.dtype})

        def do_POST(self):
            if self.path != "/embed":
                self._send(404, {"error": "not_found"})
                return
            try:
                length = int(self.headers.get("Content-Length", ""))
            except ValueError:
                length = -1
            if length <= 0 or length > MAX_BODY_BYTES:
                self._send(400, {"error": "invalid_input"})
                return
            try:
                payload = json.loads(self.rfile.read(length).decode("utf-8"))
                body = engine.embed(payload)
            except InputError:
                self._send(400, {"error": "invalid_input"})
                return
            except RuntimeError:
                self._send(500, {"error": "embedding_failed"})
                return
            except Exception:
                self._send(400, {"error": "invalid_input"})
                return
            self._send(200, body)

    return Handler


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Loopback embedding service for Q3 task evidence")
    parser.add_argument("--model-dir", type=Path, default=rp.DEFAULT_MODEL_DIR)
    parser.add_argument("--host", choices=["127.0.0.1"], default="127.0.0.1")
    parser.add_argument("--port", type=int, default=9311)
    parser.add_argument("--device", choices=["auto", "mps", "cpu"], default="auto")
    parser.add_argument("--dtype", choices=list(rp.SUPPORTED_DTYPES), default="bfloat16")
    parser.add_argument("--attn-implementation", default=None)
    args = parser.parse_args(argv)
    if not 0 <= args.port <= 65535:
        parser.error("port must be between 0 and 65535")
    return args


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.ERROR)
    args = parse_args(argv)
    model_dir = args.model_dir.expanduser().resolve()
    engine = EmbeddingEngine(model_dir, args.device, args.dtype, args.attn_implementation)
    httpd = Server((args.host, args.port), make_handler(engine))
    port = httpd.server_address[1]
    print(json.dumps({"status": "ready", "url": f"http://{args.host}:{port}", "port": port,
                      "model_fingerprint": engine.model_fingerprint, "dimension": rp.EXPECTED_DIMENSION,
                      "device": engine.device, "dtype": engine.dtype}), flush=True)

    def stop(*_args):
        threading.Thread(target=httpd.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    try:
        httpd.serve_forever(poll_interval=0.2)
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
