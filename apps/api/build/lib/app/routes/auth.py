from fastapi import APIRouter, Request, Response
from sqlalchemy import select

from app.dependencies import Actor, DB
from app.models import SessionToken, now
from app.schemas import AccountInput, LoginInput, Ok, RegisterInput, UserOut
from app.services import accounts
from app.services.common import audit

router = APIRouter(prefix="/auth", tags=["auth"])


def session_cookie(request: Request, response: Response, token: str, expiry):
    response.set_cookie("bcp_session", token, max_age=604800, expires=expiry, httponly=True, secure=request.app.state.settings.cookie_secure, samesite="lax", path="/")


@router.post("/register", response_model=UserOut)
def register(data: RegisterInput, request: Request, response: Response, db: DB):
    user, token, expiry = accounts.register(db, data)
    session_cookie(request, response, token, expiry)
    return user


@router.post("/login", response_model=UserOut)
def login(data: LoginInput, request: Request, response: Response, db: DB):
    user, token, expiry = accounts.login(db, data)
    session_cookie(request, response, token, expiry)
    return user


@router.post("/logout", response_model=Ok)
def logout(request: Request, response: Response, db: DB, actor: Actor):
    session = db.scalar(select(SessionToken).where(SessionToken.id == request.state.session_id).with_for_update())
    session.revoked_at = now()
    audit(db, actor.id, "account.logout")
    db.commit()
    response.delete_cookie("bcp_session", path="/", secure=request.app.state.settings.cookie_secure, httponly=True, samesite="lax")
    return {"ok": True}


@router.get("/me", response_model=UserOut)
def me(actor: Actor):
    return actor


@router.patch("/me", response_model=UserOut)
def update_me(data: AccountInput, db: DB, actor: Actor):
    actor.name = data.name
    audit(db, actor.id, "account.update")
    db.commit()
    return actor
