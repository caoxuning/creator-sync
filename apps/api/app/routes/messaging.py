from typing import Annotated
from uuid import UUID
from urllib.parse import quote
from fastapi import APIRouter, Query, Request, Response
from pydantic import ValidationError
from starlette.datastructures import UploadFile
from starlette.concurrency import run_in_threadpool
from app import messaging_schemas as s
from app.dependencies import Actor, DB
from app.services import messaging as service

router = APIRouter(prefix='/workspaces/{workspace_id}/messaging', tags=['messaging'])
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]
Sequence = Annotated[int, Query(ge=0)]


def root(request):
    return request.app.state.settings.finance_storage_dir


@router.get('/sources', response_model=s.MessagingPage[s.MessagingSourceOut])
def sources(workspace_id: UUID, kind: s.MessagingSourceKind, db: DB, actor: Actor, limit: Limit = 24, offset: Offset = 0):
    return service.sources(db, actor, workspace_id, kind, limit, offset)


@router.post('/conversations', response_model=s.MessagingConversationOut, status_code=201)
def create(workspace_id: UUID, data: s.MessagingCreate, db: DB, actor: Actor):
    return service.create(db, actor, workspace_id, data)


@router.get('/conversations', response_model=s.MessagingPage[s.MessagingConversationOut])
def conversations(workspace_id: UUID, db: DB, actor: Actor, status: s.MessagingStatus | None = None,
                  source_kind: s.MessagingSourceKind | None = None, source_id: UUID | None = None,
                  limit: Limit = 24, offset: Offset = 0):
    return service.list_conversations(db, actor, workspace_id, status, source_kind, source_id, limit, offset)


@router.get('/unread', response_model=s.MessagingUnreadOut)
def unread(workspace_id: UUID, db: DB, actor: Actor):
    return service.total_unread(db, actor, workspace_id)


@router.get('/conversations/{conversation_id}', response_model=s.MessagingConversationOut)
def conversation(workspace_id: UUID, conversation_id: UUID, db: DB, actor: Actor):
    c, m, _ = service.authorize(db, actor, workspace_id, conversation_id)
    return service.conversation_out(db, c, workspace_id, m)


@router.post('/conversations/{conversation_id}/status', response_model=s.MessagingConversationOut)
def status(workspace_id: UUID, conversation_id: UUID, data: s.MessagingStatusInput, db: DB, actor: Actor):
    return service.set_status(db, actor, workspace_id, conversation_id, data)


@router.get('/conversations/{conversation_id}/participants', response_model=s.MessagingParticipantPage)
def participants(workspace_id: UUID, conversation_id: UUID, db: DB, actor: Actor):
    c, m, _ = service.authorize(db, actor, workspace_id, conversation_id)
    return service.participants_out(db, c, workspace_id, m)


@router.put('/conversations/{conversation_id}/participants', response_model=s.MessagingParticipantPage)
def set_participants(workspace_id: UUID, conversation_id: UUID, data: s.MessagingParticipantsInput, db: DB, actor: Actor):
    return service.set_participants(db, actor, workspace_id, conversation_id, data)


@router.get('/conversations/{conversation_id}/messages', response_model=s.MessagingMessagesPage)
def messages(workspace_id: UUID, conversation_id: UUID, db: DB, actor: Actor, limit: Limit = 50,
             before: Sequence | None = None, after: Sequence | None = None):
    return service.messages(db, actor, workspace_id, conversation_id, limit, before, after)


@router.post('/conversations/{conversation_id}/messages', response_model=s.MessagingMessageOut, status_code=201)
async def send(workspace_id: UUID, conversation_id: UUID, data: s.MessagingSend, request: Request, db: DB, actor: Actor):
    original = await request.json()
    return await run_in_threadpool(service.send, db, actor, workspace_id, conversation_id, data, original, root(request))


@router.post('/conversations/{conversation_id}/files', response_model=s.MessagingMessageOut, status_code=201)
async def file(workspace_id: UUID, conversation_id: UUID, request: Request, db: DB, actor: Actor):
    async with request.form(max_files=1, max_fields=2, max_part_size=6 * 1024 * 1024) as form:
        pairs = list(form.multi_items())
        if len(pairs) != 3 or {key for key, _ in pairs} != {'request_id', 'text', 'file'}:
            service.invalid()
        upload = form['file']
        if not isinstance(upload, UploadFile) or not isinstance(form['text'], str) or not isinstance(form['request_id'], str):
            service.invalid()
        original = dict(request_id=form['request_id'], text=form['text'])
        try:
            data = s.MessagingSend.model_validate(original)
        except ValidationError:
            service.invalid()
        if '\0' in data.text:
            service.invalid()
        return await run_in_threadpool(service.send, db, actor, workspace_id, conversation_id, data, original, root(request), upload)


@router.post('/conversations/{conversation_id}/read', response_model=s.MessagingCursorOut)
def read(workspace_id: UUID, conversation_id: UUID, data: s.MessagingRead, db: DB, actor: Actor):
    return service.mark_read(db, actor, workspace_id, conversation_id, data)


def download(db, actor, wid, cid, mid, request, preview=False):
    data, mime, filename = service.attachment(db, actor, wid, cid, mid, root(request), preview)
    # SecurityMiddleware supplies no-store/nosniff once for every response.
    headers = {}
    if not preview:
        headers['Content-Disposition'] = "attachment; filename*=UTF-8''" + quote(filename, safe='')
    return Response(data, media_type=mime, headers=headers)


@router.get('/conversations/{conversation_id}/messages/{message_id}/attachment')
def attachment(workspace_id: UUID, conversation_id: UUID, message_id: UUID, request: Request, db: DB, actor: Actor):
    return download(db, actor, workspace_id, conversation_id, message_id, request)


@router.get('/conversations/{conversation_id}/messages/{message_id}/preview')
def preview(workspace_id: UUID, conversation_id: UUID, message_id: UUID, request: Request, db: DB, actor: Actor):
    return download(db, actor, workspace_id, conversation_id, message_id, request, True)
