"use client";

import Link from 'next/link';
import {useEffect, useState} from 'react';
import {ArrowUpRight, ClipboardList, RefreshCw, Search} from 'lucide-react';
import {useWorkspace} from '../shell';
import {Loading, LoadError} from '../ui';
import {useResource} from '@/lib/use-resource';
import {type Page, type Task, taskLabels, clampPageOffset} from '@/lib/brand-workflow';
import {Pagination, Status, useListFilters} from '../brand-workflow/shared';
import '../brand-workflow/workflow.css';
import './roles.css';

export function BrandWorkPage() {
  const {workspace}=useWorkspace();
  if(workspace.kind!=='client') return <section><h1>请切换到品牌方工作区</h1></section>;
  return <Work key={workspace.id}/>;
}
function Work() {
  const {workspace}=useWorkspace();
  const [mine,setMine]=useState(true);
  const [status,setStatus]=useState('');
  const filters=useListFilters();
  const params=new URLSearchParams({mine:String(mine),q:filters.search,limit:'24',offset:String(filters.offset)});
  if(status)params.set('status',status);
  const rows=useResource<Page<Task>>(`/workspaces/${workspace.id}/brand/work-items?${params}`);
  const corrected=rows.data ? clampPageOffset(filters.offset,rows.data.total) : filters.offset;
  useEffect(()=>{
    if(corrected!==filters.offset) filters.setOffset(corrected);
  },[corrected,filters.offset,filters.setOffset]);
  return <section className="brand-page bw-page">
    <header className="brand-page-heading"><div><span className="brand-kicker">{workspace.name}</span><h1>我的工作</h1></div>
      <button className="cat-icon" title="刷新任务" aria-label="刷新任务" disabled={rows.loading} onClick={rows.reload}><RefreshCw size={18}/></button>
    </header>
    <div className="role-work-tabs" aria-label="任务范围">
      {[{mine:true,label:'分配给我'},{mine:false,label:'团队任务'}].map(item=><button key={item.label} type="button" aria-pressed={mine===item.mine} onClick={()=>{setMine(item.mine);filters.setOffset(0);}}>{item.label}</button>)}
    </div>
    <div className="role-work-tools"><label className="cat-search role-work-search"><Search size={17}/><input aria-label="搜索任务" placeholder="搜索任务" maxLength={120} value={filters.query} onChange={e=>filters.setQuery(e.target.value)}/></label>
      <select aria-label="筛选任务状态" value={status} onChange={e=>{setStatus(e.target.value);filters.setOffset(0);}}><option value="">全部状态</option>{Object.entries(taskLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
      {!rows.loading && rows.data && <span className="cat-muted">{rows.data.total} 项任务</span>}
    </div>
    {rows.loading || corrected!==filters.offset ? <Loading label="正在加载任务"/> : rows.error ? <LoadError message={rows.error} retry={rows.reload}/> : !rows.data?.items.length ? <div className="brand-empty"><ClipboardList size={28}/><p>{mine?'暂无分配给你的任务':'暂无符合条件的团队任务'}</p></div> : <>
      <div className="role-work-list">{rows.data.items.map(task=><Link key={task.id} className="role-work-item" href={`/app/${workspace.id}/projects/${task.project_id}?task=${task.id}`}>
        <div><h2>{task.title}</h2><p>{task.assignee_name||'未指定负责人'}</p></div>
        <time dateTime={task.due_date}>{task.due_date}</time><Status value={task.status}>{taskLabels[task.status]}</Status><ArrowUpRight size={17}/>
      </Link>)}</div><Pagination total={rows.data.total} offset={filters.offset} setOffset={filters.setOffset}/>
    </>}
  </section>;
}
