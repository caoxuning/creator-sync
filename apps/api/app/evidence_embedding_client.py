"""Stdlib-only loopback client for the local Q2 embedding service.

The business API never imports torch/transformers and never sends task content
to a non-loopback endpoint. Any transport, configuration or response-shape
problem is converted to EmbeddingUnavailable so retrieval degrades explicitly.
"""
import base64
import json
import math
import urllib.error
import urllib.request
from typing import Any

DEFAULT_MODEL_FINGERPRINT = '368addcb833b29db7c58aa787c300033dfb5627fcbd972a21941091b8ce255d5'
EXPECTED_DIMENSION = 2048
MAX_BATCH = 32
MAX_TEXT = 2000
MAX_IMAGE_BYTES = 10 * 1024 * 1024
# Base64 expands raw image bytes by 4/3; keep each JSON request below the
# embedding server's 64 MiB body cap with room for the small JSON envelope.
MAX_IMAGE_REQUEST_BYTES = 45 * 1024 * 1024
ALLOWED_MIME_TYPES = ('image/jpeg', 'image/png', 'image/webp')
NORM_TOLERANCE = 0.02


class EmbeddingUnavailable(RuntimeError):
    """Safe operational failure; details are never propagated to callers."""


class _RejectRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


# Always bypass environment HTTP(S)_PROXY and never follow redirects: private
# task text or image bytes must not leave the validated loopback endpoint.
_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}), _RejectRedirect())


def _json_request(url: str, payload: dict[str, Any], timeout: float) -> Any:
    data = json.dumps(payload, ensure_ascii=False, allow_nan=False).encode('utf-8')
    request = urllib.request.Request(url, data=data, method='POST', headers={'Content-Type': 'application/json'})
    try:
        with _OPENER.open(request, timeout=timeout) as response:
            if response.status != 200:
                raise EmbeddingUnavailable()
            body = response.read(16 * 1024 * 1024 + 1)
            if len(body) > 16 * 1024 * 1024:
                raise EmbeddingUnavailable()
            return json.loads(body.decode('utf-8'))
    except EmbeddingUnavailable:
        raise
    except Exception:
        raise EmbeddingUnavailable() from None


def _json_get(url: str, timeout: float) -> Any:
    request = urllib.request.Request(url, method='GET')
    try:
        with _OPENER.open(request, timeout=timeout) as response:
            if response.status != 200:
                raise EmbeddingUnavailable()
            body = response.read(1024 * 1024)
            return json.loads(body.decode('utf-8'))
    except EmbeddingUnavailable:
        raise
    except Exception:
        raise EmbeddingUnavailable() from None


def _valid_vector(value: Any) -> list[float]:
    if not isinstance(value, list) or len(value) != EXPECTED_DIMENSION:
        raise EmbeddingUnavailable()
    vector: list[float] = []
    norm = 0.0
    for number in value:
        if isinstance(number, bool) or not isinstance(number, (int, float)):
            raise EmbeddingUnavailable()
        number = float(number)
        if not math.isfinite(number):
            raise EmbeddingUnavailable()
        vector.append(number)
        norm += number * number
    norm = math.sqrt(norm)
    if not math.isfinite(norm) or abs(norm - 1.0) > NORM_TOLERANCE:
        raise EmbeddingUnavailable()
    return vector


def _validate_payload(payload: Any, expected_count: int, fingerprint: str) -> tuple[list[list[float]], str]:
    if not isinstance(payload, dict):
        raise EmbeddingUnavailable()
    if payload.get('model_fingerprint') != fingerprint or payload.get('dimension') != EXPECTED_DIMENSION:
        raise EmbeddingUnavailable()
    raw_vectors = payload.get('vectors')
    if not isinstance(raw_vectors, list) or len(raw_vectors) != expected_count:
        raise EmbeddingUnavailable()
    return [_valid_vector(vector) for vector in raw_vectors], fingerprint


class EmbeddingClient:
    def __init__(self, settings):
        self.base_url = str(settings.evidence_embedding_url).rstrip('/')
        self.fingerprint = settings.evidence_embedding_fingerprint
        self.query_timeout = float(settings.evidence_query_timeout_seconds)
        self.index_timeout = float(settings.evidence_index_timeout_seconds)

    @property
    def enabled(self) -> bool:
        return bool(self.base_url)

    def _embed(self, inputs: list[dict[str, Any]], timeout: float) -> tuple[list[list[float]], str]:
        if not self.enabled:
            raise EmbeddingUnavailable()
        if not inputs or len(inputs) > MAX_BATCH:
            raise ValueError('invalid_embedding_batch')
        payload = _json_request(self.base_url + '/embed', {'inputs': inputs}, timeout)
        return _validate_payload(payload, len(inputs), self.fingerprint)

    def embed_texts(self, texts: list[str], *, index: bool = False) -> tuple[list[list[float]], str]:
        if not isinstance(texts, list) or not texts or len(texts) > MAX_BATCH:
            raise ValueError('invalid_embedding_batch')
        inputs = []
        for text in texts:
            if not isinstance(text, str) or not text.strip() or len(text) > MAX_TEXT:
                raise ValueError('invalid_embedding_text')
            inputs.append({'kind': 'text', 'text': text})
        return self._embed(inputs, self.index_timeout if index else self.query_timeout)

    def embed_images(self, images: list[tuple[bytes, str]]) -> tuple[list[list[float]], str]:
        if not isinstance(images, list) or not images or len(images) > MAX_BATCH:
            raise ValueError('invalid_embedding_batch')
        inputs = []
        raw_bytes = 0
        for data, mime_type in images:
            if not isinstance(data, bytes) or not data or len(data) > MAX_IMAGE_BYTES:
                raise ValueError('invalid_embedding_image')
            if mime_type not in ALLOWED_MIME_TYPES:
                raise ValueError('invalid_embedding_image')
            raw_bytes += len(data)
            if raw_bytes > MAX_IMAGE_REQUEST_BYTES:
                raise ValueError('invalid_embedding_image_batch_size')
            inputs.append({'kind': 'image', 'mime_type': mime_type,
                           'data_base64': base64.b64encode(data).decode('ascii')})
        return self._embed(inputs, self.index_timeout)

    def health(self) -> dict[str, Any]:
        if not self.enabled:
            raise EmbeddingUnavailable()
        payload = _json_get(self.base_url + '/health', self.query_timeout)
        if (not isinstance(payload, dict) or payload.get('status') != 'ok'
                or payload.get('model_fingerprint') != self.fingerprint
                or payload.get('dimension') != EXPECTED_DIMENSION):
            raise EmbeddingUnavailable()
        return {'status': 'ok', 'model_fingerprint': self.fingerprint, 'dimension': EXPECTED_DIMENSION}
