"""Stdlib-only Q5 generation service boundary tests (no model load, no torch)."""
from __future__ import annotations

import hashlib
import http.client
import json
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

PILOT_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PILOT_DIR))

import generation_server as gs  # noqa: E402


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def make_snapshot(root: Path, *, weight: bytes = b"weight-bytes") -> Path:
    other = b"license-bytes"
    (root / "model.safetensors").write_bytes(weight)
    (root / "LICENSE").write_bytes(other)
    value = {
        "schema_version": "q5-generation-model-snapshot-v1",
        "repo": "Qwen/Qwen2.5-1.5B-Instruct",
        "weight_file": "model.safetensors",
        "weight_bytes": len(weight),
        "weight_sha256": digest(weight),
        "context_length": 32768,
        "files": [
            {"path": "LICENSE", "bytes": len(other), "sha256": digest(other)},
            {"path": "model.safetensors", "bytes": len(weight), "sha256": digest(weight)},
        ],
    }
    path = root / "snapshot.json"
    path.write_text(json.dumps(value), encoding="utf-8")
    return path


class SnapshotTests(unittest.TestCase):
    def test_verifies_matching_snapshot_and_reports_fingerprint(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            snapshot = make_snapshot(root)
            info = gs.verify_snapshot(root, snapshot)
            self.assertEqual(info["model_fingerprint"], digest(b"weight-bytes"))
            self.assertEqual(info["model_family"], "Qwen2.5-1.5B-Instruct")
            self.assertEqual(info["context_length"], 32768)
            self.assertEqual(info["files"], 2)

    def test_rejects_tampered_missing_or_malformed_snapshots_without_content(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            snapshot = make_snapshot(root)
            (root / "LICENSE").write_bytes(b"tampered")
            with self.assertRaises(gs.SnapshotError):
                gs.verify_snapshot(root, snapshot)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            snapshot = make_snapshot(root)
            (root / "model.safetensors").unlink()
            with self.assertRaises(gs.SnapshotError):
                gs.verify_snapshot(root, snapshot)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            snapshot = make_snapshot(root)
            value = json.loads(snapshot.read_text(encoding="utf-8"))
            value["files"][0]["path"] = "../escape"
            snapshot.write_text(json.dumps(value), encoding="utf-8")
            with self.assertRaises(gs.SnapshotError):
                gs.verify_snapshot(root, snapshot)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            bad = root / "bad.json"
            bad.write_text("{not json", encoding="utf-8")
            with self.assertRaises(gs.SnapshotError):
                gs.load_snapshot(bad)
        # Engine construction must verify the snapshot before importing torch.
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(gs.SnapshotError):
                gs.GenerationEngine(Path(tmp))


class RequestBoundaryTests(unittest.TestCase):
    def test_accepts_strict_messages_and_tokens(self):
        payload = {"messages": [
            {"role": "system", "content": "系统"},
            {"role": "user", "content": "改写"},
            {"role": "assistant", "content": "草稿"},
            {"role": "user", "content": "继续"},
        ], "max_new_tokens": 512}
        self.assertEqual(gs.decode_request(payload), payload)

    def test_rejects_extra_fields_bad_roles_bool_tokens_and_oversize_content(self):
        good = {"messages": [{"role": "user", "content": "改写"}], "max_new_tokens": 16}
        bad_values = [
            None, [], {}, {**good, "extra": 1}, {**good, "max_new_tokens": True},
            {**good, "max_new_tokens": 0}, {**good, "max_new_tokens": 1025},
            {**good, "max_new_tokens": "16"}, {**good, "messages": []},
            {**good, "messages": good["messages"] * 5},
            {**good, "messages": [{"role": "tool", "content": "x"}]},
            {**good, "messages": [{"role": "user", "content": "   "}]},
            {**good, "messages": [{"role": "user", "content": 123}]},
            {**good, "messages": [{"role": "user", "content": "x", "extra": 1}]},
            {**good, "messages": [{"role": "user", "content": "x" * (gs.MAX_MESSAGE_CHARS + 1)}]},
        ]
        for value in bad_values:
            with self.subTest(value=str(value)[:80]):
                with self.assertRaises(gs.InputError):
                    gs.decode_request(value)
        gs.decode_request({**good, "messages": good["messages"] * 4})


class FakeEngine:
    def __init__(self, *, fail=None):
        self.fail = fail
        self.calls = []

    def health(self):
        return {"status": "ok", "model_fingerprint": "a" * 64, "model_family": "Qwen2.5-1.5B-Instruct",
                "context_length": 32768, "device": "cpu", "dtype": "float32"}

    def generate(self, payload):
        gs.decode_request(payload)
        self.calls.append(payload)
        if self.fail == "input":
            raise gs.InputError("invalid_input")
        if self.fail == "runtime":
            raise RuntimeError("PRIVATE ENGINE ERROR")
        return {"model_fingerprint": "a" * 64, "text": '{"ok":true}', "prompt_tokens": 4,
                "completion_tokens": 2, "latency_ms": 3, "finish_reason": "stop"}


class HandlerTests(unittest.TestCase):
    def setUp(self):
        self.engine = FakeEngine()
        self.httpd = gs.Server(("127.0.0.1", 0), gs.make_handler(self.engine))
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()
        self.url = f"http://127.0.0.1:{self.httpd.server_address[1]}"
        self.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        self.thread.join(timeout=5)

    def request(self, path, data=None, *, headers=None):
        request = urllib.request.Request(self.url + path, data=data, method="POST" if data is not None else "GET",
                                         headers=headers or {})
        try:
            with self.opener.open(request, timeout=5) as response:
                return response.status, json.loads(response.read())
        except urllib.error.HTTPError as exc:
            return exc.code, json.loads(exc.read())

    def test_health_and_generate_roundtrip(self):
        status, body = self.request("/health")
        self.assertEqual(status, 200)
        self.assertEqual(body["status"], "ok")
        payload = json.dumps({"messages": [{"role": "user", "content": "SECRET PROMPT"}], "max_new_tokens": 8}).encode()
        status, body = self.request("/generate", payload, headers={"Content-Type": "application/json"})
        self.assertEqual(status, 200)
        self.assertEqual(set(body), {"model_fingerprint", "text", "prompt_tokens", "completion_tokens",
                                     "latency_ms", "finish_reason"})
        self.assertEqual(self.engine.calls[-1]["messages"][0]["content"], "SECRET PROMPT")

    def test_rejects_malformed_json_bad_roles_and_media_type_as_400(self):
        headers = {"Content-Type": "application/json"}
        bad_bodies = [
            b"{",
            b"\xff\xfe",
            b"{}",
            json.dumps({"messages": [{"role": [], "content": "x"}], "max_new_tokens": 8}).encode(),
            json.dumps({"messages": [{"role": "user", "content": "x"}], "max_new_tokens": 0}).encode(),
        ]
        for body in bad_bodies:
            status, response = self.request("/generate", body, headers=headers)
            self.assertEqual((status, response), (400, {"error": "invalid_input"}))
        payload = json.dumps({"messages": [{"role": "user", "content": "x"}], "max_new_tokens": 8}).encode()
        for request_headers in ({}, {"Content-Type": "text/plain"}):
            status, response = self.request("/generate", payload, headers=request_headers)
            self.assertEqual((status, response), (400, {"error": "invalid_input"}))
        status, response = self.request("/generate", payload, headers={"Content-Type": "application/json; charset=utf-8"})
        self.assertEqual(status, 200)

    def test_rejects_untrusted_host_origin_and_bounds_queue(self):
        port = self.httpd.server_address[1]
        payload = json.dumps({"messages": [{"role": "user", "content": "x"}], "max_new_tokens": 8}).encode()
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        conn.request("GET", "/health", headers={"Host": "evil.example"})
        response = conn.getresponse()
        self.assertEqual((response.status, json.loads(response.read())), (403, {"error": "forbidden"}))
        conn.request("POST", "/generate", body=payload,
                     headers={"Content-Type": "application/json", "Origin": "https://evil.example"})
        response = conn.getresponse()
        self.assertEqual((response.status, json.loads(response.read())), (403, {"error": "forbidden"}))
        conn.request("POST", "/generate", body=payload,
                     headers={"Content-Type": "application/json", "Origin": self.url})
        response = conn.getresponse()
        self.assertEqual(response.status, 200)
        response.read()
        conn.close()
        self.httpd.queue_slots = threading.BoundedSemaphore(0)
        self.httpd.queue_wait_seconds = 0.01
        status, response = self.request("/generate", payload, headers={"Content-Type": "application/json"})
        self.assertEqual((status, response), (503, {"error": "busy"}))

    def test_errors_are_generic_and_never_echo_prompt(self):
        secret = "SECRET PROMPT MUST NOT ECHO"
        invalid = json.dumps({"messages": [{"role": "user", "content": secret}], "max_new_tokens": 0}).encode()
        status, body = self.request("/generate", invalid, headers={"Content-Type": "application/json"})
        self.assertEqual((status, body), (400, {"error": "invalid_input"}))
        self.assertNotIn(secret, json.dumps(body))
        for mode, expected in (("runtime", (500, {"error": "generation_failed"})),
                               ("input", (400, {"error": "invalid_input"}))):
            self.engine.fail = mode
            payload = json.dumps({"messages": [{"role": "user", "content": secret}], "max_new_tokens": 8}).encode()
            status, body = self.request("/generate", payload, headers={"Content-Type": "application/json"})
            self.assertEqual((status, body), expected)
            self.assertNotIn(secret, json.dumps(body))
            self.assertNotIn("PRIVATE ENGINE ERROR", json.dumps(body))
        status, body = self.request("/generate", b"")
        self.assertEqual((status, body), (400, {"error": "invalid_input"}))
        for path in ("/unknown", "/generate"):
            status, body = self.request(path)
            self.assertEqual((status, body), (404, {"error": "not_found"}))


if __name__ == "__main__":
    unittest.main()
