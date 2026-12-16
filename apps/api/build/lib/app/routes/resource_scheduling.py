from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query

from app import resource_schemas as s
from app.dependencies import Actor, DB
from app.resource_schemas import Page
from app.services import resource_scheduling as service

router = APIRouter(prefix='/workspaces/{workspace_id}', tags=['resource-scheduling'])
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]
From = Annotated[s.Instant, Query(alias='from')]
To = Annotated[s.Instant, Query(alias='to')]


@router.get('/resources', response_model=Page[s.ResourceOut])
def resources(workspace_id: UUID, db: DB, actor: Actor, kind: s.Kind | None = None,
              q: str = Query(default='', max_length=100, pattern=r'^[^\x00]*$'), archived: bool = False,
              limit: Limit = 24, offset: Offset = 0):
    return service.list_resources(db, actor, workspace_id, kind, q, archived, limit, offset)


@router.post('/resources', response_model=s.ResourceOut)
def create_resource(workspace_id: UUID, data: s.ResourceCreate, db: DB, actor: Actor):
    return service.create_resource(db, actor, workspace_id, data)


@router.get('/resources/{resource_id}', response_model=s.ResourceOut)
def resource(workspace_id: UUID, resource_id: UUID, db: DB, actor: Actor):
    return service.read_resource(db, actor, workspace_id, resource_id)


@router.patch('/resources/{resource_id}', response_model=s.ResourceOut)
def patch_resource(workspace_id: UUID, resource_id: UUID, data: s.ResourcePatch, db: DB, actor: Actor):
    return service.patch_resource(db, actor, workspace_id, resource_id, data)


@router.get('/resources/{resource_id}/unavailability', response_model=Page[s.UnavailabilityOut])
def unavailable(workspace_id: UUID, resource_id: UUID, db: DB, actor: Actor, start: From, end: To,
                limit: Limit = 100, offset: Offset = 0):
    return service.list_unavailability(db, actor, workspace_id, resource_id, start, end, limit, offset)


@router.post('/resources/{resource_id}/unavailability', response_model=s.UnavailabilityOut)
def create_unavailable(workspace_id: UUID, resource_id: UUID, data: s.UnavailabilityCreate, db: DB, actor: Actor):
    return service.create_unavailability(db, actor, workspace_id, resource_id, data)


@router.post('/resources/{resource_id}/unavailability/{entry_id}/cancel', response_model=s.UnavailabilityOut)
def cancel_unavailable(workspace_id: UUID, resource_id: UUID, entry_id: UUID, data: s.UnavailabilityCancel, db: DB, actor: Actor):
    return service.cancel_unavailability(db, actor, workspace_id, resource_id, entry_id, data)


@router.get('/resource-targets', response_model=Page[s.TargetProjectOut])
def targets(workspace_id: UUID, db: DB, actor: Actor, limit: Limit = 24, offset: Offset = 0):
    return service.list_targets(db, actor, workspace_id, limit, offset)


@router.get('/resource-targets/{project_id}/tasks', response_model=Page[s.TargetTaskOut])
def tasks(workspace_id: UUID, project_id: UUID, db: DB, actor: Actor, limit: Limit = 100, offset: Offset = 0):
    return service.list_tasks(db, actor, workspace_id, project_id, limit, offset)


@router.get('/resource-bookings', response_model=Page[s.BookingOut])
def bookings(workspace_id: UUID, db: DB, actor: Actor, start: From, end: To,
             resource_id: UUID | None = None, project_id: UUID | None = None, state: s.State | None = None,
             limit: Limit = 100, offset: Offset = 0):
    return service.list_bookings(db, actor, workspace_id, start, end, resource_id, project_id, state, limit, offset)


@router.post('/resource-bookings/check', response_model=s.CheckOut)
def check(workspace_id: UUID, data: s.BookingCheck, db: DB, actor: Actor):
    return service.check(db, actor, workspace_id, data)


@router.post('/resource-bookings', response_model=s.BookingOut)
def create_booking(workspace_id: UUID, data: s.BookingCreate, db: DB, actor: Actor):
    return service.create_booking(db, actor, workspace_id, data)


@router.get('/resource-bookings/{booking_id}', response_model=s.BookingOut)
def read_booking(workspace_id: UUID, booking_id: UUID, db: DB, actor: Actor):
    return service.read_booking(db, actor, workspace_id, booking_id)


@router.post('/resource-bookings/{booking_id}/reschedule', response_model=s.BookingOut)
def reschedule(workspace_id: UUID, booking_id: UUID, data: s.BookingReschedule, db: DB, actor: Actor):
    return service.change_booking(db, actor, workspace_id, booking_id, data)


@router.post('/resource-bookings/{booking_id}/cancel', response_model=s.BookingOut)
def cancel_booking(workspace_id: UUID, booking_id: UUID, data: s.BookingCancel, db: DB, actor: Actor):
    return service.change_booking(db, actor, workspace_id, booking_id, data, cancel=True)
