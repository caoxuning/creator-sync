"""Offline contract for the loopback embedding client and settings guards."""
import base64
import hashlib
import json
import math
import socket
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread

import pytest
from pydantic import ValidationError

from app import evidence_embedding_client as embedding_client_module
from app.config import Settings
from app.evidence_embedding_client import DEFAULT_MODEL_FINGERPRINT, EmbeddingClient, EmbeddingUnavailable


def unit(index=0):
    vector = [0.0] * 2048
    vector[index] = 1.0
    return vector


class FakeServer:
    def __init__(self, *, fingerprint=DEFAULT_MODEL_FINGERPRINT, responder=None, delay=0.0, drip=0.0, header_drip=0.0):
        self.fingerprint = fingerprint
        self.responder = responder
        self.delay = delay
        self.drip = drip
        self.header_drip = header_drip
        self.raw_body = None
        self.declared_length = None
        self.get_location = None
        self.get_requests = 0
        self.served = 0
        self.requests = []
        owner = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                return

            def finish_body(self, raw):
                owner.served += 1
                declared = owner.declared_length if owner.declared_length is not None else len(raw)
                self.send_header('Content-Length', str(declared))
                self.end_headers()
                if not owner.drip:
                    self.wfile.write(raw)
                    return
                try:
                    for offset in range(0, len(raw), 32):
                        self.wfile.write(raw[offset:offset + 32])
                        self.wfile.flush()
                        time.sleep(owner.drip)
                except (BrokenPipeError, ConnectionResetError, OSError):
                    pass

            def raw_header_drip(self, status, raw):
                owner.served += 1
                reason = 'OK' if status == 200 else 'Error'
                try:
                    self.wfile.write(f'HTTP/1.1 {status} {reason}\r\n'.encode())
                    self.wfile.flush()
                    for index in range(10):
                        time.sleep(owner.header_drip)
                        self.wfile.write(f'X-Drip-{index}: x\r\n'.encode())
                        self.wfile.flush()
                    self.wfile.write(f'Content-Type: application/json\r\nContent-Length: {len(raw)}\r\n\r\n'.encode())
                    self.wfile.flush()
                    self.wfile.write(raw)
                    self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError, OSError):
                    pass

            def do_GET(self):
                owner.get_requests += 1
                if owner.delay:
                    time.sleep(owner.delay)
                if owner.get_location:
                    self.send_response(302)
                    self.send_header('Location', owner.get_location)
                    self.send_header('Content-Length', '0')
                    self.end_headers()
                    return
                if self.path != '/health':
                    self.send_response(404)
                    self.end_headers()
                    return
                body = json.dumps({'status': 'ok', 'model_fingerprint': owner.fingerprint, 'dimension': 2048}).encode()
                if owner.raw_body is not None:
                    body = owner.raw_body
                if owner.header_drip:
                    self.raw_header_drip(200, body)
                    return
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.finish_body(body)

            def do_POST(self):
                length = int(self.headers.get('Content-Length', '0'))
                payload = json.loads(self.rfile.read(length))
                owner.requests.append((self.path, payload))
                if owner.delay:
                    time.sleep(owner.delay)
                status, body = owner.responder(self.path, payload, owner)
                raw = owner.raw_body if owner.raw_body is not None else json.dumps(body, allow_nan=True).encode()
                if owner.header_drip:
                    self.raw_header_drip(status, raw)
                    return
                self.send_response(status)
                if status in {301, 302, 303, 307, 308} and isinstance(body, dict) and isinstance(body.get('location'), str):
                    self.send_header('Location', body['location'])
                self.send_header('Content-Type', 'application/json')
                self.finish_body(raw)

        self.httpd = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.thread = Thread(target=self.httpd.serve_forever, daemon=True)

    @property
    def url(self):
        return f'http://127.0.0.1:{self.httpd.server_address[1]}'

    def __enter__(self):
        self.thread.start()
        return self

    def __exit__(self, *args):
        self.httpd.shutdown()
        self.httpd.server_close()
        self.thread.join(timeout=5)


def good_response(payload, server):
    inputs = payload.get('inputs', [])
    return 200, {'model_fingerprint': server.fingerprint, 'dimension': 2048,
                 'vectors': [unit(index) for index, _ in enumerate(inputs)]}


def good_route(path, payload, server):
    return good_response(payload, server)


def test_settings_allow_only_loopback_embedding_service_and_valid_weights():
    settings = Settings(evidence_embedding_url='http://127.0.0.1:9311')
    assert settings.evidence_embedding_url == 'http://127.0.0.1:9311'
    assert settings.evidence_embedding_fingerprint == DEFAULT_MODEL_FINGERPRINT
    for bad in ('http://example.com:8000', 'http://127.0.0.1:8000/path', 'http://user@127.0.0.1:8000',
                'https://127.0.0.1:8000/?q=1', 'file:///tmp/x', 'ftp://127.0.0.1:21'):
        with pytest.raises(ValidationError):
            Settings(evidence_embedding_url=bad)
    with pytest.raises(ValidationError):
        Settings(evidence_embedding_fingerprint='not-a-digest')
    with pytest.raises(ValidationError):
        Settings(evidence_hybrid_lexical_weight=0, evidence_hybrid_vector_weight=0)
    with pytest.raises(ValidationError):
        Settings(evidence_hybrid_lexical_weight=-0.1)
    with pytest.raises(ValidationError):
        Settings(evidence_vector_min_similarity=2)
    with pytest.raises(ValidationError):
        Settings(evidence_near_duplicate_similarity=0.1, evidence_vector_min_similarity=0.5)
    with pytest.raises(ValidationError):
        Settings(evidence_query_timeout_seconds=0)
    with pytest.raises(ValidationError):
        Settings(evidence_index_timeout_seconds=0)
    with pytest.raises(ValidationError):
        Settings(environment='production', cookie_secure=True, app_origins='https://example.com')
    production = Settings(environment='production', cookie_secure=True, app_origins='https://example.com',
                          evidence_embedding_url='http://127.0.0.1:9311')
    assert production.evidence_embedding_url == 'http://127.0.0.1:9311'


def test_client_encodes_text_and_images_through_loopback_and_validates_response():
    def responder(path, payload, server):
        if path == '/embed':
            return good_response(payload, server)
        return 404, {'error': 'not_found'}

    with FakeServer(responder=responder) as server:
        client = EmbeddingClient(Settings(evidence_embedding_url=server.url))
        texts, fingerprint = client.embed_texts(['warm light', 'camping'])
        assert len(texts) == 2 and texts[0][0] == 1.0 and texts[1][1] == 1.0
        assert fingerprint == DEFAULT_MODEL_FINGERPRINT
        image = b'\x89PNG\r\n\x1a\nfake'
        vectors, fp = client.embed_images([(image, 'image/png')])
        assert fp == DEFAULT_MODEL_FINGERPRINT and len(vectors) == 1 and len(vectors[0]) == 2048
        assert client.health() == {'status': 'ok', 'model_fingerprint': DEFAULT_MODEL_FINGERPRINT, 'dimension': 2048}
        text_request = server.requests[0][1]['inputs']
        assert text_request == [{'kind': 'text', 'text': 'warm light'}, {'kind': 'text', 'text': 'camping'}]
        image_request = server.requests[1][1]['inputs'][0]
        assert image_request['kind'] == 'image' and image_request['mime_type'] == 'image/png'
        assert base64.b64decode(image_request['data_base64']) == image
        assert 'warm light' not in json.dumps(server.requests[1][1])


@pytest.mark.parametrize('mode', ['wrong_fingerprint', 'wrong_dimension', 'count_mismatch', 'nonfinite',
                                  'not_unit', 'http_error', 'broken_json', 'overflow_vector',
                                  'float_dimension', 'bool_dimension'])
def test_client_rejects_untrusted_or_broken_service_responses(mode):
    def responder(path, payload, server):
        if mode == 'broken_json':
            return 200, {'model_fingerprint': server.fingerprint, 'dimension': 2048, 'vectors': 'not-a-list'}
        if mode == 'http_error':
            return 503, {'error': 'down'}
        body = good_response(payload, server)[1]
        if mode == 'wrong_fingerprint':
            body['model_fingerprint'] = 'a' * 64
        elif mode == 'wrong_dimension':
            body['vectors'] = [[0.0] * 16]
        elif mode == 'count_mismatch':
            body['vectors'] = body['vectors'][:-1]
        elif mode == 'nonfinite':
            body['vectors'][0][0] = float('nan')
        elif mode == 'not_unit':
            body['vectors'][0] = [0.0] * 2048
        elif mode == 'overflow_vector':
            body['vectors'][0][0] = 10 ** 400
        elif mode == 'float_dimension':
            body['dimension'] = 2048.0
        elif mode == 'bool_dimension':
            body['dimension'] = True
        # Response shape from broken_json is rejected by field validation too.
        if mode == 'broken_json':
            body = {'model_fingerprint': server.fingerprint, 'dimension': 2048, 'vectors': [[1]]}
        return 200, body

    with FakeServer(responder=responder) as server:
        client = EmbeddingClient(Settings(evidence_embedding_url=server.url))
        with pytest.raises(EmbeddingUnavailable):
            client.embed_texts(['alpha'])


def test_client_bounds_inputs_and_requires_configured_service(monkeypatch):
    disabled = EmbeddingClient(Settings())
    assert not disabled.enabled
    with pytest.raises(EmbeddingUnavailable):
        disabled.embed_texts(['alpha'])
    with FakeServer(responder=good_route) as server:
        client = EmbeddingClient(Settings(evidence_embedding_url=server.url))
        with pytest.raises(ValueError):
            client.embed_texts([])
        with pytest.raises(ValueError):
            client.embed_texts(['x'] * 33)
        with pytest.raises(ValueError):
            client.embed_texts(['x' * 2001])
        with pytest.raises(ValueError):
            client.embed_images([(b'x' * (10 * 1024 * 1024 + 1), 'image/png')])
        with pytest.raises(ValueError):
            client.embed_images([(b'x', 'image/svg+xml')])
        monkeypatch.setattr(embedding_client_module, 'MAX_IMAGE_REQUEST_BYTES', 10)
        with pytest.raises(ValueError):
            client.embed_images([(b'123456', 'image/png'), (b'123456', 'image/png')])
        assert server.requests == []


def test_client_times_out_stalled_loopback_service():
    with FakeServer(responder=good_route, delay=0.25) as server:
        client = EmbeddingClient(Settings(evidence_embedding_url=server.url,
                                          evidence_query_timeout_seconds=0.05,
                                          evidence_index_timeout_seconds=0.05))
        for call in (lambda: client.embed_texts(['alpha']), client.health):
            started = time.monotonic()
            with pytest.raises(EmbeddingUnavailable):
                call()
            assert time.monotonic() - started < 0.2


def test_client_times_out_slow_drip_body_within_wall_clock_deadline():
    with FakeServer(responder=good_route, drip=0.04) as server:
        client = EmbeddingClient(Settings(evidence_embedding_url=server.url,
                                          evidence_query_timeout_seconds=0.08,
                                          evidence_index_timeout_seconds=0.08))
        started = time.monotonic()
        with pytest.raises(EmbeddingUnavailable):
            client.embed_texts(['alpha'])
        assert time.monotonic() - started < 0.6
        assert server.served == 1


def test_client_times_out_slow_drip_headers_within_wall_clock_deadline():
    with FakeServer(responder=good_route, header_drip=0.05) as server:
        client = EmbeddingClient(Settings(evidence_embedding_url=server.url,
                                          evidence_query_timeout_seconds=0.08,
                                          evidence_index_timeout_seconds=0.08))
        for call in (lambda: client.embed_texts(['alpha']), client.health):
            started = time.monotonic()
            with pytest.raises(EmbeddingUnavailable):
                call()
            assert time.monotonic() - started < 0.35
        assert server.served == 2


@pytest.mark.parametrize('call', ['embed', 'health'])
def test_client_rejects_valid_json_prefix_when_content_length_is_unsatisfied(call):
    with FakeServer(responder=good_route) as server:
        if call == 'embed':
            raw = json.dumps(good_response({'inputs': [{'kind': 'text', 'text': 'alpha'}]}, server)[1]).encode()
        else:
            raw = json.dumps({'status': 'ok', 'model_fingerprint': server.fingerprint, 'dimension': 2048}).encode()
        server.raw_body = raw
        server.declared_length = len(raw) + 50
        client = EmbeddingClient(Settings(evidence_embedding_url=server.url))
        with pytest.raises(EmbeddingUnavailable):
            if call == 'embed':
                client.embed_texts(['alpha'])
            else:
                client.health()
        assert server.served == 1


def test_client_interrupts_hanging_connect_at_wall_clock_deadline(monkeypatch):
    real_socket = socket.socket

    class HangingConnect(real_socket):
        def connect(self, address):
            while True:
                if self.fileno() == -1:
                    raise TimeoutError()
                time.sleep(0.005)

    monkeypatch.setattr(embedding_client_module.socket, 'socket', HangingConnect)
    client = EmbeddingClient(Settings(evidence_embedding_url='http://127.0.0.1:9',
                                      evidence_query_timeout_seconds=0.08,
                                      evidence_index_timeout_seconds=0.08))
    for call in (lambda: client.embed_texts(['alpha']), client.health):
        started = time.monotonic()
        with pytest.raises(EmbeddingUnavailable):
            call()
        assert time.monotonic() - started < 0.35


def test_client_ignores_proxy_environment_and_rejects_redirects(monkeypatch):
    respond = lambda path, payload, server: good_response(payload, server)
    with FakeServer(responder=respond) as real, FakeServer(responder=respond) as proxy:
        for key in ('http_proxy', 'HTTP_PROXY', 'https_proxy', 'HTTPS_PROXY', 'all_proxy', 'ALL_PROXY'):
            monkeypatch.setenv(key, proxy.url)
        for key in ('no_proxy', 'NO_PROXY'):
            monkeypatch.delenv(key, raising=False)
        client = EmbeddingClient(Settings(evidence_embedding_url=real.url))
        client.embed_texts(['private loopback text'])
        assert len(real.requests) == 1 and proxy.requests == []
    with FakeServer(responder=respond) as target:
        with FakeServer(responder=lambda path, payload, server: (302, {'location': target.url + '/embed'})) as redirect:
            redirect.get_location = target.url + '/health'
            client = EmbeddingClient(Settings(evidence_embedding_url=redirect.url))
            with pytest.raises(EmbeddingUnavailable):
                client.embed_texts(['alpha'])
            with pytest.raises(EmbeddingUnavailable):
                client.health()
            assert target.requests == [] and target.get_requests == 0


def test_client_health_requires_expected_fingerprint():
    with FakeServer(fingerprint='b' * 64) as server:
        client = EmbeddingClient(Settings(evidence_embedding_url=server.url))
        with pytest.raises(EmbeddingUnavailable):
            client.health()
