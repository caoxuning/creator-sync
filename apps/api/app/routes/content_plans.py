from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query

from app.content_plan_schemas import BusinessDate, Channel, ContentPlanCalendarItem, ContentPlanInput, ContentPlanItemInput, ContentPlanItemOut, ContentPlanItemUpdate, ContentPlanOut, ContentPlanPage, ContentPlanUpdate, PlanStatus
from app.dependencies import Actor, DB
from app.schemas import Items, NUL_FREE_PATTERN
from app.services import content_plans as service

router = APIRouter(prefix="/workspaces/{workspace_id}/content-plans", tags=["content-plans"])


@router.get("", response_model=ContentPlanPage)
def plans(workspace_id: UUID, db: DB, actor: Actor, q: Annotated[str, Query(max_length=2000, pattern=NUL_FREE_PATTERN)] = "", brand_id: UUID | None = None, status: PlanStatus | None = None, limit: Annotated[int, Query(ge=1, le=100)] = 24, offset: Annotated[int, Query(ge=0)] = 0):
    service.authorize(db, workspace_id, actor)
    return service.list_plans(db, workspace_id, q, brand_id, status, limit, offset)


@router.post("", response_model=ContentPlanOut, status_code=201)
def create_plan(workspace_id: UUID, data: ContentPlanInput, db: DB, actor: Actor):
    return service.create_plan(db, actor, workspace_id, data)


@router.get("/calendar", response_model=Items[ContentPlanCalendarItem])
def calendar(workspace_id: UUID, db: DB, actor: Actor, from_date: BusinessDate, to_date: BusinessDate, brand_id: UUID | None = None, channel: Channel | None = None):
    service.authorize(db, workspace_id, actor)
    return service.calendar(db, workspace_id, from_date, to_date, brand_id, channel)


@router.get("/{plan_id}", response_model=ContentPlanOut)
def plan(workspace_id: UUID, plan_id: UUID, db: DB, actor: Actor):
    service.authorize(db, workspace_id, actor)
    return service.plan_output(db, service.find_plan(db, workspace_id, plan_id))


@router.patch("/{plan_id}", response_model=ContentPlanOut)
def update_plan(workspace_id: UUID, plan_id: UUID, data: ContentPlanUpdate, db: DB, actor: Actor):
    return service.update_plan(db, actor, workspace_id, plan_id, data)


@router.get("/{plan_id}/items", response_model=Items[ContentPlanItemOut])
def items(workspace_id: UUID, plan_id: UUID, db: DB, actor: Actor):
    service.authorize(db, workspace_id, actor)
    return service.list_items(db, workspace_id, plan_id)


@router.post("/{plan_id}/items", response_model=ContentPlanItemOut, status_code=201)
def create_item(workspace_id: UUID, plan_id: UUID, data: ContentPlanItemInput, db: DB, actor: Actor):
    return service.create_item(db, actor, workspace_id, plan_id, data)


@router.patch("/{plan_id}/items/{item_id}", response_model=ContentPlanItemOut)
def update_item(workspace_id: UUID, plan_id: UUID, item_id: UUID, data: ContentPlanItemUpdate, db: DB, actor: Actor):
    return service.update_item(db, actor, workspace_id, plan_id, item_id, data)
