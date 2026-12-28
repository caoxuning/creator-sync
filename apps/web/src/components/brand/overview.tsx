"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CheckCheck,
  Clock3,
  FileText,
  FolderOpen,
  ImageIcon,
  Plus,
  RefreshCw,
  UsersRound,
} from "lucide-react";
import { useWorkspace } from "../shell";
import { DateText, LoadError, Loading } from "../ui";
import { useResource } from "@/lib/use-resource";
import {roleLabels} from "@/lib/domain";
import {
  todayDate,
  channelLabels,
  contentLabels,
  contentUnits,
} from "@/lib/planning-domain";
import type { CalendarItem } from "@/lib/planning";
import {
  activityLabels,
  type BrandAsset,
  type BrandActivity,
  type BrandOverview,
  type PageResult,
} from "@/lib/brand-workbench";
import "./home.css";
import { DeadlineReminder } from "./deadline-reminder";

export function BrandOverviewPage() {
  const { workspace } = useWorkspace();
  if (workspace.kind !== "client")
    return (
      <div className="brand-empty">
        <FolderOpen size={28} />
        <h1>请切换到品牌方工作区</h1>
        <Link className="text-link" href={`/app/${workspace.id}/members`}>
          返回成员与邀请
        </Link>
      </div>
    );
  return <Overview key={workspace.id} />;
}

function dayLabel(value: string, weekday = false) {
  return new Date(`${value}T12:00:00`).toLocaleDateString("zh-CN", {
    month: "long",
    day: "numeric",
    ...(weekday ? { weekday: "long" as const } : {}),
  });
}

// 工作台不做滚动入场（改版原则 §3.5），分区直接渲染。
function ScrollSection({
  id,
  title,
  className = "",
  children,
}: {
  id: string;
  title: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-label={title} className={className}>
      {children}
    </section>
  );
}

function ReferencePhoto({
  asset,
  title,
  priority,
  live,
}: {
  asset?: BrandAsset;
  title: string;
  priority: boolean;
  live: boolean;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={`home-project-photo${asset && !failed ? " has-photo" : ""}`} data-live={live}>
      {asset && !failed ? (
        <>
          <img
            src={asset.content_url}
            alt={`${title}，品牌参考图`}
            width={asset.width}
            height={asset.height}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : undefined}
            decoding="async"
            onError={() => setFailed(true)}
          />
          <span>品牌参考图</span>
        </>
      ) : (
        <div className="home-photo-empty">
          <ImageIcon size={26} aria-hidden="true" />
          <span>暂无品牌参考图</span>
        </div>
      )}
    </div>
  );
}

function Overview() {
  const { workspace } = useWorkspace();
  const root = `/app/${workspace.id}`;
  const base = `/workspaces/${workspace.id}/brand`;
  const [asOf, setAsOf] = useState(todayDate);
  useEffect(() => {
    const syncDay = () => {
      if (document.visibilityState === "visible") setAsOf(todayDate());
    };
    const timer = window.setInterval(syncDay, 60_000);
    window.addEventListener("focus", syncDay);
    document.addEventListener("visibilitychange", syncDay);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", syncDay);
      document.removeEventListener("visibilitychange", syncDay);
    };
  }, []);
  const end = new Date(`${asOf}T12:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 13);
  const until = end.toISOString().slice(0, 10);
  const resource = useResource<BrandOverview>(`${base}/overview?as_of=${asOf}`);
  const assets = useResource<PageResult<BrandAsset>>(`${base}/assets?limit=24`);
  const activity = useResource<PageResult<BrandActivity>>(
    `${base}/activity?limit=6`,
  );
  const schedule = useResource<{ items: CalendarItem[] }>(
    `/workspaces/${workspace.id}/content-plans/calendar?from_date=${asOf}&to_date=${until}`,
  );
  const data = resource.data;
  const canWrite = workspace.role !== "viewer";
  const manager=['owner','admin'].includes(workspace.role);
  const pendingTitle=manager?'待你处理':'待审阅交付';
  function refresh() {
    setAsOf(todayDate());
    resource.reload();
    assets.reload();
    activity.reload();
    schedule.reload();
  }

  return (
    <div className="brand-page brand-home">
      <header className="home-heading">
        <div>
          <span className="brand-kicker">
            {workspace.name} ·{" "}
            品牌{roleLabels[workspace.role]}
          </span>
          <h1>{manager?'工作台':'品牌概览'}</h1>
          <p className="home-date">
            <time dateTime={asOf}>{dayLabel(asOf, true)}</time>
          </p>
        </div>
        <div className="toolbar">
          {manager && (
            <Link href={`${root}/members`} className="cat-button">
              <UsersRound size={16} />
              团队管理
            </Link>
          )}
          {!schedule.loading && !schedule.error && schedule.data && (
            <DeadlineReminder
              workspaceId={workspace.id}
              today={asOf}
              items={schedule.data.items}
            />
          )}
          <button
            type="button"
            className="cat-icon"
            aria-label="刷新工作台"
            title="刷新工作台"
            disabled={
              resource.loading ||
              assets.loading ||
              activity.loading ||
              schedule.loading
            }
            onClick={refresh}
          >
            <RefreshCw size={18} />
          </button>
          {canWrite && (
            <Link href={`${root}/briefs?new=1`} className="cat-button primary">
              <Plus size={16} />
              新建需求
            </Link>
          )}
        </div>
      </header>
      {resource.loading ? (
        <Loading label="正在加载工作台" />
      ) : resource.error ? (
        <LoadError message={resource.error} retry={resource.reload} />
      ) : (
        data && (
          <>
            <div className="home-today">
              <p className="home-today-line">
                {manager ? "今天有 " : "当前有 "}
                <a href="#home-pending" className="home-state-pending">
                  <span className="home-today-num" data-live={data.pending_review_count > 0}>{data.pending_review_count}</span> 项交付
                </a>
                {manager ? " 待你审阅，" : " 等待审阅，"}
                <a href="#home-projects" className="home-state-running">
                  <span className="home-today-num">{data.active_project_count}</span> 个合作
                </a>
                {" "}正在进行。
              </p>
              <div className="home-today-side">
                {schedule.data ? (
                  <>未来两周 <b>{schedule.data.items.length}</b> 项计划交付<br /></>
                ) : null}
                未归档需求 <b>{data.brief_count}</b> 份
              </div>
            </div>
            <nav className="home-wayfinding" aria-label="首页分区">
              <a
                href="#home-projects"
                className="home-jump home-state-running"
                data-empty={data.active_project_count === 0}
              >
                进行中 <span>{data.active_project_count}</span>
              </a>
              <a
                href="#home-pending"
                className="home-jump home-state-pending"
                data-empty={data.pending_review_count === 0}
              >
                {pendingTitle} <span>{data.pending_review_count}</span>
              </a>
              <a href="#home-schedule" className="home-jump">
                内容日程 <ArrowDown size={13} />
              </a>
              <span className="home-brief-count">
                <FileText size={14} />
                未归档需求 {data.brief_count}
              </span>
            </nav>
            <PendingReviews data={data} root={root} manager={manager} title={pendingTitle}/>
            <div className="home-work-grid">
              <ScrollSection id="home-projects" title="进行中的内容合作">
                <div className="home-section-heading">
                  <div>
                    <h2>进行中的内容合作</h2>
                    <p>近期创建的项目</p>
                  </div>
                  <Link className="text-link" href={`${root}/projects`}>
                    全部项目 <ArrowUpRight size={15} />
                  </Link>
                </div>
                {assets.error && (
                  <LoadError
                    message="品牌参考图暂时无法加载"
                    retry={assets.reload}
                  />
                )}
                {!data.recent_projects.length ? (
                  <div className="home-empty">
                    <FolderOpen size={26} />
                    <p>当前没有进行中的合作</p>
                    <Link className="text-link" href={`${root}/briefs`}>
                      查看需求简报 <ArrowRight size={15} />
                    </Link>
                  </div>
                ) : (
                  <div className="home-project-grid">
                    {data.recent_projects.slice(0, 4).map((project, index) => {
                      const references =
                        assets.data?.items.filter(
                          (asset) => asset.brand_id === project.brand_id,
                        ) ?? [];
                      const cover =
                        references[index % Math.max(references.length, 1)];
                      const overdue = project.due_date < asOf;
                      return (
                        <Link
                          className="home-project"
                          key={project.id}
                          href={`${root}/projects/${project.id}`}
                        >
                          <ReferencePhoto
                            key={cover?.id ?? "none"}
                            asset={cover}
                            title={project.title}
                            priority={index === 0}
                            live={project.status === "active"}
                          />
                          <div className="home-project-title">
                            <h3>{project.title}</h3>
                            <ArrowUpRight size={17} aria-hidden="true" />
                          </div>
                          <span className="home-state home-state-running home-project-state">
                            <Clock3 size={13} />
                            进行中
                          </span>
                          <div className="home-project-meta">
                            <span>{cover?.brand_name ?? "合作项目"}</span>
                            <span className={overdue ? "home-overdue" : ""}>
                              <CalendarDays size={13} />
                              <time dateTime={project.due_date}>
                                {dayLabel(project.due_date)}
                              </time>
                              {overdue && " · 已过交期"}
                            </span>
                          </div>
                          <div className="home-project-progress">
                            <progress
                              max={Math.max(project.task_count, 1)}
                              value={project.accepted_count}
                              aria-label={`${project.title}验收进度`}
                            />
                            <span>
                              {project.accepted_count} / {project.task_count}{" "}
                              项已验收
                            </span>
                          </div>
                          {project.pending_review_count > 0 && (
                            <span className="home-review-count home-state home-state-pending">
                              <CheckCheck size={13} />
                              {project.pending_review_count} 项待审阅
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </ScrollSection>
              <div className="home-side">
                <ScrollSection
                  id="home-resources"
                  title="工作资源"
                  className="home-resources"
                >
                  <div className="home-section-heading">
                    <h2>工作资源</h2>
                  </div>
                  <Link href={`${root}/assets`}>
                    <ImageIcon size={17} />
                    <div>
                      <strong>资料库</strong>
                      <small>{data.asset_count} 张图片资料</small>
                    </div>
                    <ArrowUpRight size={15} />
                  </Link>
                  <Link href={`${root}/partners`}>
                    <FolderOpen size={17} />
                    <div>
                      <strong>合作方</strong>
                      <small>{data.partner_count} 位已登记合作方</small>
                    </div>
                    <ArrowUpRight size={15} />
                  </Link>
                </ScrollSection>
              </div>
            </div>
          </>
        )
      )}
      <ScrollSection
        id="home-schedule"
        title="近期内容日程"
        className="home-schedule"
      >
        <div className="home-section-heading">
          <div>
            <h2>近期内容日程</h2>
            <p>
              {dayLabel(asOf)}至{dayLabel(until)} · 计划交付
            </p>
          </div>
          <Link className="text-link" href={`${root}/plans`}>
            全部计划 <ArrowUpRight size={15} />
          </Link>
        </div>
        {schedule.loading ? (
          <Loading label="正在加载内容日程" />
        ) : schedule.error ? (
          <LoadError message={schedule.error} retry={schedule.reload} />
        ) : !schedule.data?.items.length ? (
          <p className="home-quiet">未来两周暂无计划交付</p>
        ) : (
          <div className="home-schedule-list">
            {schedule.data.items.slice(0, 6).map((item) => (
              <Link
                key={item.id}
                href={`${root}/plans?plan=${item.plan_id}&item=${item.id}`}
                aria-label={`查看内容计划：${item.title}`}
              >
                <time dateTime={item.due_date}>
                  <span>{item.due_date.slice(5, 7)}月</span>
                  <strong>{item.due_date.slice(8)}</strong>
                </time>
                <div>
                  <h3>{item.title}</h3>
                  <p>{item.plan_name}</p>
                </div>
                <span className="home-schedule-type">
                  {channelLabels[item.channel]} · {item.quantity}{" "}
                  {contentUnits[item.content_type]}
                  {contentLabels[item.content_type]}
                </span>
                <ArrowUpRight size={16} />
              </Link>
            ))}
          </div>
        )}
        {schedule.data && schedule.data.items.length > 6 && (
          <Link className="text-link" href={`${root}/plans`}>
            还有 {schedule.data.items.length - 6} 项计划内容{" "}
            <ArrowRight size={14} />
          </Link>
        )}
      </ScrollSection>
      <ScrollSection
        id="home-activity"
        title="工作区动态"
        className="home-activity"
      >
        <div className="home-section-heading">
          <h2>工作区动态</h2>
          {manager ? <Link className="text-link" href={`${root}/audit`}>全部记录 <ArrowUpRight size={14}/></Link> : <span className="cat-muted">最近记录</span>}
        </div>
        {activity.loading ? (
          <Loading label="正在加载动态" />
        ) : activity.error ? (
          <LoadError message={activity.error} retry={activity.reload} />
        ) : !activity.data?.items.length ? (
          <p className="home-quiet">暂无操作记录</p>
        ) : (
          <ol>
            {activity.data.items.map((item) => (
              <li key={item.id}>
                <span className="home-activity-dot" aria-hidden="true" />
                <span>
                  <strong>{item.actor_name || "工作区成员"}</strong>{" "}
                  {activityLabels[item.action] ?? "更新了工作区业务资料"}
                </span>
                <DateText value={item.created_at} />
              </li>
            ))}
          </ol>
        )}
      </ScrollSection>
    </div>
  );
}

function PendingReviews({data,root,manager,title}: {data:BrandOverview;root:string;manager:boolean;title:string}) {
  return <ScrollSection id="home-pending" title={title} className="home-main-pending">
    <div className="home-section-heading">
      <h2>{title}</h2>
      <span className="home-total home-state home-state-pending" data-empty={data.pending_review_count===0}>{data.pending_review_count}</span>
    </div>
    {!data.review_tasks.length ? <p className="home-quiet">当前没有待审阅交付</p> : <div className="home-pending-list">
      {data.review_tasks.slice(0,5).map(task=><Link key={task.id} href={`${root}/projects/${task.project_id}?task=${task.id}`}>
        <span className="home-pending-icon"><CheckCheck size={17}/></span>
        <div><span className="home-pending-label">{manager?'交付待审阅':'等待负责人审阅'}</span><strong>{task.title}</strong>
          <small>{task.assignee_name||'未指定负责人'} · {dayLabel(task.due_date)}</small></div>
        <ArrowUpRight size={15}/>
      </Link>)}
    </div>}
    {data.pending_review_count>5 && <Link className="text-link" href={`${root}/projects`}>查看其他待审阅项目<ArrowRight size={14}/></Link>}
    <Link className={`home-overdue-link ${data.overdue_task_count?'has-overdue':''}`} href={`${root}/projects`}>
      <Clock3 size={16}/><span>{data.overdue_task_count?`${data.overdue_task_count} 项任务已逾期`:'当前没有逾期任务'}</span><ArrowRight size={14}/>
    </Link>
  </ScrollSection>;
}
