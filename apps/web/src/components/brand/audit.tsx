"use client";

import {useState} from "react";
import {History, RefreshCw} from "lucide-react";
import {useWorkspace} from "../shell";
import {DateText, LoadError, Loading} from "../ui";
import {useResource} from "@/lib/use-resource";
import {activityLabel, type BrandActivity, type PageResult} from "@/lib/brand-workbench";
import {ListTable, Pagination} from "../brand-workflow/shared";
import "../brand-workflow/workflow.css";
import "./roles.css";

export function BrandAuditPage() {
  const {workspace}=useWorkspace();
  const manager=['owner','admin'].includes(workspace.role);
  const [offset,setOffset]=useState(0);
  const rows=useResource<PageResult<BrandActivity>>(manager ? `/workspaces/${workspace.id}/brand/audit?limit=24&offset=${offset}` : null);
  if(!manager) return <section className="brand-page"><h1>无权查看操作记录</h1></section>;
  return <section className="brand-page bw-page">
    <header className="brand-page-heading"><div><span className="brand-kicker">{workspace.name}</span><h1>操作记录</h1><p className="page-lede">记录工作区内的关键操作，便于追溯成员、资料与合作流程的变化。</p></div>
      <button className="cat-icon" title="刷新记录" aria-label="刷新记录" disabled={rows.loading} onClick={rows.reload}><RefreshCw size={18}/></button>
    </header>
    {rows.loading ? <Loading label="正在加载操作记录"/> : rows.error ? <LoadError message={rows.error} retry={rows.reload}/> : !rows.data?.items.length ? <div className="brand-empty"><History size={24}/><p>暂无操作记录</p></div> : <>
      <ListTable caption="工作区操作记录" headings={['操作人','操作','时间','关联记录']}>
        {rows.data.items.map(item=><tr key={item.id}>
          <td data-label="操作人">{item.actor_name}</td><td data-label="操作">{activityLabel(item.action)}</td>
          <td data-label="时间"><DateText value={item.created_at}/></td>
          <td data-label="关联记录"><details><summary>查看编号</summary>{Object.entries(item.details).map(([key,value])=><p className="role-record-id" key={key}>{key}: {value}</p>)}</details></td>
        </tr>)}
      </ListTable>
      <Pagination total={rows.data.total} offset={offset} setOffset={setOffset}/>
    </>}
  </section>;
}
