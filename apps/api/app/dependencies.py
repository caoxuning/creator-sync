from typing import Annotated

from fastapi import Depends, Request, Security
from fastapi.security import APIKeyCookie
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import ApiError
from app.models import SessionToken, User, now
from app.schemas import reject_persisted_text_nuls
from app.security import token_digest
from app.services.platform_accounts import suspended


async def validate_request_text(request: Request) -> None:
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        return
    if request.headers.get("content-type", "").lower().startswith(("multipart/form-data", "application/x-www-form-urlencoded")):
        return
    try:
        data = await request.json()
    except (ValueError, UnicodeDecodeError):
        return
    try:
        reject_persisted_text_nuls(data)
    except ValueError:
        raise ApiError(422, "invalid_input", "Request data is invalid") from None


def get_db(request: Request, text_check: Annotated[None, Depends(validate_request_text)]):
    # Validate before auth dependencies can open a database connection.
    with request.app.state.database.sessions() as db:
        yield db


DB = Annotated[Session, Depends(get_db)]
session_cookie = APIKeyCookie(name="bcp_session", scheme_name="SessionCookie", auto_error=False)


def current_user(request: Request, db: DB, token: Annotated[str | None, Security(session_cookie)]) -> User:
    token = token or ""
    if not 32 <= len(token) <= 256:
        raise ApiError(401, "unauthenticated", "Authentication required")
    row = db.execute(select(User, SessionToken).join(SessionToken, SessionToken.user_id == User.id).where(SessionToken.token_hash == token_digest(token), SessionToken.revoked_at.is_(None), SessionToken.expires_at > now())).first()
    if not row:
        raise ApiError(401, "unauthenticated", "Authentication required")
    if suspended(db, row[0].id):
        raise ApiError(403, 'account_suspended', 'Account is suspended')
    request.state.session_id = row[1].id
    return row[0]


Actor = Annotated[User, Depends(current_user)]
