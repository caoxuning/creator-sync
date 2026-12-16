"""Private video uploads and immutable formal-version bindings."""
from uuid import UUID
from sqlalchemy import CheckConstraint, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from app.models import Base, Identity


class FormalVideoUpload(Identity, Base):
    __tablename__ = 'formal_video_uploads'
    __table_args__ = (UniqueConstraint('task_id', 'id', name='uq_video_task_upload'),
        CheckConstraint('size BETWEEN 1 AND 33554432 AND duration_ms BETWEEN 1 AND 60000', name='video_upload_limits'),)
    project_id: Mapped[UUID] = mapped_column(ForeignKey('brand_projects.id'))
    task_id: Mapped[UUID] = mapped_column(ForeignKey('creator_production_tasks.id'))
    uploaded_by: Mapped[UUID] = mapped_column(ForeignKey('users.id'))
    filename: Mapped[str] = mapped_column(String(255))
    storage_key: Mapped[str] = mapped_column(String(64), unique=True)
    sha256: Mapped[str] = mapped_column(String(64))
    size: Mapped[int] = mapped_column(Integer)
    duration_ms: Mapped[int] = mapped_column(Integer)


class FormalSubmissionVideo(Identity, Base):
    __tablename__ = 'formal_submission_videos'
    submission_id: Mapped[UUID] = mapped_column(ForeignKey('brand_submissions.id'), unique=True)
    upload_id: Mapped[UUID] = mapped_column(ForeignKey('formal_video_uploads.id'))
    sha256: Mapped[str] = mapped_column(String(64))
    duration_ms: Mapped[int] = mapped_column(Integer)
