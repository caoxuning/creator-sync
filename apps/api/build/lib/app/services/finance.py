"""Party-private manual ledgers; no contract, delivery or payment side effects."""
import csv
import io

from sqlalchemy import func, or_, select

from app import finance_schemas as s
from app.errors import ApiError
from app.models import BrandProject, Cooperation, FinanceBudget, FinanceEntry, FinanceSettlement
from app.services.brand_common import bump, fields
from app.services.common import access, audit, require_manager

CATEGORIES = ('outsourcing', 'production', 'licensing', 'other')


def fail(code='not_found', status=404):
    raise ApiError(status, 'finance_' + code, 'Finance request could not be processed')


def authorize(db, actor, wid, *, write=False):
    try:
        _, member = access(db, wid, actor, lock=write)
    except ApiError as exc:
        if exc.status == 404:
            fail()
        raise
    require_manager(member)


def project_clause(wid):
    return or_(BrandProject.workspace_id == wid, select(Cooperation.id).where(
        Cooperation.creator_workspace_id == wid, Cooperation.project_id == BrandProject.id,
        Cooperation.status == 'confirmed').exists())


def project(db, wid, pid):
    row = db.scalar(select(BrandProject).where(BrandProject.id == pid, project_clause(wid)))
    if row is None:
        fail()
    return row


def list_projects(db, actor, wid, limit, offset):
    authorize(db, actor, wid)
    query = select(BrandProject).where(project_clause(wid))
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    rows = db.scalars(query.order_by(BrandProject.created_at.desc(), BrandProject.id).limit(limit).offset(offset))
    return s.FinanceProjectPage(items=[fields(row, s.FinanceProjectOut) for row in rows], total=total)


def projection(db, wid, p):
    budget = db.scalar(select(FinanceBudget).where(FinanceBudget.workspace_id == wid, FinanceBudget.project_id == p.id))
    budget_out = fields(budget, s.BudgetOut) if budget else s.BudgetOut(version=0, categories=dict.fromkeys(CATEGORIES, 0), notes='')
    entries = list(db.scalars(select(FinanceEntry).where(FinanceEntry.workspace_id == wid, FinanceEntry.project_id == p.id)
                             .order_by(FinanceEntry.created_at, FinanceEntry.id)))
    settlements = list(db.scalars(select(FinanceSettlement).join(FinanceEntry,
        (FinanceEntry.workspace_id == FinanceSettlement.workspace_id) & (FinanceEntry.id == FinanceSettlement.entry_id))
        .where(FinanceEntry.workspace_id == wid, FinanceEntry.project_id == p.id)
        .order_by(FinanceSettlement.created_at, FinanceSettlement.id)))
    grouped = {}
    for row in settlements:
        grouped.setdefault(row.entry_id, []).append(row)
    output = []
    amounts = {'receivable': 0, 'payable': 0}
    paid = {'receivable': 0, 'payable': 0}
    for row in entries:
        history = grouped.get(row.id, [])
        settled = sum(item.amount_minor for item in history if not item.voided)
        remaining = 0 if row.voided else row.amount_minor - settled
        output.append(fields(row, s.FinanceEntryOut, settled_minor=settled, remaining_minor=remaining,
                             settlements=[fields(item, s.SettlementOut) for item in history]))
        if not row.voided:
            amounts[row.kind] += row.amount_minor
            paid[row.kind] += settled
    return s.FinanceWorkspace(project=fields(p, s.FinanceProjectOut), budget=budget_out, entries=output,
        summary=s.FinanceSummary(budget_minor=sum(budget_out.categories.model_dump().values()),
            receivable_minor=amounts['receivable'], payable_minor=amounts['payable'],
            received_minor=paid['receivable'], paid_minor=paid['payable'],
            remaining_receivable_minor=amounts['receivable'] - paid['receivable'],
            remaining_payable_minor=amounts['payable'] - paid['payable']))


def get(db, actor, wid, pid):
    # All finance writers take this lock: the multi-query projection is coherent
    # even at READ COMMITTED, and membership cannot change mid-read/export.
    authorize(db, actor, wid, write=True)
    return projection(db, wid, project(db, wid, pid))


def finish(db, actor, wid, p, action, row):
    db.flush()
    audit(db, actor.id, 'finance.' + action, wid, project_id=str(p.id), record_id=str(row.id))
    db.flush()
    result = projection(db, wid, p)
    db.commit()
    return result


def put_budget(db, actor, wid, pid, data):
    authorize(db, actor, wid, write=True)
    p = project(db, wid, pid)
    row = db.scalar(select(FinanceBudget).where(FinanceBudget.workspace_id == wid, FinanceBudget.project_id == pid))
    if data.version != (row.version if row else 0):
        fail('version_conflict', 409)
    if row is None:
        row = FinanceBudget(workspace_id=wid, project_id=pid, categories=data.categories.model_dump(), notes=data.notes)
        db.add(row)
    else:
        row.categories, row.notes = data.categories.model_dump(), data.notes
        bump(row)
    return finish(db, actor, wid, p, 'budget', row)


def payload(actor, target, data, original):
    return {'actor_id': str(actor.id), 'target_id': str(target),
            'input': original if original is not None else data.model_dump(mode='json')}


def replay(db, model, wid, data, expected):
    row = db.scalar(select(model).where(model.workspace_id == wid, model.request_id == data.request_id))
    if row is not None and row.request_payload != expected:
        fail('request_conflict', 409)
    return row


def create_entry(db, actor, wid, pid, data, *, original=None):
    authorize(db, actor, wid, write=True)
    p = project(db, wid, pid)
    expected = payload(actor, pid, data, original)
    if replay(db, FinanceEntry, wid, data, expected):
        return projection(db, wid, p)
    count = db.scalar(select(func.count()).select_from(FinanceEntry).where(FinanceEntry.workspace_id == wid, FinanceEntry.project_id == pid))
    if count >= 500:
        fail('limit', 409)
    row = FinanceEntry(workspace_id=wid, project_id=pid, created_by=actor.id,
                       request_payload=expected, **data.model_dump())
    db.add(row)
    return finish(db, actor, wid, p, 'entry_create', row)


def locked_entry(db, actor, wid, eid):
    # Membership mutation shares the workspace lock; re-read role after acquiring it.
    authorize(db, actor, wid, write=True)
    row = db.scalar(select(FinanceEntry).where(FinanceEntry.workspace_id == wid, FinanceEntry.id == eid)
                    .with_for_update().execution_options(populate_existing=True))
    if row is None:
        fail()
    return row, project(db, wid, row.project_id)


def check_entry(row, version):
    if row.version != version:
        fail('version_conflict', 409)
    if row.voided:
        fail('locked', 409)


def history(db, wid, eid):
    return list(db.scalars(select(FinanceSettlement).where(FinanceSettlement.workspace_id == wid, FinanceSettlement.entry_id == eid)))


def create_settlement(db, actor, wid, eid, data, *, original=None):
    row, p = locked_entry(db, actor, wid, eid)
    expected = payload(actor, eid, data, original)
    if replay(db, FinanceSettlement, wid, data, expected):
        return projection(db, wid, p)
    check_entry(row, data.entry_version)
    rows = history(db, wid, eid)
    if len(rows) >= 100:
        fail('limit', 409)
    if sum(item.amount_minor for item in rows if not item.voided) + data.amount_minor > row.amount_minor:
        fail('overpayment', 409)
    settlement = FinanceSettlement(workspace_id=wid, entry_id=eid, created_by=actor.id,
        request_payload=expected, **data.model_dump(exclude={'entry_version'}))
    db.add(settlement)
    bump(row)
    return finish(db, actor, wid, p, 'settlement_create', settlement)


def void(db, actor, wid, eid, data, sid=None):
    row, p = locked_entry(db, actor, wid, eid)
    check_entry(row, data.entry_version)
    rows = history(db, wid, eid)
    if sid is None:
        if any(not item.voided for item in rows):
            fail('has_settlements', 409)
        target = row
    else:
        target = next((item for item in rows if item.id == sid), None)
        if target is None:
            fail()
        if target.voided:
            fail('locked', 409)
    target.voided, target.void_reason = True, data.reason
    bump(row)
    return finish(db, actor, wid, p, 'entry_void' if sid is None else 'settlement_void', target)


def export(db, actor, wid, pid):
    result = get(db, actor, wid, pid)
    stream = io.StringIO(newline='')
    columns = ['row_type', 'entry_id', 'settlement_id', 'kind', 'category', 'title', 'counterparty',
               'amount_minor', 'settled_minor', 'remaining_minor', 'status', 'date', 'reference', 'notes', 'void_reason']
    writer = csv.DictWriter(stream, fieldnames=columns, lineterminator='\r\n')
    writer.writeheader()

    def write(values):
        writer.writerow({key: "'" + value if isinstance(value, str) and value.startswith(('=', '+', '-', '@', '\t', '\r')) else value
                         for key, value in values.items()})

    for row in result.entries:
        common = dict(entry_id=str(row.id), kind=row.kind, category=row.category, title=row.title, counterparty=row.counterparty)
        write(dict(common, row_type='entry', amount_minor=row.amount_minor, settled_minor=row.settled_minor,
            remaining_minor=row.remaining_minor, status='voided' if row.voided else 'active', date=row.due_date,
            notes=row.notes, void_reason=row.void_reason))
        for item in row.settlements:
            write(dict(common, row_type='settlement', settlement_id=str(item.id), amount_minor=item.amount_minor,
                status='voided' if item.voided else 'active', date=item.paid_on, reference=item.reference,
                notes=item.notes, void_reason=item.void_reason))
    return ('\ufeff' + stream.getvalue()).encode('utf-8')
