from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response

from app import finance_schemas as s
from app.dependencies import Actor, DB
from app.services import finance as service
from app.services import finance_evidence as evidence
from starlette.datastructures import UploadFile
from starlette.concurrency import run_in_threadpool
from urllib.parse import quote

router = APIRouter(prefix='/workspaces/{workspace_id}/finance', tags=['finance'])


async def original_input(request: Request):
    return await request.json()


OriginalInput = Annotated[dict, Depends(original_input)]


@router.get('/projects/{project_id}/change-candidates', response_model=s.FinanceChangeCandidatePage)
def change_candidates(workspace_id: UUID, project_id: UUID, db: DB, actor: Actor,
                      limit: Annotated[int, Query(ge=1, le=100)] = 24, offset: Annotated[int, Query(ge=0)] = 0):
    return evidence.candidates(db, actor, workspace_id, project_id, limit, offset)


@router.post('/projects/{project_id}/change-entries', response_model=s.FinanceWorkspace, status_code=201)
def change_entry(workspace_id: UUID, project_id: UUID, data: s.FinanceChangeInput, original: OriginalInput, db: DB, actor: Actor):
    return evidence.change_entry(db, actor, workspace_id, project_id, data, original)


@router.get('/entries/{entry_id}/settlements/{settlement_id}/receipts', response_model=s.FinanceReceiptPage)
def receipts(workspace_id: UUID, entry_id: UUID, settlement_id: UUID, db: DB, actor: Actor):
    return evidence.receipts(db, actor, workspace_id, entry_id, settlement_id)


@router.post('/entries/{entry_id}/settlements/{settlement_id}/receipts', response_model=s.FinanceReceiptCreated, status_code=201)
async def receipt(workspace_id: UUID, entry_id: UUID, settlement_id: UUID, request: Request, db: DB, actor: Actor):
    try:
        async with request.form(max_files=1, max_fields=3, max_part_size=4096) as form:
            items = list(form.multi_items())
            if len(items) != 4 or {key for key, _ in items} != {'file', 'request_id', 'entry_version', 'notes'}:
                service.fail('invalid_receipt', 422)
            if not isinstance(form['file'], UploadFile) or any(not isinstance(form[key], str) for key in ('request_id', 'entry_version', 'notes')):
                service.fail('invalid_receipt', 422)
            return await run_in_threadpool(evidence.upload, db, actor, workspace_id, entry_id, settlement_id,
                form['file'], {key: form[key] for key in ('request_id', 'entry_version', 'notes')}, request.app.state.settings.finance_storage_dir)
    except Exception as exc:
        from starlette.exceptions import HTTPException
        if isinstance(exc, HTTPException) and exc.status_code == 400:
            service.fail('invalid_receipt', 422)
        raise


@router.get('/entries/{entry_id}/settlements/{settlement_id}/receipts/{receipt_id}/content')
def receipt_content(workspace_id: UUID, entry_id: UUID, settlement_id: UUID, receipt_id: UUID, request: Request, db: DB, actor: Actor):
    data, row = evidence.content(db, actor, workspace_id, entry_id, settlement_id, receipt_id, request.app.state.settings.finance_storage_dir)
    return Response(data, media_type=row.mime_type, headers={'Content-Disposition': "attachment; filename*=UTF-8''" + quote(row.filename, safe='')})


@router.get('/projects', response_model=s.FinanceProjectPage)
def projects(workspace_id: UUID, db: DB, actor: Actor,
             limit: Annotated[int, Query(ge=1, le=100)] = 24, offset: Annotated[int, Query(ge=0)] = 0):
    return service.list_projects(db, actor, workspace_id, limit, offset)


@router.get('/projects/{project_id}', response_model=s.FinanceWorkspace)
def get(workspace_id: UUID, project_id: UUID, db: DB, actor: Actor):
    return service.get(db, actor, workspace_id, project_id)


@router.put('/projects/{project_id}/budget', response_model=s.FinanceWorkspace)
def budget(workspace_id: UUID, project_id: UUID, data: s.BudgetInput, db: DB, actor: Actor):
    return service.put_budget(db, actor, workspace_id, project_id, data)


@router.post('/projects/{project_id}/entries', response_model=s.FinanceWorkspace, status_code=201)
def entry(workspace_id: UUID, project_id: UUID, data: s.EntryInput, original: OriginalInput, db: DB, actor: Actor):
    return service.create_entry(db, actor, workspace_id, project_id, data, original=original)


@router.post('/entries/{entry_id}/void', response_model=s.FinanceWorkspace)
def void_entry(workspace_id: UUID, entry_id: UUID, data: s.VoidInput, db: DB, actor: Actor):
    return service.void(db, actor, workspace_id, entry_id, data)


@router.post('/entries/{entry_id}/settlements', response_model=s.FinanceWorkspace, status_code=201)
def settlement(workspace_id: UUID, entry_id: UUID, data: s.SettlementInput, original: OriginalInput, db: DB, actor: Actor):
    return service.create_settlement(db, actor, workspace_id, entry_id, data, original=original)


@router.post('/entries/{entry_id}/settlements/{settlement_id}/void', response_model=s.FinanceWorkspace)
def void_settlement(workspace_id: UUID, entry_id: UUID, settlement_id: UUID, data: s.VoidInput, db: DB, actor: Actor):
    return service.void(db, actor, workspace_id, entry_id, data, settlement_id)


@router.get('/projects/{project_id}/export')
def export(workspace_id: UUID, project_id: UUID, db: DB, actor: Actor):
    return Response(service.export(db, actor, workspace_id, project_id), media_type='text/csv; charset=utf-8',
                    headers={'Content-Disposition': 'attachment; filename="finance-ledger.csv"', 'Cache-Control': 'no-store'})
