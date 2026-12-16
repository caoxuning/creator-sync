from app.errors import error_response

import re


class CatalogUploadLimit:
    """Buffer at most 11 MiB before any multipart parser sees the request."""

    limit = 11 * 1024 * 1024

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        video = scope['type'] == 'http' and bool(re.fullmatch(r'/api/v1/workspaces/[^/]+/production/projects/[^/]+/tasks/[^/]+/videos/?', scope['path']))
        if scope["type"] != "http" or scope["method"] != "POST" or not (video or re.fullmatch(r"/api/v1/workspaces/[^/]+/(catalog/media|marketplace/uploads|production/projects/[^/]+/uploads|finance/entries/[^/]+/settlements/[^/]+/receipts|messaging/conversations/[^/]+/files)/?", scope["path"])):
            return await self.app(scope, receive, send)
        lengths = [v for k, v in scope.get("headers", []) if k.lower() == b"content-length"]
        messaging = '/messaging/' in scope['path']
        limit = 6 * 1024 * 1024 if messaging else self.limit
        size_code = 'messaging_file_too_large' if messaging else ('finance_receipt_too_large' if '/finance/entries/' in scope['path'] else 'image_too_large')
        if video:
            limit, size_code = 33 * 1024 * 1024, 'video_too_large'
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
        except Exception:
            # Never send exception text, request bodies, URLs or credentials to logs.
            if not started:
                await error_response(500, "internal_error", "An internal error occurred")(scope, receive, safe_send)
