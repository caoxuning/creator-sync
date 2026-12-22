from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.errors import ApiError
from app.models import SessionToken, User, now
from app.schemas import LoginInput, RegisterInput
from app.security import hash_password, needs_rehash, new_token, token_digest, verify_password
from app.services.common import audit
from app.services.platform_accounts import suspended

_dummy_hash: str | None = None


def issue_session(db: Session, user: User):
    user = db.scalar(select(User).where(User.id == user.id).with_for_update().execution_options(populate_existing=True))
    if suspended(db, user.id):
        raise ApiError(403, 'account_suspended', 'Account is suspended')
    raw = new_token()
    expiry = now() + timedelta(days=7)
    db.add(SessionToken(user_id=user.id, token_hash=token_digest(raw), expires_at=expiry))
    return raw, expiry


def register(db: Session, data: RegisterInput):
    user = User(email=str(data.email), name=data.name, password_hash=hash_password(data.password))
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise ApiError(409, "email_exists", "An account already exists for this email") from None
    token, expiry = issue_session(db, user)
    audit(db, user.id, "account.register")
    db.commit()
    return user, token, expiry


def login(db: Session, data: LoginInput):
    global _dummy_hash
    user = db.scalar(select(User).where(User.email == str(data.email)))
    if _dummy_hash is None:
        _dummy_hash = hash_password(new_token())
    valid = verify_password(user.password_hash if user else _dummy_hash, data.password)
    if not user or not valid:
        raise ApiError(401, "invalid_credentials", "Email or password is incorrect")
    verified_hash = user.password_hash
    user = db.scalar(select(User).where(User.id == user.id).with_for_update().execution_options(populate_existing=True))
    # Enforce a password change committed while this login was in flight without
    # paying for a second argon2 verification: argon2 salts each hash, so an
    # unchanged hash string means an unchanged password.
    if user.password_hash != verified_hash:
        raise ApiError(401, "invalid_credentials", "Email or password is incorrect")
    if needs_rehash(user.password_hash):
        user.password_hash = hash_password(data.password)
    token, expiry = issue_session(db, user)
    audit(db, user.id, "account.login")
    db.commit()
    return user, token, expiry
