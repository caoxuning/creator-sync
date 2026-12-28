"""Loopback embedding service input-boundary regressions (no model load required)."""
from __future__ import annotations

import base64
import importlib.util
import io
import sys
import unittest
from pathlib import Path

PILOT_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PILOT_DIR))

HAS_PIL = importlib.util.find_spec("PIL") is not None


def png_bytes(size=(2, 2), mode="RGB"):
    from PIL import Image
    buffer = io.BytesIO()
    Image.new(mode, size, (40, 80, 120)).save(buffer, format="PNG")
    return buffer.getvalue()


@unittest.skipUnless(HAS_PIL, "Pillow is required for image input validation tests")
class InputBoundaryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import embedding_server
        cls.server = embedding_server

    def test_accepts_bounded_text_and_real_image_inputs(self):
        data = png_bytes()
        prepared = self.server.decode_inputs({"inputs": [
            {"kind": "text", "text": "暖光露营灯"},
            {"kind": "image", "mime_type": "image/png", "data_base64": base64.b64encode(data).decode("ascii")},
        ]})
        self.assertEqual(prepared[0], {"text": "暖光露营灯"})
        self.assertEqual(prepared[1]["image"].size, (2, 2))

    def test_rejects_bad_payload_batch_and_text_shapes(self):
        for payload in (
            None, {}, {"inputs": []}, {"inputs": "text"}, {"inputs": [{}]},
            {"inputs": [{"kind": "text"}]}, {"inputs": [{"kind": "text", "text": "   "}]},
            {"inputs": [{"kind": "text", "text": "x" * (self.server.MAX_TEXT + 1)}]},
            {"inputs": [{"kind": "text", "text": "ok", "extra": 1}]},
            {"inputs": [{"kind": "text", "text": "ok"}] * (self.server.MAX_INPUTS + 1)},
        ):
            with self.subTest(payload=str(payload)[:80]):
                with self.assertRaises(self.server.InputError):
                    self.server.decode_inputs(payload)

    def test_rejects_bad_image_payloads_without_echoing_content(self):
        valid = base64.b64encode(png_bytes()).decode("ascii")
        for payload in (
            {"kind": "image", "mime_type": "image/gif", "data_base64": valid},
            {"kind": "image", "mime_type": "image/png", "data_base64": "not base64!"},
            {"kind": "image", "mime_type": "image/png", "data_base64": base64.b64encode(b"plain text").decode("ascii")},
            {"kind": "image", "mime_type": "image/png", "data_base64": valid, "extra": 1},
            {"kind": "image", "mime_type": "image/png", "data_base64": ""},
        ):
            with self.subTest(keys=sorted(payload)):
                with self.assertRaises(self.server.InputError):
                    self.server.decode_inputs({"inputs": [payload]})


if __name__ == "__main__":
    unittest.main()
