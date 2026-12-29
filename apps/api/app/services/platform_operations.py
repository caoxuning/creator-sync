from sqlalchemy import and_, case, func, or_, select, true

from app.models import (CreatorProductionUpload, EvidenceIndexRun, FinanceReceipt, MarketListing, MarketplaceMedia,
                        Media, MediaCleanup, MessagingMessage, PageBlockGeneration, PlatformAccountStatus, User, Workspace)


def cleanup(db, state='all', limit=24, offset=0):
    pending = and_(MediaCleanup.attempts == 0, MediaCleanup.last_error == '')
    failed = or_(MediaCleanup.attempts > 0, MediaCleanup.last_error != '')
    safe = select(
        MediaCleanup.id, MediaCleanup.created_at, MediaCleanup.attempts,
        pending.label('is_pending'), failed.label('is_failed'),
        case((pending, None), (MediaCleanup.last_error == 'storage_unavailable', 'storage_unavailable'),
             else_='unclassified').label('error_code'),
    ).cte('safe_cleanup')
    matching = {'pending': safe.c.is_pending, 'failed': safe.c.is_failed}.get(state, true())
    summary = select(func.count().filter(matching).label('total'),
        func.count().filter(safe.c.is_pending).label('pending'),
        func.count().filter(safe.c.is_failed).label('failed')).select_from(safe).cte('summary')
    page_query = select(safe).where(matching)
    page = page_query.order_by(safe.c.attempts.desc(), safe.c.created_at.desc(), safe.c.id.desc()).limit(limit).offset(offset).cte('page')
    # A one-row summary survives an empty page; both see one PostgreSQL statement snapshot.
    query = select(summary, page.c.id, page.c.created_at, page.c.attempts, page.c.error_code).select_from(
        summary.outerjoin(page, true())).order_by(page.c.attempts.desc(), page.c.created_at.desc(), page.c.id.desc())
    rows = db.execute(query).mappings().all()
    return {'total': rows[0]['total'], 'pending': rows[0]['pending'], 'failed': rows[0]['failed'],
        'items': [{key: row[key] for key in ('id', 'created_at', 'attempts', 'error_code')}
                  for row in rows if row['id'] is not None]}


def usage(db):
    columns = [func.statement_timestamp().label('captured_at')]
    groups = {
        'users': select(func.count(User.id).label('total'),
            func.count().filter(PlatformAccountStatus.suspended.is_(True)).label('suspended'))
            .select_from(User).outerjoin(PlatformAccountStatus, PlatformAccountStatus.user_id == User.id),
        'workspaces': select(func.count().label('total'),
            *[func.count().filter(Workspace.kind == kind).label(kind) for kind in ('client', 'creator')]).select_from(Workspace),
        'listings': select(func.count().label('total'),
            *[func.count().filter(MarketListing.status == status).label(status) for status in ('draft', 'published')],
            *[func.count().filter(MarketListing.kind == kind).label(kind) for kind in ('work', 'service', 'demand')]).select_from(MarketListing),
        'embedding': select(func.count().label('runs'),
            func.count().filter(EvidenceIndexRun.status == 'succeeded').label('succeeded'),
            func.count().filter(EvidenceIndexRun.status == 'failed').label('failed'),
            func.coalesce(func.sum(EvidenceIndexRun.latency_ms), 0).label('total_latency_ms')).select_from(EvidenceIndexRun),
        'generation': select(func.count().label('requests'),
            func.count().filter(PageBlockGeneration.status == 'succeeded').label('succeeded'),
            func.count().filter(PageBlockGeneration.status == 'failed').label('failed'),
            func.count().filter(PageBlockGeneration.status == 'pending').label('pending'),
            func.coalesce(func.sum(PageBlockGeneration.latency_ms), 0).label('total_latency_ms'),
            func.coalesce(func.sum(PageBlockGeneration.prompt_tokens), 0).label('prompt_tokens'),
            func.coalesce(func.sum(PageBlockGeneration.completion_tokens), 0).label('completion_tokens')).select_from(PageBlockGeneration),
    }
    sources = [('catalog', Media.size), ('production', CreatorProductionUpload.size),
               ('marketplace', MarketplaceMedia.size), ('finance_receipts', FinanceReceipt.size),
               ('message_attachments', MessagingMessage.attachment_size)]
    for source, size in sources:
        # COUNT(column) includes zero-byte attachments and excludes text-only messages.
        groups[source] = select(func.count(size).label('records'), func.coalesce(func.sum(size), 0).label('bytes'))
    fields = {}
    from_clause = None
    for name, aggregate in groups.items():
        fields[name] = list(aggregate.selected_columns.keys())
        subquery = aggregate.subquery(name)
        from_clause = subquery if from_clause is None else from_clause.join(subquery, true())
        columns.extend(column.label(name + '_' + column.key) for column in subquery.c)
    # All aggregates execute together, without reading filenames, content or costs.
    row = db.execute(select(*columns).select_from(from_clause)).mappings().one()
    values = {name: {key: row[name + '_' + key] for key in keys} for name, keys in fields.items()}
    file_sources = [{'source': name, **values[name]} for name, _ in sources]
    return {'captured_at': row['captured_at'], **{name: values[name] for name in ('users', 'workspaces', 'listings')},
        'files': {'records': sum(item['records'] for item in file_sources),
                  'bytes': sum(item['bytes'] for item in file_sources), 'sources': file_sources},
        'ai': {name: values[name] for name in ('embedding', 'generation')}}
