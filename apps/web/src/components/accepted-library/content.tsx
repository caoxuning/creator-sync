import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Archive,ArrowLeft,ChevronLeft,ChevronRight,Download,FileImage,Plus,RefreshCw} from 'lucide-react';
import {ConfirmDialog,Feedback,Loading} from '../ui';
import {tablistKeyDown} from '../../lib/tablist';
import {LibraryCommand,libraryAsset,libraryReuse,LibraryHttpError,LibraryTransport,libraryCategories,libraryChannels,libraryPermissions,libraryStatuses,libraryTargetAllowed} from './domain';
import type {LibraryAssetOut,LibraryPage,LibraryReuseOut,LibraryRevisionOut,LibrarySourceOut,LibraryTargetOut} from './types';

type LibraryProps={base:string;role:string;userId:string;kind:string;target:{kind:string;id:string}|null;reuseId?:string;assetId?:string;scopeActive:()=>boolean};
type LibraryMode='register'|'edit'|'reuse'|'approved'|'rejected'|'cancel'|'archive';
type LibraryDraft={title:string;category:LibraryAssetOut['category'];tags:string;usage_scope:string;channels:string[];rights:boolean;source:string;target:string;purpose:string;reason:string;confirmed:boolean};
type LibraryProposal={command:LibraryCommand;method:string;label:string;description:string};
const emptyDraft=():LibraryDraft=>({title:'',category:'photography',tags:'',usage_scope:'',channels:[],rights:false,source:'',target:'',purpose:'',reason:'',confirmed:false});
const channelName=(v:string)=>libraryChannels[v as keyof typeof libraryChannels]??v;
const date=(v:string)=>new Date(v).toLocaleString('zh-CN');
const aborted=(e:unknown)=>e instanceof Error&&e.name==='AbortError';

function libraryPage<T>(v:LibraryPage<T>){if(!v||!Array.isArray(v.items)||!Number.isSafeInteger(v.total)||v.total<0)throw Error('列表响应不完整，请重新读取。');return v;}

function LibraryPreview({asset,base,transport}:{asset:LibraryAssetOut;base:string;transport:LibraryTransport}){
 const [url,setUrl]=useState(''),[failed,setFailed]=useState(false);
 useEffect(()=>{let active=true,blobUrl='';setUrl('');setFailed(false);
  if(asset.preview_url)void transport.read<Blob>(`${base}/assets/${encodeURIComponent(asset.id)}/preview/0`,{},true).then(blob=>{if(!active||transport.expired||!transport.active())return;blobUrl=URL.createObjectURL(blob);setUrl(blobUrl);},e=>{if(active&&!aborted(e))setFailed(true);});
  return()=>{active=false;if(blobUrl)URL.revokeObjectURL(blobUrl);};
 },[asset.id,asset.version,asset.preview_url,base,transport]);
 return <div className="LibraryPreview">{url?<img src={url} alt={asset.title} decoding="async" onError={()=>{setFailed(true);setUrl('');}}/>:<span><FileImage size={26} aria-hidden="true"/>{failed?'预览不可用':asset.preview_url?'读取预览…':'无图片预览'}</span>}</div>;
}

export function LibraryContent({base,role,userId,kind,target,reuseId='',assetId='',scopeActive}:LibraryProps){
 const active=useRef(scopeActive);active.current=scopeActive;
 const routedReuse=useRef('');
 const routedAsset=useRef('');
 const live=useRef(true),expiredRef=useRef(false),latch=useRef(false),ticket=useRef(0),detailTicket=useRef(0),optionTicket=useRef(0),editor=useRef<HTMLDivElement>(null);
 const [expired,setExpired]=useState(false),[tab,setTab]=useState<'assets'|'reuses'>('assets'),[q,setQ]=useState(''),[category,setCategory]=useState(''),[archived,setArchived]=useState(false),[status,setStatus]=useState(''),[offset,setOffset]=useState(0);
 const [context,setContext]=useState(target),[assets,setAssets]=useState<LibraryPage<LibraryAssetOut>>({items:[],total:0}),[reuses,setReuses]=useState<LibraryPage<LibraryReuseOut>>({items:[],total:0});
 const [asset,setAsset]=useState<LibraryAssetOut|null>(null),[reuse,setReuse]=useState<LibraryReuseOut|null>(null),[history,setHistory]=useState<LibraryPage<LibraryRevisionOut>>({items:[],total:0}),[historyOffset,setHistoryOffset]=useState(0);
 const historyTicket=useRef(0),historyAsset=useRef(asset?.id);historyAsset.current=asset?.id;
 const [mode,setMode]=useState<LibraryMode|null>(null),[draft,setDraft]=useState(emptyDraft),[dirty,setDirty]=useState(false),[sources,setSources]=useState<LibraryPage<LibrarySourceOut>>({items:[],total:0}),[sourceOffset,setSourceOffset]=useState(0),[targets,setTargets]=useState<LibraryPage<LibraryTargetOut>>({items:[],total:0}),[targetOffset,setTargetOffset]=useState(0),[targetKind,setTargetKind]=useState<'project'|'plan_item'>('project');
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[proposal,setProposal]=useState<LibraryProposal|null>(null),[replay,setReplay]=useState<LibraryProposal|null>(null),[blocked,setBlocked]=useState(false),[reconciled,setReconciled]=useState(false),[leaving,setLeaving]=useState<(()=>void)|null>(null);
 const {manage,apply}=libraryPermissions(role,userId,reuse??undefined);
 const [transport]=useState(()=>new LibraryTransport(()=>live.current&&active.current()&&!expiredRef.current,()=>{
  expiredRef.current=true;latch.current=false;setBusy(false);setLoading(false);setExpired(true);setAsset(null);setReuse(null);setAssets({items:[],total:0});setReuses({items:[],total:0});setHistory({items:[],total:0});setSources({items:[],total:0});setTargets({items:[],total:0});setMode(null);setDraft(emptyDraft());setProposal(null);setReplay(null);setDirty(false);setBlocked(false);setLeaving(null);setError('当前内容或权限已失效，私有数据已清空。');
 }));
 useLayoutEffect(()=>{live.current=true;transport.expired=false;const expire=()=>{if(live.current&&active.current()&&!expiredRef.current){transport.dispose();transport.denied();}};window.addEventListener('bcp:unauthenticated',expire);return()=>{live.current=false;transport.dispose();window.removeEventListener('bcp:unauthenticated',expire);};},[transport]);
 const isLive=()=>live.current&&active.current()&&!expiredRef.current;
 useLayoutEffect(()=>{if(mode&&editor.current){editor.current.scrollIntoView({block:'start'});editor.current.querySelector<HTMLElement>('input:not([disabled]),select:not([disabled]),textarea:not([disabled])')?.focus({preventScroll:true});}},[mode]);
 const report=(e:unknown)=>{if(isLive()&&!aborted(e))setError(e instanceof LibraryHttpError?`操作未完成：${e.code}`:e instanceof Error?e.message:'操作未完成。');};
 const refresh=useCallback(async()=>{
  const n=++ticket.current;setLoading(true);
  const params=new URLSearchParams({limit:'24',offset:String(offset)});
  if(tab==='assets'){params.set('q',q);if(category)params.set('category',category);params.set('archived',String(archived));}
  else {if(status)params.set('status',status);if(context){params.set('target_kind',context.kind);params.set('target_id',context.id);}}
  try{const result=libraryPage(await transport.read<LibraryPage<LibraryAssetOut|LibraryReuseOut>>(`${base}/${tab}?${params}`));result.items.forEach(v=>tab==='assets'?libraryAsset(v):libraryReuse(v));if(n===ticket.current&&isLive()){if(tab==='assets')setAssets(result as LibraryPage<LibraryAssetOut>);else setReuses(result as LibraryPage<LibraryReuseOut>);}}
  catch(e){report(e);return false;}finally{if(n===ticket.current&&isLive())setLoading(false);}
  return n===ticket.current&&isLive();
 },[base,tab,q,category,archived,status,offset,context?.id,context?.kind,transport]);
 useEffect(()=>{void refresh();const reload=()=>void refresh();window.addEventListener('bcp:library-refresh',reload);return()=>window.removeEventListener('bcp:library-refresh',reload);},[refresh]);
 const guard=useCallback((action:()=>void)=>{if(latch.current)return;if(dirty||replay||proposal){setLeaving(()=>action);return;}action();},[dirty,replay,proposal]);
 const guardRef=useRef(guard);guardRef.current=guard;
 useEffect(()=>{const signature=`${target?.kind??''}:${target?.id??''}`;if(signature!==`${context?.kind??''}:${context?.id??''}`)guardRef.current(()=>{setContext(target);setOffset(0);});},[target?.kind,target?.id]);
 useEffect(()=>{if(reuseId&&routedReuse.current!==reuseId)guardRef.current(()=>{setTab('reuses');setOffset(0);void inspectReuse(reuseId);});},[base,reuseId]);
 useEffect(()=>{
  if(assetId&&routedAsset.current!==assetId){guardRef.current(()=>{routedAsset.current=assetId;setTab('assets');setOffset(0);void inspectAsset(assetId);});return()=>{if(routedAsset.current===assetId)routedAsset.current='';detailTicket.current++;};}
  else if(!assetId&&routedAsset.current&&!reuseId)guardRef.current(()=>{routedAsset.current='';detailTicket.current++;setAsset(null);setReuse(null);setHistory({items:[],total:0});});
 },[base,assetId,reuseId]);
 useEffect(()=>{
  if(expired||!(dirty||replay||proposal||busy))return;
  const unload=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
  const navigation=(e:Event)=>{e.preventDefault();const detail=(e as CustomEvent<{href:string;proceed:()=>void}>).detail;if(!latch.current)setLeaving(()=>detail.proceed??(()=>location.assign(detail.href)));};
  const click=(e:MouseEvent)=>{const a=e.target instanceof Element?e.target.closest('a'):null;if(!a||a.hasAttribute('download')||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();e.stopImmediatePropagation();if(!latch.current)setLeaving(()=>()=>location.assign(a.href));};
  window.addEventListener('beforeunload',unload);window.addEventListener('bcp:before-navigation',navigation);document.addEventListener('click',click,true);
  return()=>{window.removeEventListener('beforeunload',unload);window.removeEventListener('bcp:before-navigation',navigation);document.removeEventListener('click',click,true);};
 },[dirty,replay,proposal,busy,expired]);
 function reuseIdentity(id:string){routedReuse.current=id;const url=new URL(location.href);if(id)url.searchParams.set('reuse_id',id);else url.searchParams.delete('reuse_id');if(url.pathname===`/app/${base.split('/')[2]}/library`)window.history.replaceState(null,'',url.pathname+url.search+url.hash);}
 function assetIdentity(id:string){routedAsset.current=id;const url=new URL(location.href);if(id)url.searchParams.set('asset',id);else url.searchParams.delete('asset');if(url.pathname===`/app/${base.split('/')[2]}/library`)window.history.replaceState(null,'',url.pathname+url.search+url.hash);}
 function closeDetail(){setAsset(null);setReuse(null);setHistory({items:[],total:0});detailTicket.current++;reuseIdentity('');assetIdentity('');}
 async function readHistory(offset:number){
  if(!asset)return;
  const id=asset.id,entity=detailTicket.current,read=++historyTicket.current;
  const options={active:()=>isLive()&&detailTicket.current===entity&&historyTicket.current===read&&historyAsset.current===id};
  try{const value=libraryPage(await transport.read<LibraryPage<LibraryRevisionOut>>(`${base}/assets/${encodeURIComponent(id)}/history?limit=24&offset=${offset}`,options));if(options.active()){setHistory(value);setHistoryOffset(offset);}}
  catch(error){if(options.active())report(error);}
 }
 async function inspectAsset(id:string){const n=++detailTicket.current,options={active:()=>isLive()&&n===detailTicket.current};setAsset(null);setReuse(null);setHistory({items:[],total:0});setError('');try{const value=await transport.read<LibraryAssetOut>(`${base}/assets/${encodeURIComponent(id)}`,options);libraryAsset(value);if(!options.active())return;const revisions=libraryPage(await transport.read<LibraryPage<LibraryRevisionOut>>(`${base}/assets/${encodeURIComponent(id)}/history?limit=24&offset=0`,options));if(options.active()){setAsset(value);setReuse(null);setHistory(revisions);setHistoryOffset(0);reuseIdentity('');assetIdentity(id);}}catch(e){if(options.active())report(e);}}
 async function inspectReuse(id:string){const n=++detailTicket.current;try{const value=await transport.read<LibraryReuseOut>(`${base}/reuses/${encodeURIComponent(id)}`);libraryReuse(value);const a=await transport.read<LibraryAssetOut>(`${base}/assets/${encodeURIComponent(value.asset_id)}`);libraryAsset(a);if(isLive()&&n===detailTicket.current){setReuse(value);setAsset(a);assetIdentity('');reuseIdentity(value.id);}}catch(e){if(isLive()&&n===detailTicket.current)report(e);}}
 async function loadOptions(){
  const n=++optionTicket.current,options={active:()=>n===optionTicket.current&&isLive()};
  if(mode==='register'){const value=libraryPage(await transport.read<LibraryPage<LibrarySourceOut>>(`${base}/sources?limit=24&offset=${sourceOffset}`,options));if(options.active())setSources(value);}
  if(mode==='reuse'){const value=libraryPage(await transport.read<LibraryPage<LibraryTargetOut>>(`${base}/targets?kind=${targetKind}&limit=24&offset=${targetOffset}`,options));if(options.active())setTargets(value);}
 }
 useEffect(()=>{if(!mode)return;let current=true;void loadOptions().catch(e=>{if(current)report(e);});return()=>{current=false;optionTicket.current++;};},[mode,sourceOffset,targetOffset,targetKind]);
 function begin(next:LibraryMode){guard(()=>{optionTicket.current++;setMode(next);setDirty(false);setError('');setProposal(null);setReplay(null);setBlocked(false);setReconciled(false);setSourceOffset(0);setTargetOffset(0);setDraft(next==='edit'&&asset?{...emptyDraft(),title:asset.title,category:asset.category,tags:asset.tags.join(', '),usage_scope:asset.usage_scope,channels:[...asset.allowed_channels]}:emptyDraft());});}
 function change(patch:Partial<LibraryDraft>){setDraft(d=>({...d,...patch}));setDirty(true);setError('');}
 function closeForm(){guard(()=>{setMode(null);setDirty(false);setDraft(emptyDraft());setProposal(null);setReplay(null);setBlocked(false);});}
 function propose(){
  if(!mode||latch.current||blocked||replay)return;setError('');
  try{
   let path='',method='POST',body:Record<string,unknown>={},create=false,description='';
   if(mode==='register'||mode==='edit'){
    const tags=draft.tags.split(',').map(t=>t.trim()).filter(Boolean);if(!draft.title.trim()||draft.title.length>120||!draft.usage_scope.trim()||draft.usage_scope.length>1000||!draft.channels.length||tags.length>10||tags.some(t=>t.length>40))throw Error('请填写成果名称、使用范围和渠道，并检查标签长度。');
    body={title:draft.title.trim(),category:draft.category,tags,usage_scope:draft.usage_scope.trim(),allowed_channels:draft.channels};
    if(mode==='register'){if(!manage||!sources.items.some(s=>s.submission_id===draft.source&&!s.registered_asset_id)||!draft.rights)throw Error('请选择未登记的正式验收来源并确认使用权。');path='/assets';create=true;body={...body,request_id:crypto.randomUUID(),submission_id:draft.source,rights_confirmed:true};}
    else {
     if(!manage||!asset)throw Error('当前成果不可编辑。');
     const scopeChanged=asset.usage_scope!==body.usage_scope,channelsChanged=asset.allowed_channels.toSorted().join()!==draft.channels.toSorted().join(),policy=scopeChanged||channelsChanged;
     if(policy&&!draft.rights)throw Error('修改政策前请确认使用权。');
     path=`/assets/${asset.id}`;method='PATCH';
     body={version:asset.version,title:body.title,category:body.category,tags:body.tags,...(scopeChanged?{usage_scope:body.usage_scope}:{}),...(channelsChanged?{allowed_channels:body.allowed_channels}:{}),...(policy?{rights_confirmed:true}:{})};
    }
    description=`${draft.title}；来源 ${mode==='register'?draft.source:asset?.submission_id}；使用范围：${draft.usage_scope}；渠道：${draft.channels.map(channelName).join('、')}。登记不会公开发布原文件。`;
   }else if(mode==='reuse'){
    const t=targets.items.find(t=>t.id===draft.target);if(!apply||!asset||asset.archived||!t||!libraryTargetAllowed(asset,t))throw Error('目标品牌、商品或渠道不符合当前登记政策。');if(!draft.purpose.trim()||draft.purpose.length>1000)throw Error('请填写 1 至 1000 字的复用用途。');
    path='/reuses';create=true;body={request_id:crypto.randomUUID(),asset_id:asset.id,asset_version:asset.version,target_kind:t.kind,target_id:t.id,target_version:t.version,channel:t.channel,purpose:draft.purpose.trim()};description=`${asset.title} → ${t.title}（版本 ${t.version}）；渠道 ${channelName(t.channel)}；用途：${draft.purpose}。申请不会自动批准或改变目标进度。`;
   }else if(mode==='archive'){
    if(!manage||!asset)throw Error('当前成果不可管理。');path=`/assets/${asset.id}`;method='PATCH';body={version:asset.version,archived:!asset.archived};description=`${asset.archived?'恢复':'归档'}「${asset.title}」；保留正式来源及历史用途，不改验收数量。`;
   }else{
    if(!reuse||!asset||reuse.status!=='pending')throw Error('用途已不处于待审批状态。');if(!draft.reason.trim()||draft.reason.length>1000)throw Error('请填写办理原因。');
    if(mode==='cancel'){if(!libraryPermissions(role,userId,reuse).cancel)throw Error('仅可取消本人待审批申请。');path=`/reuses/${reuse.id}/cancel`;body={version:reuse.version,reason:draft.reason.trim()};}
    else {if(!manage||asset.archived)throw Error('当前成果不可审批。');if(mode==='approved'&&(!draft.confirmed||!reuse.scope_current))throw Error('请重新核对用途及当前范围。');path=`/reuses/${reuse.id}/decision`;body={version:reuse.version,asset_version:asset.version,decision:mode,reason:draft.reason.trim(),...(mode==='approved'?{scope_confirmed:true}:{})};}
    description=`${mode==='cancel'?'取消':mode==='approved'?'批准':'拒绝'}「${reuse.asset_title} → ${reuse.target_title}」；用途：${reuse.purpose}；使用范围：${reuse.usage_scope}；渠道：${channelName(reuse.channel)}；原因：${draft.reason}。`;
   }
   setProposal({command:new LibraryCommand(base+path,body,create),method,label:mode==='register'?'登记成果':mode==='edit'?'修订成果政策':mode==='reuse'?'申请复用':mode==='archive'?'变更归档状态':mode==='cancel'?'取消申请':mode==='approved'?'批准复用':'拒绝复用',description});
  }catch(e){report(e);}
 }
 async function reconcile(){
  setReconciled(false);try{if(!await refresh())throw Error('当前列表未能重新读取，草稿保留。');if(asset){const a=await transport.read<LibraryAssetOut>(`${base}/assets/${asset.id}`);libraryAsset(a);if(isLive())setAsset(a);}if(reuse){const r=await transport.read<LibraryReuseOut>(`${base}/reuses/${reuse.id}`);libraryReuse(r);if(isLive())setReuse(r);}await loadOptions();if(isLive())setReconciled(true);}catch(e){report(e);}
 }
 async function execute(){
  const p=proposal;if(!p||!p.command.canSend||latch.current||!isLive())return;
  latch.current=true;setBusy(true);setError('');
  try{const value=await transport.read<unknown>(p.command.path,{method:p.method,json:p.command.json});const result=p.command.path.includes('/reuses')?libraryReuse(value):libraryAsset(value);if(!isLive())return;setProposal(null);setReplay(null);setMode(null);setDirty(false);setDraft(emptyDraft());setNotice('成果目录记录已更新。');await refresh();if(p.command.path.includes('/reuses'))await inspectReuse(result.id);else await inspectAsset(result.id);}
  catch(e){if(!isLive()||aborted(e))return;p.command.fail(e instanceof LibraryHttpError?e.status:0);setProposal({...p});if(p.command.state==='unknown'){setReplay(p);setError('结果未知，仅可重试完全相同的原请求。');}else if(p.command.state==='conflict'||p.command.state==='blocked'){setBlocked(true);setError('当前版本或范围已变化，本次确认停用；草稿保留，请重读并显式核对。');void reconcile();}else report(e);}
  finally{if(isLive()){latch.current=false;setBusy(false);}}
 }
 async function download(){if(!reuse?.can_download||reuse.status!=='approved'||latch.current)return;latch.current=true;setBusy(true);try{const blob=await transport.read<Blob>(`${base}/reuses/${encodeURIComponent(reuse.id)}/download`,{},true);if(!isLive())return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='accepted-assets.zip';a.click();URL.revokeObjectURL(url);setNotice('用途包已下载。');}catch(e){report(e);}finally{if(isLive()){latch.current=false;setBusy(false);}}}
 const total=tab==='assets'?assets.total:reuses.total;
 const labels:Record<LibraryMode,string>={register:'登记成果',edit:'修订成果政策',reuse:'申请复用',approved:'批准复用',rejected:'拒绝复用',cancel:'取消申请',archive:'归档与恢复'};
 return <section className="LibraryRoot">
  <header className="LibraryHeader"><div><h1>成果资产</h1><p>正式验收 · 本方登记 · 用途审批</p></div><div className="LibraryActions">{manage&&!expired&&<button className="button primary" disabled={busy} onClick={()=>begin('register')}><Plus aria-hidden="true" size={16}/>登记成果</button>}<button className="icon-button" title="刷新成果目录" aria-label="刷新成果目录" disabled={busy||expired} onClick={()=>guard(()=>void refresh())}><RefreshCw aria-hidden="true" size={18}/></button></div></header>
  <Feedback error={error}/><Feedback success={notice}/>
  {!expired&&<>
   <div className="LibraryTabs" role="tablist" aria-label="成果目录视图" onKeyDown={tablistKeyDown}>{(['assets','reuses'] as const).map(t=><button role="tab" aria-selected={tab===t} disabled={busy} key={t} onClick={()=>guard(()=>{setTab(t);setOffset(0);closeDetail();})}>{t==='assets'?'已登记成果':'复用记录'}</button>)}</div>
   <div className="LibraryToolbar">{tab==='assets'?<><label>搜索成果<input aria-label="搜索成果" value={q} disabled={busy} onChange={e=>{const v=e.target.value;guard(()=>{setQ(v);setOffset(0);});}}/></label><label>类别<select aria-label="类别" value={category} disabled={busy} onChange={e=>{const v=e.target.value;guard(()=>{setCategory(v);setOffset(0);});}}><option value="">全部类别</option>{Object.entries(libraryCategories).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label><label className="LibraryCheck"><input type="checkbox" checked={archived} disabled={busy} onChange={e=>{const v=e.target.checked;guard(()=>{setArchived(v);setOffset(0);});}}/>已归档</label></>:<><label>审批状态<select value={status} disabled={busy} onChange={e=>{const v=e.target.value;guard(()=>{setStatus(v);setOffset(0);});}}><option value="">全部状态</option>{Object.entries(libraryStatuses).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>{context&&<span>目标 {context.id}<button onClick={()=>guard(()=>{setContext(null);setOffset(0);})}>清除目标筛选</button></span>}</>}</div>
   {loading&&<Loading label="读取成果目录"/>}
   {tab==='assets'?<div className="LibraryGrid">{assets.items.map(a=><article className="LibraryItem" key={a.id}><LibraryPreview asset={a} base={base} transport={transport}/><div className="LibraryItemBody"><span className="LibraryMeta">{libraryCategories[a.category]} · 验收 V{a.sequence}{a.archived?' · 已归档':''}</span><h2>{a.title}</h2><p>{a.usage_scope}</p><p>{a.allowed_channels.map(channelName).join(' / ')}</p><button className="button secondary" disabled={busy} aria-label={`查看 ${a.title}`} onClick={()=>guard(()=>void inspectAsset(a.id))}>查看详情</button></div></article>)}</div>:<div className="LibraryRows">{reuses.items.map(r=><article key={r.id}><div><h2>{r.asset_title}</h2><p>{r.target_title} · {channelName(r.channel)} · {libraryStatuses[r.status]}</p><p>{r.purpose}</p></div><button className="button secondary" disabled={busy} aria-label={`查看用途 ${r.target_title}`} onClick={()=>guard(()=>void inspectReuse(r.id))}>查看用途</button></article>)}</div>}
   {!loading&&total===0&&<p className="LibraryEmpty"><Archive size={26} aria-hidden="true"/>{tab==='assets'?'暂无已登记成果':'暂无复用记录'}</p>}
   <div className="LibraryPagination"><span>共 {total} 条 · 第 {Math.floor(offset/24)+1} 页</span><button className="icon-button" aria-label={`上一页${tab==='assets'?'成果':'用途'}`} title="上一页" disabled={busy||offset===0} onClick={()=>guard(()=>setOffset(v=>Math.max(0,v-24)))}><ChevronLeft aria-hidden="true" size={18}/></button><button className="icon-button" aria-label={`下一页${tab==='assets'?'成果':'用途'}`} title="下一页" disabled={busy||offset+24>=total} onClick={()=>guard(()=>setOffset(v=>v+24))}><ChevronRight aria-hidden="true" size={18}/></button></div>
   {asset&&<section className="LibraryDetail" aria-label="成果完整详情"><div className="LibraryHeader"><h2>{asset.title}</h2><button className="icon-button" aria-label="关闭成果详情" title="返回列表" onClick={()=>guard(closeDetail)}><ArrowLeft aria-hidden="true" size={18}/></button></div><dl><dt>登记状态</dt><dd>{asset.archived?'已归档':'有效'} · 修订 V{asset.version}</dd><dt>正式验收来源</dt><dd>{asset.submission_id}</dd><dt>来源项目 / 任务</dt><dd>{asset.source_project_id} / {asset.source_task_id}</dd><dt>验收版本 / 时间</dt><dd>V{asset.sequence} · {date(asset.accepted_at)}</dd><dt>品牌 / 商品</dt><dd>{asset.brand_id} / {asset.product_id??'无关联商品'}</dd><dt>类别 / 内容类型</dt><dd>{libraryCategories[asset.category]} / {asset.content_type}</dd><dt>标签</dt><dd>{asset.tags.join('、')||'无'}</dd><dt>使用范围</dt><dd>{asset.usage_scope}</dd><dt>允许渠道</dt><dd>{asset.allowed_channels.map(channelName).join('、')}</dd><dt>政策摘要</dt><dd>{asset.policy_hash}</dd><dt>资源数</dt><dd>{asset.resource_count}</dd><dt>登记 / 更新时间</dt><dd>{date(asset.created_at)} / {date(asset.updated_at)}</dd></dl>
    <div className="LibraryActions">{apply&&!asset.archived&&<button className="button primary" disabled={busy} onClick={()=>begin('reuse')}>申请复用</button>}{manage&&<><button className="button secondary" disabled={busy} onClick={()=>begin('edit')}>修订成果政策</button><button className="button secondary" disabled={busy} onClick={()=>begin('archive')}><Archive aria-hidden="true" size={16}/>{asset.archived?'恢复成果':'归档成果'}</button></>}</div>
    {!reuse&&<><h3>修订记录</h3>{history.items.map(h=><div className="LibraryRevision" key={h.version}><strong>V{h.version} · {h.title}</strong><span>{h.actor_name} · {date(h.created_at)}</span><p>{h.usage_scope}</p><p>{h.allowed_channels.map(channelName).join('、')} · {libraryCategories[h.category]} · {h.tags.join('、')}</p><small>{h.policy_hash}</small></div>)}<div className="LibraryActions">{[Math.max(0,historyOffset-24),historyOffset+24].map((o,i)=><button key={i} className="icon-button" aria-label={i?'下一页修订':'上一页修订'} title={i?'下一页修订':'上一页修订'} disabled={busy||(i?o>=history.total:historyOffset===0)} onClick={()=>guard(()=>void readHistory(o))}>{i?<ChevronRight aria-hidden="true" size={18}/>:<ChevronLeft aria-hidden="true" size={18}/>}</button>)}</div></>}
   </section>}
   {reuse&&<section className="LibraryDetail" aria-label="复用完整详情"><h2>用途：{reuse.target_title}</h2><dl><dt>审批状态</dt><dd>{libraryStatuses[reuse.status]} · V{reuse.version}</dd><dt>申请人</dt><dd>{reuse.created_by_name}</dd><dt>目标</dt><dd><a href={reuse.target_href}>{reuse.target_title}</a> · {reuse.target_kind} / {reuse.target_id}</dd><dt>用途 / 渠道</dt><dd>{reuse.purpose} / {channelName(reuse.channel)}</dd><dt>申请时政策</dt><dd>V{reuse.policy_version} · {reuse.policy_hash}<p>{reuse.usage_scope}</p>{reuse.allowed_channels.map(channelName).join('、')}</dd><dt>当前范围</dt><dd>{reuse.scope_current?'仍符合':'已变化，须重新申请'}</dd><dt>审批人 / 原因</dt><dd>{reuse.decided_by_name??'尚未审批'} / {reuse.decision_reason||'无'} / {reuse.decided_at?date(reuse.decided_at):'—'}</dd><dt>申请 / 更新时间</dt><dd>{date(reuse.created_at)} / {date(reuse.updated_at)}</dd></dl><div className="LibraryActions">{reuse.status==='pending'&&manage&&!asset?.archived&&<><button className="button primary" disabled={busy||!reuse.scope_current} onClick={()=>begin('approved')}>批准复用</button><button className="button secondary" disabled={busy} onClick={()=>begin('rejected')}>拒绝复用</button></>}{libraryPermissions(role,userId,reuse).cancel&&<button className="button secondary" disabled={busy} onClick={()=>begin('cancel')}>取消申请</button>}{reuse.status==='approved'&&reuse.can_download&&<button className="button primary" disabled={busy} onClick={()=>void download()}><Download aria-hidden="true" size={16}/>下载用途包</button>}</div></section>}
  </>}
  {mode&&!expired&&<section className="LibraryDetail" aria-label={labels[mode]}><header className="LibraryHeader"><h2>{labels[mode]}</h2><button className="button secondary" disabled={busy} onClick={closeForm}>关闭编辑</button></header><div className="LibraryForm" ref={editor}><Feedback error={error}/>
   <fieldset disabled={busy||!!replay||blocked}>
    {mode==='register'&&<><label>正式验收来源<select aria-label="正式验收来源" value={draft.source} onChange={e=>change({source:e.target.value})}><option value="">选择正式版本</option>{sources.items.map(s=><option key={s.submission_id} value={s.submission_id} disabled={!!s.registered_asset_id}>{s.title} · V{s.sequence}{s.registered_asset_id?'（已登记）':''}</option>)}</select></label><div className="LibraryActions"><button disabled={sourceOffset===0} onClick={()=>guard(()=>{setMode('register');setSourceOffset(v=>v-24);})}>上一页来源</button><button disabled={sourceOffset+24>=sources.total} onClick={()=>guard(()=>{setMode('register');setSourceOffset(v=>v+24);})}>下一页来源</button></div><p>来源编号：{draft.source||'未选择'}</p></>}
    {(mode==='register'||mode==='edit')&&<><label>成果名称<input value={draft.title} maxLength={120} onChange={e=>change({title:e.target.value})}/></label><label>成果类别<select aria-label="成果类别" value={draft.category} onChange={e=>change({category:e.target.value as LibraryDraft['category']})}>{Object.entries(libraryCategories).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label><label>标签（逗号分隔）<input value={draft.tags} onChange={e=>change({tags:e.target.value})}/></label><label>使用范围<textarea aria-label="使用范围" value={draft.usage_scope} maxLength={1000} onChange={e=>change({usage_scope:e.target.value})}/></label><div className="LibraryChannels">{Object.entries(libraryChannels).map(([v,n])=><label className="LibraryCheck" key={v}><input type="checkbox" checked={draft.channels.includes(v)} onChange={e=>change({channels:e.target.checked?[...draft.channels,v]:draft.channels.filter(c=>c!==v)})}/>{n}</label>)}</div><label className="LibraryCheck"><input type="checkbox" checked={draft.rights} onChange={e=>change({rights:e.target.checked})}/>确认登记政策与使用权</label></>}
    {mode==='reuse'&&<><label>目标类型<select aria-label="目标类型" value={targetKind} onChange={e=>{const v=e.target.value as 'project'|'plan_item';guard(()=>{setMode('reuse');setTargetKind(v);setTargetOffset(0);setTargets({items:[],total:0});setDraft(d=>({...d,target:''}));});}}><option value="project">项目</option>{kind==='client'&&<option value="plan_item">计划内容项</option>}</select></label><label>复用目标<select aria-label="复用目标" value={draft.target} onChange={e=>{const v=e.target.value;if(draft.target&&draft.target!==v)guard(()=>{setMode('reuse');change({target:v});});else change({target:v});}}><option value="">选择目标</option>{targets.items.map(t=><option key={t.id} value={t.id} disabled={!asset||!libraryTargetAllowed(asset,t)}>{t.title} · {channelName(t.channel)} · V{t.version}</option>)}</select></label><div className="LibraryActions"><button disabled={targetOffset===0} onClick={()=>guard(()=>{setMode('reuse');setTargetOffset(v=>v-24);})}>上一页目标</button><button disabled={targetOffset+24>=targets.total} onClick={()=>guard(()=>{setMode('reuse');setTargetOffset(v=>v+24);setDraft(d=>({...d,target:''}));})}>下一页目标</button></div><label>复用用途<textarea aria-label="复用用途" value={draft.purpose} maxLength={1000} onChange={e=>change({purpose:e.target.value})}/></label></>}
    {['approved','rejected','cancel'].includes(mode)&&<><p>{reuse?.target_title} · {reuse?.purpose}</p><p>{reuse?.usage_scope} · {reuse?.allowed_channels.map(channelName).join('、')}</p><label>办理原因<textarea aria-label="办理原因" value={draft.reason} maxLength={1000} onChange={e=>change({reason:e.target.value})}/></label>{mode==='approved'&&<label className="LibraryCheck"><input type="checkbox" checked={draft.confirmed} onChange={e=>change({confirmed:e.target.checked})}/>已核对目标及当前政策范围</label>}</>}
    {mode==='archive'&&<p>{asset?.archived?'恢复后可按当前政策申请复用。':'归档后不能新申请或批准复用，已有记录保留。'}</p>}
   </fieldset>
   <div className="LibraryActions">{blocked&&<button className="button secondary" disabled={busy} onClick={()=>void reconcile()}>重新读取当前记录</button>}{replay?<button className="button primary" onClick={()=>setProposal(replay)}>重试原请求</button>:blocked?<button className="button primary" disabled={!reconciled||busy} onClick={()=>{setBlocked(false);setProposal(null);setError('');setDraft(d=>({...d,rights:false,confirmed:false}));}}>核对后继续编辑</button>:<button className="button primary" disabled={busy} onClick={propose}>{mode==='register'?'核对登记':mode==='reuse'?'核对申请':'核对办理'}</button>}</div>
  </div></section>}
  {proposal&&!expired&&<ConfirmDialog open title={proposal.label} description={proposal.description} confirmLabel="确认提交" busy={busy} error={error} confirmDisabled={!proposal.command.canSend} onOpenChange={v=>{if(!v)setProposal(null);}} onConfirm={()=>void execute()}/>}
  {leaving&&!expired&&<ConfirmDialog open title="离开当前编辑" description="未提交草稿和结果未知的原请求将被放弃。请确认已核对记录。" confirmLabel="确认离开" busy={busy} onOpenChange={v=>{if(!v)setLeaving(null);}} onConfirm={()=>{const action=leaving;setLeaving(null);setMode(null);setDirty(false);setReplay(null);setProposal(null);setDraft(emptyDraft());setBlocked(false);action();}}/>}
 </section>;
}
