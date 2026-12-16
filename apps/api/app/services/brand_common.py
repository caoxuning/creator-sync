from sqlalchemy import func, select

from app import brand_schemas as schema
from app.errors import ApiError
from app.models import Brand, BrandBrief, BrandBriefMedia, BrandChange, BrandPartner, BrandProject, BrandProposal, BrandSubmission, BrandSubmissionMedia, BrandTask, Cooperation, Engagement, OrderAllocation, Workspace, now
from app.services import catalog
from app.services.common import access, audit, require_manager


def authorize(db, wid, actor, *, write=False, manager=False):
    workspace, member = access(db, wid, actor, lock=True)
    if workspace.kind != "client":
        raise ApiError(403, "brand_workspace_required", "Brand workspace required")
    if manager:
        require_manager(member)
    elif write and member.role == "viewer":
        raise ApiError(403, "forbidden", "Write permission required")
    return member


KINDS = {Engagement: "engagement", BrandPartner: "partner", BrandBrief: "brief", BrandProposal: "proposal", BrandProject: "project", BrandTask: "task", BrandSubmission: "submission", BrandChange: "change"}


def find(db, model, wid, identifier, **parents):
    row = db.scalar(select(model).where(model.workspace_id == wid, model.id == identifier, *(getattr(model, k) == v for k, v in parents.items())).execution_options(populate_existing=True))
    if row is None:
        raise ApiError(404, KINDS[model] + "_not_found", "Brand resource not found")
    return row


def active_brand(db, wid, brand_id):
    catalog.active(catalog.find(db, Brand, wid, brand_id))


def locked_project(db, wid, pid):
    # The caller already holds the brand workspace; keep cross-party writes ordered.
    cooperation = db.scalar(select(Cooperation).where(Cooperation.project_id == pid, Cooperation.brand_workspace_id == wid, Cooperation.status == "confirmed"))
    if cooperation:
        db.scalar(select(Workspace).where(Workspace.id == cooperation.creator_workspace_id).with_for_update().execution_options(populate_existing=True))
    row = db.scalar(select(BrandProject).where(BrandProject.workspace_id == wid, BrandProject.id == pid).with_for_update().execution_options(populate_existing=True)) or find(db, BrandProject, wid, pid)
    from app.services.cooperation_terminations import require_not_terminated
    require_not_terminated(db, row)
    return row


def writable_project(db, wid, pid):
    row = locked_project(db, wid, pid)
    if row.status != "active":
        raise ApiError(409, "project_archived", "Archived projects are read-only")
    active_brand(db, wid, row.brand_id)
    return row


def bump(row):
    row.version += 1
    row.updated_at = now()


def require_internal_terms(db, project):
    if db.scalar(select(Cooperation.id).where(Cooperation.project_id == project.id, Cooperation.status == "confirmed").limit(1)):
        raise ApiError(409, "bilateral_change_required", "Confirmed cooperation terms require the bilateral cooperation change API")


def fields(row, model, **extra):
    return model(**{key: getattr(row, key) for key in model.model_fields if key not in extra}, **extra)


def output(db, row):
    from app.services import brand_closure as closure
    from app.services import engagements
    if isinstance(row, Engagement):
        return engagements.projection(db, row)
    if isinstance(row, BrandPartner):
        return schema.PartnerOut.model_validate(row)
    if isinstance(row, BrandBrief):
        references = list(db.scalars(select(BrandBriefMedia.media_id).where(BrandBriefMedia.brief_id == row.id).order_by(BrandBriefMedia.position)))
        return fields(row, schema.BriefOut, reference_media_ids=references, **engagements.quantities(db, row))
    if isinstance(row, BrandProposal):
        return fields(row, schema.ProposalOut, partner_name=db.get(BrandPartner, row.partner_id).name)
    if isinstance(row, BrandProject):
        counts = dict(db.execute(select(BrandTask.status, func.count()).where(BrandTask.project_id == row.id).group_by(BrandTask.status)).all())
        deliveries = closure.deliveries_output(db, row)
        cooperation_id = db.scalar(select(Cooperation.id).where(Cooperation.project_id == row.id, Cooperation.status == 'confirmed'))
        brief = db.get(BrandBrief, row.brief_id)
        allocation = db.scalar(select(OrderAllocation).where(OrderAllocation.project_id == row.id))
        from app.services.cooperation_terminations import record
        termination = record(db, row.id)
        return fields(row, schema.ProjectOut, read_only=row.status != 'active' or bool(termination and termination.status == 'terminated'), termination_status=termination.status if termination else None, engagement_id=brief.engagement_id, allocated_quantity=allocation.quantity if allocation else 0, cooperation_id=cooperation_id, task_count=sum(counts.values()), accepted_count=counts.get("accepted", 0), pending_review_count=counts.get("submitted", 0), deliverables=deliveries, archive_blockers=closure.archive_blockers(db, row, deliveries))
    if isinstance(row, BrandTask):
        count = db.scalar(select(func.count()).select_from(BrandSubmission).where(BrandSubmission.task_id == row.id))
        project = db.get(BrandProject, row.project_id)
        return fields(row, schema.TaskOut, submission_count=count, source_ack_required=closure.ack_required(row, project))
    if isinstance(row, BrandSubmission):
        from app.services.page_artifacts import output as artifact_output
        ids = list(db.scalars(select(BrandSubmissionMedia.media_id).where(BrandSubmissionMedia.submission_id == row.id).order_by(BrandSubmissionMedia.position)))
        return fields(row, schema.SubmissionOut, media_ids=ids, artifact=artifact_output(db, row.artifact_id))
    project = db.get(BrandProject, row.project_id)
    return fields(row, schema.ChangeOut, outdated=row.status == "pending" and row.base_terms_version != project.terms_version)


def finish(db, actor, wid, row, action, *, project=None):
    identifiers = {KINDS[type(row)] + "_id": str(row.id)}
    if project is not None:
        identifiers["project_id"] = str(project.id)
    audit(db, actor.id, "brand." + action, wid, **identifiers)
    db.flush()
    result = output(db, row)
    db.commit()
    return result


def pattern(value):
    return "%" + value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def page(db, model, clauses, limit, offset, *, order=None):
    total = db.scalar(select(func.count()).select_from(model).where(*clauses))
    rows = db.scalars(select(model).where(*clauses).order_by(*(order or [model.created_at.desc(), model.id.desc()])).limit(limit).offset(offset))
    return {"items": [output(db, row) for row in rows], "total": total}
