import logging
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.exceptions import RequestValidationError
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from starlette.exceptions import HTTPException

from app.config import Settings
from app.db import Database
from app.dependencies import DB
from app.errors import ApiError, error_response
from app.middleware import CatalogUploadLimit, SecurityMiddleware
from app.routes import auth, brand, catalog, content_plans, cooperations, creative_planning, detail_pages, invitations, marketplace, milestones, page_artifacts, production, resource_scheduling, submission_feedback, workspaces
from app.schemas import ErrorOut, Ok
from app.routes import finance
from app.routes import accepted_library
from app.routes import messaging
from app.routes import inbox
from app.routes import reporting
from app.routes import platform_accounts
from app.routes import platform_operations
from app.routes import public_governance
from app.routes import complaints
from app.routes import task_evidence
from app.routes import cooperation_terminations
from app.routes import cooperation_disputes
from app.routes import formal_videos


def create_app(settings: Settings | None = None, database: Database | None = None):
    settings = settings or Settings()
    owns_database = database is None
    database = database or Database(settings.database_url)

    @asynccontextmanager
    async def lifespan(app):
        from app.services.catalog_media import retry_cleanup_best_effort
        from starlette.concurrency import run_in_threadpool
        def cleanup():
            with database.sessions() as db:
                retry_cleanup_best_effort(db, settings.catalog_storage_dir)
        if not settings.worker_enabled:
            await run_in_threadpool(cleanup)
        yield
        if owns_database:
            database.engine.dispose()

    # Also launch uvicorn with --no-access-log. URLs may contain untrusted secrets.
    logging.getLogger("uvicorn.access").disabled = True
    api = FastAPI(title="Brand Content Platform", version="0.2.0", lifespan=lifespan, docs_url="/docs" if settings.environment == "development" else None, redoc_url=None)
    api.state.settings = settings
    api.state.database = database
    api.add_middleware(CatalogUploadLimit)
    api.add_middleware(SecurityMiddleware, origins=settings.origins)

    @api.exception_handler(ApiError)
    async def domain_error(request, exc):
        return error_response(exc.status, exc.code, exc.message)

    @api.exception_handler(RequestValidationError)
    async def validation_error(request, exc):
        return error_response(422, "invalid_input", "Request data is invalid")

    @api.exception_handler(HTTPException)
    async def http_error(request, exc):
        image_upload = request.url.path.endswith(("/catalog/media", "/marketplace/uploads")) or ("/production/projects/" in request.url.path and request.url.path.endswith("/uploads")) or ('/messaging/conversations/' in request.url.path and request.url.path.endswith('/files'))
        if exc.status_code == 400 and request.method == "POST" and image_upload:
            return error_response(422, "invalid_input", "Request data is invalid")
        return error_response(exc.status_code, "not_found" if exc.status_code == 404 else "http_error", "Request could not be processed")

    @api.exception_handler(SQLAlchemyError)
    async def database_error(request, exc):
        return error_response(503, "database_unavailable", "Database is unavailable")

    router = APIRouter(prefix="/api/v1", responses={s: {"model": ErrorOut} for s in [401, 403, 404, 409, 410, 413, 422, 503]})
    router.include_router(auth.router)
    router.include_router(workspaces.router)
    router.include_router(invitations.router)
    router.include_router(catalog.router)
    router.include_router(content_plans.router)
    router.include_router(brand.router)
    router.include_router(cooperations.router)
    router.include_router(cooperation_terminations.router)
    router.include_router(cooperation_disputes.router)
    router.include_router(formal_videos.router)
    router.include_router(production.router)
    router.include_router(marketplace.router)
    router.include_router(milestones.router)
    router.include_router(creative_planning.router)
    router.include_router(detail_pages.router)
    router.include_router(task_evidence.router)
    router.include_router(page_artifacts.router)
    router.include_router(submission_feedback.router)
    router.include_router(resource_scheduling.router)
    router.include_router(finance.router)
    router.include_router(accepted_library.router)
    router.include_router(messaging.router)
    router.include_router(inbox.router)
    router.include_router(reporting.router)
    router.include_router(platform_accounts.router)
    router.include_router(platform_operations.router)
    router.include_router(public_governance.router)
    router.include_router(complaints.router)
    api.include_router(router)

    @api.get("/health/live", response_model=Ok, tags=["health"])
    def live():
        return {"ok": True}

    @api.get("/health/ready", response_model=Ok, tags=["health"], responses={503: {"model": ErrorOut}})
    def ready(db: DB):
        try:
            db.execute(text("SELECT 1"))
        except SQLAlchemyError:
            raise ApiError(503, "database_unavailable", "Database is unavailable") from None
        return {"ok": True}

    return api


app = create_app()
