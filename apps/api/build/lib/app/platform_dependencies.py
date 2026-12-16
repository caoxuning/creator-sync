from typing import Annotated

from fastapi import Depends

from app.dependencies import Actor, DB
from app.models import User
from app.services.platform_accounts import require_admin


def platform_actor(db: DB, actor: Actor):
    return require_admin(db, actor)


PlatformActor = Annotated[User, Depends(platform_actor)]
