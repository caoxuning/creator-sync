"""Stdlib-only loopback client for the local Q5 text generation service.

The business API never imports torch/transformers and never sends task content
to a non-loopback endpoint. Transport/configuration failures and malformed
service responses become structured exceptions with safe codes.
"""
from __future__ import annotations

import http.client
import json
import socket
import ssl
import threading
import time
from contextlib import contextmanager
from dataclasses import dataclass
from urllib.parse import urlsplit

DEFAULT_GENERATION_FINGERPRINT = 'dd924a11b4c220f385b51ffa522daea7c9f3d850e31b162bb5661df483c6d3ee'
MAX_MESSAGES = 4
MAX_MESSAGE_CHARS = 200_000
MAX_REQUEST_BYTES = 2 * 1024 * 1024
MAX_RESPONSE_BYTES = 512 * 1024
MAX_TEXT_CHARS = 65_536
MAX_TOKENS = 100_000
MAX_LATENCY_MS = 3_600_000
ALLOWED_ROLES = {'system', 'user', 'assistant'}
ALLOWED_FINISH = {'stop', 'length'}


class GenerationFailure(RuntimeError):
    failure_code = 'model_unavailable'


class GenerationUnavailable(GenerationFailure):
    failure_code = 'model_unavailable'


class GenerationTimeout(GenerationFailure):
    failure_code = 'timeout'


class GenerationInvalidResponse(GenerationFailure):
    failure_code = 'invalid_response'


@dataclass(frozen=True)
class GenerationResult:
    text: str
    prompt_tokens: int
    completion_tokens: int
    latency_ms: int
    finish_reason: str


@contextmanager
def _open_loopback(url: str, *, method: str, data: bytes | None, headers: dict[str, str], deadline: float):
    """Open a direct loopback connection with a wall-clock watchdog.

    http.client timeouts apply per socket operation, so slow-drip headers could
    keep resetting them indefinitely.  The watchdog starts before socket
    creation and shuts the active socket down at the monotonic deadline,
    covering TCP connect, TLS handshake, status/header reads and body reads,
    without proxies or redirects.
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


def _is_timeout(exc: BaseException) -> bool:
    return isinstance(exc, (TimeoutError, socket.timeout)) or isinstance(getattr(exc, 'reason', None), (TimeoutError, socket.timeout))


def _read_body(response, deadline: float) -> bytes:
    chunks = []
    total = 0
    reader = getattr(response, 'read1', response.read)
    raw = getattr(getattr(response, 'fp', None), 'raw', None)
    sock = getattr(raw, '_sock', None)
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise GenerationTimeout()
        if sock is not None:
            try:
                sock.settimeout(remaining)
            except OSError:
                pass
        try:
            chunk = reader(min(65_536, MAX_RESPONSE_BYTES + 1 - total))
        except (TimeoutError, socket.timeout):
            raise GenerationTimeout() from None
        except http.client.HTTPException:
            raise GenerationInvalidResponse() from None
        if not chunk:
            break
        total += len(chunk)
        if total > MAX_RESPONSE_BYTES:
            raise GenerationInvalidResponse()
        chunks.append(chunk)
    if time.monotonic() >= deadline:
        raise GenerationTimeout()
    if getattr(response, 'length', None) not in (None, 0):
        raise GenerationInvalidResponse()
    return b''.join(chunks)


def _read_json(url: str, *, payload: dict | None, timeout: float) -> object:
    deadline = time.monotonic() + timeout
    data = None
    method = 'GET'
    headers = {}
    if payload is not None:
        data = json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode('utf-8')
        method = 'POST'
        headers['Content-Type'] = 'application/json'
    try:
        with _open_loopback(url, method=method, data=data, headers=headers, deadline=deadline) as response:
            if time.monotonic() >= deadline:
                raise GenerationTimeout()
            if response.status == 400:
                raise GenerationInvalidResponse()
            if response.status != 200:
                raise GenerationUnavailable()
            body = _read_body(response, deadline)
        try:
            return json.loads(body.decode('utf-8'))
        except (UnicodeDecodeError, ValueError):
            raise GenerationInvalidResponse() from None
    except GenerationFailure:
        raise
    except Exception as exc:
        if time.monotonic() >= deadline or _is_timeout(exc):
            raise GenerationTimeout() from None
        if isinstance(exc, http.client.HTTPException):
            raise GenerationInvalidResponse() from None
        raise GenerationUnavailable() from None


def _non_negative_int(value, *, maximum: int) -> bool:
    return type(value) is int and 0 <= value <= maximum


class GenerationClient:
    def __init__(self, settings):
        self.base_url = str(settings.page_generation_url).rstrip('/')
        self.fingerprint = settings.page_generation_fingerprint
        self.timeout = float(settings.page_generation_timeout_seconds)

    @property
    def enabled(self) -> bool:
        return bool(self.base_url)

    def _validate_messages(self, messages, max_new_tokens: int) -> dict:
        if type(max_new_tokens) is not int or not 1 <= max_new_tokens <= 1024:
            raise ValueError('invalid_generation_tokens')
        if not isinstance(messages, list) or not 1 <= len(messages) <= MAX_MESSAGES:
            raise ValueError('invalid_generation_messages')
        normalized = []
        for message in messages:
            if not isinstance(message, dict) or set(message) != {'role', 'content'}:
                raise ValueError('invalid_generation_messages')
            role, content = message.get('role'), message.get('content')
            if not isinstance(role, str) or role not in ALLOWED_ROLES or not isinstance(content, str) or not content.strip():
                raise ValueError('invalid_generation_messages')
            if len(content) > MAX_MESSAGE_CHARS:
                raise ValueError('invalid_generation_messages')
            normalized.append({'role': role, 'content': content})
        payload = {'messages': normalized, 'max_new_tokens': max_new_tokens}
        encoded = json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode('utf-8')
        if len(encoded) > MAX_REQUEST_BYTES:
            raise ValueError('invalid_generation_request_size')
        return payload

    def _validate_generate(self, payload) -> GenerationResult:
        if not isinstance(payload, dict):
            raise GenerationInvalidResponse()
        if payload.get('model_fingerprint') != self.fingerprint:
            raise GenerationInvalidResponse()
        text = payload.get('text')
        if not isinstance(text, str) or not text.strip() or len(text) > MAX_TEXT_CHARS:
            raise GenerationInvalidResponse()
        prompt_tokens = payload.get('prompt_tokens')
        completion_tokens = payload.get('completion_tokens')
        latency_ms = payload.get('latency_ms')
        if not _non_negative_int(prompt_tokens, maximum=MAX_TOKENS):
            raise GenerationInvalidResponse()
        if not _non_negative_int(completion_tokens, maximum=MAX_TOKENS):
            raise GenerationInvalidResponse()
        if not _non_negative_int(latency_ms, maximum=MAX_LATENCY_MS):
            raise GenerationInvalidResponse()
        finish_reason = payload.get('finish_reason')
        if finish_reason not in ALLOWED_FINISH:
            raise GenerationInvalidResponse()
        return GenerationResult(text=text, prompt_tokens=prompt_tokens, completion_tokens=completion_tokens,
                                latency_ms=latency_ms, finish_reason=finish_reason)

    def generate(self, messages, max_new_tokens: int = 512) -> GenerationResult:
        if not self.enabled:
            raise GenerationUnavailable()
        payload = self._validate_messages(messages, max_new_tokens)
        value = _read_json(self.base_url + '/generate', payload=payload, timeout=self.timeout)
        return self._validate_generate(value)

    def health(self) -> dict:
        if not self.enabled:
            raise GenerationUnavailable()
        value = _read_json(self.base_url + '/health', payload=None, timeout=self.timeout)
        if not isinstance(value, dict) or value.get('status') != 'ok':
            raise GenerationInvalidResponse()
        if value.get('model_fingerprint') != self.fingerprint:
            raise GenerationInvalidResponse()
        family, context, device, dtype = (value.get('model_family'), value.get('context_length'),
                                          value.get('device'), value.get('dtype'))
        if (not isinstance(family, str) or not family or type(context) is not int or context <= 0
                or not isinstance(device, str) or not device or not isinstance(dtype, str) or not dtype):
            raise GenerationInvalidResponse()
        return {'status': 'ok', 'model_fingerprint': self.fingerprint, 'model_family': family,
                'context_length': context, 'device': device, 'dtype': dtype}
