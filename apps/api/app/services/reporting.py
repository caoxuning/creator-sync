"""Read-only current own-party projections, serialized with workspace writers."""
import csv
import io
import re
from collections import Counter
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import and_, or_, select

from app import reporting_schemas as s
from app.errors import ApiError
from app.models import (BrandBrief, BrandDeliverable, BrandProject, BrandSubmission, BrandTask,
    Cooperation, CreatorProductionSubmission, CreatorProductionTask, FinanceEntry,
    FinanceSettlement, Workspace, now)
from app.services.common import access, require_manager

SHANGHAI = ZoneInfo('Asia/Shanghai')
COOP_STATUSES = ('pending', 'accepted', 'declined', 'revoked', 'expired', 'confirmed')
TASK_STATUSES = ('todo', 'in_progress', 'submitted', 'changes_requested', 'accepted', 'cancelled')
OPEN_TASKS = {'todo', 'in_progress', 'submitted', 'changes_requested'}
LABELS = {'pending': '待审阅', 'accepted': '已验收', 'declined': '已拒绝', 'revoked': '已撤销',
    'expired': '已过期', 'confirmed': '已确认', 'todo': '待制作', 'in_progress': '制作中',
    'submitted': '待审阅', 'changes_requested': '待修改', 'cancelled': '已取消', 'active': '有效'}
CSV_COLUMNS = tuple(s.ReportingRecordOut.model_fields)


def invalid():
    raise ApiError(422, 'invalid_input', 'Reporting query is invalid')


def period(start_date, end_date):
    values = []
    for value in (start_date, end_date):
        if not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', value):
            invalid()
        try:
            values.append(date.fromisoformat(value))
        except ValueError:
            invalid()
    start, end = values
    if start > end or (end - start).days >= 366 or end > now().astimezone(SHANGHAI).date():
        invalid()
    return start, end


def context(db, actor, wid, start_date, end_date):
    try:
        workspace, member = access(db, wid, actor, lock=True)
    except ApiError as exc:
        if exc.status == 404:
            raise ApiError(404, 'reports_not_found', 'Reports not found') from None
        raise
    require_manager(member)
    start, end = period(start_date, end_date)
    return workspace, start, end


def during(column, start, end):
    return and_(column >= datetime.combine(start, time.min, SHANGHAI),
                column < datetime.combine(end + timedelta(days=1), time.min, SHANGHAI))


def record(kind, row_id, title, href, occurred, status, **extra):
    day = occurred.astimezone(SHANGHAI).date() if isinstance(occurred, datetime) else occurred
    label = LABELS[status]
    if kind == 'cooperation':
        label = {'pending': '待处理', 'accepted': '合作已接受'}.get(status, label)
    nullable = {'assignee_name': None, 'amount_minor': None, 'direction': None, **extra}
    return s.ReportingRecordOut(id=f'{kind}:{row_id}', record_id=row_id, kind=kind, title=title,
        source_href=href, occurred_on=day, status=status, status_label=label, **nullable)


def own_projects(wid, kind):
    query = select(BrandProject)
    if kind == 'client':
        return query.where(BrandProject.workspace_id == wid)
    return query.join(Cooperation, and_(Cooperation.project_id == BrandProject.id,
        Cooperation.brand_workspace_id == BrandProject.workspace_id,
        Cooperation.brand_id == BrandProject.brand_id, Cooperation.brief_id == BrandProject.brief_id,
        Cooperation.proposal_id == BrandProject.proposal_id, Cooperation.partner_id == BrandProject.partner_id,
        Cooperation.creator_workspace_id == wid, Cooperation.status == 'confirmed'))


def task_scope(task, project):
    return and_(task.project_id == project.id, task.workspace_id == project.workspace_id, task.brand_id == project.brand_id)


def project_tasks(db, workspace, start, end, cap=None, *, exclude_terminated=False):
    p = own_projects(workspace.id, workspace.kind).subquery()
    from sqlalchemy.orm import aliased
    project = aliased(BrandProject, p)
    if workspace.kind == 'client':
        query = select(BrandTask, project).join(project, task_scope(BrandTask, project)).where(
            ~select(CreatorProductionTask.id).where(CreatorProductionTask.brand_task_id == BrandTask.id).exists())
        model = BrandTask
    else:
        model = CreatorProductionTask
        query = select(model, project).join(project, model.project_id == project.id).join(BrandDeliverable,
            and_(BrandDeliverable.id == model.deliverable_id, BrandDeliverable.project_id == project.id,
                 BrandDeliverable.workspace_id == project.workspace_id, BrandDeliverable.brand_id == project.brand_id))
    if exclude_terminated:
        from app.cooperation_termination_models import CooperationTermination
        query = query.where(~select(CooperationTermination.id).where(
            CooperationTermination.project_id == project.id,
            CooperationTermination.status == 'terminated').exists())
    return db.execute(query.where(during(model.created_at, start, end)).limit(cap)).all()


def project_records(db, workspace, start, end, category, cap=None):
    wid = workspace.id
    root = f'/app/{wid}'
    if category == 'cooperation':
        rows = db.scalars(select(Cooperation).join(BrandBrief, and_(BrandBrief.id == Cooperation.brief_id,
            BrandBrief.workspace_id == Cooperation.brand_workspace_id, BrandBrief.brand_id == Cooperation.brand_id))
            .join(Workspace, Workspace.id == Cooperation.creator_workspace_id)
            .where(or_(Cooperation.brand_workspace_id == wid, Cooperation.creator_workspace_id == wid),
                   during(Cooperation.created_at, start, end)).limit(cap))
        return [record('cooperation', r.id, r.title, f'{root}/cooperations/{r.id}', r.created_at, r.status) for r in rows]
    if category == 'workload':
        return [record('task', t.id, t.title, f'{root}/projects/{p.id}?task={t.id}', t.created_at, t.status,
                       assignee_name=t.assignee_name) for t, p in project_tasks(db, workspace, start, end, cap)]
    from sqlalchemy.orm import aliased
    project = aliased(BrandProject, own_projects(wid, workspace.kind).subquery())
    if category == 'delivery':
        query = select(BrandSubmission, BrandTask, project).join(BrandTask, and_(
            BrandSubmission.task_id == BrandTask.id, BrandSubmission.project_id == BrandTask.project_id,
            BrandSubmission.workspace_id == BrandTask.workspace_id, BrandSubmission.brand_id == BrandTask.brand_id))
        query = query.join(project, task_scope(BrandTask, project))
        if workspace.kind == 'creator':
            query = query.add_columns(CreatorProductionTask).join(CreatorProductionSubmission, and_(
                CreatorProductionSubmission.brand_submission_id == BrandSubmission.id,
                CreatorProductionSubmission.project_id == project.id)).join(CreatorProductionTask, and_(
                CreatorProductionTask.id == CreatorProductionSubmission.task_id,
                CreatorProductionTask.project_id == project.id,
                CreatorProductionTask.brand_task_id == BrandTask.id,
                CreatorProductionTask.deliverable_id == BrandTask.deliverable_id,
                CreatorProductionTask.deliverable_id == BrandSubmission.deliverable_id,
                CreatorProductionSubmission.artifact_id.is_not_distinct_from(BrandSubmission.artifact_id)))
        query = query.where(or_(during(BrandSubmission.created_at, start, end),
            during(BrandSubmission.reviewed_at, start, end)))
        result = {}
        for row in db.execute(query.limit(cap)):
            formal, task, p = row[:3]
            local = row[3] if workspace.kind == 'creator' else task
            href = f'{root}/projects/{p.id}?task={local.id}'
            for kind, stamp in (('submission', formal.created_at), ('review', formal.reviewed_at)):
                if stamp is None or (kind == 'review' and formal.decision not in ('accepted', 'changes_requested')):
                    continue
                if start <= stamp.astimezone(SHANGHAI).date() <= end:
                    item = record(kind, formal.id, local.title, href, stamp, formal.decision)
                    result[item.id] = item
        return list(result.values())
    # Select only public reporting columns, never private references, notes or payloads.
    entries = select(FinanceEntry.id, FinanceEntry.title, FinanceEntry.kind, FinanceEntry.amount_minor,
        FinanceEntry.created_at, project.id.label('pid')).join(project, FinanceEntry.project_id == project.id).where(
            FinanceEntry.workspace_id == wid, FinanceEntry.voided.is_(False))
    result = [record('entry', r.id, r.title, f'{root}/finance?project_id={r.pid}', r.created_at, 'active',
        amount_minor=r.amount_minor, direction=r.kind) for r in db.execute(entries.where(during(FinanceEntry.created_at, start, end)).limit(cap))]
    payments = select(FinanceSettlement.id, FinanceEntry.title, FinanceEntry.kind, FinanceSettlement.amount_minor,
        FinanceSettlement.paid_on, project.id.label('pid')).join(FinanceEntry, and_(
            FinanceEntry.id == FinanceSettlement.entry_id, FinanceEntry.workspace_id == FinanceSettlement.workspace_id))
    payments = payments.join(project, FinanceEntry.project_id == project.id).where(FinanceEntry.workspace_id == wid,
        FinanceEntry.voided.is_(False), FinanceSettlement.voided.is_(False), FinanceSettlement.paid_on >= start,
        FinanceSettlement.paid_on <= end)
    result.extend(record('settlement', r.id, r.title, f'{root}/finance?project_id={r.pid}', r.paid_on, 'active',
        amount_minor=r.amount_minor, direction=r.kind) for r in db.execute(payments.limit(cap)))
    return result


def counts(rows, statuses):
    grouped = Counter(r.status for r in rows)
    return [s.ReportingStatusCount(status=status, count=grouped[status]) for status in statuses]


def overview(db, actor, wid, start_date, end_date):
    workspace, start, end = context(db, actor, wid, start_date, end_date)
    cooperation, delivery, finance, workload = [project_records(db, workspace, start, end, c) for c in
        ('cooperation', 'delivery', 'finance', 'workload')]
    today = now().astimezone(SHANGHAI).date()
    overdue = sum(t.status in OPEN_TASKS and t.due_date < today and p.status == 'active'
        and (workspace.kind == 'client' or p.creator_completed_at is None)
        for t, p in project_tasks(db, workspace, start, end, exclude_terminated=True))
    def amount(kind, direction):
        return sum(r.amount_minor for r in finance if r.kind == kind and r.direction == direction)
    return s.ReportingOverview(workspace_id=wid, workspace_kind=workspace.kind, start_date=start, end_date=end, generated_at=now(),
        cooperation=s.ReportingCooperation(created_total=len(cooperation), by_status=counts(cooperation, COOP_STATUSES)),
        delivery=s.ReportingDelivery(submitted_versions=sum(r.kind == 'submission' for r in delivery),
            accepted_versions=sum(r.kind == 'review' and r.status == 'accepted' for r in delivery),
            returned_versions=sum(r.kind == 'review' and r.status == 'changes_requested' for r in delivery)),
        finance=s.ReportingFinance(receivable_created_minor=amount('entry', 'receivable'), payable_created_minor=amount('entry', 'payable'),
            received_minor=amount('settlement', 'receivable'), paid_minor=amount('settlement', 'payable')),
        workload=s.ReportingWorkload(created_tasks=len(workload), by_status=counts(workload, TASK_STATUSES), overdue_current=overdue))


def records(db, actor, wid, start_date, end_date, category, limit=24, offset=0):
    workspace, start, end = context(db, actor, wid, start_date, end_date)
    rows = project_records(db, workspace, start, end, category)
    rows.sort(key=lambda r: (-r.occurred_on.toordinal(), r.id))
    return s.ReportingRecordPage(items=rows[offset:offset + limit], total=len(rows), start_date=start, end_date=end, generated_at=now())


def safe_cell(value):
    if isinstance(value, str):
        leading = value[:len(value) - len(value.lstrip())]
        if any(c in leading for c in '\t\r\n') or value.lstrip().startswith(('=', '+', '-', '@')):
            return "'" + value
    return value


def export(db, actor, wid, start_date, end_date, category):
    workspace, start, end = context(db, actor, wid, start_date, end_date)
    # Each authorized query is bounded; 10001 is a sentinel, never a truncated success.
    rows = project_records(db, workspace, start, end, category, cap=10001)
    if len(rows) > 10000:
        raise ApiError(422, 'report_too_large', 'Report exceeds 10000 records')
    rows.sort(key=lambda r: (-r.occurred_on.toordinal(), r.id))
    stream = io.StringIO(newline='')
    writer = csv.DictWriter(stream, fieldnames=CSV_COLUMNS, lineterminator='\r\n')
    writer.writeheader()
    for row in rows:
        writer.writerow({key: safe_cell(value) for key, value in row.model_dump().items()})
    return ('\ufeff' + stream.getvalue()).encode('utf-8')
