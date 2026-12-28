"use client";

import { useEffect, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Pencil,
  UserRound,
  UsersRound,
} from "lucide-react";
import type { Partner, Page } from "@/lib/brand-workflow";
import { useResource } from "@/lib/use-resource";
import { Feedback } from "../ui";
import {
  Editor,
  Filters,
  PageHeading,
  Pagination,
  ResourceState,
  WorkflowBoundary,
  listPath,
  useListFilters,
  useMutation,
  useWorkflow,
  type FormField,
} from "./shared";

const fields: FormField[] = [
  { key: "name", label: "合作方名称", required: true },
  {
    key: "kind",
    label: "合作方类型",
    type: "select",
    options: [
      { value: "person", label: "个人" },
      { value: "team", label: "团队" },
    ],
  },
  { key: "email", label: "邮箱", type: "email", maxLength: 254 },
  { key: "specialty", label: "擅长领域", type: "textarea" },
  { key: "contact", label: "联系资料", maxLength: 500 },
  { key: "notes", label: "备注", type: "textarea" },
];
const noteFields: FormField[] = [{key:'notes',label:'备注',type:'textarea'}];

function PartnerSpecialty({ text }: { text: string }) {
  const preview = useRef<HTMLParagraphElement>(null);
  const [truncated, setTruncated] = useState(false);
  useEffect(() => {
    const element = preview.current;
    if (!element) return;
    const measure = () =>
      setTruncated(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text]);
  return (
    <>
      <p ref={preview} className="bw-partner-specialty">
        {text || "暂未填写擅长领域"}
      </p>
      {truncated && (
        <details className="bw-partner-notes">
          <summary>完整专长</summary>
          <p className="cat-prose">{text}</p>
        </details>
      )}
    </>
  );
}

export function Partners() {
  return (
    <WorkflowBoundary>
      <PartnersContent />
    </WorkflowBoundary>
  );
}
function PartnersContent() {
  const { base, canWrite, manager } = useWorkflow();
  const filters = useListFilters();
  const [archived, setArchived] = useState("false");
  const rows = useResource<Page<Partner>>(
    listPath(`${base}/partners`, filters, { archived }),
  );
  const mutation = useMutation(rows.reload);
  const [editing, setEditing] = useState<Partner | "new" | null>(null);
  const [archiving, setArchiving] = useState<Partner | null>(null);
  return (
    <section className="cat-scope brand-page bw-page bw-partners">
      <PageHeading
        title="合作方"
        lede="沉淀长期合作的团队与创作者资料，简报邀请和报价都从这里发起。"
        addLabel="新建合作方"
        onAdd={canWrite ? () => setEditing("new") : undefined}
      />
      <Feedback error={mutation.error} success={mutation.success} />
      <Filters query={filters.query} setQuery={filters.setQuery}>
        <select
          aria-label="筛选合作方状态"
          value={archived}
          onChange={(event) => {
            setArchived(event.target.value);
            filters.setOffset(0);
          }}
        >
          <option value="false">使用中</option>
          <option value="true">已归档</option>
        </select>
      </Filters>
      {!canWrite && <p className="bw-notice">只读访问</p>}
      <div className="bw-directory-caption" aria-busy={rows.loading}>
        <h2>合作方名录</h2>
        <span>
          {archived === "true" ? "已归档" : "使用中"} ·{" "}
          {rows.loading || rows.error ? "—" : `${rows.data?.total ?? 0} 位`}
        </span>
      </div>
      <ResourceState resource={rows} empty="暂无合作方" description="先录入合作团队或创作者，之后即可在简报中发起邀请。">
        <div className="bw-directory-head" aria-hidden="true">
          <span>合作方</span>
          <span>服务与专长</span>
          <span>身份与联系资料</span>
          <span />
        </div>
        <ul
          className="bw-partner-directory"
          role="list"
          aria-label="合作方名录"
        >
          {rows.data?.items.map((partner) => (
            <li key={partner.id} data-partner-id={partner.id}>
              <div className="bw-partner-name">
                <span className="bw-partner-mark" aria-hidden="true">
                  {partner.kind === "person" ? (
                    <UserRound size={22} />
                  ) : (
                    <UsersRound size={22} />
                  )}
                </span>
                <div>
                  <h3>{partner.name}</h3>
                  <span className="bw-partner-kind">
                    {partner.kind === "person" ? "独立个人" : "创作团队"}
                  </span>
                  <div className="bw-partner-id"><span>编号</span><code title={partner.id}>{partner.id}</code></div>
                  {partner.archived && (
                    <span className="bw-partner-archived">已归档</span>
                  )}
                </div>
              </div>
              <div className="bw-partner-service">
                <span className="bw-partner-field-label">服务与专长</span>
                <PartnerSpecialty text={partner.specialty} />
                {partner.notes && (
                  <details className="bw-partner-notes">
                    <summary>查看备注</summary>
                    <p className="cat-prose">{partner.notes}</p>
                  </details>
                )}
              </div>
              <div className="bw-partner-contact">
                <span className="bw-partner-field-label">身份与联系资料</span>
                <div className="bw-partner-email"><span>邮箱</span><p>{partner.email || '未登记'}</p>{partner.email && <small>未验证</small>}</div>
                <p className={!partner.contact ? "cat-muted" : undefined}>
                  {partner.contact || "暂无联系资料"}
                </p>
              </div>
              <div className="bw-partner-actions">
                {canWrite && !partner.archived && (
                  <button
                    className="cat-icon"
                    aria-label={`编辑备注 ${partner.name}`}
                    title={`编辑备注 ${partner.name}`}
                    disabled={mutation.busy}
                    onClick={() => setEditing(partner)}
                  >
                    <Pencil size={17} />
                  </button>
                )}
                {manager && (
                  <button
                    className="cat-icon"
                    title={`${partner.archived ? "恢复" : "归档"}合作方 ${partner.name}`}
                    aria-label={`${partner.archived ? "恢复" : "归档"}合作方 ${partner.name}`}
                    disabled={mutation.busy}
                    onClick={() => setArchiving(partner)}
                  >
                    {partner.archived ? (
                      <ArchiveRestore size={17} />
                    ) : (
                      <Archive size={17} />
                    )}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </ResourceState>
      {rows.data && (
        <Pagination
          total={rows.data.total}
          offset={filters.offset}
          setOffset={filters.setOffset}
        />
      )}
      {editing && (
        <Editor
          title={editing === "new" ? "新建合作方" : "编辑备注"}
          fields={editing === 'new' ? fields : noteFields}
          initial={
            editing === "new"
              ? {
                  name: "",
                  kind: "person",
                  email: "",
                  specialty: "",
                  contact: "",
                  notes: "",
                }
              : {
                  notes: editing.notes,
                }
          }
          saveLabel={editing === 'new' ? '保存合作方' : '保存备注'}
          onClose={() => setEditing(null)}
          onSave={(values) =>
            mutation.run(
              `${base}/partners${editing === "new" ? "" : `/${editing.id}`}`,
              {
                ...values,
                ...(editing === 'new' ? {email:values.email.trim() || undefined} : {}),
                ...(editing === "new" ? {} : { version: editing.version }),
              },
              editing === "new" ? "POST" : "PATCH",
            )
          }
        >
          {editing !== 'new' && <dl className="bw-partner-identity" aria-label="合作方固定信息">
            <div><dt>合作方编号</dt><dd><code>{editing.id}</code></dd></div>
            <div><dt>邮箱</dt><dd>{editing.email || '未登记'}{editing.email && <small>未验证</small>}</dd></div>
            <div><dt>名称</dt><dd>{editing.name}</dd></div>
            <div><dt>类型</dt><dd>{editing.kind==='person'?'个人':'团队'}</dd></div>
            <div><dt>擅长领域</dt><dd>{editing.specialty || '未登记'}</dd></div>
            <div><dt>联系资料</dt><dd>{editing.contact || '未登记'}</dd></div>
          </dl>}
        </Editor>
      )}
      {archiving && (
        <Editor
          title={archiving.archived ? "恢复合作方" : "归档合作方"}
          fields={[]}
          initial={{}}
          saveLabel={archiving.archived ? "恢复合作方" : "归档合作方"}
          onClose={() => setArchiving(null)}
          onSave={() =>
            mutation.run(
              `${base}/partners/${archiving.id}`,
              { version: archiving.version, archived: !archiving.archived },
              "PATCH",
            )
          }
        >
          <p>
            「{archiving.name}」
            {archiving.archived
              ? "将恢复为使用中。"
              : "归档后将不再出现在可选合作方中。"}
          </p>
        </Editor>
      )}
    </section>
  );
}
