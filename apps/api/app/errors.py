import logging
import secrets
import traceback

from fastapi.responses import JSONResponse

_error_log = logging.getLogger("bcp.error")


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str):
        self.status = status
        self.code = code
        self.message = message
        super().__init__(code)


def error_response(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"error": {"code": code, "message": message}}, headers={"Cache-Control": "no-store"})


def internal_error_response(method: str, exc: BaseException) -> JSONResponse:
    """500 with a correlation id; logs failure type/location only.

    Never log exception text, request URLs, bodies or credentials: messages and
    URLs may embed secrets (invitation tokens, passwords). The traceback frame
    identifies the raise site without carrying any payload.
    """
    error_id = secrets.token_hex(6)
    frames = traceback.extract_tb(exc.__traceback__)
    frame = frames[-1] if frames else None
    location = f"{frame.filename.rsplit('/', 1)[-1]}:{frame.name}:{frame.lineno}" if frame else "unknown"
    _error_log.error(
        "internal_error id=%s method=%s type=%s at=%s",
        error_id, method, type(exc).__name__, location,
        extra={"error_id": error_id, "exc_type": type(exc).__name__, "method": method, "error_location": location},
    )
    return JSONResponse(
        status_code=500,
        content={"error": {"code": "internal_error", "message": "An internal error occurred", "error_id": error_id}},
        headers={"Cache-Control": "no-store", "X-Error-Id": error_id},
    )
