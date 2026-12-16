"""Explicit, atomic development fixtures; never imported by application startup."""

import argparse
import json
from datetime import date, timedelta
from uuid import NAMESPACE_URL, UUID, uuid5

from sqlalchemy import select

from app.brand_schemas import BriefInput, PartnerInput, ProposalInput, TaskInput
from app.config import Settings
from app.content_plan_schemas import ContentPlanInput, ContentPlanItemInput
from app.db import Database
from app.models import (
    AuditEvent, Brand, BrandBrief, BrandChange, BrandDeliverable, BrandPartner, BrandProject,
    BrandProposal, BrandSubmission, BrandSubmissionMedia, BrandTask,
    ContentPlan, ContentPlanItem, ContentPlanItemMedia, Engagement, Media, Membership, OrderAllocation,
    Product, User, now,
)
from app.services import catalog_media
from app.services.brand_briefs import bind_sources
from app.services.brand_common import authorize, output
from app.services.brand_closure import initialize_sources, record_assignment
from app.services.common import audit

BATCH = "brand-workflow-v1"
NOTE = "【演示数据】人物、报价、任务与审阅均为构造，非真实合作或交易；所用照片仅为现有资料示意，不表示实际创作交付。"
COUNTS = ("plans", "items", "partners", "briefs", "proposals", "projects", "tasks", "submissions", "changes")
TITLES = (
    "周末新品主视觉", "新品详情页素材整理", "渠道上新视觉适配", "生活方式场景影像",
    "秋季内容收尾", "双十一内容补充", "社交媒体封面需求", "商品拍摄方案比选",
    "冬季新品方向草案", "旧版宣传图需求归档", "品牌图文选题储备", "暂缓的活动封面",
)
TASK_STATES = (
    ("submitted", "in_progress", "todo"),
    ("changes_requested", "accepted", "in_progress"),
    ("in_progress", "todo", "cancelled"),
    ("submitted", "changes_requested", "accepted"),
    ("accepted", "accepted", "accepted"),
    ("accepted", "in_progress", "todo"),
)


def identity(wid, kind, key):
    return uuid5(NAMESPACE_URL, f"brand-content:{BATCH}:{wid}:{kind}:{key}")


def populate(db, settings, wid, actor_id, as_of):
    if settings.environment != "development":
        raise ValueError("Only development environment is allowed")
    actor = db.get(User, actor_id)
    if actor is None:
        raise ValueError("Seed actor not found")
    counts = dict.fromkeys(COUNTS, 0)
    try:
        member = authorize(db, wid, actor, manager=True)
        if member.role != "owner":
            raise ValueError("Only the workspace owner may seed demo data")
        exists = db.scalar(select(AuditEvent.id).where(
            AuditEvent.workspace_id == wid, AuditEvent.action == "brand.demo.seed",
            AuditEvent.details["batch"].astext == BATCH,
        ))
        if exists:
            db.rollback()
            return counts

        # Only reuse readable images under active sources, never import sample files.
        sources = []
        for brand in db.scalars(select(Brand).where(Brand.workspace_id == wid, Brand.archived.is_(False)).order_by(Brand.created_at, Brand.id)):
            images = db.scalars(select(Media).where(Media.workspace_id == wid, Media.brand_id == brand.id).order_by(Media.created_at, Media.id))
            for image in images:
                product = db.get(Product, image.product_id) if image.product_id else None
                if product and product.archived:
                    continue
                catalog_media.read(image, settings.catalog_storage_dir)
                sources.append((brand, image))
                break
            if len(sources) == 3:
                break
        if not sources:
            raise ValueError("At least one active brand with a readable image is required")

        stamp = now()

        def add(model, bucket, key, **values):
            identifier = identity(wid, bucket, key)
            if db.get(model, identifier) is not None:
                raise ValueError("Existing demo identifiers without batch marker; refusing overwrite")
            row = model(id=identifier, workspace_id=wid, created_at=stamp, **values)
            db.add(row)
            counts[bucket] += 1
            db.flush()
            return row

        plans = []
        for index, (brand, _) in enumerate(sources):
            data = ContentPlanInput(brand_id=brand.id, name=f"{brand.name} · 月度内容计划 · 演示", description=NOTE, start_date=as_of-timedelta(days=14), end_date=as_of+timedelta(days=30))
            plans.append(add(ContentPlan, "plans", index, **data.model_dump(), status="active"))

        partners = []
        for index, (name, specialty) in enumerate([
            ("松间影像工作室", "户外场景与品牌主视觉"), ("日常造物摄影", "家居商品摄影与材质表现"),
            ("轻帧内容团队", "数码商品与渠道图片适配"), ("林川视觉", "商品详情页图片与排版素材"),
            ("旧案合作方", "已归档联系人样例"),
        ]):
            data = PartnerInput(name=name+" · 演示", kind="person" if index == 3 else "team", specialty=specialty, contact="", notes=NOTE)
            partners.append(add(BrandPartner, "partners", index, **data.model_dump(), archived=index==4))

        items = []
        for index, title in enumerate(TITLES):
            source_index = index % len(sources)
            brand, image = sources[source_index]
            data = ContentPlanItemInput(title=title+" · 演示", product_id=image.product_id, sku_id=image.sku_id,
                channel=("xiaohongshu", "taobao", "website", "wechat_video")[index % 4],
                content_type="image", quantity=(4, 6, 3)[index % 3],
                specification="保留商品完整外观、真实材质和已有规格；不添加未确认的性能声明。",
                purpose=NOTE, due_date=as_of+timedelta(days=index+2), reference_media_ids=[image.id])
            item = add(ContentPlanItem, "items", index, brand_id=brand.id, plan_id=plans[source_index].id,
                **data.model_dump(exclude={"reference_media_ids"}), status="cancelled" if index==11 else "planned")
            db.add(ContentPlanItemMedia(workspace_id=wid, brand_id=brand.id, plan_id=item.plan_id, item_id=item.id, media_id=image.id, position=0))
            items.append(item)

        for index in range(10):
            item = items[index]
            brand, image = sources[index % len(sources)]
            due = as_of+timedelta(days=(-2 if index==2 else -7 if index==4 else index+7))
            data = BriefInput(brand_id=brand.id, product_id=item.product_id, sku_id=item.sku_id, reference_media_ids=[image.id], title=item.title, objective="围绕商品使用场景制作可供品牌核对的内容素材。\n"+NOTE,
                audience="关注真实使用体验的目标消费者（构造画像）", requirements=item.specification,
                channel=item.channel, content_type=item.content_type, quantity=3 if index < 6 else item.quantity, due_date=due, budget_minor=300000+index*40000)
            state = "ready" if index < 8 else "draft" if index==8 else "archived"
            engagement = Engagement(id=identity(wid, 'engagements', index), workspace_id=wid, brand_id=brand.id, title=item.title)
            db.add(engagement)
            db.flush()
            brief = add(BrandBrief, "briefs", index, source_item_id=item.id, engagement_id=engagement.id, **data.model_dump(exclude={"engagement_id", "reference_media_ids"}), status=state)
            bind_sources(db, brief, data.product_id, data.sku_id, data.reference_media_ids)
            if index >= 8:
                continue
            proposals = []
            for option in range(2 if index in {0, 6, 7} else 1):
                partner = partners[(index+option) % 4]
                data = ProposalInput(partner_id=partner.id, quantity=brief.quantity, amount_minor=200000+index*20000+option*25000,
                    due_date=due+timedelta(days=option), notes=NOTE+f"\n方案{option+1}：按已列交付范围报价，无真实付款。")
                proposals.append(add(BrandProposal, "proposals", f"{index}:{option}", brand_id=brand.id, brief_id=brief.id, **data.model_dump()))
            if index >= 6:
                continue
            proposal = proposals[0]
            snapshot = {"brief": output(db, brief).model_dump(mode="json"),
                "proposal": output(db, proposal).model_dump(mode="json"),
                "partner": output(db, partners[index % 4]).model_dump(mode="json")}
            project = add(BrandProject, "projects", index, brand_id=brand.id, brief_id=brief.id, partner_id=proposal.partner_id,
                proposal_id=proposal.id, title=brief.title, due_date=proposal.due_date, amount_minor=proposal.amount_minor,
                scope_snapshot=snapshot, current_scope=brief.requirements, status="archived" if index==4 else "active",
                delivery_baseline_established=True, current_source_snapshot=brief.source_snapshot)
            initialize_sources(db, project, actor)
            # This explicit synthetic fixture has three independent variants, not
            # a single initial purchase delivery; do not invent an acceptance map.
            db.add(OrderAllocation(workspace_id=wid, brand_id=brand.id, brief_id=brief.id, project_id=project.id, quantity=brief.quantity, reconciled=False))
            brief.status = "converted"
            brief.version += 1
            for task_index, task_state in enumerate(TASK_STATES[index]):
                delivery = BrandDeliverable(id=identity(wid, 'deliverables', f'{index}:{task_index}'), workspace_id=wid,
                    brand_id=brand.id, project_id=project.id, title=f'Channel variant {task_index + 1}', content_type='image', required_quantity=1)
                db.add(delivery)
                db.flush()
                data = TaskInput(title=("主视觉图片审阅", "商品细节与材质图", "渠道封面适配")[task_index]+" · 演示",
                    specification=NOTE+"\n"+brief.requirements, assignee_id=actor.id, due_date=due-timedelta(days=task_index % 2), deliverable_id=delivery.id)
                task = add(BrandTask, "tasks", f"{index}:{task_index}", brand_id=brand.id, project_id=project.id,
                    **data.model_dump(), assignee_name=actor.name, status=task_state)
                record_assignment(task, actor.id, actor.name, 'created')
                if task_state not in {"submitted", "accepted", "changes_requested"}:
                    continue
                decisions = ("changes_requested", "pending") if task_state=="submitted" else ("changes_requested", "accepted") if task_state=="accepted" and task_index==0 else (task_state,)
                for sequence, decision in enumerate(decisions, 1):
                    reviewed = decision != "pending"
                    submission = add(BrandSubmission, "submissions", f"{index}:{task_index}:{sequence}", brand_id=brand.id,
                        project_id=project.id, task_id=task.id, sequence=sequence, note=NOTE+f"\n第{sequence}版：示意构图与主体完整性核对。",
                        created_by=actor.id, created_by_name=actor.name, decision=decision,
                        review_comment="" if not reviewed else "演示审阅：请保留主体完整外观并统一构图。" if decision=="changes_requested" else "演示验收：已核对列出的图片要求。",
                        reviewed_by=actor.id if reviewed else None, reviewed_at=stamp if reviewed else None)
                    submission.deliverable_id, submission.declared_quantity, submission.source_version = delivery.id, 1, project.source_version
                    db.add(BrandSubmissionMedia(workspace_id=wid, brand_id=brand.id, project_id=project.id, task_id=task.id,
                        submission_id=submission.id, media_id=image.id, position=0))
                task.version = 2*len(decisions)+1 if decisions[-1] != "pending" else 2*len(decisions)
            if index in {0, 4, 5}:
                change_state = {0:"rejected", 4:"approved", 5:"pending"}[index]
                project.version = 2 if change_state=="pending" else 3
                scope = brief.requirements+"\n增加一组渠道封面适配，已对应渠道封面任务。"
                change = add(BrandChange, "changes", index, brand_id=brand.id, project_id=project.id,
                    title="渠道封面范围调整 · 演示", reason=NOTE+"\n品牌内部补充渠道使用规格。", scope=scope,
                    delta_amount_minor=30000, new_due_date=None, base_project_version=2, base_terms_version=project.terms_version, status=change_state,
                    created_by=actor.id, reviewed_by=None if change_state=="pending" else actor.id,
                    reviewed_at=None if change_state=="pending" else stamp)
                if change_state=="approved":
                    project.current_scope = change.scope
                    project.amount_minor += change.delta_amount_minor
                    project.terms_version += 1
            db.flush()

        audit(db, actor.id, "brand.demo.seed", wid, batch=BATCH, as_of=as_of.isoformat(), created=counts)
        db.commit()
        return counts
    except BaseException:
        db.rollback()
        raise


def main():
    parser = argparse.ArgumentParser(description="Explicit development-only brand workflow fixtures; no users or overwrites.")
    parser.add_argument("--workspace", type=UUID, required=True)
    parser.add_argument("--as-of", type=date.fromisoformat, required=True)
    parser.add_argument("--confirm-development", action="store_true", required=True)
    args = parser.parse_args()
    settings = Settings()
    if settings.environment != "development":
        parser.error("Only development environment is allowed")
    database = Database(settings.database_url)
    try:
        with database.sessions() as db:
            owner = db.scalar(select(Membership).where(Membership.workspace_id==args.workspace, Membership.role=="owner"))
            if owner is None:
                parser.error("Target owner not found; nothing created")
            result = populate(db, settings, args.workspace, owner.user_id, args.as_of)
            print(json.dumps({"workspace_id":str(args.workspace), "created":result}, ensure_ascii=True))
    finally:
        database.engine.dispose()


if __name__ == "__main__":
    main()
