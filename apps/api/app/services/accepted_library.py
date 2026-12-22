"""Local accepted references. Never writes production records or source files."""
import hashlib
import io
import json
import stat
import zipfile
from uuid import UUID, NAMESPACE_URL, uuid5

from PIL import Image, UnidentifiedImageError
from sqlalchemy import select

from app import library_schemas as s
from app.errors import ApiError
from app.models import (BrandDeliverable, BrandProject, BrandSubmission, BrandSubmissionMedia,
    BrandTask, BrandSourceVersion, ContentPlan, ContentPlanItem, Cooperation, CreatorProductionSubmission,
    CreatorProductionTask, CreatorProductionUpload, LibraryAsset, LibraryAssetRevision, LibraryReuse, Media, PageArtifact, User, Workspace, now)
from app.services import catalog_media, page_artifacts, detail_page_exporter
from app.services.brand_common import bump, fields
from app.services.common import access, audit, require_manager

MAX_BYTES = 64 * 1024 * 1024
POLICY_FIELDS = ('title', 'category', 'tags', 'usage_scope', 'allowed_channels', 'policy_hash')


def fail(code='not_found', status=404):
    raise ApiError(status, 'library_' + code, 'Accepted library request could not be processed')


def authorize(db, actor, wid, *, manager=False, write=False):
    # Only the local workspace is locked. Membership is freshly read AFTER waiting.
    workspace, member = access(db, wid, actor, lock=True)
    if manager:
        require_manager(member)
    elif write and member.role == 'viewer':
        raise ApiError(403, 'forbidden', 'Write permission required')
    return workspace, member


def hashed(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def policy_hash(scope, channels):
    return hashed({'usage_scope': scope, 'allowed_channels': sorted(set(channels))})


def project(db, wid, pid):
    p = db.get(BrandProject, pid, populate_existing=True)
    if p is None:
        fail()
    if p.workspace_id != wid and not db.scalar(select(Cooperation.id).where(
            Cooperation.project_id == pid, Cooperation.brand_workspace_id == p.workspace_id,
            Cooperation.creator_workspace_id == wid, Cooperation.status == 'confirmed')):
        fail()
    return p


def project_scope(p):
    try:
        brief = p.scope_snapshot['brief']
        source = p.current_source_snapshot
        if 'product' not in source or 'brand' not in source or source['brand']['id'] != str(p.brand_id):
            fail('scope_conflict', 409)
        product = source['product']
        if product is not None and product['brand_id'] != str(p.brand_id):
            fail('scope_conflict', 409)
        return p.brand_id, UUID(product['id']) if product is not None else None, brief['channel']
    except (KeyError, TypeError, ValueError):
        fail('scope_conflict', 409)


def source(db, wid, sid):
    formal = db.get(BrandSubmission, sid, populate_existing=True)
    if formal is None:
        fail()
    p = project(db, wid, formal.project_id)
    task = db.get(BrandTask, formal.task_id)
    if (formal.workspace_id != p.workspace_id or formal.brand_id != p.brand_id or task is None
            or task.project_id != p.id or task.workspace_id != p.workspace_id or task.brand_id != p.brand_id
            or formal.decision != 'accepted' or formal.reviewed_at is None):
        fail()
    if wid != p.workspace_id:
        link = db.scalar(select(CreatorProductionSubmission).join(CreatorProductionTask,
            CreatorProductionTask.id == CreatorProductionSubmission.task_id).where(
            CreatorProductionSubmission.brand_submission_id == sid, CreatorProductionSubmission.project_id == p.id,
            CreatorProductionTask.project_id == p.id, CreatorProductionTask.brand_task_id == formal.task_id))
        if link is None or link.artifact_id != formal.artifact_id:
            fail()
        if formal.artifact_id:
            artifact = db.get(PageArtifact, formal.artifact_id)
            if (artifact is None or artifact.project_id != p.id or artifact.task_id != link.task_id
                    or artifact.creator_workspace_id != wid):
                fail()
        else:
            try:
                uploads = [db.get(CreatorProductionUpload, UUID(identifier)) for identifier in link.media_ids]
            except (ValueError, TypeError):
                fail()
            published = list(db.scalars(select(BrandSubmissionMedia.media_id).where(
                BrandSubmissionMedia.submission_id == sid).order_by(BrandSubmissionMedia.position)))
            if (not uploads or any(u is None or u.project_id != p.id for u in uploads)
                    or [u.published_media_id for u in uploads] != published):
                fail()
    delivery = db.get(BrandDeliverable, formal.deliverable_id) if formal.deliverable_id else None
    kind = 'detail_page' if formal.artifact_id else 'image'
    if delivery is not None and delivery.content_type != kind:
        fail()
    return p, formal, task, kind


def source_scope(db, p, formal):
    history = db.scalar(select(BrandSourceVersion).where(BrandSourceVersion.workspace_id == p.workspace_id,
        BrandSourceVersion.brand_id == p.brand_id, BrandSourceVersion.project_id == p.id,
        BrandSourceVersion.version == formal.source_version))
    if history is None:
        fail('resource_invalid', 409)
    try:
        snapshot = history.snapshot
        product = snapshot['product']
        snapshot_id = UUID(product['id']) if product is not None else None
        if (snapshot['brand']['id'] != str(p.brand_id) or snapshot_id != history.product_id
                or (product is not None and product['brand_id'] != str(p.brand_id))):
            fail('resource_invalid', 409)
    except (KeyError, ValueError, TypeError):
        fail('resource_invalid', 409)
    return history.brand_id, history.product_id


def asset(db, wid, aid):
    a = db.scalar(select(LibraryAsset).where(LibraryAsset.workspace_id == wid, LibraryAsset.id == aid)
        .with_for_update().execution_options(populate_existing=True))
    if a is None:
        fail()
    p, formal, _, kind = source(db, wid, a.submission_id)
    brand, product = source_scope(db, p, formal)
    if (a.brand_id != brand or a.product_id != product or a.source_project_id != p.id
            or a.source_task_id != formal.task_id or a.sequence != formal.sequence
            or a.accepted_at != formal.reviewed_at or a.content_type != kind):
        fail('resource_invalid', 409)
    return a


def asset_out(a):
    url = f'/api/v1/workspaces/{a.workspace_id}/library/assets/{a.id}/preview/0' if a.manifest else None
    return fields(a, s.LibraryAssetOut, resource_count=len(a.manifest), preview_url=url)


def safe_path(root, key):
    try:
        candidate = root / key
        # Inspect RAW root and every ancestor before catalog's path helper resolves it.
        for part in (candidate, *candidate.parents):
            info = part.lstat()
            if part.is_symlink() or part.is_junction() or getattr(info, 'st_file_attributes', 0) & getattr(stat, 'FILE_ATTRIBUTE_REPARSE_POINT', 0x400):
                fail('storage_unavailable', 503)
        return catalog_media.path_for(root, key)
    except (OSError, RuntimeError, ApiError):
        fail('storage_unavailable', 503)


def resources(db, wid, sid, root):
    p, formal, _, kind = source(db, wid, sid)
    pairs = list(db.execute(select(BrandSubmissionMedia, Media).join(Media, Media.id == BrandSubmissionMedia.media_id)
        .where(BrandSubmissionMedia.submission_id == sid).order_by(BrandSubmissionMedia.position)))
    if len(pairs) > 20 or (kind == 'image' and not pairs):
        fail('resource_invalid', 409)
    if sum(m.size for _, m in pairs) > MAX_BYTES:
        fail('export_limit', 413)
    manifest, blobs = [], []
    for link, image in pairs:
        if (link.workspace_id != p.workspace_id or link.brand_id != p.brand_id or link.project_id != p.id
                or link.task_id != formal.task_id or image.workspace_id != p.workspace_id or image.brand_id != p.brand_id):
            fail('resource_invalid', 409)
        path = safe_path(root, image.storage_key)
        try:
            with path.open('rb') as stream:
                raw = stream.read(min(image.size, MAX_BYTES) + 1)
        except OSError:
            fail('storage_unavailable', 503)
        if len(raw) != image.size:
            fail('resource_invalid', 409)
        try:
            with Image.open(io.BytesIO(raw), formats=['PNG', 'JPEG', 'WEBP']) as probe:
                if (probe.size != (image.width, image.height) or probe.width * probe.height > catalog_media.MAX_PIXELS
                        or catalog_media.FORMATS[probe.format][0] != image.mime_type):
                    fail('resource_invalid', 409)
                probe.verify()
            with Image.open(io.BytesIO(raw), formats=['PNG', 'JPEG', 'WEBP']) as decoded:
                decoded.load()
        except (UnidentifiedImageError, OSError, SyntaxError, ValueError, Image.DecompressionBombError):
            fail('resource_invalid', 409)
        manifest.append(dict(id=str(uuid5(NAMESPACE_URL, f'urn:bcp:library:{sid}:{image.id}')),
            media_id=str(image.id), filename=image.filename, mime_type=image.mime_type, width=image.width,
            height=image.height, size=len(raw), sha256=hashlib.sha256(raw).hexdigest()))
        blobs.append(raw)
    artifact = db.get(PageArtifact, formal.artifact_id) if formal.artifact_id else None
    page = None
    if artifact:
        if artifact.project_id != p.id:
            fail('resource_invalid', 409)
        try:
            page = page_artifacts.frozen_resources(db, p, formal, artifact, root, max_bytes=MAX_BYTES)
        except ApiError as exc:
            fail('export_limit' if exc.code == 'page_export_limit' else 'resource_invalid', 413 if exc.code == 'page_export_limit' else 409)
    elif kind == 'detail_page':
        fail('resource_invalid', 409)
    return manifest, blobs, artifact.content_sha256 if artifact else None, page


def verified(db, a, root):
    manifest, blobs, digest, page = resources(db, a.workspace_id, a.submission_id, root)
    if manifest != a.manifest or digest != a.artifact_digest:
        fail('resource_invalid', 409)
    return blobs, page


def page(items, limit, offset, out=lambda x: x):
    return {'items': [out(i) for i in items[offset:offset + limit]], 'total': len(items)}


def list_sources(db, actor, wid, limit, offset):
    authorize(db, actor, wid)
    result = []
    rows = db.scalars(select(BrandSubmission).where(BrandSubmission.decision == 'accepted')
        .order_by(BrandSubmission.created_at.desc(), BrandSubmission.id))
    for formal in rows:
        try:
            p, formal, t, kind = source(db, wid, formal.id)
        except ApiError as exc:
            if exc.status == 404:
                continue
            raise
        registered = db.scalar(select(LibraryAsset.id).where(LibraryAsset.workspace_id == wid, LibraryAsset.submission_id == formal.id))
        result.append(s.LibrarySourceOut(submission_id=formal.id, project_id=p.id, task_id=t.id, title=t.title,
            sequence=formal.sequence, content_type=kind, accepted_at=formal.reviewed_at, registered_asset_id=registered))
    return page(result, limit, offset)


def list_assets(db, actor, wid, q, category, archived, limit, offset):
    authorize(db, actor, wid)
    rows = db.scalars(select(LibraryAsset).where(LibraryAsset.workspace_id == wid, LibraryAsset.archived == archived)
        .order_by(LibraryAsset.created_at.desc(), LibraryAsset.id))
    result = []
    for a in rows:
        if (q.casefold() not in a.title.casefold() and not any(q.casefold() in tag.casefold() for tag in a.tags)) or (category and a.category != category):
            continue
        try:
            source(db, wid, a.submission_id)
        except ApiError as exc:
            if exc.status == 404:
                continue
            raise
        result.append(a)
    return page(result, limit, offset, asset_out)


def replay(db, model, wid, actor, data, original):
    expected = {'actor_id': str(actor.id), 'body': original}
    row = db.scalar(select(model).where(model.workspace_id == wid, model.request_id == data.request_id))
    if row and {k: row.request_payload[k] for k in ('actor_id', 'body')} != expected:
        fail('request_conflict', 409)
    return row, expected


def revision(db, a, actor):
    db.add(LibraryAssetRevision(workspace_id=a.workspace_id, asset_id=a.id, version=a.version,
        actor_id=actor.id, **{k: getattr(a, k) for k in POLICY_FIELDS}))


def finish(db, actor, wid, action, row, output):
    audit(db, actor.id, 'library.' + action, wid, record_id=str(row.id), **({'status': row.status} if isinstance(row, LibraryReuse) else {}))
    db.flush()
    result = output(row)
    if action in ('asset_create', 'reuse_create'):
        row.request_payload = {**row.request_payload, 'result': result.model_dump(mode='json')}
        db.flush()
    db.commit()
    return result


def create_asset(db, actor, wid, data, original, root):
    authorize(db, actor, wid, manager=True)
    previous, expected = replay(db, LibraryAsset, wid, actor, data, original)
    if previous:
        source(db, wid, previous.submission_id)
        return s.LibraryAssetOut.model_validate(previous.request_payload['result'])
    p, formal, _, kind = source(db, wid, data.submission_id)
    if db.scalar(select(LibraryAsset.id).where(LibraryAsset.workspace_id == wid, LibraryAsset.submission_id == formal.id)):
        fail('source_conflict', 409)
    brand, product = source_scope(db, p, formal)
    manifest, _, digest, _ = resources(db, wid, formal.id, root)
    a = LibraryAsset(workspace_id=wid, submission_id=formal.id, request_id=data.request_id,
        request_payload=expected, created_by=actor.id, source_project_id=p.id, source_task_id=formal.task_id,
        brand_id=brand, product_id=product, sequence=formal.sequence, accepted_at=formal.reviewed_at,
        content_type=kind, manifest=manifest, artifact_digest=digest,
        **{k: getattr(data, k) for k in POLICY_FIELDS if k != 'policy_hash'},
        policy_hash=policy_hash(data.usage_scope, data.allowed_channels))
    db.add(a)
    db.flush()
    revision(db, a, actor)
    return finish(db, actor, wid, 'asset_create', a, asset_out)


def patch_asset(db, actor, wid, aid, data):
    authorize(db, actor, wid, manager=True)
    a = asset(db, wid, aid)
    check_version(a, data.version)
    for k, v in data.model_dump(exclude_unset=True).items():
        if k not in ('version', 'rights_confirmed'):
            setattr(a, k, v)
    a.policy_hash = policy_hash(a.usage_scope, a.allowed_channels)
    bump(a)
    revision(db, a, actor)
    return finish(db, actor, wid, 'asset_update', a, asset_out)


def check_version(row, expected):
    if row.version != expected:
        fail('version_conflict', 409)


def history(db, actor, wid, aid, limit, offset):
    authorize(db, actor, wid)
    asset(db, wid, aid)
    rows = list(db.scalars(select(LibraryAssetRevision).where(LibraryAssetRevision.workspace_id == wid,
        LibraryAssetRevision.asset_id == aid).order_by(LibraryAssetRevision.version.desc())))
    return page(rows, limit, offset, lambda r: fields(r, s.LibraryRevisionOut, actor_name=db.get(User, r.actor_id).name))


def target(db, wid, kind, tid, *, active=False):
    if kind == 'project':
        row = project(db, wid, tid)
        brand, product, channel = project_scope(row)
        if active and row.status == 'archived':
            fail('locked', 409)
        snapshot = dict(id=str(row.id), kind=kind, title=row.title, brand_id=str(brand),
            product_id=str(product) if product else None, channel=channel)
    else:
        row = db.scalar(select(ContentPlanItem).where(ContentPlanItem.workspace_id == wid, ContentPlanItem.id == tid))
        if row is None or db.get(Workspace, wid).kind != 'client':
            fail()
        plan = db.get(ContentPlan, row.plan_id)
        if plan is None or plan.workspace_id != wid:
            fail()
        if active and (row.status == 'cancelled' or plan.status == 'archived'):
            fail('locked', 409)
        snapshot = dict(id=str(row.id), kind=kind, title=row.title, brand_id=str(row.brand_id),
            product_id=str(row.product_id) if row.product_id else None, channel=row.channel, plan_id=str(row.plan_id))
    if snapshot['channel'] not in ('xiaohongshu', 'wechat_video', 'taobao', 'douyin', 'website', 'other'):
        fail('scope_conflict', 409)
    return row, snapshot


def target_hash(snapshot):
    return hashed({k: snapshot[k] for k in ('id', 'kind', 'brand_id', 'product_id', 'channel')})


def href(wid, snapshot):
    if snapshot['kind'] == 'plan_item':
        return f"/app/{wid}/plans?plan={snapshot['plan_id']}&item={snapshot['id']}"
    return f"/app/{wid}/projects/{snapshot['id']}"


def list_targets(db, actor, wid, kind, limit, offset):
    workspace, _ = authorize(db, actor, wid)
    if kind == 'plan_item' and workspace.kind != 'client':
        return page([], limit, offset)
    model = BrandProject if kind == 'project' else ContentPlanItem
    rows = db.scalars(select(model).order_by(model.created_at.desc(), model.id))
    result = []
    for row in rows:
        try:
            row, snap = target(db, wid, kind, row.id, active=True)
        except ApiError:
            continue
        result.append(s.LibraryTargetOut(id=row.id, kind=kind, title=row.title, version=row.version,
            brand_id=snap['brand_id'], product_id=snap['product_id'], channel=snap['channel'], href=href(wid, snap)))
    return page(result, limit, offset)


def compatible(a, snapshot, channel):
    return (str(a.brand_id) == snapshot['brand_id'] and (str(a.product_id) if a.product_id else None) == snapshot['product_id']
        and channel == snapshot['channel'] and channel in a.allowed_channels)


def current(db, a, r, *, active=False):
    _, snapshot = target(db, r.workspace_id, r.target_kind, r.target_id, active=active)
    if a.policy_hash != r.policy_hash or target_hash(snapshot) != r.target_scope_hash or not compatible(a, snapshot, r.channel):
        fail('scope_conflict', 409)


def reuse_out(db, a, r):
    valid = True
    try:
        current(db, a, r)
    except ApiError:
        valid = False
    return fields(r, s.LibraryReuseOut, asset_title=a.title, target_title=r.target_snapshot['title'],
        target_href=href(r.workspace_id, r.target_snapshot), usage_scope=r.policy_snapshot['usage_scope'],
        allowed_channels=r.policy_snapshot['allowed_channels'], scope_current=valid,
        can_download=valid and r.status == 'approved', created_by_name=db.get(User, r.created_by).name,
        decided_by_name=db.get(User, r.decided_by).name if r.decided_by else None)


def reuse(db, wid, rid):
    r = db.scalar(select(LibraryReuse).where(LibraryReuse.workspace_id == wid, LibraryReuse.id == rid)
        .execution_options(populate_existing=True))
    if r is None:
        fail()
    a = asset(db, wid, r.asset_id)
    r = db.scalar(select(LibraryReuse).where(LibraryReuse.id == rid).with_for_update().execution_options(populate_existing=True))
    return a, r


def create_reuse(db, actor, wid, data, original, root):
    authorize(db, actor, wid, write=True)
    previous, expected = replay(db, LibraryReuse, wid, actor, data, original)
    if previous:
        asset(db, wid, previous.asset_id)
        return s.LibraryReuseOut.model_validate(previous.request_payload['result'])
    a = asset(db, wid, data.asset_id)
    check_version(a, data.asset_version)
    if a.archived:
        fail('locked', 409)
    verified(db, a, root)
    row, snapshot = target(db, wid, data.target_kind, data.target_id, active=True)
    check_version(row, data.target_version)
    if not compatible(a, snapshot, data.channel):
        fail('scope_conflict', 409)
    scope_hash = target_hash(snapshot)
    if db.scalar(select(LibraryReuse.id).where(LibraryReuse.workspace_id == wid, LibraryReuse.asset_id == a.id,
            LibraryReuse.target_kind == data.target_kind, LibraryReuse.target_id == data.target_id,
            LibraryReuse.target_scope_hash == scope_hash, LibraryReuse.policy_hash == a.policy_hash,
            LibraryReuse.status.in_(['pending', 'approved']))):
        fail('duplicate', 409)
    r = LibraryReuse(workspace_id=wid, asset_id=a.id, request_id=data.request_id, request_payload=expected,
        created_by=actor.id, target_kind=data.target_kind, target_id=data.target_id, target_snapshot=snapshot,
        target_scope_hash=scope_hash, policy_version=a.version, policy_hash=a.policy_hash,
        policy_snapshot={'usage_scope': a.usage_scope, 'allowed_channels': a.allowed_channels}, channel=data.channel, purpose=data.purpose)
    db.add(r)
    db.flush()
    return finish(db, actor, wid, 'reuse_create', r, lambda r: reuse_out(db, a, r))


def list_reuses(db, actor, wid, asset_id, target_kind, target_id, status, limit, offset):
    authorize(db, actor, wid)
    query = select(LibraryReuse).where(LibraryReuse.workspace_id == wid)
    for key, value in dict(asset_id=asset_id, target_kind=target_kind, target_id=target_id, status=status).items():
        if value is not None:
            query = query.where(getattr(LibraryReuse, key) == value)
    result = []
    for r in db.scalars(query.order_by(LibraryReuse.created_at.desc(), LibraryReuse.id)):
        try:
            a = asset(db, wid, r.asset_id)
        except ApiError as exc:
            if exc.status == 404:
                continue
            raise
        result.append(reuse_out(db, a, r))
    return page(result, limit, offset)


def decide(db, actor, wid, rid, data, root, *, cancel=False):
    _, member = authorize(db, actor, wid, manager=not cancel, write=True)
    a, r = reuse(db, wid, rid)
    if cancel and member.role not in ('owner', 'admin') and r.created_by != actor.id:
        raise ApiError(403, 'forbidden', 'Only the requester may cancel')
    check_version(r, data.version)
    if r.status != 'pending':
        fail('locked', 409)
    if not cancel:
        check_version(a, data.asset_version)
        if data.decision == 'approved':
            if data.scope_confirmed is not True:
                raise ApiError(422, 'invalid_input', 'Scope confirmation required')
            if a.archived:
                fail('locked', 409)
            current(db, a, r, active=True)
            verified(db, a, root)
    r.status = 'cancelled' if cancel else data.decision
    r.decision_reason, r.decided_by, r.decided_at = data.reason, actor.id, now()
    bump(r)
    return finish(db, actor, wid, 'reuse_' + r.status, r, lambda r: reuse_out(db, a, r))


def preview(db, actor, wid, aid, index, root):
    authorize(db, actor, wid)
    a = asset(db, wid, aid)
    blobs, _ = verified(db, a, root)
    if index < 0 or index >= len(blobs):
        fail()
    with Image.open(io.BytesIO(blobs[index])) as image:
        image.thumbnail((320, 240))
        result = io.BytesIO()
        image.convert('RGB').save(result, 'JPEG', quality=75)
    return result.getvalue()


def download(db, actor, wid, rid, root):
    authorize(db, actor, wid)
    a, r = reuse(db, wid, rid)
    if r.status != 'approved':
        fail('locked', 409)
    current(db, a, r)
    blobs, frozen_page = verified(db, a, root)
    public = [{k: v for k, v in m.items() if k != 'media_id'} for m in a.manifest]
    output = io.BytesIO()
    if frozen_page:
        content, manifest, resources = frozen_page
        manifest = [{**m, 'name': f"resource-{i}." + detail_page_exporter.EXTENSIONS[m['mime_type']]} for i, m in enumerate(manifest)]
        try:
            output = io.BytesIO(detail_page_exporter.build(content, manifest, resources, 'zip', formal=True, max_image_bytes=MAX_BYTES))
        except ApiError:
            fail('export_limit', 413)
        # Repack to replace exporter manifest with the library's opaque manifest.
        original = zipfile.ZipFile(output)
        output = io.BytesIO()
        with original, zipfile.ZipFile(output, 'w', compression=zipfile.ZIP_STORED) as archive:
            for name in original.namelist():
                if name != 'manifest.json':
                    archive.writestr(name, original.read(name))
    with zipfile.ZipFile(output, 'a', compression=zipfile.ZIP_STORED) as archive:
        if not frozen_page:
            for i, (m, blob) in enumerate(zip(a.manifest, blobs)):
                archive.writestr(f'assets/resource-{i}.' + detail_page_exporter.EXTENSIONS[m['mime_type']], blob)
        archive.writestr('manifest.json', json.dumps(public, ensure_ascii=False))
        archive.writestr('usage.json', json.dumps(dict(reuse_id=str(r.id), asset_id=str(a.id),
            target=r.target_snapshot, policy_version=r.policy_version, policy_hash=r.policy_hash,
            **r.policy_snapshot, channel=r.channel, purpose=r.purpose), ensure_ascii=False))
    return output.getvalue()
