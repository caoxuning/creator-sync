from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKey, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models import Base, Identity, Revision


class PublicProfile(Identity, Revision, Base):
    __tablename__ = 'public_profiles'
    __table_args__ = (
        CheckConstraint('version > 0', name='public_profile_version'),
        CheckConstraint("jsonb_typeof(draft) = 'object' AND (published IS NULL OR jsonb_typeof(published) = 'object')", name='public_profile_payload'),
    )
    workspace_id: Mapped[UUID] = mapped_column(ForeignKey('workspaces.id'), unique=True)
    draft: Mapped[dict] = mapped_column(JSONB)
    published: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))


class ServiceCategory(Base):
    __tablename__ = 'service_categories'
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    name: Mapped[str] = mapped_column(String(120))


class ListingServiceCategory(Base):
    __tablename__ = 'listing_service_categories'
    listing_id: Mapped[UUID] = mapped_column(ForeignKey('market_listings.id'), primary_key=True)
    draft_category_id: Mapped[str | None] = mapped_column(ForeignKey('service_categories.id'))
    published_category_id: Mapped[str | None] = mapped_column(ForeignKey('service_categories.id'), index=True)
