from typing import Annotated, Literal

from fastapi import APIRouter, Query, Request

from app import platform_operations_schemas as s
from app.dependencies import DB
from app.platform_dependencies import PlatformActor
from app.services import platform_operations as service
from app.services import security_log

router = APIRouter(prefix='/platform/operations', tags=['platform'])
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


@router.get('/cleanup', response_model=s.PlatformCleanupPage)
def cleanup(db: DB, actor: PlatformActor, state: Literal['all', 'pending', 'failed'] = 'all',
            limit: Limit = 24, offset: Offset = 0):
    return service.cleanup(db, state, limit, offset)


@router.get('/usage', response_model=s.PlatformUsage)
def usage(db: DB, actor: PlatformActor):
    return service.usage(db)


@router.get('/security-events', response_model=s.PlatformSecurityEventPage)
def security_events(request: Request, db: DB, actor: PlatformActor,
                    action: s.SecurityAction | None = None, limit: Limit = 24, offset: Offset = 0):
    return security_log.events(db, action, limit, offset,
                               request.app.state.settings.security_log_retention_days)
