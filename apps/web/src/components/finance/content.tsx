import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowDownLeft,ArrowUpRight,ChevronDown,ChevronUp,Download,Plus,RefreshCw,Save,Wallet} from 'lucide-react';
import {ApiError} from '../../lib/api';
import {tablistKeyDown} from '../../lib/tablist';
import {productionNavigationTarget} from '../../lib/production-navigation';
import {ConfirmDialog,Feedback,IconAction,Loading,Modal} from '../ui';
import {categories,isManager,money,parseMoney,validDate} from './domain';
import {financeError,financeWorkspace,projectPages,useFinanceRequest} from './requests';
import type {Category,Command,Entry,FinanceWorkspace,Project,Settlement} from './types';
import {FinanceReceiptPanel,FinanceChangePanel} from '../finance-evidence/index';

type Editor={kind:'entry'|'settlement'|'voidEntry'|'voidSettlement';entry?:Entry;settlement?:Settlement};
const emptyFields={title:'',kind:'payable',category:'outsourcing',amount:'',date:'',counterparty:'',reference:'',notes:'',reason:''};
export function FinanceContent({base,role,projectId,scopeActive}:{base:string;role:string;projectId:string;scopeActive:()=>boolean}){
  const manager=isManager(role),[denied,setDenied]=useState<string|null>(null),[projects,setProjects]=useState<Project[]>([]),[selected,setSelected]=useState(projectId),[data,setData]=useState<FinanceWorkspace|null>(null);
  const [loading,setLoading]=useState(false),[ready,setReady]=useState(false),[projectRevision,setProjectRevision]=useState(0),[error,setError]=useState<string|null>(null),[tab,setTab]=useState('entries'),[expanded,setExpanded]=useState<string[]>([]);
  const [budget,setBudget]=useState<Record<Category,string>>({outsourcing:'0.00',production:'0.00',licensing:'0.00',other:'0.00'}),[budgetNotes,setBudgetNotes]=useState(''),[budgetVersion,setBudgetVersion]=useState(0),[budgetDirty,setBudgetDirty]=useState(false);
  const [editor,setEditor]=useState<Editor|null>(null),[fields,setFields]=useState(emptyFields),[command,setCommand]=useState<Command|null>(null),[retry,setRetry]=useState<Command|null>(null),[busy,setBusy]=useState(false),[blocked,setBlocked]=useState(false),[currentReady,setCurrentReady]=useState(false);
  const [leaving,setLeaving]=useState<{title:string;proceed:()=>void}|null>(null);
  const [childState,setChildState]=useState<Record<string,{dirty:boolean;busy:boolean}>>({});
  const childDirty=Object.values(childState).some(s=>s.dirty),childBusy=Object.values(childState).some(s=>s.busy);
  function childStatus(id:string,key:'dirty'|'busy',value:boolean){setChildState(old=>{if((old[id]?.[key]??false)===value)return old;return {...old,[id]:{dirty:old[id]?.dirty??false,busy:old[id]?.busy??false,[key]:value}};});}
  function localNavigate(title:string,proceed:()=>void){if(busy||childBusy)return;if(childDirty)setLeaving({title,proceed});else proceed();}
  const alive=useRef(false),ticket=useRef(0),latch=useRef(false),dirtyRef=useRef(false),selection=useRef(selected);
  selection.current=selected;dirtyRef.current=budgetDirty||!!editor||!!retry||!!command;
  const clearPrivate=useCallback((message='权限已失效，内部财务数据已清空。请重新核对管理权限。')=>{setDenied(message);setData(null);setProjects([]);setEditor(null);setFields(emptyFields);setCommand(null);setRetry(null);setBudgetNotes('');setBudget({outsourcing:'0',production:'0',licensing:'0',other:'0'});setBudgetDirty(false);setLeaving(null);},[]);
  const request=useFinanceRequest(scopeActive,clearPrivate);
  useLayoutEffect(()=>{alive.current=true;return()=>{alive.current=false;ticket.current++;};},[]);
  const active=()=>alive.current&&scopeActive();
  function seed(row:FinanceWorkspace){setBudget(Object.fromEntries(Object.entries(row.budget.categories).map(([k,v])=>[k,(v/100).toFixed(2)])) as Record<Category,string>);setBudgetNotes(row.budget.notes);setBudgetVersion(row.budget.version);setBudgetDirty(false);}
  const reload=useCallback(async(reconcile=false)=>{
    const pid=selection.current;if(!pid||!manager)return;
    const n=++ticket.current,valid=()=>alive.current&&scopeActive()&&n===ticket.current;
    if(reconcile||dirtyRef.current){setBlocked(true);setCurrentReady(false);}setLoading(true);setError(null);
    try{const row=financeWorkspace(await request<FinanceWorkspace>(`${base}/projects/${pid}`,{active:valid}));if(!valid())return;setData(row);setCurrentReady(true);if(!dirtyRef.current&&!reconcile)seed(row);}
    catch(e){if(valid()&&!(e instanceof Error&&e.name==='AbortError')){setError(financeError(e));setCurrentReady(false);if(dirtyRef.current)setBlocked(true);}}
    finally{if(valid())setLoading(false);}
  },[base,request,manager]);
  useEffect(()=>{if(!manager)return;let live=true;setLoading(true);setError(null);void projectPages(request,base,()=>live).then(rows=>{if(!live)return;setProjects(rows);setReady(true);setSelected(old=>old||rows[0]?.id||'');},e=>{if(live&&e.name!=='AbortError')setError(financeError(e));}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[base,manager,request,projectRevision]);
  useEffect(()=>{if(selected)void reload();},[selected,reload]);
  function refresh(){if(!ready||!selected)setProjectRevision(n=>n+1);else void reload();}
  useEffect(()=>{const refresh=()=>{if(!ready||!selected)setProjectRevision(n=>n+1);else void reload();};window.addEventListener('bcp:finance-refresh',refresh);return()=>window.removeEventListener('bcp:finance-refresh',refresh);},[reload,selected,ready]);
  const dirty=budgetDirty||!!editor||!!command||!!retry||childDirty;
  useEffect(()=>{if(!dirty)return;const unload=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};const nav=(e:Event)=>{const ev=e as CustomEvent<{href:string;proceed:()=>void}>;if(!productionNavigationTarget(location.href,ev.detail.href))return;e.preventDefault();if(document.querySelector('[role=alertdialog][open]'))return;setLeaving({title:'离开财务台账',proceed:ev.detail.proceed});};const click=(e:MouseEvent)=>{if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;const a=e.target instanceof Element?e.target.closest('a'):null;if(!a||a.hasAttribute('download'))return;const href=productionNavigationTarget(location.href,a.href,a.target);if(!href)return;e.preventDefault();e.stopImmediatePropagation();setLeaving({title:'离开财务台账',proceed:()=>{location.href=href;}});};window.addEventListener('beforeunload',unload);window.addEventListener('bcp:before-navigation',nav);document.addEventListener('click',click,true);return()=>{window.removeEventListener('beforeunload',unload);window.removeEventListener('bcp:before-navigation',nav);document.removeEventListener('click',click,true);};},[dirty]);
  function reset(){setEditor(null);setCommand(null);setRetry(null);setBlocked(false);setBudgetDirty(false);setFields(emptyFields);setError(null);}
  function changeProject(id:string){if(busy||childBusy)return;const proceed=()=>{ticket.current++;reset();setData(null);setSelected(id);setExpanded([]);setChildState({});const u=new URL(location.href);u.searchParams.set('project_id',id);history.replaceState(null,'',u.pathname+u.search);};if(dirty)setLeaving({title:'切换项目',proceed});else proceed();}
  function openEditor(value:Editor){setFields(emptyFields);setEditor(value);setError(null);}
  const disabled=busy||childBusy||childDirty||loading||blocked||!!error||!data||!!retry;
  function propose(){
    if(disabled||!data)return;
    try{
      let c:Command;
      if(!editor){const amounts=Object.fromEntries(Object.entries(budget).map(([k,v])=>[k,parseMoney(v,true)]));c={path:`${base}/projects/${selected}/budget`,method:'PUT',body:{version:budgetVersion,categories:amounts,notes:budgetNotes},create:false,description:`保存「${data.project.title}」本方分类预算，合计 CNY ${money(Object.values(amounts).reduce((a,b)=>a+b,0))}。不修改合同或对方账目。`};}
      else if(editor.kind==='entry'){
        if(!fields.title.trim()||!fields.counterparty.trim()||!validDate(fields.date))throw Error('请填写事项名称、有效截止日期和往来方。');
        const amount=parseMoney(fields.amount);c={path:`${base}/projects/${selected}/entries`,method:'POST',create:true,body:{request_id:crypto.randomUUID(),kind:fields.kind,category:fields.category,title:fields.title.trim(),amount_minor:amount,due_date:fields.date,counterparty:fields.counterparty.trim(),notes:fields.notes},description:`在「${data.project.title}」登记${fields.kind==='payable'?'应付':'应收'}「${fields.title}」，${categories[fields.category as Category]}，CNY ${money(amount)}，往来方：${fields.counterparty}，截止 ${fields.date}。登记后不可修改，错误须作废另建。说明：${fields.notes||'无'}。`};
      }else{
        const row=editor.entry!;
        if(row.voided)throw Error('当前事项已作废，不能继续登记。');
        if(editor.kind==='settlement'){
          if(row.settlements.length>=100)throw Error('收付登记已达 100 笔上限。');
          const amount=parseMoney(fields.amount);if(amount>row.remaining_minor)throw Error('金额超过当前未结余额。');if(!validDate(fields.date))throw Error('请填写有效收付日期。');
          c={path:`${base}/entries/${row.id}/settlements`,method:'POST',create:true,body:{request_id:crypto.randomUUID(),entry_version:row.version,amount_minor:amount,paid_on:fields.date,reference:fields.reference,notes:fields.notes},description:`为「${row.title}」登记${row.kind==='payable'?'付款':'收款'} CNY ${money(amount)}，日期 ${fields.date}，凭据编号：${fields.reference||'无'}，说明：${fields.notes||'无'}。仅为人工登记，不代表银行到账。`};
        }else{
          if(editor.kind==='voidEntry'&&row.settlements.some(s=>!s.voided))throw Error('事项仍有有效收付，须先逐笔作废。');
          if(editor.kind==='voidSettlement'&&row.settlements.find(s=>s.id===editor.settlement?.id)?.voided)throw Error('当前收付已作废，不能重复办理。');
          if(!fields.reason.trim())throw Error('请填写作废原因。');c={path:`${base}/entries/${row.id}${editor.settlement?`/settlements/${editor.settlement.id}`:''}/void`,method:'POST',create:false,body:{entry_version:row.version,reason:fields.reason.trim()},description:`作废「${row.title}」${editor.settlement?`的收付 CNY ${money(editor.settlement.amount_minor)}，恢复对应未结余额`:'事项，停止计入有效汇总'}。原因：${fields.reason}。历史保留，不改变真实支付或合作状态。`};
        }
      }
      if(budgetNotes.length>2000||fields.notes.length>2000)throw Error('说明不得超过 2000 字。');setCommand(c);setError(null);
    }catch(e){setError(financeError(e));}
  }
  async function execute(){
    const c=command;if(!c||c.blocked||latch.current||!active()||!manager||denied||blocked&&!retry)return;
    latch.current=true;setBusy(true);
    try{const row=financeWorkspace(await request<FinanceWorkspace>(c.path,{method:c.method,body:c.body}));if(!active())return;ticket.current++;setData(row);
      if(editor&&budgetDirty){setEditor(null);setCommand(null);setRetry(null);setFields(emptyFields);setError(null);setBlocked(row.budget.version!==budgetVersion);}
      else{reset();seed(row);}setCurrentReady(true);}
    catch(e){if(!active()||e instanceof Error&&e.name==='AbortError')return;if(e instanceof ApiError&&[401,403,404].includes(e.status))return;
      const unknown=!(e instanceof ApiError)||e.status===0||e.status>=500,conflict=e instanceof ApiError&&[404,409].includes(e.status);
      const next={...c,blocked:conflict||unknown&&!c.create,error:`${financeError(e)} ${unknown?(c.create?'结果未知，只能重试完全相同的原请求。':'结果未知，须重读当前项目和历史，不能盲重试。'):conflict?'本次确认停用，请重读并显式核对。':''}`};setCommand(next);
      if(unknown&&c.create){setRetry(next);}else if(conflict||unknown){setBlocked(true);setCurrentReady(false);void reload(true);}
    }finally{if(active()){latch.current=false;setBusy(false);}}
  }
  function acknowledge(){if(!currentReady||loading||!data||retry)return;setBudgetVersion(data.budget.version);if(editor?.entry){const row=data.entries.find(e=>e.id===editor.entry!.id);if(!row){setError('当前事项已不可访问，不能继续办理。');return;}setEditor({...editor,entry:row});}setBlocked(false);setCommand(null);setError(null);}
  async function exportCsv(){
    if(disabled)return;const pid=selected,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);latch.current=true;setBusy(true);
    const valid=()=>active()&&selection.current===pid;
    try{const r=await fetch(`/api/v1${base}/projects/${pid}/export`,{credentials:'same-origin',cache:'no-store',signal:controller.signal});if(!valid())return;if(!r.ok){if(r.status===401)window.dispatchEvent(new Event('bcp:unauthenticated'));if(r.status===403)clearPrivate();if(r.status===404)clearPrivate('当前项目不存在或已不可访问，内部财务数据已清空。');throw Error('导出失败，请核对权限后重试。');}const blob=await r.blob();if(!valid())return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='finance-ledger.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),0);}catch(e){if(valid())setError(financeError(e));}finally{clearTimeout(timer);if(valid()){latch.current=false;setBusy(false);}}
  }
  const field=(key:keyof typeof fields,label:string,type='text',maxLength?:number)=><label>{label}<input aria-label={label} type={type} maxLength={maxLength} value={fields[key]} onChange={e=>{setFields({...fields,[key]:e.target.value});setError(null);}}/></label>;
  if(!manager||denied)return <section className="cat-scope brand-page finance-page"><h1>财务台账</h1><Feedback error={denied??'仅本方管理者（所有者、管理员）可访问内部财务台账。'}/></section>;
  return <section className="cat-scope brand-page finance-page" aria-label="本方财务台账">
    <header className="fin-heading"><div><h1>财务台账</h1><p className="muted">本方内部 · CNY</p></div><div className="fin-actions"><IconAction label="刷新台账" disabled={busy||loading} onClick={refresh}><RefreshCw size={17}/></IconAction><button className="button secondary" disabled={disabled} onClick={()=>void exportCsv()}><Download size={17}/>导出 CSV</button></div></header>
    {(!ready||projects.length>0||selected)&&<label className="fin-project">项目<select aria-label="项目" value={selected} disabled={busy||childBusy||!ready} onChange={e=>changeProject(e.target.value)}><option value="">选择项目</option>{selected&&!projects.some(p=>p.id===selected)&&<option value={selected}>当前指定项目</option>}{projects.map(p=><option key={p.id} value={p.id}>{p.title}{p.status==='archived'?' · 已归档':''}</option>)}</select></label>}
    {!editor&&<Feedback error={error}/>} {loading&&<Loading label="正在读取财务台账"/>}
    {ready&&!projects.length&&!selected&&!error&&<p className="fin-empty"><Wallet size={24} aria-hidden="true"/>暂无可记账项目</p>}
    {data&&<><dl className="fin-summary" aria-label="项目金额汇总">{([['预算',data.summary.budget_minor],['应收',data.summary.receivable_minor],['已收',data.summary.received_minor],['待收',data.summary.remaining_receivable_minor],['应付',data.summary.payable_minor],['已付',data.summary.paid_minor],['待付',data.summary.remaining_payable_minor]] as const).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{money(value)}</dd></div>)}</dl>
      <div className="fin-tabs" role="tablist" aria-label="财务分类" onKeyDown={tablistKeyDown}><button role="tab" disabled={busy||childBusy} aria-selected={tab==='budget'} onClick={()=>{if(tab!=='budget')localNavigate('切换财务分类',()=>setTab('budget'));}}><Wallet size={16}/>预算</button><button role="tab" disabled={busy||childBusy} aria-selected={tab==='entries'} onClick={()=>{if(tab!=='entries')localNavigate('切换财务分类',()=>setTab('entries'));}}><ArrowDownLeft size={16}/>收支</button><button role="tab" disabled={busy||childBusy} aria-selected={tab==='changes'} onClick={()=>{if(tab!=='changes')localNavigate('切换财务分类',()=>setTab('changes'));}}><Plus size={16}/>商业变更</button></div>
      {blocked&&!editor&&<Reconcile/>}
      {tab==='changes'&&<div role="tabpanel" aria-label="商业变更"><FinanceChangePanel base={base} projectId={selected} scopeActive={()=>active()&&selection.current===selected} onChanged={()=>void reload()} onDenied={clearPrivate} onDirtyChange={v=>childStatus('changes','dirty',v)} onBusyChange={v=>childStatus('changes','busy',v)}/></div>}
      {tab!=='changes'&&(tab==='budget'?<div role="tabpanel" aria-label="预算" className="fin-budget"><fieldset disabled={busy||!!retry} className="fin-fields"><div className="fin-grid">{(Object.keys(categories) as Category[]).map(k=><label key={k}>{categories[k]}（元）<input aria-label={`${categories[k]}（元）`} inputMode="decimal" value={budget[k]} onChange={e=>{setBudget({...budget,[k]:e.target.value});setBudgetDirty(true);setError(null);}}/></label>)}</div><label>预算说明<textarea aria-label="预算说明" maxLength={2000} value={budgetNotes} onChange={e=>{setBudgetNotes(e.target.value);setBudgetDirty(true);setError(null);}}/></label></fieldset><button className="button primary" disabled={disabled||!budgetDirty} onClick={propose}><Save size={16}/>核对预算</button></div>:<div role="tabpanel" aria-label="收支"><div className="fin-toolbar"><h2>收支事项 <span className="muted">{data.entries.length} / 500</span></h2><button className="button primary" disabled={disabled||data.entries.length>=500} onClick={()=>openEditor({kind:'entry'})}><Plus size={17}/>新建事项</button></div>
        {!data.entries.length&&<p className="fin-empty"><Wallet size={24} aria-hidden="true"/>暂无收支事项</p>}{data.entries.map(row=>{const open=expanded.includes(row.id);return <article className="fin-entry" key={row.id}><button className="fin-entry-heading" aria-label={`${open?'收起':'展开'} ${row.title}`} aria-expanded={open} disabled={busy||childBusy} onClick={()=>localNavigate('收起收支事项',()=>setExpanded(open?expanded.filter(id=>id!==row.id):[...expanded,row.id]))}><span className="fin-direction">{row.kind==='payable'?<ArrowUpRight size={18}/>:<ArrowDownLeft size={18}/>}</span><span><strong>{row.title}</strong><small>{row.kind==='payable'?'应付':'应收'} · {categories[row.category]} · {row.counterparty} · {row.due_date}</small></span><span className="fin-entry-amount"><strong>{money(row.amount_minor)}</strong><small>{row.voided?'已作废':`未结 ${money(row.remaining_minor)}`}</small></span>{open?<ChevronUp size={17}/>:<ChevronDown size={17}/>}</button>{open&&<div className="fin-detail"><p>{row.notes}</p>{row.voided&&<p>作废原因：{row.void_reason}</p>}<div className="fin-actions"><button className="button secondary" disabled={disabled||row.voided||row.remaining_minor<=0||row.settlements.length>=100} onClick={()=>openEditor({kind:'settlement',entry:row})}><Plus size={16}/>{row.kind==='payable'?'登记付款':'登记收款'}</button><button className="button secondary" disabled={disabled||row.voided||row.settlements.some(s=>!s.voided)} onClick={()=>openEditor({kind:'voidEntry',entry:row})}>作废事项</button></div><h3>分次收付与历史</h3>{!row.settlements.length&&<p className="muted">暂无收付登记</p>}<ol className="fin-history">{row.settlements.map(s=><li key={s.id}><div><strong>{money(s.amount_minor)}</strong> · {s.paid_on} · {s.voided?'已作废':'有效'}<p>{s.reference}</p><p>{s.notes}</p>{s.voided&&<p>作废原因：{s.void_reason}</p>}</div>{!s.voided&&<button className="button secondary" disabled={disabled} onClick={()=>openEditor({kind:'voidSettlement',entry:row,settlement:s})}>作废收付</button>}<FinanceReceiptPanel base={base} entryId={row.id} settlementId={s.id} entryVersion={row.version} locked={row.voided||s.voided} scopeActive={()=>active()&&selection.current===selected} onChanged={()=>void reload()} onDenied={clearPrivate} onDirtyChange={v=>childStatus(s.id,'dirty',v)} onBusyChange={v=>childStatus(s.id,'busy',v)}/></li>)}</ol></div>}</article>;})}</div>)}
    </>}
    {editor&&<Modal open title={editor.kind==='entry'?'新建事项':editor.kind==='settlement'?'登记分次收付':'作废登记'} description={editor.entry?`${editor.entry.title} · 当前未结 CNY ${money(editor.entry.remaining_minor)}`:'本方项目内部账目；登记后不可修改。'} busy={busy} onOpenChange={v=>{if(!v){if(retry){setError('结果未知，原请求仍保留，请先核对或重试原请求。');return;}setLeaving({title:'放弃当前草稿',proceed:()=>{setEditor(null);setFields(emptyFields);setError(null);}});}}}>
      <div className="fin-form"><Feedback error={error}/>{blocked&&<Reconcile/>}<fieldset className="fin-fields" disabled={busy||!!retry}>
        {editor.kind==='entry'&&<>{field('title','事项名称','text',120)}<div className="fin-grid"><label>方向<select aria-label="方向" value={fields.kind} onChange={e=>setFields({...fields,kind:e.target.value})}><option value="payable">应付</option><option value="receivable">应收</option></select></label><label>类别<select aria-label="类别" value={fields.category} onChange={e=>setFields({...fields,category:e.target.value})}>{Object.entries(categories).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div>{field('counterparty','往来方','text',120)}</>}
        {['entry','settlement'].includes(editor.kind)?<><div className="fin-grid">{field('amount','金额（元）')}{field('date',editor.kind==='entry'?'截止日期':'收付日期','date')}</div>{editor.kind==='settlement'&&field('reference','凭据编号','text',120)}<label>说明<textarea aria-label="说明" maxLength={2000} value={fields.notes} onChange={e=>{setFields({...fields,notes:e.target.value});setError(null);}}/></label></>:<label>作废原因<textarea aria-label="作废原因" maxLength={2000} value={fields.reason} onChange={e=>{setFields({...fields,reason:e.target.value});setError(null);}}/></label>}
      </fieldset>{retry?<button className="button primary" disabled={busy} onClick={()=>setCommand(retry)}>重试原请求</button>:<button className="button primary" disabled={disabled} onClick={propose}>核对</button>}</div>
    </Modal>}
    <ConfirmDialog open={!!command&&!leaving} onOpenChange={v=>{if(!v)setCommand(null);}} title="核对财务登记" description={command?.description??''} confirmLabel="确认登记" busy={busy} error={command?.error} confirmDisabled={!!command?.blocked||blocked&&!retry||loading} onConfirm={()=>void execute()}/>
    <ConfirmDialog open={!!leaving} onOpenChange={v=>{if(!v)setLeaving(null);}} title={leaving?.title??'离开财务台账'} description={retry||childDirty?'存在未提交或结果未知的草稿。放弃后须先核对历史，避免重复登记；不会发送写入。':'尚有未保存的输入，确认后放弃当前草稿；不会发送财务写入。'} confirmLabel="确认放弃" busy={busy||childBusy} onConfirm={()=>{if(childBusy)return;const action=leaving?.proceed;setLeaving(null);action?.();}}/>
  </section>;
  function Reconcile(){return <section className="fin-reconcile" role="region" aria-label="当前项目核对"><h3>当前项目与历史核对</h3><p>旧确认已停用，本地输入保留。</p>{currentReady&&data&&<><p>当前预算版本：{data.budget.version}</p><p>{data.budget.notes}</p><dl className="fin-current">{(Object.keys(categories) as Category[]).map(k=><div key={k}><dt>{categories[k]}</dt><dd>{money(data.budget.categories[k])}</dd></div>)}</dl>{data.entries.map(e=><div key={e.id}><p>{e.title} · 版本 {e.version} · {e.voided?'已作废':'有效'} · 未结 {money(e.remaining_minor)}</p>{e.settlements.map(s=><p key={s.id}>{s.paid_on} · {money(s.amount_minor)} · {s.reference} · {s.notes} · {s.voided?`作废：${s.void_reason}`:'有效'}</p>)}</div>)}</>}<Feedback error={error}/><div className="fin-actions"><button className="button secondary" disabled={loading||busy} onClick={()=>void reload(true)}>重新读取当前项目</button><button className="button secondary" disabled={!currentReady||loading||busy||!!retry} onClick={acknowledge}>核对后继续编辑</button></div></section>;}
}

undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
undefined
