import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Archive,Check,Plus,RotateCcw,Save} from 'lucide-react';
import type {Member} from '../../lib/types';
import {ConfirmDialog,Feedback,Loading,Modal} from '../ui';
import {canRegister,displayTime,interval,kindLabels,weekRange} from './domain';
import {allPages,schedulingError,useSchedulingCommand} from './requests';
import type {Request,Resource,Unavailability} from './types';

export function ResourceEditor({base,request,resource,members,onClose,onChanged}:{base:string;request:Request;resource:Resource|null;members:Member[];onClose:()=>void;onChanged:()=>Promise<void>}) {
  const [name,setName]=useState(resource?.name??''),[kind,setKind]=useState<Resource['kind']>(resource?.kind??'equipment'),[userId,setUserId]=useState(resource?.user_id??''),[skills,setSkills]=useState(resource?.skills.join('、')??''),[notes,setNotes]=useState(resource?.notes??''),[error,setError]=useState<string|null>(null),[discard,setDiscard]=useState(false);
  const [baseline,setBaseline]=useState(resource),[needsReconciliation,setNeedsReconciliation]=useState(false),[serverResource,setServerResource]=useState<Resource|null>(null),[reading,setReading]=useState(false),[readError,setReadError]=useState<string|null>(null);
  const alive=useRef(true),readTicket=useRef(0),latest=useRef({baseline,needsReconciliation});latest.current={baseline,needsReconciliation};
  useLayoutEffect(()=>{alive.current=true;return()=>{alive.current=false;readTicket.current++;};},[]);
  const command=useSchedulingCommand(request),locked=command.busy||!!command.command||!!command.retry;
  async function readCurrent(){
    if(!resource||!alive.current)return;
    const ticket=++readTicket.current,active=()=>alive.current&&ticket===readTicket.current;
    setReading(true);setReadError(null);setServerResource(null);
    try{const current=await request<Resource>(`${base}/resources/${resource.id}`,{active});if(active())setServerResource(current);}
    catch(e){if(active()&&!(e instanceof Error&&e.name==='AbortError'))setReadError(schedulingError(e));}
    finally{if(active())setReading(false);}
  }
  async function recover(){
    if(!alive.current)return;
    if(resource){setNeedsReconciliation(true);setServerResource(null);await readCurrent();}
    if(alive.current)await onChanged();
  }
  function review(){
    if(needsReconciliation){setError('请先核对当前资源版本，再继续编辑。');return;}
    const labels=skills.split(/[,，、\n]/).map(x=>x.trim()).filter(Boolean);
    if(!name.trim()||labels.length>20||new Set(labels).size!==labels.length||labels.some(s=>s.length>40)||kind==='person'&&!userId){setError('请填写资源名称，人员须选择当前非只读成员；能力标签最多 20 个且不得重复，每个最多 40 字。');return;}
    const body=resource?{version:baseline!.version,name:name.trim(),skills:labels,notes}:{request_id:crypto.randomUUID(),name:name.trim(),kind,user_id:kind==='person'?userId:null,skills:labels,notes};
    command.propose({path:`${base}/resources${resource?'/'+resource.id:''}`,method:resource?'PATCH':'POST',body,label:resource?'保存资源':'创建资源',create:!resource,description:`${resource?'保存':'登记'}${kindLabels[kind]}「${name.trim()}」。${resource?`编辑基准版本：${baseline!.version}。`:''}容量固定为 1，不自动创建预约；能力标签：${labels.join('、')||'无'}。`,validate:()=>!latest.current.needsReconciliation&&(!resource||latest.current.baseline?.version===body.version),after:()=>{onClose();void onChanged();},recover});
  }
  return <>
    <Modal open title={resource?'编辑资源':'新建资源'} description="人员、设备和场地仅登记在本工作区；资源类型和关联人员创建后不可更换。" busy={command.busy} onOpenChange={v=>{if(!v)setDiscard(true);}}>
      <div className="rs-form"><Feedback error={error}/>{baseline&&<p className="muted">编辑基准版本：{baseline.version}</p>}
        {needsReconciliation&&<section className="rs-check rs-form" aria-label="当前资源版本"><h3>当前资源版本</h3><p>服务器记录已变化。下面为当前记录，表单保留你的未提交输入。</p>{reading&&<Loading label="正在读取当前资源"/>}<Feedback error={readError}/>{serverResource&&<><p>当前版本：{serverResource.version}</p><dl className="rs-reconcile-fields"><dt>当前名称</dt><dd>{serverResource.name}</dd><dt>当前类型</dt><dd>{kindLabels[serverResource.kind]}</dd><dt>当前关联成员</dt><dd>{serverResource.member_name??'无'}</dd><dt>当前能力标签</dt><dd>{serverResource.skills.join('、')||'无'}</dd><dt>当前备注</dt><dd>{serverResource.notes||'无'}</dd><dt>当前状态</dt><dd>{serverResource.archived?'已归档':serverResource.eligible?'有效':'资格失效'}</dd></dl></>}<div className="rs-actions"><button className="button secondary" disabled={locked||reading||!serverResource||!!readError} onClick={()=>{if(!serverResource||reading||readError)return;setBaseline(serverResource);setNeedsReconciliation(false);setError(null);}}>核对后继续编辑</button><button className="button secondary" disabled={locked||reading} onClick={()=>void readCurrent()}><RotateCcw size={16}/>重新读取资源</button></div></section>}
        <fieldset className="rs-fields" disabled={locked}>
        <label>资源名称<input aria-label="资源名称" maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
        <div className="rs-two"><label>资源类型<select aria-label="资源类型" disabled={!!resource} value={kind} onChange={e=>setKind(e.target.value as Resource['kind'])}>{Object.entries(kindLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>{kind==='person'&&<label>关联成员<select aria-label="关联成员" disabled={!!resource} value={userId} onChange={e=>setUserId(e.target.value)}><option value="">选择当前非只读成员</option>{members.filter(m=>m.role!=='viewer').map(m=><option key={m.user_id} value={m.user_id}>{m.name}</option>)}{resource?.user_id&&!members.some(m=>m.user_id===resource.user_id)&&<option value={resource.user_id}>{resource.member_name??'历史成员'}</option>}</select></label>}</div>
        <label>能力标签<input aria-label="能力标签" value={skills} onChange={e=>setSkills(e.target.value)} placeholder="摄影、灯光"/></label>
        <label>资源备注<textarea aria-label="资源备注" maxLength={1000} rows={3} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
      </fieldset><div className="rs-actions">{command.retry?<button className="button secondary" onClick={command.replay}><RotateCcw size={16}/>重试原请求</button>:<button className="button primary" disabled={locked||!name.trim()||needsReconciliation||reading} onClick={review}><Save size={16}/>核对资源</button>}</div></div>
    </Modal>
    {command.command&&<ConfirmDialog open title={command.command.label} description={command.command.description} confirmLabel={resource?'确认保存资源':'确认创建资源'} busy={command.busy} confirmDisabled={command.command.blocked} error={command.command.error} onOpenChange={v=>{if(!v)command.close();}} onConfirm={()=>void command.execute()}/>}
    {discard&&<ConfirmDialog open title="放弃资源草稿" description={command.retry?'结果尚不明确，离开会丢失原请求重放入口，请先核对资源列表。':'未提交的资源输入将被丢弃。'} confirmLabel="确认放弃" busy={command.busy} onOpenChange={v=>{if(!v)setDiscard(false);}} onConfirm={onClose}/>}
  </>;
}

export function ResourceDetail({base,request,resource,role,userId,week,onClose,onEdit,onChanged}:{base:string;request:Request;resource:Resource;role:string;userId:string;week:string;onClose:()=>void;onEdit:(resource:Resource)=>void;onChanged:()=>Promise<void>}) {
  const [current,setCurrent]=useState(resource),[items,setItems]=useState<Unavailability[]>([]),[loading,setLoading]=useState(true),[loadError,setLoadError]=useState<string|null>(null),[form,setForm]=useState(false),[start,setStart]=useState(`${week}T09:00`),[end,setEnd]=useState(`${week}T10:00`),[reason,setReason]=useState(''),[error,setError]=useState<string|null>(null),[discard,setDiscard]=useState(false);
  const command=useSchedulingCommand(request),alive=useRef(true),ticket=useRef(0),manager=['owner','admin'].includes(role),canAdd=canRegister(role,userId,current),locked=command.busy||!!command.command||!!command.retry;
  const latest=useRef(current);latest.current=current;
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  async function refresh(){
    const id=++ticket.current;setLoading(true);setLoadError(null);const active=()=>alive.current&&ticket.current===id;
    try{const r=await request<Resource>(`${base}/resources/${resource.id}`,{active});const range=weekRange(week),rows=await allPages<Unavailability>(request,`${base}/resources/${resource.id}/unavailability?${new URLSearchParams(range)}`,100,active);if(active()){setCurrent(r);setItems(rows);}}
    catch(e){if(active()&&!(e instanceof Error&&e.name==='AbortError'))setLoadError(schedulingError(e));}finally{if(active())setLoading(false);}
  }
  useEffect(()=>{void refresh();},[]);
  async function recover(){await onChanged();if(alive.current)await refresh();}
  function register(){
    try{
      const time=interval(start,end,31);if(!reason.trim()||reason.length>1000)throw Error('请填写不可用原因（1 至 1000 字）。');
      command.propose({path:`${base}/resources/${current.id}/unavailability`,body:{request_id:crypto.randomUUID(),resource_version:current.version,...time,reason:reason.trim()},create:true,label:'登记不可用',description:`为「${current.name}」登记 ${displayTime(time.starts_at)} 至 ${displayTime(time.ends_at)}（Asia/Shanghai，+08:00）不可用；原因：${reason.trim()}。这不是外部日历同步，已有预约不会自动取消。`,validate:()=>canRegister(role,userId,latest.current)&&latest.current.version===current.version,after:()=>{setForm(false);setReason('');void recover();},recover});
    }catch(e){setError(schedulingError(e));}
  }
  function cancel(item:Unavailability){
    command.propose({path:`${base}/resources/${current.id}/unavailability/${item.id}/cancel`,body:{version:item.version,resource_version:current.version},create:false,label:'取消不可用',description:`取消「${current.name}」${displayTime(item.starts_at)} 至 ${displayTime(item.ends_at)} 的不可用登记，原原因：${item.reason}。时段将重新可预约，历史记录保留。`,validate:()=>latest.current.version===current.version,after:()=>{void recover();},recover});
  }
  function archive(){command.propose({path:`${base}/resources/${current.id}`,method:'PATCH',body:{version:current.version,archived:!current.archived},create:false,label:current.archived?'恢复资源':'归档资源',description:`${current.archived?'恢复':'归档'}「${current.name}」。${current.archived?'恢复后仍须符合人员资格方可预约。':'归档后不能新预约或登记不可用；如有未来预约，服务器将拒绝归档，须先取消或改期。'}历史保留。`,validate:()=>latest.current.version===current.version,after:()=>{void recover();},recover});}
  return <>
    <Modal open title={`资源详情 · ${current.name}`} description="不可用时段按当前周显示。可用仅代表本团队登记，不保证成员的外部真实空闲。" busy={command.busy} onOpenChange={v=>{if(!v){if(form||command.retry)setDiscard(true);else onClose();}}}>
      <div className="rs-form"><p>{kindLabels[current.kind]} · {current.archived?'已归档':!current.eligible?'资格失效':'可参与预约'}</p><p>{current.skills.join('、')||'未登记能力标签'}</p>{current.notes&&<p className="rs-wrap">{current.notes}</p>}<Feedback error={loadError||error}/>
        <div className="rs-actions">{manager&&<><button className="button secondary" disabled={locked||loading||!!loadError||form} onClick={()=>onEdit(current)}><Save size={16}/>编辑资源</button><button className="button secondary" disabled={locked||loading||form} onClick={archive}><Archive size={16}/>{current.archived?'恢复资源':'归档资源'}</button></>}{canAdd&&!form&&<button className="button primary" disabled={locked||loading||!!loadError} onClick={()=>setForm(true)}><Plus size={16}/>登记不可用</button>}</div>
        {form&&<div className="rs-form"><fieldset className="rs-fields" disabled={locked}><div className="rs-two"><label>不可用开始（上海）<input aria-label="不可用开始（上海）" type="datetime-local" value={start} onChange={e=>setStart(e.target.value)}/></label><label>不可用结束（上海）<input aria-label="不可用结束（上海）" type="datetime-local" value={end} onChange={e=>setEnd(e.target.value)}/></label></div><label>不可用原因<textarea aria-label="不可用原因" rows={2} value={reason} maxLength={1000} onChange={e=>setReason(e.target.value)}/></label></fieldset><div className="rs-actions">{command.retry?<button className="button secondary" onClick={command.replay}><RotateCcw size={16}/>重试原请求</button>:<button className="button primary" disabled={locked||!canAdd||loading||!!loadError||!reason.trim()} onClick={register}><Check size={16}/>核对不可用时段</button>}</div></div>}
        <h3>本周不可用登记</h3>{loading&&<Loading/>}{!loading&&!loadError&&!items.length&&<p className="muted">本周暂无登记不可用时段</p>}
        <ul className="rs-entries">{items.map(item=><li key={item.id}><div><strong>{item.cancelled?'已取消':'不可用'} · {displayTime(item.starts_at)} 至 {displayTime(item.ends_at)}</strong><p>{item.reason}</p></div>{item.can_manage&&!item.cancelled&&(manager||role==='member'&&current.user_id===userId&&current.kind==='person')&&<button className="button secondary" disabled={locked||loading||!!loadError} onClick={()=>cancel(item)}>取消不可用</button>}</li>)}</ul>
      </div>
    </Modal>
    {command.command&&<ConfirmDialog open title={command.command.label} description={command.command.description} confirmLabel={`确认${command.command.label}`} busy={command.busy} confirmDisabled={command.command.blocked} error={command.command.error} onOpenChange={v=>{if(!v)command.close();}} onConfirm={()=>void command.execute()}/>}
    {discard&&<ConfirmDialog open title="放弃不可用草稿" description="未提交输入或结果尚未明确的原请求将被丢弃，请先核对已有登记，避免重复记录。" confirmLabel="确认放弃" busy={command.busy} onOpenChange={v=>{if(!v)setDiscard(false);}} onConfirm={onClose}/>}
  </>;
}
