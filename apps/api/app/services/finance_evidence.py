"""Private evidence: uncertain writes retain files for manual reconciliation."""
import hashlib
import io
import re
import stat
from uuid import UUID, uuid4

from sqlalchemy import func, or_, select

from app import finance_schemas as s
from app.errors import ApiError
from app.models import BrandChange, CooperationChange, FinanceChangeLink, FinanceEntry, FinanceReceipt, FinanceSettlement
from app.services import catalog_media as media, finance as ledger
from app.services.brand_common import bump, fields
from app.services.common import audit

MAX_BYTES = 5 * 1024 * 1024


def settlement(db, wid, eid, sid):
    row = db.scalar(select(FinanceSettlement).where(FinanceSettlement.workspace_id == wid,
        FinanceSettlement.entry_id == eid, FinanceSettlement.id == sid))
    if row is None:
        ledger.fail()
    return row


def receipt_out(row):
    url = f'/api/v1/workspaces/{row.workspace_id}/finance/entries/{row.entry_id}/settlements/{row.settlement_id}/receipts/{row.id}/content'
    return fields(row, s.FinanceReceiptOut, content_url=url)


def receipts(db, actor, wid, eid, sid):
    ledger.locked_entry(db, actor, wid, eid)
    settlement(db, wid, eid, sid)
    rows = db.scalars(select(FinanceReceipt).where(FinanceReceipt.workspace_id == wid,
        FinanceReceipt.entry_id == eid, FinanceReceipt.settlement_id == sid).order_by(FinanceReceipt.created_at, FinanceReceipt.id))
    return s.FinanceReceiptPage(items=[receipt_out(row) for row in rows])


def storage_path(root, key):
    private = root / 'finance-receipts'
    try:
        path = media.path_for(private, key)
        for part in (path, *path.parents):
            if part.is_symlink() or part.is_junction():
                ledger.fail('storage_unavailable', 503)
            try:
                attributes = getattr(part.lstat(), 'st_file_attributes', 0)
            except FileNotFoundError:
                continue
            if attributes & getattr(stat, 'FILE_ATTRIBUTE_REPARSE_POINT', 0x400):
                ledger.fail('storage_unavailable', 503)
        if private.resolve().parent != root.resolve():
            ledger.fail('storage_unavailable', 503)
        return path
    except (ApiError, OSError, RuntimeError):
        ledger.fail('storage_unavailable', 503)


def upload(db, actor, wid, eid, sid, file, form, root):
    row, _ = ledger.locked_entry(db, actor, wid, eid)
    paid = settlement(db, wid, eid, sid)
    try:
        rid = UUID(form['request_id'])
        if str(rid) != form['request_id'] or not re.fullmatch(r'[1-9][0-9]{0,9}', form['entry_version']):
            raise ValueError
        version = int(form['entry_version'])
        if len(form['notes']) > 1000 or '\0' in form['notes']:
            raise ValueError
        filename = media.safe_filename(file.filename)
    except (ValueError, TypeError, ApiError):
        ledger.fail('invalid_receipt', 422)
    raw = file.file.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        ledger.fail('receipt_too_large', 413)
    expected = dict(actor_id=str(actor.id), target_id=str(sid), entry_id=str(eid),
        filename=file.filename, sha256=hashlib.sha256(raw).hexdigest(), **form)
    previous = db.scalar(select(FinanceReceipt).where(FinanceReceipt.workspace_id == wid, FinanceReceipt.request_id == rid))
    if previous:
        if previous.request_payload != expected:
            ledger.fail('request_conflict', 409)
        return s.FinanceReceiptCreated(receipt=receipt_out(previous), entry_version=row.version)
    ledger.check_entry(row, version)
    if paid.voided:
        ledger.fail('locked', 409)
    count = db.scalar(select(func.count()).select_from(FinanceReceipt).where(FinanceReceipt.workspace_id == wid,
        FinanceReceipt.settlement_id == sid))
    if count >= 10:
        ledger.fail('limit', 409)
    try:
        content, mime, ext, width, height = media.decode(io.BytesIO(raw), max_bytes=MAX_BYTES)
    except ApiError as exc:
        ledger.fail('receipt_too_large' if exc.status == 413 else 'invalid_receipt', exc.status)
    receipt = FinanceReceipt(workspace_id=wid, entry_id=eid, settlement_id=sid, request_id=rid,
        request_payload=expected, filename=filename, mime_type=mime, size=len(content), width=width, height=height,
        sha256=hashlib.sha256(content).hexdigest(), storage_key=uuid4().hex + '.' + ext,
        notes=form['notes'], created_by=actor.id)
    path = storage_path(root, receipt.storage_key)
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open('xb') as target:
            target.write(content)
    except OSError:
        ledger.fail('storage_unavailable', 503)
    # Never unlink on exceptions: COMMIT may have succeeded despite a lost reply.
    db.add(receipt)
    bump(row)
    audit(db, actor.id, 'finance.receipt_create', wid, record_id=str(sid))
    db.flush()
    result = s.FinanceReceiptCreated(receipt=receipt_out(receipt), entry_version=row.version)
    db.commit()
    return result


def content(db, actor, wid, eid, sid, rid, root):
    ledger.locked_entry(db, actor, wid, eid)
    settlement(db, wid, eid, sid)
    row = db.scalar(select(FinanceReceipt).where(FinanceReceipt.workspace_id == wid, FinanceReceipt.entry_id == eid,
        FinanceReceipt.settlement_id == sid, FinanceReceipt.id == rid))
    if row is None:
        ledger.fail()
    path = storage_path(root, row.storage_key)
    try:
        with path.open('rb') as source:
            data = source.read(MAX_BYTES + 1)
    except OSError:
        ledger.fail('storage_unavailable', 503)
    if len(data) != row.size or len(data) > MAX_BYTES or hashlib.sha256(data).hexdigest() != row.sha256:
        ledger.fail('storage_unavailable', 503)
    return data, row


def sources(db, wid, pid):
    internal = select(BrandChange).where(BrandChange.workspace_id == wid, BrandChange.project_id == pid,
        BrandChange.status == 'approved', BrandChange.delta_amount_minor != 0)
    bilateral = select(CooperationChange).where(CooperationChange.project_id == pid,
        or_(CooperationChange.brand_workspace_id == wid, CooperationChange.creator_workspace_id == wid),
        CooperationChange.status == 'applied', CooperationChange.delta_amount_minor != 0)
    return [('internal', row) for row in db.scalars(internal)] + [('bilateral', row) for row in db.scalars(bilateral)]


def direction(wid, p, delta):
    return 'payable' if (wid == p.workspace_id) == (delta > 0) else 'receivable'


def candidates(db, actor, wid, pid, limit, offset):
    ledger.authorize(db, actor, wid, write=True)
    p = ledger.project(db, wid, pid)
    rows = sorted(sources(db, wid, pid), key=lambda item: (item[1].created_at, str(item[1].id), item[0]), reverse=True)
    links = { (r.source_kind, r.source_id): r for r in db.scalars(select(FinanceChangeLink).where(
        FinanceChangeLink.workspace_id == wid, FinanceChangeLink.project_id == pid)) }
    output = []
    for kind, row in rows[offset:offset + limit]:
        link = links.get((kind, row.id))
        entry = db.get(FinanceEntry, link.entry_id) if link else None
        output.append(s.FinanceChangeCandidateOut(source_kind=kind, source_id=row.id, source_version=row.version,
            title=row.title, delta_amount_minor=row.delta_amount_minor, amount_minor=abs(row.delta_amount_minor),
            kind=direction(wid, p, row.delta_amount_minor), entry_id=link.entry_id if link else None,
            entry_voided=entry.voided if entry else False))
    return s.FinanceChangeCandidatePage(items=output, total=len(rows))


def change_entry(db, actor, wid, pid, data, original):
    ledger.authorize(db, actor, wid, write=True)
    p = ledger.project(db, wid, pid)
    expected = ledger.payload(actor, pid, data, original)
    if ledger.replay(db, FinanceEntry, wid, data, expected):
        return ledger.projection(db, wid, p)
    source = next((row for kind, row in sources(db, wid, pid) if kind == data.source_kind and row.id == data.source_id), None)
    if source is None or source.version != data.source_version:
        ledger.fail('source_conflict', 409)
    if db.scalar(select(FinanceChangeLink.id).where(FinanceChangeLink.workspace_id == wid,
        FinanceChangeLink.source_kind == data.source_kind, FinanceChangeLink.source_id == data.source_id)):
        ledger.fail('source_conflict', 409)
    if db.scalar(select(func.count()).select_from(FinanceEntry).where(FinanceEntry.workspace_id == wid, FinanceEntry.project_id == pid)) >= 500:
        ledger.fail('limit', 409)
    row = FinanceEntry(workspace_id=wid, project_id=pid, created_by=actor.id, request_id=data.request_id,
        request_payload=expected, kind=direction(wid, p, source.delta_amount_minor), amount_minor=abs(source.delta_amount_minor),
        title=source.title, category=data.category, due_date=data.due_date, counterparty=data.counterparty, notes=data.notes)
    db.add(row)
    db.flush()
    db.add(FinanceChangeLink(workspace_id=wid, project_id=pid, entry_id=row.id, source_kind=data.source_kind,
        source_id=source.id, source_version=source.version, source_title=source.title,
        delta_amount_minor=source.delta_amount_minor, created_by=actor.id))
    return ledger.finish(db, actor, wid, p, 'change_entry_create', row)
