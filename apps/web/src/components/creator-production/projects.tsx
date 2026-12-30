'use client';

import Link from 'next/link';
import {useSearchParams,useRouter} from 'next/navigation';
import {ArrowUpRight,ChevronLeft,ChevronRight,FolderOpen,RefreshCw} from 'lucide-react';
import {useWorkspace} from '../shell';
import {Empty,IconAction,Loading,LoadError} from '../ui';
import {useResource} from '@/lib/use-resource';
import {money,clampPageOffset} from '@/lib/brand-workflow';
import {CooperationsList} from '../cooperations/list';
import type {ProductionPage,ProductionSummary} from './types';
import './production.css';

export function CreatorProjects({home=false}:{home?:boolean}) {
  const {workspace}=useWorkspace();
  return <Projects key={`${workspace.id}:${workspace.role}`} home={home}/>;
}

function Projects({home}:{home:boolean}) {
  const {workspace}=useWorkspace();
  const params=useSearchParams();
  const router=useRouter();
  const status=params.get('status')==='archived'?'archived':'active';
  const mine=params.get('mine')==='true';
  const parsed=Number(params.get('offset')??0);
  const offset=!home&&Number.isSafeInteger(parsed)&&parsed>=0&&parsed%24===0?parsed:0;
  const resource=useResource<ProductionPage>(`/workspaces/${workspace.id}/production/projects?status=${home?'active':status}&mine=${mine}&limit=24&offset=${offset}`);
  const corrected=resource.data?clampPageOffset(offset,resource.data.total):offset;
  const base=`/app/${workspace.id}/projects`;
  function href(nextStatus=status,nextMine=mine,nextOffset=0) {return `${base}?status=${nextStatus}&mine=${nextMine}${nextOffset?`&offset=${nextOffset}`:''}`;}
  const items=resource.data?.items??[];
  const sorted=home?items.toSorted((a,b)=>b.changes_requested_count-a.changes_requested_count||a.due_date.localeCompare(b.due_date)):items;
  return <section className="production-page">
    <header className="production-heading">
      <div><span className="production-eyebrow">{workspace.name}</span><h1>{home?(workspace.role==='member'?'团队协作':'工作台'):'我的项目'}</h1><p className="page-lede">{home?(workspace.role==='member'?'查看团队正在进行的制作项目与合作邀请。':'跟进制作任务与品牌合作邀请，待修改事项会优先显示。'):'查看已确认的制作项目，按状态与负责人筛选。'}</p></div>
      <div className="production-actions">{home&&<Link className="button secondary" href={base}><FolderOpen size={16}/>全部项目</Link>}<IconAction label="刷新制作项目" disabled={resource.loading} onClick={resource.reload}><RefreshCw size={18}/></IconAction></div>
    </header>
    {!home&&<div className="production-filters">
      <nav className="production-tabs" aria-label="项目状态"><Link aria-current={status==='active'?'page':undefined} href={href('active')}>进行中</Link><Link aria-current={status==='archived'?'page':undefined} href={href('archived')}>已归档</Link></nav>
      <label className="production-checkbox"><input type="checkbox" checked={mine} onChange={event=>router.push(href(status,event.target.checked))}/>只看分配给我的项目</label>
    </div>}
    {home&&<header className="production-section-heading"><h2>正在制作</h2><Link href={base} className="text-link">查看项目<ArrowUpRight size={15}/></Link></header>}
    {resource.loading?<Loading label="正在加载制作项目"/>:resource.error?<LoadError message={resource.error} retry={resource.reload}/>:<>
      {!items.length?<Empty icon={<FolderOpen size={28}/>} title={mine?'暂无分配给你的制作项目':'暂无已确认的制作项目'}/>:<div className="production-project-list">{sorted.map(item=><ProjectRow key={item.id} item={item} workspaceId={workspace.id}/>)}</div>}
      {!home&&resource.data&&resource.data.total>0&&<div className="production-pagination"><span>{offset+1>resource.data.total?0:offset+1}—{Math.min(offset+items.length,resource.data.total)} / {resource.data.total}</span><IconAction label="上一页项目" disabled={offset===0} onClick={()=>router.push(href(status,mine,Math.max(0,offset-24)))}><ChevronLeft size={18}/></IconAction><IconAction label="下一页项目" disabled={offset+24>=resource.data.total} onClick={()=>router.push(href(status,mine,offset+24))}><ChevronRight size={18}/></IconAction>{corrected!==offset&&<Link className="text-link" href={href(status,mine,corrected)}>返回有效页</Link>}</div>}
    </>}
    {home&&<section className="production-home-invites"><CooperationsList home embedded/></section>}
  </section>;
}

function ProjectRow({item,workspaceId}:{item:ProductionSummary;workspaceId:string}) {
  return <Link className="production-project-row" href={`/app/${workspaceId}/projects/${item.id}`}>
    <span className="production-project-mark" aria-hidden="true"><FolderOpen size={23}/></span>
    <div><span className="production-eyebrow">{item.brand_name}</span><h2>{item.title}</h2><span className="production-row-meta">{item.task_count} 项制作任务 · 截止 {item.due_date}</span></div>
    <div className="production-row-status">{item.changes_requested_count>0?<span className="production-status production-status-changes_requested">{item.changes_requested_count} 项待修改</span>:item.pending_review_count>0?<span className="production-status production-status-submitted">{item.pending_review_count} 项待品牌审阅</span>:<span className={`production-status production-status-${item.creator_completed_at?'accepted':'in_progress'}`}>{item.status==='archived'?'已归档':item.creator_completed_at?'本方已收尾':'制作进行中'}</span>}<span className="production-row-meta">{money(item.amount_minor)}</span></div>
    <ArrowUpRight size={18} aria-hidden="true"/>
  </Link>;
}
