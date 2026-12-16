'use client';

import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {useEffect, useState, type ReactNode} from 'react';
import {ArrowLeft, Check, FileCheck2, MessageSquare, RefreshCw, Save, Send, X} from 'lucide-react';
import {useWorkspace} from '../shell';
import {ConfirmDialog, DateText, Feedback, IconAction, Loading, LoadError} from '../ui';
import {useResource} from '@/lib/use-resource';
import {money, moneyInput} from '@/lib/brand-workflow';
import {channelLabels, contentLabels, contentUnits} from '@/lib/planning-domain';
import {cooperationListHref} from '@/lib/workspace-entry';
import {cooperationPermissions, cooperationStatus, eventLabels, latestQuote, quoteExpired, quoteInput, quoteUnit, quoteStatusLabels, statusLabels} from './domain';
import {useCooperationWrite} from './use-write';
import type {Cooperation, QuoteForm, QuoteOut, SharedMediaOut, SharedSku} from './types';
import './cooperations.css';
import {CooperationTermination} from './termination';
import {CooperationDisputes} from '../cooperation-disputes/cooperation-disputes';
import {QuoteLines,QuoteLinesEditor} from './quote-lines';
import type {SharedServiceSource} from './types';

type Command = {path: string; body: Record<string,unknown>; title: string; description: string; label: string; permission: 'respond' | 'submit' | 'revoke' | 'requestChanges' | 'confirm'};

export function CooperationDetailPage({id}: {id:string}) {
  const {workspace} = useWorkspace();
  return <Detail key={`${workspace.id}:${workspace.kind}:${workspace.role}:${id}`} id={id}/>;
}

function Detail({id}: {id:string}) {
  const {workspace} = useWorkspace();
  const base = `/workspaces/${encodeURIComponent(workspace.id)}/cooperations/${encodeURIComponent(id)}`;
  const resource = useResource<Cooperation>(base);
  const write = useCooperationWrite();
  const params = useSearchParams();
  const offset = Number(params.get('offset'));
  const listHref = cooperationListHref(workspace.id,Number.isSafeInteger(offset) && offset > 0 && offset % 24 === 0 ? offset : 0);
  const [command,setCommand] = useState<Command | null>(null);
  const [comment,setComment] = useState('');
  const [draft,setDraft] = useState<QuoteForm | null>(null);
  const [needsReview,setNeedsReview] = useState(false);
  const dirty = draft !== null;
  const [saved,setSaved] = useState(false);
  const [,tick] = useState(0);
  useEffect(()=>{const timer=setInterval(()=>tick(value=>value+1),30000);return ()=>clearInterval(timer);},[]);
  const value = resource.data;
  const creator = workspace.kind === 'creator';
  function replace(next: Cooperation) {
    if (!value || next.id !== value.id || next.brand_workspace_id !== value.brand_workspace_id || next.creator_workspace_id !== value.creator_workspace_id) {
      write.setError('合作记录与当前页面不一致，请刷新重试。');
      return false;
    }
    resource.replace(next);
    setCommand(null);
    return true;
  }
  function refresh() {
    write.setError(null);
    setSaved(false);
    setNeedsReview(dirty);
    resource.reload();
  }
  if (resource.loading || resource.error) return <section className="coop-page">
    <Link className="coop-back" href={listHref}><ArrowLeft size={16}/>返回合作邀请</Link>
    {resource.loading ? <Loading label="正在加载合作详情"/> : <LoadError message={resource.error!} retry={refresh}/>}
    {draft && <QuoteEditor form={draft} unit={quoteUnit(value?.shared_brief?.content_type ?? '')} title="保留的未保存方案" busy={false} readOnly/>}
  </section>;
  if (!value) return null;
  const status = cooperationStatus(value);
  const permissions = cooperationPermissions(workspace.kind,workspace.role,value);
  const quote = latestQuote(value.quotes);
  const brief = value.shared_brief;
  const unit = quoteUnit(brief?.content_type ?? '');
  const activeSharing = ['pending','accepted','confirmed'].includes(status);
  function prepare(permission: Command['permission'], path: string, body: Record<string,unknown>, title: string, description: string, label: string) {
    if (!permissions[permission] || write.busy || (permission === 'submit' && dirty)) return;
    write.setError(null);
    setSaved(false);
    setCommand({permission,path:`${base}/${path}`,body:{version:value!.version,...body},title,description:`「${value!.title}」：${description}`,label});
  }
  return <section className="coop-page">
    <Link className="coop-back" href={listHref}><ArrowLeft size={16}/>返回合作邀请</Link>
    <header className="coop-heading">
      <div><span className="brand-kicker">{creator ? value.brand_name : value.creator_name}</span><h1>{value.title}</h1>
        <div className="coop-detail-meta"><span className={`coop-status coop-status-${status}`}>{statusLabels[status]}</span><span>修订 {value.version}</span><span>需求版本 {value.brief_version}</span>{status === 'pending' && <span>有效至 <DateText value={value.expires_at}/></span>}</div>
      </div>
      <div className="coop-actions">
        <Link className="button secondary" aria-disabled={dirty||write.busy||Boolean(command)} title={dirty?'请先保存当前报价':'打开业务会话'} onClick={event=>{if(dirty||write.busy||command)event.preventDefault();}} href={`/app/${workspace.id}/messages?source_kind=cooperation&source_id=${value.id}`}><MessageSquare size={16}/>站内沟通</Link>
        <IconAction label="刷新合作详情" disabled={write.busy || Boolean(command)} onClick={refresh}><RefreshCw size={18}/></IconAction>
        {permissions.respond && <>
          <button className="button secondary" disabled={write.busy} onClick={()=>prepare('respond','respond',{decision:'declined'},'拒绝邀请','拒绝本次邀请并停止共享资料。','确认拒绝')}><X size={16}/>拒绝邀请</button>
          <button className="button primary" disabled={write.busy} onClick={()=>prepare('respond','respond',{decision:'accepted'},'接受邀请','接受后可保存方案并提交报价；此时尚未确认商业条款。','确认接受')}><Check size={16}/>接受邀请</button>
        </>}
        {permissions.revoke && <button className="button secondary" disabled={write.busy} onClick={()=>prepare('revoke','revoke',{},'撤销邀请','撤销本次合作邀请，停止共享资料及后续报价。','确认撤销')}>撤销邀请</button>}
      </div>
    </header>
    {status === 'confirmed' && <div className="coop-comment"><strong>已确认合作</strong><span>以下为原始需求与报价，当前约定见合作项目。</span>{value.project_id ? <div className="coop-actions"><Link className="text-link" href={`/app/${workspace.id}/projects/${value.project_id}`}>{creator?'进入制作项目':'查看合作项目'}</Link><Link className="text-link" href={`/app/${workspace.id}/cooperations/${value.id}/changes`}>合作变更</Link></div> : <span>合作约定已记录</span>}</div>}
    {status==='confirmed'&&<CooperationTermination key={base} base={base} role={workspace.role} kind={workspace.kind} title={value.title} onChanged={resource.reload}/>}
    <CooperationDisputes workspaceId={workspace.id} cooperationId={value.id}/>
    <div className="coop-detail-grid">
      <div>
        <section className="coop-section"><h2>共享需求</h2>
          {brief && activeSharing ? <dl className="coop-facts">
            <Fact label="内容目标" wide>{brief.objective}</Fact><Fact label="目标受众" wide>{brief.audience}</Fact>
            <Fact label="交付要求" wide>{brief.requirements}</Fact>
            <Fact label="渠道">{channelLabels[brief.channel as keyof typeof channelLabels] ?? brief.channel}</Fact>
            <Fact label="交付类型">{contentLabels[brief.content_type as keyof typeof contentLabels] ?? brief.content_type}</Fact>
            <Fact label="固定数量">{brief.quantity} {contentUnits[brief.content_type as keyof typeof contentUnits] ?? '份'}</Fact>
            <Fact label="需求交付日期">{brief.due_date}</Fact><Fact label="预算">{money(brief.budget_minor)}</Fact>
            {brief.service_source&&<Fact label="来源套餐（参考）" wide><strong>{brief.service_source.title}</strong><div>发布版本 {brief.service_source.version} · 基础参考价 {money(brief.service_source.base_amount_minor)}</div>{brief.service_source.selected_options.map(o=><div key={o.key}>{o.title}（{o.key}）：{money(o.amount_minor)}</div>)}</Fact>}
            {brief.product_facts && <><Fact label="商品名称" wide>{brief.product_facts.name}</Fact><Fact label="商品事实" wide>{brief.product_facts.description}</Fact>
              {brief.product_facts.sku && <Fact label="共享规格" wide><ProductParameters value={brief.product_facts.sku}/></Fact>}</>}
          </dl> : <p className="muted">共享已停止</p>}
        </section>
        {activeSharing && value.shared_media.length > 0 && <section className="coop-section"><h2>共享参考图</h2><div className="coop-media-grid">{value.shared_media.map(media=><SharedMedia key={`${media.id}:${value.version}`} media={media} base={base}/>)}</div></section>}
        {!creator && value.profile && <section className="coop-section"><h2>创作者档案</h2><dl className="coop-facts">
          <Fact label="名称" wide>{value.profile.name}</Fact><Fact label="专长" wide>{value.profile.specialty}</Fact><Fact label="简介" wide>{value.profile.bio}</Fact><Fact label="联系邮箱（自填）" wide>{value.profile.contact_email}</Fact>
        </dl></section>}
      </div>
      <div>
        <section className="coop-section"><h2>当前报价</h2>
          {status !== 'confirmed' && quoteExpired(quote) && <p className="notice" role="status">报价已过期，请由创作者修订后重新提交。</p>}
          {quote ? <QuoteSummary quote={quote} unit={unit}/> : <p className="muted">尚无报价</p>}
          {(permissions.saveDraft || draft) && <QuoteEditor source={brief?.service_source} form={draft ?? quoteForm(value,quote)} unit={unit} maximum={brief?.quantity} title={!permissions.saveDraft ? '保留的未保存方案' : quote?.status === 'changes_requested' ? '新一版方案' : '方案草稿'} busy={write.busy} readOnly={!permissions.saveDraft} needsReview={needsReview && dirty} onChange={form=>{setDraft(form);setSaved(false);}} onSave={form=>{
            if (!permissions.saveDraft || write.busy) return;
            try {
              const body = quoteInput({...form,quantity:form.quantity ?? ''},value.version,brief?.quantity);
              void write.write<Cooperation>(`${base}/quotes`,body,next=>{
                if (!replace(next)) return;
                setDraft(null);
                setNeedsReview(false);
                setSaved(true);
              });
            } catch (reason) { write.setError(reason instanceof Error ? reason.message : '请检查方案内容。'); }
          }}/>}
          {!command && <Feedback error={write.error} success={saved ? '方案草稿已保存' : null}/>}
          {permissions.submit && quote && <div className="coop-actions">
            <button className="button primary" disabled={write.busy || dirty} title={dirty ? '请先保存草稿' : undefined} onClick={()=>prepare('submit',`quotes/${quote.id}/submit`,{},'正式提交报价',`提交第 ${quote.sequence} 版报价 ${money(quote.amount_minor)}，承接 ${quote.quantity} ${unit}，交付日期 ${quote.due_date}。提交后条款不可直接修改。`,'确认提交')}><Send size={16}/>正式提交报价</button>
            {dirty && <span className="muted">请先保存草稿</span>}
          </div>}
          {permissions.requestChanges && quote && <div className="coop-form coop-review-form">
            <div className="field"><label htmlFor="cooperation-comment">修改意见</label><textarea id="cooperation-comment" value={comment} maxLength={4000} disabled={write.busy} onChange={event=>setComment(event.target.value)}/></div>
            <div className="coop-actions"><button className="button secondary" disabled={write.busy || !comment.trim()} onClick={()=>prepare('requestChanges',`quotes/${quote.id}/request-changes`,{comment:comment.trim()},'要求修改报价',`退回第 ${quote.sequence} 版报价，修改意见：${comment.trim()}。对方需保存并提交下一版。`,'确认退改')}>要求修改报价</button>
              <button className="button primary" disabled={write.busy || !permissions.confirm} onClick={()=>prepare('confirm',`quotes/${quote.id}/confirm`,{quote_version:quote.version,brief_version:value.brief_version},'确认报价并立项',`按需求版本 ${value.brief_version}，确认第 ${quote.sequence} 版报价 ${money(quote.amount_minor)}，承接 ${quote.quantity} ${unit}，交付日期 ${quote.due_date}，包含修改 ${quote.revision_limit} 次，并创建合作项目。`,'确认立项')}><FileCheck2 size={16}/>确认报价并立项</button>
            </div>
          </div>}
        </section>
        <section className="coop-section coop-history"><h2>报价历史</h2>
          {value.quotes.length ? [...value.quotes].sort((a,b)=>b.sequence-a.sequence).map(item=><details key={item.id}><summary>第 {item.sequence} 版 · 承接 {item.quantity} {unit} · {money(item.amount_minor)} · {quoteStatusLabels[item.status]}</summary><QuoteSummary quote={item} unit={unit}/></details>) : <p className="muted">暂无报价记录</p>}
        </section>
        <section className="coop-section"><h2>合作动态</h2>
          {value.events.length ? <ol className="coop-events">{value.events.map(event=><li key={event.id}><div>{eventLabels[event.action] ?? '合作更新'}<span className="muted">{event.actor_name}</span></div><DateText value={event.created_at}/></li>)}</ol> : <p className="muted">暂无动态</p>}
        </section>
      </div>
    </div>
    <ConfirmDialog open={Boolean(command)} onOpenChange={open=>{if(!open){setCommand(null);write.setError(null);}}} title={command?.title ?? ''} description={command?.description ?? ''} confirmLabel={command?.label ?? '确认'} busy={write.busy} error={write.error} onConfirm={()=>{
      if (!command || !permissions[command.permission] || command.body.version !== value.version || (command.permission === 'submit' && dirty)) {write.setError('当前状态已变化或方案尚未保存，请关闭后核对。');return;}
      void write.write<Cooperation>(command.path,command.body,replace);
    }}/>
  </section>;
}

function Fact({label,wide=false,children}: {label:string;wide?:boolean;children:ReactNode}) {
  return <div className={wide ? 'coop-wide' : undefined}><dt>{label}</dt><dd>{children === '' || children == null ? '未填写' : children}</dd></div>;
}

function QuoteSummary({quote,unit}: {quote:QuoteOut;unit:string}) {
  return <>
    <QuoteLines items={quote.line_items}/>
    <dl className="coop-facts"><Fact label="报价有效至">{quote.valid_until ? new Date(quote.valid_until).toLocaleString('zh-CN',{hour12:false}) : '未设置'}</Fact></dl>
    <div className="coop-quote-heading"><div><strong className="coop-quote-amount">{money(quote.amount_minor)}</strong><span className="coop-quote-revision">第 {quote.sequence} 版 · 修订 {quote.version}</span></div><span className="coop-status">{quoteStatusLabels[quote.status]}</span></div>
    {quote.comment && <div className="coop-comment"><strong>修改意见</strong>{quote.comment}</div>}
    <dl className="coop-facts"><Fact label="承接数量">{quote.quantity} {unit}</Fact><Fact label="交付日期">{quote.due_date}</Fact><Fact label="包含修改次数">{quote.revision_limit}</Fact><Fact label="方案说明" wide>{quote.scope}</Fact><Fact label="报价备注" wide>{quote.notes}</Fact><Fact label="记录人">{quote.created_by_name}</Fact>{quote.submitted_at && <Fact label="提交时间"><DateText value={quote.submitted_at}/></Fact>}</dl>
  </>;
}

function quoteForm(cooperation:Cooperation,quote?:QuoteOut):QuoteForm {
  const expiry = new Date(quote?.valid_until && !quoteExpired(quote) ? quote.valid_until : Date.now()+7*86400000);
  const localExpiry = new Date(expiry.getTime()-expiry.getTimezoneOffset()*60000).toISOString().slice(0,16);
  return {line_items:quote?.line_items??[],valid_until:localExpiry,quantity:String(quote?.quantity ?? cooperation.shared_brief?.quantity ?? ''),amount:moneyInput(quote?.amount_minor ?? cooperation.shared_brief?.budget_minor ?? 0),due_date:quote?.due_date ?? cooperation.shared_brief?.due_date ?? '',scope:quote?.scope ?? '',revision_limit:String(quote?.revision_limit ?? 1),notes:quote?.notes ?? ''};
}

function QuoteEditor({form,title,busy,unit,source,maximum=999,readOnly=false,needsReview=false,onSave,onChange}: {form:QuoteForm;title:string;busy:boolean;unit:string;source?:SharedServiceSource|null;maximum?:number;readOnly?:boolean;needsReview?:boolean;onSave?:(form:QuoteForm)=>void;onChange?:(form:QuoteForm)=>void}) {
  function update(key:keyof QuoteForm,value:string) {if (!readOnly && !busy) onChange?.({...form,[key]:value});}
  return <form className="coop-form coop-quote-editor" onSubmit={event=>{event.preventDefault();if(!readOnly && !busy)onSave?.(form);}}>
    <h2>{title}</h2>
    {readOnly ? <div className="notice" role="status">未保存方案已保留，当前仅可查看和复制。</div> : needsReview && <div className="notice" role="status">已保留未保存方案，请核对最新报价后保存。</div>}
    <fieldset disabled={busy}>
      <div className="field"><label htmlFor="quote-quantity">承接数量（{unit}）</label><input id="quote-quantity" type="number" min={1} max={maximum} step={1} required readOnly={readOnly} value={form.quantity ?? ''} onChange={event=>update('quantity',event.target.value)}/></div>
      <div className="field"><label htmlFor="quote-amount">报价金额（元）</label><input id="quote-amount" inputMode="decimal" required readOnly={readOnly} maxLength={12} value={form.amount} onChange={event=>update('amount',event.target.value)}/></div>
      <div className="field"><label htmlFor="quote-date">交付日期</label><input id="quote-date" type="date" required readOnly={readOnly} value={form.due_date} onChange={event=>update('due_date',event.target.value)}/></div>
      <div className="field"><label htmlFor="quote-valid-until">报价有效至</label><input id="quote-valid-until" type="datetime-local" required readOnly={readOnly} value={form.valid_until ?? ''} onChange={event=>update('valid_until',event.target.value)}/></div>
      <QuoteLinesEditor items={form.line_items} source={source} disabled={readOnly||busy} onChange={(line_items,amount)=>{if(!readOnly&&!busy)onChange?.({...form,line_items,...(amount!==undefined?{amount}:{})});}} onAmount={amount=>update('amount',amount)}/>
      <div className="field coop-wide"><label htmlFor="quote-scope">方案说明</label><textarea id="quote-scope" required readOnly={readOnly} maxLength={4000} value={form.scope} onChange={event=>update('scope',event.target.value)}/></div>
      <div className="field"><label htmlFor="quote-revision">包含修改次数</label><input id="quote-revision" type="number" min={0} max={99} step={1} required readOnly={readOnly} value={form.revision_limit} onChange={event=>update('revision_limit',event.target.value)}/></div>
      <div className="field coop-wide"><label htmlFor="quote-notes">报价备注</label><textarea id="quote-notes" readOnly={readOnly} maxLength={4000} value={form.notes} onChange={event=>update('notes',event.target.value)}/></div>
    </fieldset>
    {!readOnly && <div className="coop-actions"><button className="button secondary" type="submit" disabled={busy}><Save size={16}/>{busy ? '保存中...' : '保存方案草稿'}</button></div>}
  </form>;
}

function SharedMedia({media,base}: {media:SharedMediaOut;base:string}) {
  const [failed,setFailed] = useState(false);
  const [attempt,setAttempt] = useState(0);
  const src = `/api/v1${base}/media/${encodeURIComponent(media.id)}${attempt ? `?retry=${attempt}` : ''}`;
  return <figure className="coop-media">
    {failed ? <div className="coop-media-error"><span>参考图暂不可用</span><button className="button secondary" onClick={()=>{setFailed(false);setAttempt(value=>value+1);}}>重试图片</button></div> : <a href={src} target="_blank" rel="noreferrer" aria-label={`查看参考图：${media.filename}`}><img src={src} alt={media.filename} width={media.width || 800} height={media.height || 600} loading="lazy" decoding="async" onError={()=>setFailed(true)}/></a>}
    <figcaption>{media.filename}</figcaption>
  </figure>;
}

function ProductParameters({value}: {value:SharedSku}) {
  return <>{value.parameters.map((parameter,index)=><div key={`${parameter.key}:${index}`}>{parameter.key}：{parameter.value}{parameter.unit ? ` ${parameter.unit}` : ''}</div>)}</>;
}
