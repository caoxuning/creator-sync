from app.errors import error_response
from app.services.rate_limit import FixedWindowLimiter, client_key

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class UploadPolicy:
    """One upload endpoint family: pre-parser body budget + error code.

    Single source of truth for CatalogUploadLimit and the multipart 400->422
    mapping in main.http_error. Adding an upload route means adding one row
    here; tests/test_upload_policy.py fails on drift in either direction.
    """
    pattern: re.Pattern
    limit: int
    size_code: str


UPLOAD_POLICIES: tuple[UploadPolicy, ...] = (
    UploadPolicy(re.compile(r"/api/v1/workspaces/[^/]+/catalog/media/?"), 11 * 1024 * 1024, "image_too_large"),
    UploadPolicy(re.compile(r"/api/v1/workspaces/[^/]+/marketplace/uploads/?"), 11 * 1024 * 1024, "image_too_large"),
    UploadPolicy(re.compile(r"/api/v1/workspaces/[^/]+/production/projects/[^/]+/uploads/?"), 11 * 1024 * 1024, "image_too_large"),
    UploadPolicy(re.compile(r"/api/v1/workspaces/[^/]+/production/projects/[^/]+/tasks/[^/]+/videos/?"), 33 * 1024 * 1024, "video_too_large"),
    UploadPolicy(re.compile(r"/api/v1/workspaces/[^/]+/finance/entries/[^/]+/settlements/[^/]+/receipts/?"), 11 * 1024 * 1024, "finance_receipt_too_large"),
    UploadPolicy(re.compile(r"/api/v1/workspaces/[^/]+/messaging/conversations/[^/]+/files/?"), 6 * 1024 * 1024, "messaging_file_too_large"),
)


def match_upload(path: str) -> UploadPolicy | None:
    for policy in UPLOAD_POLICIES:
        if policy.pattern.fullmatch(path):
            return policy
    return None


class AuthThrottle:
    """Fixed-window per-IP throttling for /auth/login and /auth/register.

    Runs before routing/database so a brute-force burst cannot spend argon2 CPU
    or connection-pool time. Counters hold client IPs only, never credentials.
    """

    def __init__(self, app, login_limit: int, register_limit: int, window: int):
        self.app = app
        self.login = FixedWindowLimiter(login_limit, window)
        self.register = FixedWindowLimiter(register_limit, window)

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["method"] == "POST":
            path = scope["path"].rstrip("/")
            limiter = (self.login if path == "/api/v1/auth/login"
                       else self.register if path == "/api/v1/auth/register" else None)
            if limiter is not None:
                retry_after = limiter.check(client_key(scope))
                if retry_after is not None:
                    response = error_response(429, "rate_limited", "Too many attempts; wait before retrying")
                    response.headers["Retry-After"] = str(retry_after)
                    return await response(scope, receive, send)
        return await self.app(scope, receive, send)


class CatalogUploadLimit:
    """Buffer at most the policy budget before any multipart parser sees the request."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        policy = match_upload(scope["path"]) if scope["type"] == "http" and scope["method"] == "POST" else None
        if policy is None:
            return await self.app(scope, receive, send)
        limit, size_code = policy.limit, policy.size_code
        lengths = [v for k, v in scope.get("headers", []) if k.lower() == b"content-length"]
        if lengths and (len(lengths) != 1 or not lengths[0].isdigit()):
            return await error_response(422, "invalid_input", "Request data is invalid")(scope, receive, send)
        if lengths and (len(lengths[0]) > 12 or int(lengths[0]) > limit):
            return await error_response(413, size_code, "Image request is too large")(scope, receive, send)
        body = bytearray()
        while True:
            message = await receive()
            if message["type"] != "http.request":
                return await error_response(422, "invalid_input", "Request data is invalid")(scope, receive, send)
            chunk = message.get("body", b"")
            if len(body) + len(chunk) > limit:
                return await error_response(413, size_code, "Image request is too large")(scope, receive, send)
            body.extend(chunk)
            if not message.get("more_body", False):
                break
        if lengths and int(lengths[0]) != len(body):
            return await error_response(422, "invalid_input", "Request data is invalid")(scope, receive, send)
        delivered = False

        async def bounded_receive():
            nonlocal delivered
            if not delivered:
                delivered = True
                return {"type": "http.request", "body": bytes(body), "more_body": False}
            return await receive()

        return await self.app(scope, bounded_receive, send)


class SecurityMiddleware:
    def __init__(self, app, origins):
        self.app = app
        self.origins = origins

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        headers = scope.get("headers", [])
        origins = [v.decode("latin-1") for k, v in headers if k.lower() == b"origin"]
        if scope["method"] not in {"GET", "HEAD", "OPTIONS"} and (len(origins) != 1 or origins[0] not in self.origins):
            return await error_response(403, "origin_forbidden", "Request origin is not allowed")(scope, receive, send)
        started = False

        async def safe_send(message):
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
                message["headers"] = list(message["headers"]) + [(b"cache-control", b"no-store"), (b"x-content-type-options", b"nosniff"), (b"referrer-policy", b"no-referrer")]
            await send(message)

        try:
            await self.app(scope, receive, safe_send)
        except Exception as exc:
            # Never send exception text, request bodies, URLs or credentials to logs.
            # The redacted correlation log carries type + raise location only.
            if not started:
                from app.errors import internal_error_response
                await internal_error_response(scope.get("method", ""), exc)(scope, receive, safe_send)
