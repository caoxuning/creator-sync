"""Stdlib-only loopback client for the local Q2 embedding service.

The business API never imports torch/transformers and never sends task content
to a non-loopback endpoint. Any transport, configuration or response-shape
problem is converted to EmbeddingUnavailable so retrieval degrades explicitly.
"""
import base64
import http.client
import json
import math
import socket
import ssl
import threading
import time
from contextlib import contextmanager
from typing import Any
from urllib.parse import urlsplit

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


@contextmanager
def _open_loopback(url: str, *, method: str, data: bytes | None, headers: dict[str, str], deadline: float):
    """Open a direct loopback connection with a wall-clock watchdog.

    http.client timeouts apply per socket operation, so a slow-drip header
    stream could otherwise keep resetting the timeout indefinitely.  The
    watchdog starts before socket creation and shuts the active socket down at
    the monotonic deadline, covering TCP connect, TLS handshake, status/header
    reads and body reads without using environment proxies or following
    redirects.
    """
    parts = urlsplit(url)
    host = parts.hostname
    if not host or parts.scheme not in {'http', 'https'}:
        raise OSError('unsupported loopback URL')
    port = parts.port or (443 if parts.scheme == 'https' else 80)
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise TimeoutError()
    holder: dict[str, socket.socket | None] = {'sock': None}
    expired = threading.Event()

    def expire():
        expired.set()
        current = holder.get('sock')
        if current is None:
            return
        try:
            current.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass
        try:
            current.close()
        except OSError:
            pass

    timer = threading.Timer(remaining, expire)
    timer.daemon = True
    timer.start()
    connection = None
    try:
        connected_sock = None
        last_error: BaseException | None = None
        for family, socktype, proto, _, sockaddr in socket.getaddrinfo(host, port, 0, socket.SOCK_STREAM):
            remaining = deadline - time.monotonic()
            if remaining <= 0 or expired.is_set():
                raise TimeoutError()
            candidate = None
            try:
                candidate = socket.socket(family, socktype, proto)
                holder['sock'] = candidate
                candidate.settimeout(remaining)
                candidate.connect(sockaddr)
                if parts.scheme == 'https':
                    context = ssl.create_default_context()
                    candidate = context.wrap_socket(candidate, server_hostname=host, do_handshake_on_connect=False)
                    holder['sock'] = candidate
                    remaining = deadline - time.monotonic()
                    if remaining <= 0 or expired.is_set():
                        raise TimeoutError()
                    candidate.settimeout(remaining)
                    candidate.do_handshake()
                connected_sock = candidate
                break
            except Exception as exc:
                last_error = exc
                current = holder.get('sock') or candidate
                if current is not None:
                    try:
                        current.close()
                    except OSError:
                        pass
                holder['sock'] = None
                if expired.is_set() or time.monotonic() >= deadline or isinstance(exc, (TimeoutError, socket.timeout)):
                    raise TimeoutError() from None
        if connected_sock is None:
            if last_error is not None:
                raise last_error
            raise OSError('no loopback addresses')
        if expired.is_set() or time.monotonic() >= deadline:
            raise TimeoutError()
        holder['sock'] = connected_sock
        connected_sock.settimeout(max(0.001, deadline - time.monotonic()))
        timeout = max(0.001, deadline - time.monotonic())
        # The socket is already connected (and TLS-wrapped for https), so
        # HTTPConnection uses it directly without calling its own connect().
        connection = http.client.HTTPConnection(host, port, timeout=timeout)
        connection.sock = connected_sock
        target = parts.path or '/'
        if parts.query:
            target += '?' + parts.query
        connection.request(method, target, body=data, headers=headers)
        response = connection.getresponse()
        yield response
    finally:
        timer.cancel()
        if connection is not None:
            try:
                connection.close()
            except OSError:
                pass
        leftover = holder.get('sock')
        if leftover is not None:
            try:
                leftover.close()
            except OSError:
                pass


def _read_body(response, deadline: float, max_bytes: int) -> bytes:
    chunks = []
    total = 0
    reader = getattr(response, 'read1', response.read)
    raw = getattr(getattr(response, 'fp', None), 'raw', None)
    sock = getattr(raw, '_sock', None)
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise EmbeddingUnavailable()
        if sock is not None:
            try:
                sock.settimeout(remaining)
            except OSError:
                pass
        try:
            chunk = reader(min(65_536, max_bytes + 1 - total))
        except (TimeoutError, socket.timeout):
            raise EmbeddingUnavailable() from None
        except http.client.HTTPException:
            raise EmbeddingUnavailable() from None
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise EmbeddingUnavailable()
        chunks.append(chunk)
    if time.monotonic() >= deadline:
        raise EmbeddingUnavailable()
    if getattr(response, 'length', None) not in (None, 0):
        raise EmbeddingUnavailable()
    return b''.join(chunks)


def _json_request(url: str, payload: dict[str, Any], timeout: float) -> Any:
    deadline = time.monotonic() + timeout
    data = json.dumps(payload, ensure_ascii=False, allow_nan=False).encode('utf-8')
    try:
        with _open_loopback(url, method='POST', data=data,
                            headers={'Content-Type': 'application/json'}, deadline=deadline) as response:
            if time.monotonic() >= deadline or response.status != 200:
                raise EmbeddingUnavailable()
            body = _read_body(response, deadline, 16 * 1024 * 1024)
        return json.loads(body.decode('utf-8'))
    except EmbeddingUnavailable:
        raise
    except Exception:
        raise EmbeddingUnavailable() from None


def _json_get(url: str, timeout: float) -> Any:
    deadline = time.monotonic() + timeout
    try:
        with _open_loopback(url, method='GET', data=None, headers={}, deadline=deadline) as response:
            if time.monotonic() >= deadline or response.status != 200:
                raise EmbeddingUnavailable()
            body = _read_body(response, deadline, 1024 * 1024)
        return json.loads(body.decode('utf-8'))
    except EmbeddingUnavailable:
        raise
    except Exception:
        raise EmbeddingUnavailable() from None


def _valid_dimension(value: Any) -> bool:
    return type(value) is int and value == EXPECTED_DIMENSION


def _valid_vector(value: Any) -> list[float]:
    if not isinstance(value, list) or len(value) != EXPECTED_DIMENSION:
        raise EmbeddingUnavailable()
    vector: list[float] = []
    norm = 0.0
    for number in value:
        if isinstance(number, bool) or not isinstance(number, (int, float)):
            raise EmbeddingUnavailable()
        try:
            number = float(number)
        except (OverflowError, TypeError, ValueError):
            raise EmbeddingUnavailable() from None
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
    if payload.get('model_fingerprint') != fingerprint or not _valid_dimension(payload.get('dimension')):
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
                or not _valid_dimension(payload.get('dimension'))):
            raise EmbeddingUnavailable()
        return {'status': 'ok', 'model_fingerprint': self.fingerprint, 'dimension': EXPECTED_DIMENSION}
