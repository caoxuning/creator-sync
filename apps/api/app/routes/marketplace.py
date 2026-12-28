from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, Query, Request, Response, UploadFile

from app import marketplace_schemas as s
from app.content_plan_schemas import ContentType
from app.dependencies import Actor, DB
from app.services import marketplace as service
from sqlalchemy import select
from app.public_profile_models import ServiceCategory
from typing import Literal

router = APIRouter(tags=['marketplace'])
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0, le=100_000)]
Search = Annotated[str, Query(max_length=120, pattern=r'^[^\x00]*$')]
PRIVATE = '/workspaces/{workspace_id}/marketplace'
PUBLIC = '/marketplace/listings'


@router.get(PUBLIC, response_model=s.MarketPage[s.PublicListing])
def public_list(db: DB, kind: s.MarketKind | None = None, q: Search | None = None,
                content_type: ContentType | None = None, limit: Limit = 24, offset: Offset = 0,
                category_id: Annotated[str, Query(max_length=40)] | None = None, workspace_id: UUID | None = None,
                sort: Literal['latest', 'featured'] = 'latest'):
    return service.list_public(db, kind, q, content_type, limit, offset, category_id, workspace_id, sort)


@router.get('/marketplace/service-categories', response_model=s.MarketPage[s.ServiceCategoryOut])
def service_categories(db: DB):
    rows = db.scalars(select(ServiceCategory).order_by(ServiceCategory.id)).all()
    return {'items': [{'id': row.id, 'name': row.name} for row in rows], 'total': len(rows)}


@router.get('/marketplace/profiles', response_model=s.MarketPage[s.PublicProfileSnapshot])
def public_profiles(db: DB, kind: Literal['client', 'creator'] | None = None,
                    q: Search | None = None, limit: Limit = 24, offset: Offset = 0):
    return service.public_profiles(db, kind, q, limit, offset)


@router.get('/marketplace/profiles/{workspace_id}', response_model=s.PublicProfileSnapshot)
def public_profile(workspace_id: UUID, db: DB):
    return service.public_profile(db, workspace_id)


@router.get(PRIVATE + '/profile', response_model=s.PublicProfileOut)
def get_profile(workspace_id: UUID, db: DB, actor: Actor):
    return service.get_profile(db, actor, workspace_id)


@router.put(PRIVATE + '/profile', response_model=s.PublicProfileOut)
def update_profile(workspace_id: UUID, data: s.PublicProfileInput, db: DB, actor: Actor):
    return service.change_profile(db, actor, workspace_id, data, 'update')


@router.post(PRIVATE + '/profile/publish', response_model=s.PublicProfileOut)
def publish_profile(workspace_id: UUID, data: s.MarketPublishInput, db: DB, actor: Actor):
    return service.change_profile(db, actor, workspace_id, data, 'publish')


@router.post(PRIVATE + '/profile/unpublish', response_model=s.PublicProfileOut)
def unpublish_profile(workspace_id: UUID, data: s.MarketVersionInput, db: DB, actor: Actor):
    return service.change_profile(db, actor, workspace_id, data, 'unpublish')


@router.get(PUBLIC + '/{listing_id}', response_model=s.PublicListing)
def public_detail(listing_id: UUID, db: DB):
    return service.public_get(db, listing_id)[1]


@router.get(PUBLIC + '/{listing_id}/media/{media_id}')
def public_media(listing_id: UUID, media_id: UUID, request: Request, db: DB):
    content, mime = service.public_media(db, listing_id, media_id, request.app.state.settings.catalog_storage_dir / 'marketplace')
    return Response(content, media_type=mime)


@router.get(PRIVATE + '/listings', response_model=s.MarketPage[s.MarketListingOut])
def listing_list(workspace_id: UUID, db: DB, actor: Actor, kind: s.MarketKind | None = None, limit: Limit = 24, offset: Offset = 0):
    return service.list_private(db, actor, workspace_id, kind, limit, offset)


@router.post(PRIVATE + '/listings', response_model=s.MarketListingOut, status_code=201)
def listing_create(workspace_id: UUID, data: s.MarketListingInput, db: DB, actor: Actor):
    return service.create_listing(db, actor, workspace_id, data)


@router.get(PRIVATE + '/listings/{listing_id}', response_model=s.MarketListingOut)
def listing_get(workspace_id: UUID, listing_id: UUID, db: DB, actor: Actor):
    return service.get_listing(db, actor, workspace_id, listing_id)


@router.patch(PRIVATE + '/listings/{listing_id}', response_model=s.MarketListingOut)
def listing_update(workspace_id: UUID, listing_id: UUID, data: s.MarketListingUpdate, db: DB, actor: Actor):
    return service.change_listing(db, actor, workspace_id, listing_id, data, 'update')


@router.post(PRIVATE + '/listings/{listing_id}/publish', response_model=s.MarketListingOut)
def listing_publish(workspace_id: UUID, listing_id: UUID, data: s.MarketPublishInput, db: DB, actor: Actor):
    return service.change_listing(db, actor, workspace_id, listing_id, data, 'publish')


@router.post(PRIVATE + '/listings/{listing_id}/unpublish', response_model=s.MarketListingOut)
def listing_unpublish(workspace_id: UUID, listing_id: UUID, data: s.MarketVersionInput, db: DB, actor: Actor):
    return service.change_listing(db, actor, workspace_id, listing_id, data, 'unpublish')


async def single_upload(request: Request):
    form = await request.form()
    if set(form) != {'file'} or len(form.getlist('file')) != 1:
        service.bad()


@router.post(PRIVATE + '/uploads', response_model=s.MarketplaceMediaOut, status_code=201, dependencies=[Depends(single_upload)])
def upload(workspace_id: UUID, request: Request, db: DB, actor: Actor, file: Annotated[UploadFile, File()]):
    return service.upload(db, actor, workspace_id, file, request.app.state.settings.catalog_storage_dir / 'marketplace')


@router.get(PRIVATE + '/media/{media_id}')
def private_media(workspace_id: UUID, media_id: UUID, request: Request, db: DB, actor: Actor):
    content, mime = service.private_media(db, actor, workspace_id, media_id, request.app.state.settings.catalog_storage_dir / 'marketplace')
    return Response(content, media_type=mime)


@router.post(PRIVATE + '/consultations', response_model=s.ConsultationOut, status_code=201)
def consultation_create(workspace_id: UUID, data: s.ConsultationInput, db: DB, actor: Actor):
    return service.create_consultation(db, actor, workspace_id, data)


@router.get(PRIVATE + '/consultations', response_model=s.MarketPage[s.ConsultationOut])
def consultation_list(workspace_id: UUID, db: DB, actor: Actor, limit: Limit = 24, offset: Offset = 0):
    return service.list_consultations(db, actor, workspace_id, limit, offset)


@router.get(PRIVATE + '/consultations/{consultation_id}', response_model=s.ConsultationOut)
def consultation_get(workspace_id: UUID, consultation_id: UUID, db: DB, actor: Actor):
    return service.get_consultation(db, actor, workspace_id, consultation_id)


@router.post(PRIVATE + '/consultations/{consultation_id}/invite', response_model=s.ConsultationOut)
def consultation_invite(workspace_id: UUID, consultation_id: UUID, data: s.MarketInviteInput, db: DB, actor: Actor):
    return service.invite_consultation(db, actor, workspace_id, consultation_id, data)


@router.post(PRIVATE + '/applications', response_model=s.ApplicationOut, status_code=201)
def application_create(workspace_id: UUID, data: s.ApplicationInput, db: DB, actor: Actor):
    return service.create_application(db, actor, workspace_id, data)


@router.get(PRIVATE + '/applications', response_model=s.MarketPage[s.ApplicationOut])
def application_list(workspace_id: UUID, db: DB, actor: Actor, limit: Limit = 24, offset: Offset = 0):
    return service.list_applications(db, actor, workspace_id, limit, offset)


@router.get(PRIVATE + '/listings/{listing_id}/applications', response_model=s.MarketPage[s.ApplicationOut])
def demand_applications(workspace_id: UUID, listing_id: UUID, db: DB, actor: Actor, limit: Limit = 24, offset: Offset = 0):
    return service.list_applications(db, actor, workspace_id, limit, offset, listing_id)


@router.post(PRIVATE + '/applications/{application_id}/withdraw', response_model=s.ApplicationOut)
def application_withdraw(workspace_id: UUID, application_id: UUID, data: s.MarketVersionInput, db: DB, actor: Actor):
    return service.change_application(db, actor, workspace_id, application_id, data, 'withdraw')


@router.post(PRIVATE + '/applications/{application_id}/decline', response_model=s.ApplicationOut)
def application_decline(workspace_id: UUID, application_id: UUID, data: s.MarketVersionInput, db: DB, actor: Actor):
    return service.change_application(db, actor, workspace_id, application_id, data, 'decline')


@router.post(PRIVATE + '/applications/{application_id}/invite', response_model=s.ApplicationOut)
def application_invite(workspace_id: UUID, application_id: UUID, data: s.MarketInviteInput, db: DB, actor: Actor):
    return service.change_application(db, actor, workspace_id, application_id, data, 'invite')


@router.post(PRIVATE + '/creator-invitations', response_model=s.CreatorInvitationOut, status_code=201)
def creator_invitation_create(workspace_id: UUID, data: s.CreatorInvitationInput, db: DB, actor: Actor):
    return service.create_creator_invitation(db, actor, workspace_id, data)


@router.get(PRIVATE + '/creator-invitations', response_model=s.MarketPage[s.CreatorInvitationOut])
def creator_invitation_list(workspace_id: UUID, db: DB, actor: Actor,
                            direction: Literal['received', 'sent'] = 'received', limit: Limit = 24, offset: Offset = 0):
    return service.list_creator_invitations(db, actor, workspace_id, direction, limit, offset)


@router.post(PRIVATE + '/creator-invitations/{invitation_id}/accept', response_model=s.CreatorInvitationOut)
def creator_invitation_accept(workspace_id: UUID, invitation_id: UUID, data: s.MarketVersionInput, db: DB, actor: Actor):
    return service.change_creator_invitation(db, actor, workspace_id, invitation_id, data, 'accept')


@router.post(PRIVATE + '/creator-invitations/{invitation_id}/decline', response_model=s.CreatorInvitationOut)
def creator_invitation_decline(workspace_id: UUID, invitation_id: UUID, data: s.MarketVersionInput, db: DB, actor: Actor):
    return service.change_creator_invitation(db, actor, workspace_id, invitation_id, data, 'decline')


@router.post(PRIVATE + '/creator-invitations/{invitation_id}/withdraw', response_model=s.CreatorInvitationOut)
def creator_invitation_withdraw(workspace_id: UUID, invitation_id: UUID, data: s.MarketVersionInput, db: DB, actor: Actor):
    return service.change_creator_invitation(db, actor, workspace_id, invitation_id, data, 'withdraw')
