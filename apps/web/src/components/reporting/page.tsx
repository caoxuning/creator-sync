'use client';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Download,FileText,RefreshCw} from 'lucide-react';
import {useSession} from '../session';
import {useWorkspace} from '../shell';
import {attachmentName,defaultRange,money,overviewOut,recordPageOut,reportQuery,ReportingTransport,validRange,validateCsvBlob} from './domain';
import type {ReportingCategory,ReportingOverview,ReportingRange,ReportingRecordPage} from './types';
import {Loading} from '../ui';
import './reporting.css';

const categories:Record<ReportingCategory,string>={cooperation:'合作',delivery:'交付',finance:'费用',workload:'工作量'};
const statuses:Record<string,string>={pending:'待回应',accepted:'已接受',declined:'已婉拒',revoked:'已撤销',expired:'已过期',confirmed:'已确认',todo:'待开始',in_progress:'进行中',submitted:'待审核',changes_requested:'待修改',done:'已完成',cancelled:'已取消'};

export function ReportsPage(){
  const {workspace}=useWorkspace(),{user,loading}=useSession();
  const scope=`${workspace.id}:${workspace.kind}:${workspace.role}:${user?.id??''}:${loading}`,current=useRef(scope);current.current=scope;
  if(!user||loading)return <Loading label="正在确认登录状态"/>;
  if(!['owner','admin'].includes(workspace.role))return <section className="reporting"><h1>经营统计</h1><p role="alert">仅所有者和管理员可查看经营统计。</p></section>;
  return <ReportsWorkspace key={scope} wid={workspace.id} kind={workspace.kind} scopeActive={()=>current.current===scope}/>;
}

function ReportsWorkspace({wid,kind,scopeActive}:{wid:string;kind:string;scopeActive:()=>boolean}){
  const [range,setRange]=useState<ReportingRange>(()=>defaultRange()),[draft,setDraft]=useState(range),[category,setCategory]=useState<ReportingCategory>('cooperation'),[offset,setOffset]=useState(0),[revision,setRevision]=useState(0),[invalid,setInvalid]=useState(false),[denied,setDenied]=useState(false);
  const generation=`${range.start_date}:${range.end_date}:${category}:${offset}:${revision}`,current=useRef(generation);current.current=generation;
  function refresh(){setOffset(0);setRevision(v=>v+1);}
  return <section className="reporting" aria-label="经营统计">
    <header className="reporting-heading"><div><h1>经营统计</h1><p>本方业务 · Asia/Shanghai</p></div><button type="button" title="刷新统计" aria-label="刷新统计" onClick={refresh} disabled={denied}><RefreshCw size={17}/></button></header>
    <form className="reporting-range" onSubmit={event=>{event.preventDefault();if(!validRange(draft)){setInvalid(true);event.currentTarget.querySelector<HTMLInputElement>('input[type="date"]')?.focus();return;}setInvalid(false);setRange({...draft});refresh();}}>
      <label>开始日期<input id="reporting-start" name="start_date" type="date" required aria-invalid={invalid} aria-describedby={invalid?'reporting-range-error':undefined} max={defaultRange().end_date} value={draft.start_date} onChange={e=>{setDraft({...draft,start_date:e.target.value});if(invalid)setInvalid(false);}}/></label>
      <label>结束日期<input id="reporting-end" name="end_date" type="date" required aria-invalid={invalid} aria-describedby={invalid?'reporting-range-error':undefined} max={defaultRange().end_date} value={draft.end_date} onChange={e=>{setDraft({...draft,end_date:e.target.value});if(invalid)setInvalid(false);}}/></label>
      <button className="reporting-apply" disabled={denied}>应用范围</button>
    </form>
    {invalid&&<p id="reporting-range-error" role="alert">请选择有效日期，开始不晚于结束、不含未来日期，且最多 366 天。</p>}
    <p className="reporting-period" aria-label="已应用日期">{range.start_date} 至 {range.end_date}</p>
    <div className="reporting-tabs" role="tablist" aria-label="统计类别">
      {(Object.keys(categories) as ReportingCategory[]).map((value,index,all)=><button key={value} id={`reporting-tab-${value}`} type="button" role="tab" aria-selected={category===value} aria-controls="reporting-panel" tabIndex={category===value?0:-1} onClick={()=>{setCategory(value);setOffset(0);}} onKeyDown={event=>{let next:number|undefined;if(event.key==='ArrowRight')next=(index+1)%4;if(event.key==='ArrowLeft')next=(index+3)%4;if(event.key==='Home')next=0;if(event.key==='End')next=3;if(next!==undefined){event.preventDefault();setCategory(all[next]);setOffset(0);document.getElementById(`reporting-tab-${all[next]}`)?.focus();}}}>{categories[value]}</button>)}
    </div>
    {denied?<p role="alert">统计访问权限已变化，已清空本页数据。</p>:<ReportResult key={generation} wid={wid} kind={kind} range={range} category={category} offset={offset} active={()=>scopeActive()&&current.current===generation} deny={()=>setDenied(true)} retry={()=>setRevision(v=>v+1)} setOffset={setOffset}/>}
  </section>;
}

function ReportResult({wid,kind,range,category,offset,active,deny,retry,setOffset}:{wid:string;kind:string;range:ReportingRange;category:ReportingCategory;offset:number;active:()=>boolean;deny:()=>void;retry:()=>void;setOffset:(value:number)=>void}){
  const [data,setData]=useState<{overview:ReportingOverview;records:ReportingRecordPage}|null>(null),[error,setError]=useState(''),[exportError,setExportError]=useState(''),[exporting,setExporting]=useState(false);
  const transport=useRef<ReportingTransport|null>(null),exportBusy=useRef(false),alive=useRef(true);
  const base=`/api/v1/workspaces/${encodeURIComponent(wid)}/reports`;
  useEffect(()=>{
    alive.current=true;const t=new ReportingTransport(()=>alive.current&&active(),deny);transport.current=t;
    Promise.all([t.json(base+'/overview'+reportQuery(range)),t.json(base+'/records'+reportQuery(range,category,offset))]).then(([o,p])=>{
      t.check();const overview=overviewOut(o,range,wid,kind),records=recordPageOut(p,range,wid);setData({overview,records});
    }).catch(reason=>{if(reason.name!=='AbortError'&&alive.current&&active()){setData(null);setError(reason.message||'统计读取失败，请重试。');}});
    return ()=>{alive.current=false;t.close();};
    // The keyed parent replaces this whole generation for every query or identity change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  async function download(){
    const t=transport.current;if(!t||!data||exportBusy.current)return;exportBusy.current=true;setExporting(true);setExportError('');
    try{const response=await t.request(base+'/export'+reportQuery(range,category)),filename=attachmentName(response,category,range),blob=await response.blob();t.check();await validateCsvBlob(blob);t.check();
      const url=URL.createObjectURL(blob);try{t.check();const link=document.createElement('a');link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();}finally{setTimeout(()=>URL.revokeObjectURL(url),0);}
    }catch(reason){if(reason instanceof Error&&reason.name!=='AbortError'&&alive.current&&active())setExportError(reason.message);}finally{if(alive.current&&active()){exportBusy.current=false;setExporting(false);}}
  }
  if(error)return <div role="alert" className="reporting-message">{error}<button type="button" onClick={retry}>重试</button></div>;
  if(!data)return <p role="status" className="reporting-message">正在读取统计…</p>;
  const {overview:o,records:p}=data;
  const metrics:Record<ReportingCategory,[string,string|number][]>= {
    cooperation:[['本期新建邀请',o.cooperation.created_total]],
    delivery:[['本期正式提交版本',o.delivery.submitted_versions],['本期验收版本',o.delivery.accepted_versions],['本期退回版本',o.delivery.returned_versions]],
    finance:[['本期新记应收',money(o.finance.receivable_created_minor)],['本期新记应付',money(o.finance.payable_created_minor)],['本期已登记收款',money(o.finance.received_minor)],['本期已登记付款',money(o.finance.paid_minor)]],
    workload:[['本期新建任务',o.workload.created_tasks],['当前逾期未结',o.workload.overdue_current]],
  };
  const counts=category==='cooperation'?o.cooperation.by_status:category==='workload'?o.workload.by_status:[];
  const readAt=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'medium'}).format(new Date(p.generated_at));
  return <div id="reporting-panel" role="tabpanel" aria-labelledby={`reporting-tab-${category}`}>
    <dl className="reporting-metrics" aria-label="统计摘要">{metrics[category].map(([label,value])=><div key={label}><dt>{label}{category==='finance'?'（CNY 元）':''}</dt><dd>{value}</dd></div>)}</dl>
    {counts.length>0&&<ul className="reporting-distribution" aria-label="当前状态分布">{counts.map(c=><li key={c.status}>{category==='workload'&&c.status==='accepted'?'已验收':statuses[c.status]??c.status} <strong>{c.count}</strong></li>)}</ul>}
    <div className="reporting-table-heading"><h2>来源明细 <span>{p.total} 条</span></h2><button type="button" onClick={download} disabled={exporting}><Download size={16}/>{exporting?'正在导出…':'导出CSV'}</button></div>
    {exportError&&<p role="alert">{exportError}</p>}
    {p.items.length===0?<p role="status" className="reporting-message reporting-empty"><FileText size={26} aria-hidden="true"/>本期没有来源记录。</p>:<div className="reporting-table-scroll" role="region" aria-label="来源记录" tabIndex={0}><table><caption className="sr-only">来源明细</caption><thead><tr><th scope="col">来源</th><th scope="col">记录类型</th><th scope="col">日期</th><th scope="col">当前状态</th>{category==='finance'?<th scope="col" className="reporting-number">金额（CNY 元）</th>:<th scope="col">负责人</th>}</tr></thead><tbody>{p.items.map(row=><tr key={row.id}><td><a href={row.source_href} aria-label={`查看来源 ${row.title}`}>{row.title}</a></td><td>{{cooperation:'合作邀请',submission:'正式提交',review:'审阅',entry:'应收付事项',settlement:'已登记收付',task:'任务'}[row.kind]}</td><td className="reporting-date">{row.occurred_on}</td><td>{row.status_label}</td>{category==='finance'?<td className="reporting-number">{row.direction==='receivable'?'应收':row.direction==='payable'?'应付':''} {row.amount_minor===null?'—':money(row.amount_minor)}</td>:<td>{row.assignee_name??'—'}</td>}</tr>)}</tbody></table></div>}
    <footer className="reporting-footer"><span>最后读取 {readAt}</span><div><span>{p.total===0?'0 条':`${offset+1}–${offset+p.items.length} / ${p.total}`}</span><button type="button" aria-label="上一页" title="上一页" disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-24))}><ArrowLeft size={16}/></button><button type="button" aria-label="下一页" title="下一页" disabled={offset+24>=p.total} onClick={()=>setOffset(offset+24)}><ArrowRight size={16}/></button></div></footer>
  </div>;
}
