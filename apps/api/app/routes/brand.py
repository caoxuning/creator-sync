from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Response

from app import brand_schemas as s
from app.content_plan_schemas import BusinessDate
from app.dependencies import Actor, DB
from app.models import BrandBrief, BrandProject, Engagement
from app.schemas import NUL_FREE_PATTERN
from app.services import brand_briefs as briefs, brand_dashboard as dashboard, brand_projects as projects, brand_closure as closure
from app.services.brand_common import authorize, find, output
from app.services.common import access, require_manager
from app.services import engagements

router = APIRouter(prefix="/workspaces/{workspace_id}/brand", tags=["brand"])
Search = Annotated[str, Query(max_length=2000, pattern=NUL_FREE_PATTERN)]
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


@router.get("/engagements", response_model=s.BrandPage[s.EngagementOut])
def list_engagements(workspace_id: UUID, db: DB, actor: Actor, q: Search = "", brand_id: UUID | None = None, limit: Limit = 24, offset: Offset = 0):
    authorize(db, workspace_id, actor)
    return engagements.listing(db, workspace_id, q, brand_id, limit, offset)


@router.post("/engagements", response_model=s.EngagementOut, status_code=201)
def create_engagement(workspace_id: UUID, data: s.EngagementInput, db: DB, actor: Actor):
    return engagements.create(db, actor, workspace_id, data)


@router.get("/engagements/{engagement_id}", response_model=s.EngagementDetail)
def engagement(workspace_id: UUID, engagement_id: UUID, db: DB, actor: Actor):
    authorize(db, workspace_id, actor)
    return engagements.projection(db, find(db, Engagement, workspace_id, engagement_id), detail=True)


@router.get("/assets", response_model=s.BrandPage[s.BrandAssetOut])
def assets(workspace_id: UUID, db: DB, actor: Actor, q: Search = "", brand_id: UUID | None = None, favorites: bool = False, limit: Limit = 24, offset: Offset = 0):
    authorize(db, workspace_id, actor)
    return dashboard.assets(db, actor, workspace_id, q, brand_id, favorites, limit, offset)


@router.put("/assets/{media_id}/favorite", response_model=s.BrandAssetOut)
def favorite(workspace_id: UUID, media_id: UUID, data: s.FavoriteInput, db: DB, actor: Actor):
    return dashboard.favorite(db, actor, workspace_id, media_id, data)


@router.get("/partners", response_model=s.BrandPage[s.PartnerOut])
def partners(workspace_id: UUID, db: DB, actor: Actor, q: Search = "", archived: bool = False, limit: Limit = 24, offset: Offset = 0):
    authorize(db, workspace_id, actor)
    return briefs.list_partners(db, workspace_id, q, archived, limit, offset)


@router.post("/partners", response_model=s.PartnerOut, status_code=201)
def create_partner(workspace_id: UUID, data: s.PartnerInput, db: DB, actor: Actor):
    return briefs.create_partner(db, actor, workspace_id, data)


@router.patch("/partners/{partner_id}", response_model=s.PartnerOut)
def update_partner(workspace_id: UUID, partner_id: UUID, data: s.PartnerUpdate, db: DB, actor: Actor):
    return briefs.update_partner(db, actor, workspace_id, partner_id, data)


@router.get("/briefs", response_model=s.BrandPage[s.BriefOut])
def list_briefs(workspace_id: UUID, db: DB, actor: Actor, q: Search = "", brand_id: UUID | None = None, status: s.BriefStatus | None = None, limit: Limit = 24, offset: Offset = 0):
    authorize(db, workspace_id, actor)
    return briefs.list_briefs(db, workspace_id, q, brand_id, status, limit, offset)


@router.post("/briefs", response_model=s.BriefOut, status_code=201)
def create_brief(workspace_id: UUID, data: s.BriefInput, db: DB, actor: Actor):
    return briefs.create_brief(db, actor, workspace_id, data)


@router.post("/briefs/from-plan-item", response_model=s.BriefOut)
def from_plan_item(workspace_id: UUID, data: s.FromPlanItemInput, db: DB, actor: Actor):
    return briefs.from_plan_item(db, actor, workspace_id, data)


@router.get("/briefs/{brief_id}", response_model=s.BriefOut)
def brief(workspace_id: UUID, brief_id: UUID, db: DB, actor: Actor):
    authorize(db, workspace_id, actor)
    return output(db, find(db, BrandBrief, workspace_id, brief_id))


@router.patch("/briefs/{brief_id}", response_model=s.BriefOut)
def update_brief(workspace_id: UUID, brief_id: UUID, data: s.BriefUpdate, db: DB, actor: Actor):
    return briefs.update_brief(db, actor, workspace_id, brief_id, data)


@router.get("/briefs/{brief_id}/proposals", response_model=s.BrandPage[s.ProposalOut])
def proposals(workspace_id: UUID, brief_id: UUID, db: DB, actor: Actor, limit: Limit = 24, offset: Offset = 0):
    authorize(db, workspace_id, actor)
    return briefs.list_proposals(db, workspace_id, brief_id, limit, offset)


@router.post("/briefs/{brief_id}/proposals", response_model=s.ProposalOut, status_code=201)
def create_proposal(workspace_id: UUID, brief_id: UUID, data: s.ProposalInput, db: DB, actor: Actor):
    return briefs.create_proposal(db, actor, workspace_id, brief_id, data)


@router.patch("/briefs/{brief_id}/proposals/{proposal_id}", response_model=s.ProposalOut)
def update_proposal(workspace_id: UUID, brief_id: UUID, proposal_id: UUID, data: s.ProposalUpdate, db: DB, actor: Actor):
    return briefs.update_proposal(db, actor, workspace_id, brief_id, proposal_id, data)


@router.post("/briefs/{brief_id}/start-project", response_model=s.ProjectOut)
def start_project(workspace_id: UUID, brief_id: UUID, data: s.StartProjectInput, db: DB, actor: Actor):
    return briefs.start_project(db, actor, workspace_id, brief_id, data)


@router.get("/projects", response_model=s.BrandPage[s.ProjectOut])
def list_projects(workspace_id: UUID, db: DB, actor: Actor, q: Search = "", brand_id: UUID | None = None, status: s.ProjectStatus | None = None, limit: Limit = 24, offset: Offset = 0):
    authorize(db, workspace_id, actor)
    return projects.list_projects(db, workspace_id, q, brand_id, status, limit, offset)


@router.get("/projects/{project_id}", response_model=s.ProjectOut)
def project(workspace_id: UUID, project_id: UUID, db: DB, actor: Actor):
    authorize(db, workspace_id, actor)
    return output(db, find(db, BrandProject, workspace_id, project_id))


@router.get("/projects/{project_id}/export", response_model=s.ProjectExportOut)
def export_project(workspace_id: UUID, project_id: UUID, response: Response, db: DB, actor: Actor):
    authorize(db, workspace_id, actor)
    result = projects.export_project(db, workspace_id, project_id)
    response.headers["Content-Disposition"] = f'attachment; filename="project-{project_id}.json"'
    return result


@router.post("/projects/{project_id}/delivery-baseline", response_model=s.ProjectOut)
def delivery_baseline(workspace_id: UUID, project_id: UUID, data: s.DeliveryBaselineInput, db: DB, actor: Actor):
    return closure.establish_baseline(db, actor, workspace_id, project_id, data)


@router.get("/projects/{project_id}/sources", response_model=s.BrandPage[s.SourceVersionOut])
def sources(workspace_id: UUID, project_id: UUID, db: DB, actor: Actor, limit: Limit = 24, offset: Offset = 0):
    authorize(db, workspace_id, actor)
    return closure.list_sources(db, workspace_id, project_id, limit, offset)


@router.post("/projects/{project_id}/sources", response_model=s.ProjectOut)
def update_sources(workspace_id: UUID, project_id: UUID, data: s.SourceUpdate, db: DB, actor: Actor):
    return closure.update_sources(db, actor, workspace_id, project_id, data)


@router.post("/projects/{project_id}/tasks/{task_id}/acknowledge-sources", response_model=s.TaskOut)
def acknowledge_sources(workspace_id: UUID, project_id: UUID, task_id: UUID, data: s.SourceAcknowledgement, db: DB, actor: Actor):
    return closure.acknowledge_sources(db, actor, workspace_id, project_id, task_id, data)


@router.get("/work-items", response_model=s.BrandPage[s.TaskOut])
def work_items(workspace_id: UUID, db: DB, actor: Actor, mine: bool = True, status: s.TaskStatus | None = None, q: Search = "", limit: Limit = 24, offset: Offset = 0):
    authorize(db, workspace_id, actor)
    return projects.work_items(db, actor, workspace_id, mine, status, q, limit, offset)


@router.post("/projects/{project_id}/archive", response_model=s.ProjectOut)
def archive(workspace_id: UUID, project_id: UUID, data: s.VersionInput, db: DB, actor: Actor):
    return projects.archive_project(db, actor, workspace_id, project_id, data)


@router.post("/projects/{project_id}/restore", response_model=s.ProjectOut)
def restore(workspace_id: UUID, project_id: UUID, data: s.VersionInput, db: DB, actor: Actor):
    return projects.archive_project(db, actor, workspace_id, project_id, data, restore=True)


@router.get("/projects/{project_id}/tasks", response_model=s.BrandPage[s.TaskOut])
def tasks(workspace_id: UUID, project_id: UUID, db: DB, actor: Actor, limit: Limit = 24, offset: Offset = 0):
    authorize(db, workspace_id, actor)
    return projects.list_tasks(db, workspace_id, project_id, limit, offset)


@router.post("/projects/{project_id}/tasks", response_model=s.TaskOut, status_code=201)
def create_task(workspace_id: UUID, project_id: UUID, data: s.TaskInput, db: DB, actor: Actor):
    return projects.create_task(db, actor, workspace_id, project_id, data)


@router.patch("/projects/{project_id}/tasks/{task_id}", response_model=s.TaskOut)
def update_task(workspace_id: UUID, project_id: UUID, task_id: UUID, data: s.TaskUpdate, db: DB, actor: Actor):
    return projects.update_task(db, actor, workspace_id, project_id, task_id, data)


@router.get("/projects/{project_id}/tasks/{task_id}/submissions", response_model=s.BrandPage[s.SubmissionOut])
def submissions(workspace_id: UUID, project_id: UUID, task_id: UUID, db: DB, actor: Actor, limit: Limit = 24, offset: Offset = 0):
    authorize(db, workspace_id, actor)
    return projects.list_submissions(db, workspace_id, project_id, task_id, limit, offset)


@router.post("/projects/{project_id}/tasks/{task_id}/submissions", response_model=s.SubmissionOut, status_code=201)
def create_submission(workspace_id: UUID, project_id: UUID, task_id: UUID, data: s.SubmissionInput, db: DB, actor: Actor):
    return projects.create_submission(db, actor, workspace_id, project_id, task_id, data)


@router.post("/projects/{project_id}/tasks/{task_id}/submissions/{submission_id}/review", response_model=s.SubmissionOut)
def review_submission(workspace_id: UUID, project_id: UUID, task_id: UUID, submission_id: UUID, data: s.SubmissionReview, db: DB, actor: Actor):
    return projects.review_submission(db, actor, workspace_id, project_id, task_id, submission_id, data)


@router.get("/projects/{project_id}/changes", response_model=s.BrandPage[s.ChangeOut])
def changes(workspace_id: UUID, project_id: UUID, db: DB, actor: Actor, limit: Limit = 24, offset: Offset = 0):
    authorize(db, workspace_id, actor)
    return projects.list_changes(db, workspace_id, project_id, limit, offset)


@router.post("/projects/{project_id}/changes", response_model=s.ChangeOut, status_code=201)
def create_change(workspace_id: UUID, project_id: UUID, data: s.ChangeInput, db: DB, actor: Actor):
    return projects.create_change(db, actor, workspace_id, project_id, data)


@router.post("/projects/{project_id}/changes/{change_id}/review", response_model=s.ChangeOut)
def review_change(workspace_id: UUID, project_id: UUID, change_id: UUID, data: s.ChangeReview, db: DB, actor: Actor):
    return projects.review_change(db, actor, workspace_id, project_id, change_id, data)


@router.get("/overview", response_model=s.BrandOverviewOut)
def overview(workspace_id: UUID, db: DB, actor: Actor, as_of: BusinessDate | None = None):
    authorize(db, workspace_id, actor)
    return dashboard.overview(db, workspace_id, as_of)


@router.get("/activity", response_model=s.BrandPage[s.BrandActivityOut])
def activity(workspace_id: UUID, db: DB, actor: Actor, limit: Limit = 24, offset: Offset = 0):
    authorize(db, workspace_id, actor)
    return dashboard.activity(db, workspace_id, limit, offset)


@router.get("/audit", response_model=s.BrandPage[s.BrandActivityOut])
def audit(workspace_id: UUID, db: DB, actor: Actor, limit: Limit = 24, offset: Offset = 0):
    _, member = access(db, workspace_id, actor, lock=True)
    require_manager(member)
    return dashboard.audit_activity(db, workspace_id, limit, offset)
