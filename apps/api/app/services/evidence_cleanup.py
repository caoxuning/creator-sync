"""Q6 bounded physical cleanup of expired task evidence vectors."""
from sqlalchemy import delete, select

from app.models import BrandProject, EvidenceEmbedding


def validate_limit(limit):
    if type(limit) is not int or not 1 <= limit <= 100:
        raise ValueError('invalid_evidence_cleanup_limit')
    return limit


def _expired():
    return (select(EvidenceEmbedding.id)
            .join(BrandProject, BrandProject.id == EvidenceEmbedding.project_id)
            .where(EvidenceEmbedding.source_version < BrandProject.source_version))


def run_cleanup(database, limit):
    validate_limit(limit)
    try:
        with database.sessions() as db:
            try:
                ids = list(db.scalars(_expired()
                    .order_by(EvidenceEmbedding.created_at, EvidenceEmbedding.id)
                    .limit(limit)
                    .with_for_update(of=EvidenceEmbedding, skip_locked=True)))
                deleted = 0
                if ids:
                    deleted = db.execute(delete(EvidenceEmbedding).where(EvidenceEmbedding.id.in_(ids))).rowcount
                db.commit()
            except Exception:
                db.rollback()
                raise
    except Exception:
        raise RuntimeError('evidence_cleanup_unavailable') from None
    return {'deleted': deleted}
