#!/usr/bin/env python3
"""Local loopback Q5 text-generation service for the frozen Qwen2.5-1.5B-Instruct snapshot.

Run only inside the dedicated model venv:
  .runtime/q5-generation-pilot/venv/bin/python scripts/generation-pilot/generation_server.py \
      --model-dir .runtime/q5-generation-pilot/model --port 9312

It binds 127.0.0.1 only, verifies every frozen snapshot file before loading,
serializes greedy inference behind one lock, and never logs or persists any
prompt, evidence, instruction or output content.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import logging
import os
import signal
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

PILOT_DIR = Path(__file__).resolve().parent
ROOT = PILOT_DIR.parents[1]
DEFAULT_SNAPSHOT = PILOT_DIR / "model-snapshot.json"
DEFAULT_MODEL_DIR = ROOT / ".runtime/q5-generation-pilot/model"

os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_VERBOSITY", "error")
os.environ.setdefault("HF_HUB_DISABLE_PROGRESS_BARS", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

MAX_BODY_BYTES = 2 * 1024 * 1024
MAX_MESSAGES = 4
MAX_MESSAGE_CHARS = 200_000
MAX_NEW_TOKENS = 1024
MAX_QUEUE_SLOTS = 4
HANDLER_TIMEOUT_SECONDS = 10
ALLOWED_ROLES = {"system", "user", "assistant"}


class SnapshotError(RuntimeError):
    pass


class InputError(ValueError):
    pass


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def load_snapshot(snapshot_path: Path = DEFAULT_SNAPSHOT) -> dict[str, Any]:
    try:
        value = json.loads(Path(snapshot_path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise SnapshotError("snapshot_read_failed") from None
    if not isinstance(value, dict) or value.get("schema_version") != "q5-generation-model-snapshot-v1":
        raise SnapshotError("snapshot_invalid")
    files = value.get("files")
    if not isinstance(files, list) or not files:
        raise SnapshotError("snapshot_invalid")
    seen: set[str] = set()
    weight = None
    for entry in files:
        if not isinstance(entry, dict):
            raise SnapshotError("snapshot_invalid")
        relative = entry.get("path")
        size = entry.get("bytes")
        digest = entry.get("sha256")
        if (not isinstance(relative, str) or not relative or relative.startswith("/")
                or "\\" in relative or ".." in relative.split("/") or relative in seen):
            raise SnapshotError("snapshot_invalid")
        if type(size) is not int or size < 0 or not isinstance(digest, str) or len(digest) != 64:
            raise SnapshotError("snapshot_invalid")
        if any(ch not in "0123456789abcdef" for ch in digest):
            raise SnapshotError("snapshot_invalid")
        if relative == value.get("weight_file"):
            weight = entry
        seen.add(relative)
    if weight is None or weight["bytes"] != value.get("weight_bytes") or weight["sha256"] != value.get("weight_sha256"):
        raise SnapshotError("snapshot_invalid")
    if len(value["weight_sha256"]) != 64 or value.get("context_length") != 32768:
        raise SnapshotError("snapshot_invalid")
    return value


def verify_snapshot(model_dir: Path, snapshot_path: Path = DEFAULT_SNAPSHOT) -> dict[str, Any]:
    snapshot = load_snapshot(snapshot_path)
    root = Path(model_dir).expanduser().resolve()
    if not root.is_dir():
        raise SnapshotError("snapshot_model_dir_missing")
    for entry in snapshot["files"]:
        path = (root / entry["path"]).resolve()
        if root not in path.parents or not path.is_file():
            raise SnapshotError("snapshot_file_missing")
        if path.stat().st_size != entry["bytes"]:
            raise SnapshotError("snapshot_file_mismatch")
        if sha256_file(path) != entry["sha256"]:
            raise SnapshotError("snapshot_file_mismatch")
    family = str(snapshot.get("repo", "")).rsplit("/", 1)[-1] or "Qwen2.5-1.5B-Instruct"
    return {
        "model_fingerprint": snapshot["weight_sha256"],
        "model_family": family,
        "context_length": int(snapshot["context_length"]),
        "files": len(snapshot["files"]),
    }


def decode_request(payload: Any) -> dict[str, Any]:
    if not isinstance(payload, dict) or set(payload) != {"messages", "max_new_tokens"}:
        raise InputError("invalid_input")
    max_new_tokens = payload.get("max_new_tokens")
    if type(max_new_tokens) is not int or not 1 <= max_new_tokens <= MAX_NEW_TOKENS:
        raise InputError("invalid_input")
    messages = payload.get("messages")
    if not isinstance(messages, list) or not 1 <= len(messages) <= MAX_MESSAGES:
        raise InputError("invalid_input")
    normalized = []
    for message in messages:
        if not isinstance(message, dict) or set(message) != {"role", "content"}:
            raise InputError("invalid_input")
        role = message.get("role")
        content = message.get("content")
        if (not isinstance(role, str) or role not in ALLOWED_ROLES or not isinstance(content, str)
                or not content.strip() or len(content) > MAX_MESSAGE_CHARS):
            raise InputError("invalid_input")
        normalized.append({"role": role, "content": content})
    return {"messages": normalized, "max_new_tokens": max_new_tokens}


class GenerationEngine:
    def __init__(self, model_dir: Path, snapshot_path: Path = DEFAULT_SNAPSHOT,
                 device: str = "auto", dtype: str = "auto"):
        info = verify_snapshot(model_dir, snapshot_path)
        self.model_fingerprint = info["model_fingerprint"]
        self.model_family = info["model_family"]
        self.context_length = info["context_length"]
        self.model_dir = Path(model_dir).expanduser().resolve()
        self.lock = threading.Lock()

        import torch
        from transformers import AutoModelForCausalLM, AutoTokenizer

        if device == "auto":
            device = "mps" if torch.backends.mps.is_available() else "cpu"
        if device not in {"cpu", "mps"}:
            raise ValueError("unsupported device")
        if device == "mps" and not torch.backends.mps.is_available():
            raise RuntimeError("MPS unavailable")
        if dtype == "auto":
            dtype_name = "float16" if device == "mps" else "float32"
        elif dtype in {"float16", "bfloat16", "float32"}:
            dtype_name = dtype
        else:
            raise ValueError("unsupported dtype")
        torch_dtype = getattr(torch, dtype_name)

        self.device = device
        self.tokenizer = AutoTokenizer.from_pretrained(str(self.model_dir), local_files_only=True,
                                                       trust_remote_code=False)
        self.model = AutoModelForCausalLM.from_pretrained(
            str(self.model_dir), local_files_only=True, trust_remote_code=False, torch_dtype=torch_dtype)
        self.model.to(device)
        self.model.eval()
        self.dtype = str(next(self.model.parameters()).dtype).replace("torch.", "")
        self.torch = torch

    def health(self) -> dict[str, Any]:
        return {"status": "ok", "model_fingerprint": self.model_fingerprint,
                "model_family": self.model_family, "context_length": self.context_length,
                "device": self.device, "dtype": self.dtype}

    def generate(self, payload: Any) -> dict[str, Any]:
        request = decode_request(payload)
        messages = request["messages"]
        max_new = request["max_new_tokens"]
        with self.lock:
            started = time.monotonic()
            try:
                prompt = self.tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
                encoded = self.tokenizer(prompt, return_tensors="pt", add_special_tokens=False)
                input_ids = encoded["input_ids"]
                prompt_tokens = int(input_ids.shape[1])
                if prompt_tokens + max_new > self.context_length:
                    raise InputError("context_too_long")
                encoded = {key: value.to(self.device) for key, value in encoded.items()}
                with self.torch.inference_mode():
                    output = self.model.generate(
                        **encoded, max_new_tokens=max_new, do_sample=False,
                        pad_token_id=self.tokenizer.pad_token_id or self.tokenizer.eos_token_id)
            except InputError:
                raise
            except Exception:
                raise RuntimeError("generation_failed") from None
            generated = output[0][prompt_tokens:]
            completion_tokens = int(generated.shape[0])
            text = self.tokenizer.decode(generated, skip_special_tokens=True).strip()
            eos_ids = self.model.generation_config.eos_token_id
            if isinstance(eos_ids, int):
                eos_ids = [eos_ids]
            eos_ids = set(eos_ids or [])
            finish_reason = "length" if completion_tokens >= max_new and (
                completion_tokens == 0 or int(generated[-1]) not in eos_ids) else "stop"
            latency_ms = max(0, int(round((time.monotonic() - started) * 1000)))
        return {"model_fingerprint": self.model_fingerprint, "text": text,
                "prompt_tokens": prompt_tokens, "completion_tokens": completion_tokens,
                "latency_ms": latency_ms, "finish_reason": finish_reason}


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 16

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.queue_slots = threading.BoundedSemaphore(MAX_QUEUE_SLOTS)
        self.queue_wait_seconds = 30.0


def make_handler(engine: GenerationEngine):
    class Handler(BaseHTTPRequestHandler):
        server_version = "BCPLocalGeneration/1"
        sys_version = ""
        timeout = HANDLER_TIMEOUT_SECONDS

        def log_message(self, *args):
            return

        def _allowed_hosts(self):
            port = self.server.server_address[1]
            return {f"127.0.0.1:{port}", f"localhost:{port}", f"[::1]:{port}"}

        def _allowed_request(self) -> bool:
            if self.headers.get("Host", "").strip().lower() not in {h.lower() for h in self._allowed_hosts()}:
                return False
            origin = self.headers.get("Origin")
            if origin is not None:
                allowed_origins = {f"http://{host}" for host in self._allowed_hosts()}
                if origin.strip().lower() not in {item.lower() for item in allowed_origins}:
                    return False
            return True

        def _send(self, status: int, body: dict[str, Any]):
            raw = json.dumps(body, ensure_ascii=False, allow_nan=False).encode("utf-8")
            try:
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(raw)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(raw)
            except (BrokenPipeError, ConnectionResetError):
                return

        def do_GET(self):
            if not self._allowed_request():
                self._send(403, {"error": "forbidden"})
                return
            if self.path != "/health":
                self._send(404, {"error": "not_found"})
                return
            self._send(200, engine.health())

        def do_POST(self):
            if not self._allowed_request():
                self._send(403, {"error": "forbidden"})
                return
            if self.path != "/generate":
                self._send(404, {"error": "not_found"})
                return
            if self.headers.get("Content-Type", "").split(";", 1)[0].strip().lower() != "application/json":
                self._send(400, {"error": "invalid_input"})
                return
            try:
                length = int(self.headers.get("Content-Length", ""))
            except ValueError:
                length = -1
            if length <= 0 or length > MAX_BODY_BYTES:
                self._send(400, {"error": "invalid_input"})
                return
            try:
                raw_body = self.rfile.read(length)
                if len(raw_body) != length:
                    raise InputError("invalid_input")
                payload = json.loads(raw_body.decode("utf-8"))
                decode_request(payload)
            except (UnicodeDecodeError, ValueError, InputError):
                self._send(400, {"error": "invalid_input"})
                return
            slots = getattr(self.server, "queue_slots", None)
            acquired = True
            if slots is not None:
                acquired = slots.acquire(timeout=float(getattr(self.server, "queue_wait_seconds", 30.0)))
            if not acquired:
                self._send(503, {"error": "busy"})
                return
            try:
                body = engine.generate(payload)
            except InputError:
                self._send(400, {"error": "invalid_input"})
                return
            except RuntimeError:
                self._send(500, {"error": "generation_failed"})
                return
            except Exception:
                self._send(500, {"error": "generation_failed"})
                return
            finally:
                if slots is not None:
                    slots.release()
            self._send(200, body)

    return Handler


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Loopback generation service for Q5 page blocks")
    parser.add_argument("--model-dir", type=Path, default=DEFAULT_MODEL_DIR)
    parser.add_argument("--snapshot", type=Path, default=DEFAULT_SNAPSHOT)
    parser.add_argument("--host", choices=["127.0.0.1"], default="127.0.0.1")
    parser.add_argument("--port", type=int, default=9312)
    parser.add_argument("--device", choices=["auto", "mps", "cpu"], default="auto")
    parser.add_argument("--dtype", choices=["auto", "float16", "bfloat16", "float32"], default="auto")
    args = parser.parse_args(argv)
    if not 0 <= args.port <= 65535:
        parser.error("port must be between 0 and 65535")
    return args


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.ERROR)
    args = parse_args(argv)
    engine = GenerationEngine(args.model_dir, args.snapshot, args.device, args.dtype)
    httpd = Server((args.host, args.port), make_handler(engine))
    port = httpd.server_address[1]
    print(json.dumps({"status": "ready", "url": f"http://{args.host}:{port}", "port": port,
                      "model_fingerprint": engine.model_fingerprint,
                      "model_family": engine.model_family,
                      "context_length": engine.context_length,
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
