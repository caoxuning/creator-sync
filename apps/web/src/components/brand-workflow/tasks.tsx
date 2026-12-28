"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ClipboardList,
  Images,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Upload,
  X,
} from "lucide-react";
import type { Asset, Project, Submission, Task } from "@/lib/brand-workflow";
import { declaredQuantityLabel, deliveryLinkUpdate, eligibleAssignees, handoverReasonLabels, reviewLabels, submissionQuantity, taskAssigneeLabel, taskEditable, taskLabels } from "@/lib/brand-workflow";
import type {Delivery} from "@/lib/brand-workflow";
import {contentUnits} from "@/lib/planning-domain";
import type { MemberList } from "@/lib/types";
import { useResource } from "@/lib/use-resource";
import { Feedback, LoadError, Loading } from "../ui";
import { useWorkspace } from "../shell";
import {useSession} from '../session';
import {ExecutionViews} from '../project-execution/views';
import {ArtifactPreview} from '../page-artifacts/preview';
import {FeedbackPanel} from '../submission-feedback/panel';
import {
  Details,
  Editor,
  ListTable,
  ResourceState,
  Status,
  useAll,
  useMutation,
  type FormField,
  type FormValues,
} from "./shared";

export function ProjectTasks({
  project,
  tasks,
  path,
  writable,
  manager,
  taskQuery,
  onChanged,
  onExecutionChanged,
}: {
  project: Project;
  tasks: ReturnType<typeof useAll<Task>>;
  path: string;
  writable: boolean;
  manager: boolean;
  taskQuery: string | null;
  onChanged: () => void;
  onExecutionChanged: () => void|Promise<void>;
}) {
  const { workspace } = useWorkspace();
  const {user}=useSession();
  const externalProduction=Boolean(project.scope_snapshot?.external_quote);
  const members = useResource<MemberList>(
    `/workspaces/${workspace.id}/members`,
  );
  const [editing, setEditing] = useState<Task | "new" | null>(null);
  const [action, setAction] = useState<Task | null>(null);
  const selected = taskQuery;
  const router = useRouter();
  const params = useSearchParams();
  const pathname = usePathname();
  function selectTask(id: string | null) {
    const next = new URLSearchParams(params.toString());
    if (id) next.set("task", id);
    else next.delete("task");
    router.push(
      `${pathname}${next.size ? `?${next}` : ""}${window.location.hash}`,
      {
        scroll: false,
      },
    );
  }
  const mutation = useMutation(onChanged);
  const active = tasks.data?.items.find((task) => task.id === selected);
  return (
    <>
      <Feedback error={mutation.error} success={mutation.success} />
      <header className="cat-section-heading">
        <h2>
          任务清单{" "}
          <span className="cat-muted">{tasks.data?.items.length ?? 0}</span>
        </h2>
        {writable && !externalProduction && (
          <button
            className="cat-button primary"
            disabled={!project.delivery_baseline_established}
            title={!project.delivery_baseline_established?'请先由负责人建立交付清单':undefined}
            onClick={() => setEditing("new")}
          >
            <Plus size={16} />
            新建任务
          </button>
        )}
      </header>
      <ExecutionViews base={path} actor={{side:'brand',role:workspace.role,userId:user?.id??'',locked:!writable,external:externalProduction}}
        projectVersion={project.version} dueDate={project.due_date} tasks={tasks.data?.items??[]} deliverables={project.deliverables}
        loading={tasks.loading} error={tasks.error} onRetry={tasks.reload} onChanged={onExecutionChanged} onOpen={id=>selectTask(id)}>
      <ResourceState resource={tasks} compact empty="暂无任务">
        <div className="bw-task-list">
          <ListTable
            caption="项目任务清单"
            headings={["任务", "负责人", "截止日期", "状态", "操作"]}
          >
            {tasks.data?.items.map((task) => (
              <tr
                key={task.id}
                data-task-id={task.id}
                data-selected={selected === task.id}
              >
                <td data-label="任务">
                  <div className="bw-list-identity">
                    <span className="bw-content-mark" aria-hidden="true">
                      <ClipboardList size={18} />
                    </span>
                    <div>
                      <button
                        className="bw-open"
                        aria-label={`打开任务 ${task.title}`}
                        aria-expanded={selected === task.id}
                        aria-controls={
                          selected === task.id ? "bw-task-detail" : undefined
                        }
                        onClick={() => selectTask(task.id)}
                      >
                        <span className="bw-task-title">{task.title}</span>
                        <ArrowUpRight size={14} />
                      </button>
                      <small>{task.submission_count} 个交付版本</small>
                      <small>{project.deliverables.find(item=>item.id===task.deliverable_id)?.title??'未关联交付项（不计数量）'}</small>
                      {task.handover_required&&<small role="status">待交接 · {handoverReasonLabels[task.handover_reason]??'负责人当前不可制作'} · 原负责人：{task.previous_assignee_name||task.assignee_name||'未记录'}</small>}
                      {task.source_ack_required&&<small>待核对资料版本 {project.source_version}</small>}
                      {task.specification && (
                        <small className="bw-task-specification">
                          {task.specification}
                        </small>
                      )}
                    </div>
                  </div>
                </td>
                <td data-label="负责人">{taskAssigneeLabel(task, externalProduction)}</td>
                <td data-label="截止日期">
                  <time dateTime={task.due_date}>{task.due_date}</time>
                </td>
                <td data-label="状态">
                  <Status value={task.status}>{taskLabels[task.status]}</Status>
                </td>
                <td data-label="操作">
                  <div className="cat-inline">
                    {writable && !externalProduction && (taskEditable(task.status)||(task.handover_required&&(manager||task.status!=='submitted'))) && (
                      <>
                        <button
                          className="cat-icon"
                          title={`编辑任务 ${task.title}`}
                          aria-label={`编辑任务 ${task.title}`}
                          onClick={() => setEditing(task)}
                        >
                          <Pencil size={16} />
                        </button>
                        {taskEditable(task.status)&&<button
                          className="cat-icon"
                          title={`取消任务 ${task.title}`}
                          aria-label={`取消任务 ${task.title}`}
                          onClick={() => setAction(task)}
                        >
                          <X size={16} />
                        </button>}
                      </>
                    )}
                    {writable && !externalProduction && task.status === "cancelled" && (
                      <button
                        className="cat-icon"
                        disabled={!project.delivery_baseline_established}
                        title={!project.delivery_baseline_established?'请先由负责人建立交付清单':`恢复任务 ${task.title}`}
                        aria-label={`恢复任务 ${task.title}`}
                        onClick={() => setAction(task)}
                      >
                        <RotateCcw size={16} />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </ListTable>
        </div>
      </ResourceState>
      </ExecutionViews>
      {selected && !active && !tasks.loading && !tasks.error && (
        <div className="bw-notice" role="alert">
          指定任务不存在或已无法访问。
          <button className="cat-button quiet" onClick={() => selectTask(null)}>
            返回任务清单
          </button>
        </div>
      )}
      {active && (
        <TaskDetail
          key={active.id}
          task={active}
          project={project}
          path={path}
          writable={writable && !tasks.loading && !tasks.error}
          manager={manager}
          onClose={() => {
            selectTask(null);
            requestAnimationFrame(() =>
              document
                .querySelector<HTMLElement>(
                  `[data-task-id="${active.id}"] button`,
                )
                ?.focus(),
            );
          }}
          onChanged={onChanged}
        />
      )}
      {editing && (
        <TaskEditor
          task={editing === "new" ? undefined : editing}
          project={project}
          members={members}
          onClose={() => setEditing(null)}
          onSave={(values) => {
            const { status, deliverable_id, ...body } = values;
            return mutation.run(
              `${path}/tasks${editing === "new" ? "" : `/${editing.id}`}`,
              {
                ...body,
                assignee_id: values.assignee_id || null,
                ...(editing==='new'?{deliverable_id:deliverable_id||null}:deliveryLinkUpdate(editing.deliverable_id,deliverable_id)),
                ...(editing === "new"
                  ? {}
                  : {
                      version: editing.version,
                      ...(status !== editing.status ? { status } : {}),
                    }),
              },
              editing === "new" ? "POST" : "PATCH",
            );
          }}
        />
      )}
      {action && (
        <Editor
          title={action.status === "cancelled" ? "恢复任务" : "取消任务"}
          fields={action.status==='cancelled' ? [
            {key:'deliverable_id',label:'关联交付项',type:'select',required:project.delivery_baseline_established,options:[{value:'',label:'请选择交付项'},...project.deliverables.map(item=>({value:item.id,label:item.title}))]},
            {key:'assignee_id',label:'负责人',type:'select',options:[{value:'',label:'未分配'},...eligibleAssignees(members.data?.items??[]).map(member=>({value:member.user_id,label:member.name}))]},
          ]:[]}
          initial={{deliverable_id:action.deliverable_id??'',assignee_id:eligibleAssignees(members.data?.items??[]).some(member=>member.user_id===action.assignee_id)?action.assignee_id??'':''}}
          saveLabel={action.status === "cancelled" ? "恢复任务" : "取消任务"}
          onClose={() => setAction(null)}
          saveDisabled={action.status==='cancelled'&&(members.loading||!!members.error)}
          onSave={(values) =>
            mutation.run(
              `${path}/tasks/${action.id}`,
              {
                version: action.version,
                status: action.status === "cancelled" ? "todo" : "cancelled",
                ...(action.status==='cancelled'?{deliverable_id:values.deliverable_id||null,assignee_id:values.assignee_id||null}:{}),
              },
              "PATCH",
            )
          }
        >
          <p>
            「{action.title}」
            {action.status === "cancelled"
              ? "将恢复为待开始。"
              : "将标记为已取消，历史交付仍保留。"}
          </p>
        </Editor>
      )}
    </>
  );
}

function TaskEditor({
  task,
  project,
  members,
  onClose,
  onSave,
}: {
  task?: Task;
  project: Project;
  members: ReturnType<typeof useResource<MemberList>>;
  onClose: () => void;
  onSave: (values: FormValues) => Promise<unknown>;
}) {
  const assignees =
    eligibleAssignees(members.data?.items??[]).map((member) => ({
      value: member.user_id,
      label: member.name,
    }));
  const departed =
    !!task?.assignee_id &&
    !assignees.some((member) => member.value === task.assignee_id);
  const fields: FormField[] = [
    { key: "title", label: "任务标题", required: true },
    { key: "specification", label: "任务要求", type: "textarea" },
    {key:'deliverable_id',label:'关联交付项',type:'select',required:project.delivery_baseline_established,options:[{value:'',label:project.delivery_baseline_established?'请选择交付项':'未建立基线（不计数量）'},...project.deliverables.map(item=>({value:item.id,label:`${item.title} · 尚需 ${item.remaining_quantity} ${item.unit}`}))]},
    {
      key: "assignee_id",
      label: "负责人",
      type: "select",
      options: [{ value: "", label: "未分配" }, ...assignees],
    },
    {
      key: "due_date",
      label: "任务截止日期",
      type: "date",
      max: project.due_date,
      required: true,
    },
    ...(task && task.status !== 'submitted'
      ? [
          {
            key: "status",
            label: "任务状态",
            type: "select" as const,
            options: [
              ...(task.status === "changes_requested"
                ? [{ value: "changes_requested", label: "待修改" }]
                : []),
              { value: "todo", label: "待开始" },
              { value: "in_progress", label: "进行中" },
            ],
          },
        ]
      : []),
  ];
  return (
    <Editor
      title={task ? "编辑任务" : "新建任务"}
      fields={fields}
      initial={{
        title: task?.title ?? "",
        specification: task?.specification ?? "",
        assignee_id: departed ? '' : task?.assignee_id ?? "",
        deliverable_id:task?(task.deliverable_id??''):(project.deliverables.length===1?project.deliverables[0].id:''),
        due_date: task?.due_date ?? project.due_date,
        ...(task ? { status: task.status } : {}),
      }}
      saveLabel="保存任务"
      saveDisabled={members.loading||!!members.error}
      onClose={onClose}
      onSave={async (values) => {
        if (members.loading || members.error)
          throw new Error("请先加载工作区成员。");
        if (
          values.assignee_id &&
          !eligibleAssignees(members.data?.items??[]).some(
            (member) => member.user_id === values.assignee_id,
          )
        )
          throw new Error("请选择当前可制作成员，只读成员不能承担制作。");
        if(task?.handover_required&&!values.assignee_id) throw new Error("交接时请选择当前可制作成员。");
        if(project.delivery_baseline_established&&!project.deliverables.some(item=>item.id===values.deliverable_id)) throw new Error("请选择此项目的交付项。");
        return onSave(values);
      }}
    >
      {project.delivery_baseline_established&&<p>「{task?.title||'新任务'}」将关联所选交付项。数量以新提交版本的申报数量和明确验收结果计入，不按任务数折算。</p>}
      {departed&&<p className="bw-notice">原负责人 {task?.assignee_name} 已离开或不可制作，请重新分配。</p>}
      {task?.handover_required&&<p className="bw-notice">待交接：{handoverReasonLabels[task.handover_reason]??'负责人当前不可制作'}。原负责人：{task.previous_assignee_name||task.assignee_name}。重新分配会保留历史，待审核版本将退回修改。</p>}
      {members.loading && <Loading label="正在加载负责人" />}
      {members.error && (
        <LoadError message={members.error} retry={members.reload} />
      )}
    </Editor>
  );
}

function TaskDetail({
  task,
  project,
  path,
  writable,
  manager,
  onClose,
  onChanged,
}: {
  task: Task;
  project: Project;
  path: string;
  writable: boolean;
  manager: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const submissionPath = `${path}/tasks/${task.id}/submissions`;
  const {workspace}=useWorkspace();
  const externalProduction=Boolean(project.scope_snapshot?.external_quote);
  const submissions = useAll<Submission>(submissionPath);
  const [submitting, setSubmitting] = useState(false);
  const [acknowledging,setAcknowledging]=useState(false);
  const [review, setReview] = useState<{
    submission: Submission;
    decision: "accepted" | "changes_requested";
  } | null>(null);
  const mutation = useMutation(() => {
    submissions.reload();
    onChanged();
  });
  const ordered = (submissions.data?.items ?? []).toSorted(
    (a, b) => b.sequence - a.sequence,
  );
  const latest = ordered[0];
  const delivery=project.deliverables.find(item=>item.id===task.deliverable_id);
  const blocked=task.handover_required||task.source_ack_required||!delivery;
  useEffect(() => {
    document.getElementById("bw-task-title")?.focus();
  }, []);
  return (
    <section
      id="bw-task-detail"
      className="bw-section bw-task-detail"
      aria-labelledby="bw-task-title"
    >
      <header className="cat-section-heading">
        <div>
          <h3 tabIndex={-1} id="bw-task-title">
            {task.title}
          </h3>
          <div className="cat-inline bw-task-meta">
            <Status value={task.status}>{taskLabels[task.status]}</Status>
            <span className="cat-muted">{taskAssigneeLabel(task, externalProduction)}</span>
            <span className="cat-inline cat-muted">
              <CalendarDays size={14} aria-hidden="true" />
              <time dateTime={task.due_date}>{task.due_date}</time>
            </span>
          </div>
        </div>
        <button
          className="cat-icon"
          title="关闭任务详情"
          aria-label="关闭任务详情"
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </header>
      <Feedback error={mutation.error} success={mutation.success} />
      <div className="cat-actions"><Link className="cat-button" href={`/app/${workspace.id}/resources?project_id=${project.id}`}>资源排期</Link></div>
      <Details
        rows={[
          ["任务要求", task.specification],
          ["任务状态", taskLabels[task.status]],
          ["关联交付项", delivery?.title??'未关联（不计数量）'],
          ["资料核对版本", String(task.acknowledged_source_version)],
          ["上一负责人", task.previous_assignee_name??'未记录'],
        ]}
      />
      {!delivery&&<p className="bw-notice">提交或验收前，请先由负责人建立交付清单，并在编辑任务中关联交付项；待审核稿可先退回修改。历史已验收记录保持不变。</p>}
      {task.handover_required&&<div className="bw-notice"><p>待交接：{handoverReasonLabels[task.handover_reason]??'负责人当前不可制作'}。原负责人：{task.previous_assignee_name||task.assignee_name}。</p>{task.status==='submitted'&&!manager?<p>待审核版本的交接需由所有者或管理员处理。</p>:<p>请在任务清单重新分配负责人。</p>}</div>}
      <details><summary>负责人交接历史</summary>{task.assignment_history.length?<ol className="bw-timeline">{task.assignment_history.map((item,index)=><li key={index}>{item.assignee_name??'未分配'} · {handoverReasonLabels[item.reason]??'负责人资格变化'} · <time dateTime={item.recorded_at}>{new Date(item.recorded_at).toLocaleString('zh-CN')}</time></li>)}</ol>:<p className="cat-muted">暂无交接记录，历史负责人见现有任务记录。</p>}</details>
      {task.source_ack_required&&<div className="bw-notice"><p>当前资料已更新为版本 {project.source_version}，提交或验收前须核对。</p><a className="text-link" href="#bw-project-sources">查看当前资料与历史</a>{writable&&!task.handover_required&&<button className="cat-button" onClick={()=>setAcknowledging(true)}><Check size={16}/>核对当前资料</button>}</div>}
      <header className="cat-section-heading bw-section">
        <h3>交付版本</h3>
        {writable && !externalProduction && taskEditable(task.status) && (
          <button
            className="cat-button primary"
            disabled={submissions.loading || !!submissions.error || blocked}
            onClick={() => setSubmitting(true)}
          >
            <Upload size={16} />
            提交新版本
          </button>
        )}
      </header>
      <ResourceState resource={submissions} compact empty="暂无交付版本">
        <ol className="bw-timeline">
          {ordered.map((submission) => (
            <li key={submission.id}>
              <header className="bw-timeline-heading">
                <h3>版本 {submission.sequence}</h3>
                <Status value={submission.decision}>
                  {reviewLabels[submission.decision]}
                </Status>
              </header>
              <p className="cat-muted">
                {submission.created_by_name} ·{" "}
                <time dateTime={submission.created_at}>
                  {new Date(submission.created_at).toLocaleString("zh-CN")}
                </time>
              </p>
              <p className="cat-prose">{submission.note || "无交付说明"}</p>
              <p>申报数量：{declaredQuantityLabel(submission.declared_quantity,project.deliverables.find(item=>item.id===submission.deliverable_id)?.unit)} · {submission.artifact?'详情页成品':`图片凭证 ${submission.media_ids.length} 张`} · 资料版本 {submission.source_version}</p>
              {submission.decision==='pending'&&submission.source_version!==project.source_version&&<p className="bw-notice">此版本依据旧资料提交，不能直接验收旧稿。请负责人先退回修改，再核对当前资料并提交新版本；仅确认资料不会更新旧稿。</p>}
              {submission.artifact?<ArtifactPreview artifact={submission.artifact} base={`${submissionPath}/${submission.id}`}/>:<div className="bw-media-grid bw-review-grid">
                {submission.media_ids.map((id, index) => (
                  <SubmissionImage
                    key={id}
                    id={id}
                    label={`版本 ${submission.sequence} 图片 ${index + 1}`}
                  />
                ))}
              </div>}
              {submission.review_comment && (
                <Details rows={[["审核意见", submission.review_comment]]} />
              )}
              {submission.reviewed_at && (
                <p className="cat-muted">
                  审核时间：
                  <time dateTime={submission.reviewed_at}>
                    {new Date(submission.reviewed_at).toLocaleString("zh-CN")}
                  </time>
                </p>
              )}
              <FeedbackPanel base={`${submissionPath}/${submission.id}`}/>
              {writable &&
                manager &&
                latest?.id === submission.id &&
                submission.decision === "pending" &&
                task.status === "submitted" && (
                  <div className="cat-actions">
                    <button
                      className="cat-button"
                      disabled={mutation.busy || submissions.loading}
                      onClick={() =>
                        setReview({ submission, decision: "changes_requested" })
                      }
                    >
                      <RotateCcw size={16} />
                      退回修改
                    </button>
                    <button
                      className="cat-button primary"
                      disabled={mutation.busy || submissions.loading || blocked || submission.source_version!==project.source_version}
                      onClick={() =>
                        setReview({ submission, decision: "accepted" })
                      }
                    >
                      <Check size={16} />
                      验收通过
                    </button>
                  </div>
                )}
            </li>
          ))}
        </ol>
      </ResourceState>
      {acknowledging&&<Editor title="确认已核对当前资料" fields={[]} initial={{}} saveLabel="确认资料已核对" onClose={()=>setAcknowledging(false)} onSave={()=>mutation.run(`${path}/tasks/${task.id}/acknowledge-sources`,{version:task.version,source_version:project.source_version})}><p>「{task.title}」将记录已核对项目资料版本 {project.source_version}。历史交付不变，请先确认当前稿件符合新资料。</p><label className="cat-inline"><input type="checkbox" required/>已核对当前资料与稿件</label></Editor>}
      {submitting && (
        <SubmissionEditor
          brandId={project.brand_id}
          delivery={delivery}
          onClose={() => setSubmitting(false)}
          onSave={(note, mediaIds, quantity) =>
            mutation.run(submissionPath, {
              version: task.version,
              note,
              media_ids: mediaIds,
              declared_quantity:quantity,
            })
          }
        />
      )}
      {review && (
        <Editor
          title={review.decision === "accepted" ? "验收通过" : "退回修改"}
          fields={[
            {
              key: "comment",
              label: "审核意见",
              type: "textarea",
              required: review.decision === "changes_requested",
            },
          ]}
          initial={{ comment: "" }}
          saveLabel={review.decision === "accepted" ? "确认验收" : "确认退回"}
          onClose={() => setReview(null)}
          onSave={(values) => {
            if (
              review.decision === "changes_requested" &&
              !values.comment.trim()
            )
              return Promise.reject(new Error("退回修改时请填写审核意见。"));
            return mutation.run(
              `${submissionPath}/${review.submission.id}/review`,
              {
                version: task.version,
                decision: review.decision,
                comment: values.comment,
              },
            );
          }}
        >
          <p>「{task.title}」版本 {review.submission.sequence}，申报 {declaredQuantityLabel(review.submission.declared_quantity,project.deliverables.find(item=>item.id===review.submission.deliverable_id)?.unit)}，{review.submission.artifact?'详情页成品':`图片凭证 ${review.submission.media_ids.length} 张`}，资料版本 {review.submission.source_version}。{review.decision==='accepted'?'确认后计入此交付项已验收数量。':'退回后保留版本与审核意见。'}</p>
        </Editor>
      )}
    </section>
  );
}

function SubmissionImage({ id, label }: { id: string; label: string }) {
  const { workspace } = useWorkspace();
  const [failed, setFailed] = useState(false);
  const url = `/api/v1/workspaces/${workspace.id}/catalog/media/${id}/content`;
  return (
    <a
      className="bw-media-link"
      href={url}
      target="_blank"
      rel="noreferrer"
      aria-label={`查看${label}`}
    >
      {failed ? (
        <span className="bw-image-failure">
          <Images size={22} />
          图片无法加载
        </span>
      ) : (
        <img
          src={url}
          alt={label}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      )}
    </a>
  );
}

function SubmissionEditor({
  brandId,
  delivery,
  onClose,
  onSave,
}: {
  brandId: string;
  delivery?:Delivery;
  onClose: () => void;
  onSave: (note: string, ids: string[], quantity:number) => Promise<unknown>;
}) {
  const { workspace } = useWorkspace();
  const base = `/workspaces/${workspace.id}/brand`;
  const assets = useAll<Asset>(`${base}/assets?brand_id=${brandId}`);
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (assets.data && !assets.loading)
      setSelected((ids) =>
        ids.filter((id) => assets.data?.items.some((asset) => asset.id === id)),
      );
  }, [assets.data, assets.loading]);
  const choices =
    assets.data?.items.filter((asset) =>
      asset.filename.toLowerCase().includes(query.toLowerCase()),
    ) ?? [];
  return (
    <Editor
      title="提交新版本"
      fields={[{ key: "note", label: "交付说明", type: "textarea" },...(delivery&&delivery.content_type!=='image'?[{key:'declared_quantity',label:`申报交付数量（${delivery.unit}）`,type:'number' as const,required:true,min:1,max:Math.min(999,delivery.remaining_quantity)}]:[])]}
      initial={{ note: "",declared_quantity:'1' }}
      saveLabel="提交版本"
      onClose={onClose}
      onSave={(values) => {
        if (assets.loading || assets.error)
          return Promise.reject(new Error("请先加载品牌图片。"));
        if (!selected.length || selected.length > 10)
          return Promise.reject(new Error("请选择 1 至 10 张品牌图片。"));
        const quantity=delivery?submissionQuantity(delivery.content_type,selected.length,values.declared_quantity,delivery.remaining_quantity):selected.length;
        return onSave(values.note, selected, quantity);
      }}
    >
      <p>{delivery?`${delivery.title} · 尚需 ${delivery.remaining_quantity} ${delivery.unit}`:'历史未关联任务，不计交付数量'}。{delivery?.content_type==='image'?`本次申报 ${selected.length} 张，与图片凭证数一致。`:'图片仅为凭证，不代替套、条、篇的实际交付数量。'}提交后新增不可覆盖的交付版本。</p>
      <div className="bw-image-picker">
        <div className="cat-section-heading">
          <label htmlFor="bw-asset-search">
            交付图片（{selected.length} / 10）
          </label>
          <div className="cat-inline">
            <Link
              className="cat-button quiet"
              href={`/app/${workspace.id}/assets`}
              target="_blank"
            >
              前往资料库
              <ArrowUpRight size={14} />
            </Link>
            <button
              className="cat-icon"
              type="button"
              title="刷新交付图片"
              aria-label="刷新交付图片"
              disabled={assets.loading}
              onClick={assets.reload}
            >
              <RefreshCw size={16} />
            </button>
          </div>
        </div>
        <input
          id="bw-asset-search"
          type="search"
          placeholder="搜索图片文件名"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <ResourceState resource={assets} compact empty="该品牌暂无图片">
          <div className="bw-media-grid">
            {choices.map((asset) => (
              <label
                key={asset.id}
                className={`bw-media-choice${selected.includes(asset.id) ? " selected" : ""}`}
              >
                <input
                  type="checkbox"
                  checked={selected.includes(asset.id)}
                  disabled={
                    !selected.includes(asset.id) && selected.length >= 10
                  }
                  aria-label={`选择图片 ${asset.filename}`}
                  onChange={(event) =>
                    setSelected((ids) =>
                      event.target.checked
                        ? [...ids, asset.id]
                        : ids.filter((id) => id !== asset.id),
                    )
                  }
                />
                <AssetImage asset={asset} workspaceId={workspace.id} />
                <span>{asset.filename}</span>
              </label>
            ))}
          </div>
          {!choices.length && <p className="cat-muted">没有符合条件的图片</p>}
        </ResourceState>
        <button
          className="cat-button quiet"
          type="button"
          disabled={!selected.length}
          onClick={() => setSelected([])}
        >
          清空选择
        </button>
      </div>
    </Editor>
  );
}
function AssetImage({
  asset,
  workspaceId,
}: {
  asset: Asset;
  workspaceId: string;
}) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <span className="bw-image-failure">
      <Images size={24} />
      图片无法加载
    </span>
  ) : (
    <img
      src={`/api/v1/workspaces/${workspaceId}/catalog/media/${asset.id}/content`}
      alt=""
      width={asset.width}
      height={asset.height}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
