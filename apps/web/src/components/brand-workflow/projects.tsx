"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect,useRef,useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  CalendarDays,
  CheckCheck,
  ClipboardList,
  Clock3,
  Download,
  FileText,
  Plus,
  Users,
} from "lucide-react";
import type { Page, Project, ScopeChange, Task } from "@/lib/brand-workflow";
import {
  canArchiveProject,
  briefLabels,
  changeLabels,
  money,
  moneyMinor,
  taskLabels,
  validateDeliveryDefinitions,
} from "@/lib/brand-workflow";
import type {DeliveryDefinition} from "@/lib/brand-workflow";
import { useResource } from "@/lib/use-resource";
import {pageRequest} from '../detail-page/request';
import {useWorkspace} from '../shell';
import {useSession} from '../session';
import {createExecutionReadGuard} from '../project-execution/domain';
import { channelLabels, contentLabels, contentUnits } from "@/lib/planning-domain";
import { Feedback, LoadError, Loading } from "../ui";
import {
  BrandFilter,
  Details,
  DetailPage,
  Editor,
  Filters,
  ListTable,
  PageHeading,
  Pagination,
  ResourceState,
  Status,
  WorkflowBoundary,
  listPath,
  useAll,
  useLegacyDetailRedirect,
  useWorkflowListFilters,
  useMutation,
  useWorkflow,
  useWorkflowResource,
} from "./shared";
import { ProjectTasks } from "./tasks";
import { WorkflowReferences } from "./context";
import { ProjectNextWork } from "./project-next-work";
import { BriefSourceSummary } from "./brief-source-summary";
import {DeliveryChecklist, DeliveryDefinitions, ProjectSources} from "./project-closure";

function snapshotPartnerName(snapshot: unknown): string | null {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot))
    return null;
  const partner = (snapshot as Record<string, unknown>).partner;
  if (!partner || typeof partner !== "object" || Array.isArray(partner))
    return null;
  const name = (partner as Record<string, unknown>).name;
  return typeof name === "string" && name.trim() ? name.trim() : null;
}

function snapshotBriefSources(snapshot: unknown): unknown {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return {};
  const brief = (snapshot as Record<string,unknown>).brief;
  return brief && typeof brief === 'object' && !Array.isArray(brief)
    ? (brief as Record<string,unknown>).source_snapshot : {};
}

export function Projects() {
  return (
    <WorkflowBoundary>
      <ProjectsContent />
    </WorkflowBoundary>
  );
}
function ProjectsContent() {
  const { base, brands } = useWorkflow();
  const filters = useWorkflowListFilters("projects");
  const legacyId = useLegacyDetailRedirect();
  const rows = useResource<Page<Project>>(
    listPath(`${base}/projects`, filters, {
      brand_id: filters.brand,
      status: filters.status,
    }),
  );
  if (legacyId) return <Loading label="正在打开项目" />;
  return (
    <section className="cat-scope brand-page bw-page">
      <PageHeading title="合作项目" />
      <Filters query={filters.query} setQuery={filters.setQuery}>
        <BrandFilter
          value={filters.brand}
          brands={brands.data?.items ?? []}
          onChange={filters.setBrand}
        />
        <select
          aria-label="筛选项目状态"
          value={filters.status}
          onChange={(event) => filters.setStatus(event.target.value)}
        >
          <option value="active">进行中</option>
          <option value="archived">已归档</option>
        </select>
      </Filters>
      {brands.error && (
        <LoadError message={brands.error} retry={brands.reload} />
      )}
      {rows.data && (
        <div className="bw-list-caption">
          <strong>
            {rows.data.total} 个
            {filters.status === "archived" ? "已归档" : "进行中"}项目
          </strong>
        </div>
      )}
      <ResourceState resource={rows} empty="暂无合作项目">
        <ListTable
          caption="合作项目清单"
          headings={["项目 / 品牌", "截止日期", "约定金额", "任务", "状态"]}
        >
          {rows.data?.items.map((project) => (
            <tr key={project.id}>
              <td data-label="项目 / 品牌">
                <div className="bw-list-identity">
                  <span className="bw-content-mark" aria-hidden="true">
                    <ClipboardList size={20} />
                  </span>
                  <div>
                    <Link
                      className="bw-open"
                      data-project-id={project.id}
                      aria-label={`打开项目 ${project.title}`}
                      href={filters.detailHref(project.id)}
                    >
                      {project.title}
                      <ArrowUpRight size={15} />
                    </Link>
                    <small>
                      {brands.data?.items.find((b) => b.id === project.brand_id)
                        ?.name ?? "品牌资料"}
                    </small>
                    <small>
                      合作方：
                      {snapshotPartnerName(project.scope_snapshot) ??
                        "快照未记录名称"}
                    </small>
                  </div>
                </div>
              </td>
              <td data-label="截止日期">
                <time dateTime={project.due_date}>{project.due_date}</time>
              </td>
              <td data-label="约定金额" className="bw-number">
                {money(project.amount_minor)}
              </td>
              <td data-label="任务">
                <div className="bw-list-progress">
                  <span>
                    {project.accepted_count} / {project.task_count} 已验收
                  </span>
                  <progress
                    className="bw-progress-track"
                    aria-label={`${project.title}任务验收进度`}
                    value={project.accepted_count}
                    max={project.task_count || 1}
                  />
                </div>
                {project.task_count === 0 && <small>尚未创建任务</small>}
                {project.pending_review_count > 0 && (
                  <small>{project.pending_review_count} 项待审核</small>
                )}
              </td>
              <td data-label="状态">
                <Status value={project.status}>
                  {project.status === "active" ? "进行中" : "已归档"}
                </Status>
              </td>
            </tr>
          ))}
        </ListTable>
      </ResourceState>
      {rows.data && (
        <Pagination
          total={rows.data.total}
          offset={filters.offset}
          setOffset={filters.setOffset}
        />
      )}
    </section>
  );
}

export function ProjectDetail({ id }: { id: string }) {
  const {workspace}=useWorkspace();
  const {user}=useSession();
  return (
    <WorkflowBoundary>
      <ProjectDetailContent key={`${user?.id??''}:${workspace.id}:${workspace.role}:${id}`} id={id} />
    </WorkflowBoundary>
  );
}

function ProjectDetailContent({ id }: { id: string }) {
  const { workspace, base, brands, canWrite, manager } = useWorkflow();
  const path = `${base}/projects/${encodeURIComponent(id)}`;
  const detail = useWorkflowResource<Project>(path,true);
  const tasks = useAll<Task>(`${path}/tasks`,true);
  const changes = useAll<ScopeChange>(`${path}/changes`);
  const params = useSearchParams();
  const taskQuery = params.get("task");
  const [archiving, setArchiving] = useState(false);
  const [feedbackRefreshError,setFeedbackRefreshError]=useState<string|null>(null);
  const executionReads=useRef(new Set<AbortController>());
  const readGuard=useRef(createExecutionReadGuard());
  const latestProject=useRef<Project|undefined>(undefined);latestProject.current=detail.data??latestProject.current;
  useEffect(()=>{const requests=executionReads.current;const guard=readGuard.current;return()=>{guard.invalidate();for(const request of requests)request.abort();requests.clear();};},[path,workspace.role]);
  async function refreshExecution(){
    const controller=new AbortController();executionReads.current.add(controller);
    const ticket=readGuard.current.begin(latestProject.current?.version??0);
    tasks.reload();
    try {const next=await pageRequest<Project>(path,{signal:controller.signal,active:()=>!controller.signal.aborted&&readGuard.current.isCurrent(ticket)});if(!controller.signal.aborted&&readGuard.current.accept(ticket,next.version,latestProject.current?.version??0)){latestProject.current=next;detail.replace(next);}}
    catch(error){if(!controller.signal.aborted&&readGuard.current.isCurrent(ticket))throw error;}
    finally {executionReads.current.delete(controller);}
  }
  useEffect(()=>{
    let active=true;
    const changed=(event:Event)=>{
      const changedBase=(event as CustomEvent<{base?:string}>).detail?.base;
      if(typeof changedBase!=='string'||!changedBase.startsWith(`${path}/tasks/`)||!changedBase.includes('/submissions/'))return;
      setFeedbackRefreshError(null);
      void refreshExecution().catch(()=>{if(active)setFeedbackRefreshError('批注已保存，项目摘要刷新失败，请刷新项目后继续审阅。');});
    };
    window.addEventListener('bcp:submission-feedback-changed',changed);
    return()=>{active=false;window.removeEventListener('bcp:submission-feedback-changed',changed);};
  },[path,detail.replace]);
  function refresh() {
    detail.reload();
    tasks.reload();
    changes.reload();
    brands.reload();
  }
  const mutation = useMutation(refresh);
  const project = detail.data;
  const source = brands.data?.items.find(
    (brand) => brand.id === project?.brand_id,
  );
  const activeBrand = !!source && !source.archived;
  const partnerName = snapshotPartnerName(project?.scope_snapshot);
  const taskItems = tasks.data?.items;
  const taskCounts = taskItems
    ? Object.fromEntries(
        Object.keys(taskLabels).map((status) => [
          status,
          taskItems.filter((task) => task.status === status).length,
        ]),
      )
    : null;
  const accepted = taskCounts?.accepted ?? project?.accepted_count ?? 0;
  const total = taskItems?.length ?? project?.task_count ?? 0;
  const writable =
    canWrite && activeBrand && project?.status === "active" && !project.read_only && !detail.loading;
  const gate =
    !!tasks.data &&
    !tasks.loading &&
    !tasks.error &&
    !!changes.data &&
    !changes.loading &&
    !changes.error &&
    canArchiveProject(tasks.data.items, changes.data.items, project);
  return (
    <DetailPage
      title={project?.title ?? "项目详情"}
      titleId="bw-project-title"
      section="projects"
      listLabel="合作项目"
    >
      {detail.error ? (
        <LoadError message={detail.error} retry={detail.reload} />
      ) : !project ? (
        <Loading label="正在加载项目" />
      ) : (
        <div className="bw-detail" aria-busy={detail.loading}>
          <Feedback error={mutation.error??feedbackRefreshError} success={mutation.success} />
          <ProjectNextWork project={project} tasks={tasks} changes={changes} manager={manager} writable={!!writable}
            canClose={gate} onArchive={()=>setArchiving(true)}/>
          <div className="bw-summary-toolbar">
            <div className="bw-detail-bar">
              <Status value={project.status}>
                {project.status === "active" ? "进行中" : "已归档"}
              </Status>
              <span className="cat-muted">
                {source?.name ?? "品牌资料"} · 修订 {project.version}
              </span>
            </div>
            <div className="cat-inline bw-actions">
              {project.cooperation_id&&<Link className="cat-button quiet" href={`/app/${workspace.id}/projects/${project.id}/creative`}><FileText size={16}/>策划与分镜</Link>}
              <Link className="cat-button quiet" href={`/app/${workspace.id}/library?target_kind=project&target_id=${project.id}`}><FileText size={16}/>成果复用</Link>
              <a className="cat-button quiet" href={`/api/v1${base}/projects/${project.id}/export`} download>
                <Download size={16}/>导出项目记录
              </a>
              <Link
                className="cat-button quiet"
                href={`/app/${workspace.id}/briefs/${encodeURIComponent(project.brief_id)}`}
              >
                <FileText size={16} />
                来源简报
                <ArrowUpRight size={14} />
              </Link>
              {manager && (
                <button
                  className="cat-button"
                  disabled={
                    mutation.busy ||
                    project.termination_status === 'terminated' ||
                    detail.loading ||
                    !source ||
                    (project.status === "archived" ? !activeBrand : !gate)
                  }
                  title={
                    project.status === "active" && !gate
                      ? "请先完成交付清单、任务、变更、资料核对与人员交接"
                      : undefined
                  }
                  onClick={() => setArchiving(true)}
                >
                  {project.status === "archived" ? (
                    <ArchiveRestore size={16} />
                  ) : (
                    <Archive size={16} />
                  )}
                  {project.status === "archived" ? "恢复项目" : "归档项目"}
                </button>
              )}
            </div>
          </div>
          {brands.error && (
            <LoadError message={brands.error} retry={brands.reload} />
          )}
          {source?.archived && (
            <p className="bw-notice">
              来源品牌已归档，任务与变更不可修改。恢复品牌后可继续处理。
            </p>
          )}
          {!canWrite && <p className="bw-notice">只读访问</p>}
          {project.termination_status === 'terminated' && <p className="bw-notice">合作已由双方确认终止，历史记录保留，当前项目只读。费用请在本方台账继续核对。</p>}
          <section className="bw-facts" aria-label="项目概况">
            <div>
              <span>
                <CalendarDays size={15} aria-hidden="true" />
                截止日期
              </span>
              <strong>
                <time dateTime={project.due_date}>{project.due_date}</time>
              </strong>
            </div>
            <div>
              <span>约定金额</span>
              <strong>{money(project.amount_minor)}</strong>
            </div>
            <div>
              <span>
                <CheckCheck size={15} aria-hidden="true" />
                已验收 / 全部任务
              </span>
              <strong>
                {accepted} / {total}
              </strong>
            </div>
            <div>
              <span>
                <Clock3 size={15} aria-hidden="true" />
                待审核
              </span>
              <strong>
                {taskCounts?.submitted ?? project.pending_review_count}
              </strong>
            </div>
          </section>
          <div className="bw-workspace-grid" data-execution-view={!taskQuery&&['board','milestones'].includes(params.get('view')??'')?'wide':'list'}>
            <div className="bw-workspace-main">
              <DeliveryChecklist project={project} path={path} writable={!!writable} manager={manager} onChanged={refresh}/>
              <ProjectSources project={project} path={path} writable={!!writable&&!project.scope_snapshot?.external_quote} onChanged={refresh}/>
              <section
                className="bw-page-section bw-project-progress"
                aria-label="项目交付进度"
                aria-busy={tasks.loading}
              >
                <header className="bw-section-title">
                  <h2>项目交付进度</h2>
                  <span>
                    {accepted} / {total} 已验收
                  </span>
                </header>
                <progress
                  className="bw-progress-track"
                  aria-label="任务验收进度"
                  value={accepted}
                  max={total || 1}
                />
                {taskCounts && !tasks.error ? (
                  <ul className="bw-task-state-counts">
                    {Object.entries(taskLabels).map(([status, label]) => (
                      <li
                        key={status}
                        data-status={status}
                        data-empty={taskCounts[status] === 0}
                      >
                        <span>{label}</span>
                        <strong>{taskCounts[status]}</strong>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="cat-muted">
                    {tasks.error ? "任务状态暂不可用" : "正在加载任务状态"}
                  </p>
                )}
                {total === 0 && !tasks.loading && !tasks.error && (
                  <p className="cat-muted">尚未创建任务</p>
                )}
              </section>
              <nav className="bw-section-nav" aria-label="项目详情分区">
                <a href="#bw-project-tasks">
                  <ClipboardList size={16} />
                  任务与交付
                </a>
                <a href="#bw-project-changes">
                  <Clock3 size={16} />
                  范围与变更
                </a>
                <a href="#bw-project-snapshot">
                  <FileText size={16} />
                  原始快照
                </a>
              </nav>
              <section
                id="bw-project-tasks"
                className="bw-page-section"
                aria-label="任务与交付"
              >
                <ProjectTasks
                  project={project}
                  tasks={tasks}
                  path={path}
                  writable={!!writable}
                  manager={manager}
                  taskQuery={taskQuery}
                  onChanged={refresh}
                  onExecutionChanged={refreshExecution}
                />
              </section>
              <section
                id="bw-project-changes"
                className="bw-page-section"
                aria-label="范围与变更"
              >
                <h2>范围与变更</h2>
                <ScopeChanges
                  project={project}
                  changes={changes}
                  path={path}
                  writable={!!writable}
                  manager={manager}
                  onChanged={refresh}
                />
              </section>
              <section
                id="bw-project-snapshot"
                className="bw-page-section"
                aria-labelledby="bw-snapshot-title"
              >
                <h2 id="bw-snapshot-title">原始立项快照</h2>
                <details className="bw-snapshot-disclosure">
                  <summary>查看原始立项记录</summary>
                  <Snapshot value={project.scope_snapshot} />
                </details>
              </section>
            </div>
            <aside className="bw-workspace-aside" aria-label="项目资料">
              <section className="bw-record-context">
                <header className="bw-aside-heading">
                  <h2>合作信息</h2>
                  <Users size={17} aria-hidden="true" />
                </header>
                <Details
                  rows={[
                    ["品牌", source?.name ?? "品牌资料"],
                    ["立项合作方", partnerName ?? "快照未记录名称"],
                    ["修订", String(project.version)],
                    [
                      "创建时间",
                      <time key="created" dateTime={project.created_at}>
                        {new Date(project.created_at).toLocaleString("zh-CN")}
                      </time>,
                    ],
                    [
                      "更新时间",
                      <time key="updated" dateTime={project.updated_at}>
                        {new Date(project.updated_at).toLocaleString("zh-CN")}
                      </time>,
                    ],
                  ]}
                />
              </section>
              <BriefSourceSummary snapshot={snapshotBriefSources(project.scope_snapshot)} title="立项资料快照"/>
              <WorkflowReferences
                brandId={project.brand_id}
                brandName={source?.name}
              />
            </aside>
          </div>
          {archiving && (
            <Editor
              title={project.status === "archived" ? "恢复项目" : "归档项目"}
              fields={[]}
              initial={{}}
              saveLabel={
                project.status === "archived" ? "恢复项目" : "归档项目"
              }
              onClose={() => setArchiving(false)}
              onSave={() =>
                mutation.run(
                  `${path}/${project.status === "archived" ? "restore" : "archive"}`,
                  { version: project.version },
                )
              }
            >
              <p>
                {project.status === "archived"
                  ? "恢复后可继续管理任务与交付。"
                  : "归档后项目与全部任务将只读，交付记录继续保留。"}
              </p>
            </Editor>
          )}
        </div>
      )}
    </DetailPage>
  );
}

function ScopeChanges({
  project,
  changes,
  path,
  writable: requestedWritable,
  manager,
  onChanged,
}: {
  project: Project;
  changes: ReturnType<typeof useAll<ScopeChange>>;
  path: string;
  writable: boolean;
  manager: boolean;
  onChanged: () => void;
}) {
  const {workspace} = useWorkflow();
  const bilateral = Boolean(project.scope_snapshot?.external_quote);
  const writable = requestedWritable && !bilateral;
  const [creating, setCreating] = useState<Project | null>(null);
  const [newDeliveries, setNewDeliveries] = useState<DeliveryDefinition[]>([]);
  const [review, setReview] = useState<{
    change: ScopeChange;
    decision: "approved" | "rejected";
  } | null>(null);
  const mutation = useMutation(onChanged);
  return (
    <>
      <Feedback error={mutation.error} success={mutation.success} />
      <Details
        rows={[
          ["当前范围", project.current_scope],
          ["当前约定版本", String(project.terms_version)],
          ["当前截止日期", project.due_date],
          ["当前约定金额", money(project.amount_minor)],
        ]}
      />
      {bilateral && <p className="bw-notice">双边合作约定须双方分别确认。{project.cooperation_id&&<Link className="text-link" href={`/app/${workspace.id}/cooperations/${project.cooperation_id}/changes`}>合作变更</Link>}</p>}
      <section className="bw-section">
        <header className="cat-section-heading">
          <h3>{bilateral?'本方内部变更记录':'范围变更记录'}</h3>
          {writable && (
            <button
              className="cat-button"
              onClick={() => {setNewDeliveries([]);setCreating({ ...project });}}
            >
              <Plus size={16} />
              发起范围变更
            </button>
          )}
        </header>
        <ResourceState resource={changes} empty={bilateral?'无内部变更记录，双方协商请进入合作变更。':'暂无范围变更'}>
          <ol className="bw-timeline">
            {changes.data?.items.map((change) => (
              <li key={change.id}>
                <header className="bw-timeline-heading">
                  <h3>{change.title}</h3>
                  <Status value={change.status}>
                    {changeLabels[change.status]}
                  </Status>
                </header>
                {change.outdated&&change.status==='pending'&&<p className="bw-notice">约定已更新，此变更已过期。请驳回后按最新约定重新发起。</p>}
                <Details
                  rows={[
                    ["依据约定版本", String(change.base_terms_version)],
                    ["变更原因", change.reason],
                    ["变更后范围", change.scope],
                    [
                      "金额调整",
                      `${change.delta_amount_minor > 0 ? "+" : ""}${money(change.delta_amount_minor)}`,
                    ],
                    ["新截止日期", change.new_due_date ?? "不调整"],
                    [
                      "发起时间",
                      <time key="date" dateTime={change.created_at}>
                        {new Date(change.created_at).toLocaleString("zh-CN")}
                      </time>,
                    ],
                  ]}
                />
                {change.deliverables.length>0&&<Details rows={[["新增交付项",change.deliverables.map((item,index)=><p key={index}>{item.title} · {item.required_quantity} {contentUnits[item.content_type]}</p>)]]}/>}
                {change.reviewed_at && (
                  <p className="cat-muted">
                    审批时间：
                    <time dateTime={change.reviewed_at}>
                      {new Date(change.reviewed_at).toLocaleString("zh-CN")}
                    </time>
                  </p>
                )}
                {writable && manager && change.status === "pending" && (
                  <div className="cat-actions">
                    <button
                      className="cat-button"
                      disabled={mutation.busy}
                      onClick={() =>
                        setReview({ change, decision: "rejected" })
                      }
                    >
                      驳回变更
                    </button>
                    <button
                      className="cat-button primary"
                      disabled={mutation.busy || change.outdated}
                      onClick={() =>
                        setReview({ change, decision: "approved" })
                      }
                    >
                      批准变更
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ol>
        </ResourceState>
      </section>
      {creating && (
        <Editor
          title="发起范围变更"
          fields={[
            { key: "title", label: "变更标题", required: true },
            {
              key: "reason",
              label: "变更原因",
              type: "textarea",
              required: true,
            },
            {
              key: "scope",
              label: "变更后范围",
              type: "textarea",
              required: true,
            },
            {
              key: "delta",
              label: "金额调整（元，可为负数）",
              type: "money",
              required: true,
            },
            { key: "new_due_date", label: "新截止日期", type: "date" },
          ]}
          initial={{
            title: "",
            reason: "",
            scope: creating.current_scope,
            delta: "0.00",
            new_due_date: "",
          }}
          saveLabel="提交变更"
          onClose={() => setCreating(null)}
          onSave={(values) =>
            mutation.run(`${path}/changes`, {
              title: values.title,
              project_version: creating.version,
              terms_version: creating.terms_version,
              deliverables: validateDeliveryDefinitions(newDeliveries),
              reason: values.reason,
              scope: values.scope,
              delta_amount_minor: moneyMinor(values.delta, true),
              new_due_date: values.new_due_date || null,
            })
          }
        ><p>依据约定版本 {creating.terms_version}。文字范围为变更后的完整范围；结构化清单仅追加新交付项，不支持减少、删除或替换已有项。</p><DeliveryDefinitions value={newDeliveries} onChange={setNewDeliveries}/></Editor>
      )}
      {review && (
        <Editor
          title={review.decision === "approved" ? "批准变更" : "驳回变更"}
          fields={[]}
          initial={{}}
          saveLabel={review.decision === "approved" ? "确认批准" : "确认驳回"}
          onClose={() => setReview(null)}
          onSave={() =>
            mutation.run(`${path}/changes/${review.change.id}/review`, {
              version: review.change.version,
              decision: review.decision,
            })
          }
        >
          <p>
            {review.decision === "approved"
              ? "批准后将追加新交付项并更新项目完整范围、约定金额及截止日期；原清单与立项快照保持不变。新增数量未验收前不可归档。"
              : "驳回后保留这条变更记录。"}
          </p>
          <Details
            rows={[
              ["变更", review.change.title],
              ["范围", review.change.scope],
              ["金额调整", money(review.change.delta_amount_minor)],
              ["新截止日期", review.change.new_due_date ?? "不调整"],
              ["新增交付项", review.change.deliverables.length ? review.change.deliverables.map((item,index)=><p key={index}>{item.title} · {contentLabels[item.content_type]} · {item.required_quantity} {contentUnits[item.content_type]}</p>) : "无"],
            ]}
          />
        </Editor>
      )}
    </>
  );
}

const snapshotLabels: Record<string, string> = {
  brief: "简报",
  proposal: "已录入报价",
  partner: "合作方",
  id: "编号",
  brand_id: "品牌编号",
  brief_id: "简报编号",
  partner_id: "合作方编号",
  title: "标题",
  objective: "内容目标",
  audience: "目标受众",
  requirements: "交付要求",
  channel: "发布渠道",
  content_type: "内容类型",
  quantity: "数量",
  due_date: "截止日期",
  budget_minor: "预算",
  amount_minor: "报价金额",
  name: "名称",
  kind: "类型",
  specialty: "擅长领域",
  contact: "联系资料",
  notes: "备注",
  source_item_id: "来源内容项",
  version: "修订",
  created_at: "创建时间",
  updated_at: "更新时间",
  status: "状态",
};
const snapshotValues: Record<string, Record<string, string>> = {
  status: briefLabels,
  channel: channelLabels,
  content_type: contentLabels,
};
function Snapshot({ value }: { value: Record<string, unknown> }) {
  return (
    <dl className="cat-description-list bw-snapshot">
      {Object.entries(value).map(([key, item]) => (
        <div key={key}>
          <dt>{snapshotLabels[key] ?? key}</dt>
          <dd>
            {item && typeof item === "object" && !Array.isArray(item) ? (
              <Snapshot value={item as Record<string, unknown>} />
            ) : (
              <span className="cat-prose">
                {item === null
                  ? "无"
                  : typeof item === "number" && key.endsWith("_minor")
                    ? money(item)
                    : typeof item === "string"
                      ? (snapshotValues[key]?.[item] ?? item)
                      : typeof item === "object"
                        ? JSON.stringify(item, null, 2)
                        : String(item)}
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
