'use client';

import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,ExternalLink,Image as ImageIcon,LoaderCircle,Package,Pencil,Plus,RefreshCw,Send,ShieldCheck,Undo2} from 'lucide-react';
import {api,ApiError} from '../../lib/api';
import {Feedback,IconAction,LoadError,Loading,Modal} from '../ui';
import {ListingEditor,creatorContentTypes,creatorError,creatorMediaHref,useCreatorRequestScope,type MarketListingOut} from './listing-editor';
import './creator-listings.css';

type Kind='work'|'service';
type Props={base:string;workspaceId:string;role:string;kind:Kind};
type Page={items:MarketListingOut[];total:number};
const quantityUnits:Record<MarketListingOut['draft']['content_type'],string>={image:'张',detail_page:'套',short_video:'条',article:'篇'};
export function creatorPermissions(role:string,kind:Kind){const manager=role==='owner'||role==='admin';return {edit:manager||(role==='member'&&kind==='work'),publish:manager};}

export function CreatorListings(props:Props){return <CreatorListingPanel key={`${props.base}:${props.workspaceId}:${props.role}:${props.kind}`} {...props}/>;}

function CreatorListingPanel({base,workspaceId,role,kind}:Props) {
  const [page,setPage]=useState<Page>({items:[],total:0}),[offset,setOffset]=useState(0),[epoch,setEpoch]=useState(0);
  const [loading,setLoading]=useState(true),[loadError,setLoadError]=useState<string|null>(null),[error,setError]=useState<string|null>(null),[success,setSuccess]=useState<string|null>(null);
  const [editor,setEditor]=useState<{listing:MarketListingOut|null}|null>(null);
  const [command,setCommand]=useState<{listing:MarketListingOut;action:'publish'|'unpublish'}|null>(null);
  const [rights,setRights]=useState(false),[busy,setBusy]=useState(false),[conflict,setConflict]=useState(false);
  const latch=useRef(false),mounted=useRef(true);
  const startRequest=useCreatorRequestScope();
  const permissions=creatorPermissions(role,kind),noun=kind==='work'?'作品':'服务套餐';
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setLoadError(null);
    api<Page>(`${base}/listings?kind=${kind}&limit=24&offset=${offset}`,{signal:controller.signal}).then(next=>{if(!controller.signal.aborted){setPage(next);setLoading(false);}},error=>{if(!controller.signal.aborted){setLoadError(creatorError(error));setLoading(false);}});
    return ()=>controller.abort();
  },[base,kind,offset,epoch]);
  function refresh(){if(mounted.current)setEpoch(value=>value+1);}
  function begin(action:'publish'|'unpublish',listing:MarketListingOut){if(!permissions.publish||latch.current)return;setCommand({action,listing});setRights(false);setError(null);setConflict(false);setSuccess(null);}
  async function edit(listing:MarketListingOut){
    if(!permissions.edit||latch.current)return;const request=startRequest();if(!request)return;
    latch.current=true;setBusy(true);setError(null);setSuccess(null);
    try{const next=await api<MarketListingOut>(`${base}/listings/${encodeURIComponent(listing.id)}`,{signal:request.signal});if(request.active())setEditor({listing:next});}
    catch(error){if(request.active())setError(creatorError(error));}
    finally{if(request.active()){latch.current=false;setBusy(false);}request.finish();}
  }
  async function confirm(){
    if(!command||!permissions.publish||latch.current||conflict||(command.action==='publish'&&!rights))return;
    const request=startRequest();if(!request)return;
    latch.current=true;setBusy(true);setError(null);
    try{
      const next=await api<MarketListingOut>(`${base}/listings/${encodeURIComponent(command.listing.id)}/${command.action}`,{method:'POST',body:command.action==='publish'?{version:command.listing.version,rights_confirmed:true}:{version:command.listing.version},signal:request.signal});
      if(request.active()){setPage(current=>({...current,items:current.items.map(item=>item.id===next.id?next:item)}));setSuccess(command.action==='publish'?'已发布当前草稿':'已下架，团队草稿保留');setCommand(null);}
    }catch(error){if(request.active()){setError(creatorError(error));if(error instanceof ApiError&&error.status===409)setConflict(true);}}
    finally{if(request.active()){latch.current=false;setBusy(false);}request.finish();}
  }
  function saved(next:MarketListingOut){if(!mounted.current)return;setEditor(null);setSuccess('草稿已保存，仅本方团队可见');setError(null);if(offset===0)refresh();else setOffset(0);}
  return <section className="mc-root cat-scope" aria-label={`${noun}管理`} data-workspace={workspaceId}>
    <header className="mc-heading"><div><h2>{noun}</h2><p className="mc-note">{role==='viewer'?'团队内可见 · 只读':kind==='service'&&role==='member'?'服务套餐由所有者或管理员维护':role==='member'?'可维护作品草稿 · 发布由负责人确认':'团队草稿与公开版本分别保留'}</p></div><div className="mc-actions"><IconAction label={`刷新${noun}列表`} disabled={busy||loading} onClick={refresh}><RefreshCw size={17}/></IconAction>{permissions.edit&&<button type="button" className="button primary" disabled={busy||loading} onClick={()=>{setEditor({listing:null});setSuccess(null);setError(null);}}><Plus size={17}/>新建{noun}</button>}</div></header>
    {!command&&<Feedback error={error} success={success}/>}
    {loading?<Loading label={`正在读取${noun}`}/>:loadError?<LoadError message={loadError} retry={refresh}/>:<>
      <div className="mc-list-caption"><strong>{page.total} 条{noun}</strong><span>参考价格 / 套餐</span></div>
      {!page.items.length?<div className="mc-empty">{kind==='work'?<ImageIcon size={30} aria-hidden="true"/>:<Package size={30} aria-hidden="true"/>}<h3>暂无{noun}</h3></div>:<div className="mc-list">{page.items.map(listing=><article className="mc-row" key={listing.id}>
        {listing.draft.media_ids.length?<img className="mc-cover" src={creatorMediaHref(base,listing.draft.media_ids[0])} alt={`${listing.draft.title}的上传图片`} width={128} height={96} loading="lazy" decoding="async"/>:<div className="mc-no-image">{kind==='work'?<ImageIcon size={24}/>:<Package size={24}/>}<span>未上传图片</span></div>}
        <div className="mc-row-main"><div className="mc-row-title"><h3>{listing.draft.title}</h3><span className={`mc-status ${listing.status==='published'?'mc-published':''}`}>{listing.status==='published'?'已发布':'草稿'}</span></div><p className="mc-row-description">{listing.draft.description||'暂无说明'}</p><p className="mc-row-meta">{creatorContentTypes[listing.draft.content_type]} · {listing.draft.quantity} {quantityUnits[listing.draft.content_type]} · {listing.draft.delivery_days} 天 · 修改 {listing.draft.revision_limit} 次</p><p className="mc-row-meta">草稿 v{listing.version}{listing.published_version!==null?` · 公开 v${listing.published_version}`:''}{listing.status==='published'&&listing.version!==listing.published_version?' · 草稿有未发布修改':''}</p>
          <details className="mc-details"><summary>草稿详情</summary><p>{listing.draft.description||'暂无说明'}</p><p>截止日期：{listing.draft.due_date??'未设定'}</p>{listing.draft.options.length>0&&<ul>{listing.draft.options.map(option=><li key={option.key}>{option.label} · +¥{(option.amount_minor/100).toFixed(2)}</li>)}</ul>}{listing.draft.media_ids.length>1&&<ul className="mc-media">{listing.draft.media_ids.slice(1).map((mediaId,index)=><li key={mediaId}><img src={creatorMediaHref(base,mediaId)} alt={`公开图片 ${index+2}`} width={160} height={120} loading="lazy" decoding="async"/></li>)}</ul>}</details>
        </div>
        <div className="mc-row-end"><strong className="mc-price">¥{(listing.draft.amount_minor/100).toFixed(2)}</strong><div className="mc-actions">{permissions.edit&&<IconAction label={`编辑${listing.draft.title}`} disabled={busy} onClick={()=>void edit(listing)}><Pencil size={17}/></IconAction>}{listing.status==='published'&&<a className="icon-button" href={`/discover/${encodeURIComponent(listing.id)}`} aria-label={`查看${listing.draft.title}公开版本`} title="查看公开版本"><ExternalLink size={17}/></a>}{permissions.publish&&<><button type="button" className="button secondary" disabled={busy||(kind==='work'&&!listing.draft.media_ids.length)} aria-label={`发布${listing.draft.title}`} title={kind==='work'&&!listing.draft.media_ids.length?'作品至少上传一张图片后可发布':undefined} onClick={()=>begin('publish',listing)}><Send size={15}/>{listing.status==='published'?'重新发布':'发布'}</button>{listing.status==='published'&&<IconAction label={`下架${listing.draft.title}`} disabled={busy} onClick={()=>begin('unpublish',listing)}><Undo2 size={17}/></IconAction>}</>}</div></div>
      </article>)}</div>}
      {page.total>24&&<nav className="mc-pagination" aria-label={`${noun}分页`}><IconAction label="上一页" disabled={busy||offset===0} onClick={()=>setOffset(value=>Math.max(0,value-24))}><ArrowLeft size={17}/></IconAction><span>{Math.floor(offset/24)+1} / {Math.ceil(page.total/24)}</span><IconAction label="下一页" disabled={busy||offset+24>=page.total} onClick={()=>setOffset(value=>value+24)}><ArrowRight size={17}/></IconAction></nav>}
    </>}
    {editor&&permissions.edit&&<ListingEditor key={editor.listing?.id??'new'} base={base} kind={kind} listing={editor.listing} onClose={()=>setEditor(null)} onSaved={saved}/>}
    {command&&<Modal open title={`${command.action==='publish'?'发布':'下架'}${noun}`} description={command.action==='publish'?`「${command.listing.draft.title}」的标题、公开说明、套餐信息和所选 ${command.listing.draft.media_ids.length} 张图片将向所有访客公开，替换此前的公开版本。参考价格不代表成交。`:`「${command.listing.draft.title}」将从公开发现中移除，公开详情与图片不再可访问。团队草稿和既有合作记录保留；历史下载无法追回。`} busy={busy} onOpenChange={open=>{if(!open){setCommand(null);setError(null);}}}>
      <div className="mc-confirm cat-scope">{command.action==='publish'&&<label className="mc-rights"><input type="checkbox" checked={rights} disabled={busy} onChange={event=>setRights(event.target.checked)}/><span><ShieldCheck size={17} aria-hidden="true"/>我确认有权公开这些文字和图片，并知悉平台未核验法律权属。</span></label>}<Feedback error={error}/><div className="dialog-actions"><button type="button" className="button secondary" disabled={busy} onClick={()=>{setCommand(null);setError(null);}}>取消</button>{conflict?<button type="button" className="button secondary" onClick={()=>{setCommand(null);setError(null);refresh();}}><RefreshCw size={16}/>刷新并重新核对</button>:<button type="button" className="button primary" disabled={busy||(command.action==='publish'&&!rights)} onClick={()=>void confirm()}>{busy?<LoaderCircle className="spin" size={16}/>:command.action==='publish'?<Send size={16}/>:<Undo2 size={16}/>} {busy?'处理中...':command.action==='publish'?'确认发布':'确认下架'}</button>}</div></div>
    </Modal>}
  </section>;
}
