'use client';

import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {ArrowLeft,ArrowUpRight,Flame,ImageIcon,Search,Wallet} from 'lucide-react';
import {useWorkspace} from '../shell';
import {useResource} from '@/lib/use-resource';
import {money} from '@/lib/brand-workflow';
import {contentLabels,contentUnits} from '@/lib/planning-domain';
import {Loading,LoadError} from '../ui';
import type {CreatorInvitation,Page,PublicListing} from './types';
import {fetchMarketOffset,hasNextMarketPage,kindLabels,navigableLastOffset,parseMarketOffset,publicImageHref,safeSearchQuery} from './domain';
import {MarketMasthead} from './market-masthead';

const kinds=[['all','全部'],['work','作品'],['service','服务'],['demand','需求']] as const;
type SearchKind=typeof kinds[number][0];

export function MarketHome({title,tabs,creator:creatorProp}:{title:string;tabs:ReactNode;creator?:boolean}){
  const {workspace}=useWorkspace();
  const creator=workspace.kind==='creator';
  const params=useSearchParams();
  const rawQ=safeSearchQuery(params.get('q')??'');
  const q=rawQ.trim();
  const rawKind=params.get('search_kind');
  const searchKind:SearchKind=kinds.some(([value])=>value===rawKind)?rawKind as SearchKind:'all';
  const requestedOffset=parseMarketOffset(params.get('offset'));
  const offset=fetchMarketOffset(requestedOffset);
  function writeParams(next:URLSearchParams){
    const text=next.toString();
    window.history.replaceState(null,'',`/app/${workspace.id}/marketplace${text?`?${text}`:''}`);
  }
  function update(key:string,value:string){
    const next=new URLSearchParams(params.toString());
    if(value)next.set(key,value);else next.delete(key);
    if(key!=='offset')next.delete('offset');
    writeParams(next);
  }
  function resetScope(){
    const next=new URLSearchParams(params.toString());
    for(const key of ['q','search_kind','offset'])next.delete(key);
    writeParams(next);
  }
  const [debounced,setDebounced]=useState(q);
  useEffect(()=>{const timer=setTimeout(()=>setDebounced(q.trim()),250);return()=>clearTimeout(timer);},[q]);
  const listingMode=Boolean(debounced)||searchKind!=='all';
  const searchParams:string[]=[];
  if(debounced)searchParams.push(`q=${encodeURIComponent(debounced)}`);
  if(searchKind!=='all')searchParams.push(`kind=${searchKind}`);
  searchParams.push('limit=24',`offset=${offset}`);
  if(!debounced)searchParams.push('sort=featured');
  const searchPath=listingMode?`/marketplace/listings?${searchParams.join('&')}`:null;
  const rows=useResource<Page<PublicListing>>(searchPath);
  const lastTotal=useRef<number|null>(null);
  if(rows.data)lastTotal.current=rows.data.total;
  const resultTotal=rows.data?.total??lastTotal.current;
  const lastOffset=navigableLastOffset(rows.data?.total??0);
  const offsetParam=params.get('offset');
  const normalizingOffset=Boolean(rows.data&&(requestedOffset>lastOffset||(offsetParam!==null&&requestedOffset===0)));
  useEffect(()=>{
    if(!normalizingOffset)return;
    const next=new URLSearchParams(params.toString());
    if(lastOffset>0)next.set('offset',String(lastOffset));else next.delete('offset');
    writeParams(next);
  },[normalizingOffset,lastOffset,params,workspace.id]);
  const works=useResource<Page<PublicListing>>(listingMode?null:'/marketplace/listings?kind=work&sort=featured&limit=6');
  const demands=useResource<Page<PublicListing>>(listingMode?null:'/marketplace/listings?kind=demand&sort=featured&limit=6');
  const received=useResource<Page<CreatorInvitation>>(!listingMode&&creator?`/workspaces/${workspace.id}/marketplace/creator-invitations?direction=received&limit=100`:null);
  const pending=(received.data?.items??[]).filter(row=>row.status==='pending');
  const scopeLabel=kinds.find(([value])=>value===searchKind)?.[1]??'全部';
  const kindName=searchKind==='all'?'':kindLabels[searchKind];
  const listingHeading=debounced?(kindName?`${kindName}中的“${q}”`:`搜索“${q}”`):`全部${kindName||'公开内容'}`;
  const resultSubcopy=debounced?`在${kindName?`已公开的${kindName}`:'已公开的作品、服务套餐与需求'}中匹配标题或说明。`:`直接浏览已公开的${kindName||'作品、服务套餐与需求'}，无需先输入关键词。`;
  const hereQuery=new URLSearchParams();
  if(q)hereQuery.set('q',rawQ);
  if(searchKind!=='all')hereQuery.set('search_kind',searchKind);
  if(offset)hereQuery.set('offset',String(offset));
  const from=encodeURIComponent(`/app/${workspace.id}/marketplace${hereQuery.toString()?`?${hereQuery.toString()}`:''}`);
  const canInvite=creator&&['owner','admin'].includes(workspace.role);
  const canManageInvites=creator&&['owner','admin'].includes(workspace.role);
  const workItems=works.data?.items??[];
  return <div className="market-home">
    {tabs}
    <MarketMasthead title={title} creator={creatorProp??creator}/>
    <div className={`market-search-deck${listingMode?' is-listing':''}`}>
      <form className="market-home-search" role="search" onSubmit={event=>event.preventDefault()}>
        <label className="market-search market-search-hero"><Search size={20} aria-hidden="true"/><input aria-label="搜索市场" placeholder="搜索作品、服务或公开需求" value={rawQ} maxLength={120} onChange={event=>update('q',event.target.value)}/></label>
        {q&&<button type="button" className="cat-button quiet" onClick={()=>update('q','')}>清除搜索</button>}
      </form>
      <div className="market-scope-row">
        <span className="market-scope-caption" aria-hidden="true">逛一逛</span>
        <div className="market-tabs market-search-tabs" role="group" aria-label="搜索范围">{kinds.map(([value,label])=><button key={value} type="button" aria-pressed={searchKind===value} onClick={()=>update('search_kind',value==='all'?'':value)}>{label}</button>)}</div>
        {listingMode&&resultTotal!==null&&<span className="market-scope-count" role="status">{resultTotal} 项</span>}
      </div>
    </div>
    {listingMode?<section className="market-home-section market-results" aria-label="搜索结果">
      <header className="market-home-section-head"><div><h2>{listingHeading}</h2><p className="market-muted">{resultSubcopy}</p></div><button type="button" className="cat-button quiet market-back-home" onClick={resetScope}><ArrowLeft size={15} aria-hidden="true"/>返回市场首页</button></header>
      {rows.loading||normalizingOffset?<Loading label={normalizingOffset?'正在返回最后一页':'正在搜索公开内容'}/>:rows.error?<LoadError message={rows.error} retry={rows.reload}/>:!rows.data?.items.length?<div className="market-empty"><div className="market-empty-art" aria-hidden="true"><Search size={28}/></div><h3>暂无符合条件的公开内容</h3><p className="market-muted">换个关键词，或切换上方搜索范围再试试。</p></div>:<div className="market-gallery market-result-grid">{rows.data.items.map(item=><SearchCard key={item.id} item={item} query={debounced?`q=${encodeURIComponent(debounced)}&kind=${item.kind}&from=${from}`:`kind=${item.kind}&from=${from}`}/>)}</div>}
      {resultTotal!==null&&<footer className="market-pagination"><span>共 {resultTotal} 项</span><div><button className="cat-button" disabled={offset===0||rows.loading||normalizingOffset} onClick={()=>update('offset',String(Math.max(0,offset-24)))}>上一页</button><button className="cat-button" disabled={!hasNextMarketPage(offset,resultTotal)||rows.loading||normalizingOffset} onClick={()=>update('offset',String(offset+24))}>下一页</button></div></footer>}
    </section>:<>
      <section className="market-home-section market-works-section" aria-label="优质作品">
        <header className="market-home-section-head"><div><h2>优质作品</h2><p className="market-muted">按收到的协作邀请热度与发布时间排列；点进作品即可与对应创作者合作。</p></div><Link className="cat-button quiet market-more" href="/discover?kind=work">查看全部作品<ArrowUpRight size={15} aria-hidden="true"/></Link></header>
        {works.loading?<Loading label="正在读取优质作品"/>:works.error?<LoadError message={works.error} retry={works.reload}/>:!workItems.length?<div className="market-empty market-empty-works"><div className="market-empty-art" aria-hidden="true"><ImageIcon size={30}/></div><h3>还没有公开作品</h3><p className="market-muted">{creator?'发布作品后，它会按协作热度展示在这里，供品牌和其他创作者发现。':'还没有创作者公开作品。稍后再来看看，或先浏览下方公开需求。'}</p>{creator&&workspace.role!=='viewer'&&<Link className="cat-button primary" href={`/app/${workspace.id}/marketplace?tab=work`}>发布作品</Link>}</div>:<div className={`market-work-grid${workItems.length>=3?' mosaic':''}`}>{workItems.map((item,index)=><FeaturedWork key={item.id} item={item} creator={creator} canInvite={canInvite} workspaceId={workspace.id} canCooperate={creator||workspace.role!=='viewer'} featured={index===0&&workItems.length>=3} priority={index===0} from={from}/>)}</div>}
      </section>
      {creator&&<section className="market-home-section market-invite-banner" aria-label="创作者协作邀请">
        <header className="market-home-section-head"><div><h2>创作者协作邀请</h2><p className="market-muted">看到优质作品，点进去就能向对方发起协作邀请；对方接受后会开启站内会话，不自动成立项目或产生费用。</p></div><Link className="cat-button quiet market-more" href={`/app/${workspace.id}/marketplace?tab=invitations`}>查看协作邀请<ArrowUpRight size={15} aria-hidden="true"/></Link></header>
        {received.loading?<Loading label="正在读取协作邀请"/>:received.error?<LoadError message={received.error} retry={received.reload}/>:!pending.length?<div className="market-invite-empty"><span className="market-avatar" aria-hidden="true">邀</span><p className="market-muted">当前没有待处理的协作邀请。打开上面的优质作品，即可向对应创作者发起邀请。</p></div>:<div className="market-invite-grid">{pending.slice(0,3).map(row=><article className="market-invite-card" key={row.id}><header><span className="market-avatar" aria-hidden="true">{row.sender_name.slice(0,1)}</span><div><h3>{row.sender_name} 邀请你协作</h3><span className="market-muted">作品：{row.listing_title}</span></div><span className="market-status warning">待处理</span></header><p>{row.message}</p><div className="market-row-actions">{canManageInvites?<Link className="cat-button primary" href={`/app/${workspace.id}/marketplace?tab=invitations`}>去处理</Link>:<span className="market-muted">只有团队所有者或管理员可以处理邀请。</span>}</div></article>)}</div>}
      </section>}
      <section className="market-home-section market-demands-section" aria-label="公开需求">
        <header className="market-home-section-head"><div><h2>公开需求</h2><p className="market-muted">全市场品牌方公开发布的公开需求：展示预算与热度，热度按当前仍有效的申请数量计算。</p></div><Link className="cat-button quiet market-more" href="/discover?kind=demand">查看全部需求<ArrowUpRight size={15} aria-hidden="true"/></Link></header>
        {demands.loading?<Loading label="正在读取公开需求"/>:demands.error?<LoadError message={demands.error} retry={demands.reload}/>:!demands.data?.items.length?<div className="market-empty market-empty-demands"><div className="market-empty-art market-empty-art-ticket" aria-hidden="true"><Wallet size={30}/></div><h3>暂无公开需求</h3><p className="market-muted">品牌方发布公开需求后，会在这里展示预算、热度与截止日期。</p>{!creator&&workspace.role!=='viewer'&&<p className="market-empty-hint">需要发布？请前往上方「公开需求」页签新建。</p>}</div>:<div className="market-demand-home-list">{demands.data.items.map(item=><DemandRow key={item.id} item={item} creator={creator} canApply={creator&&['owner','admin'].includes(workspace.role)} workspaceId={workspace.id} from={from}/>)}</div>}
      </section>
    </>}
  </div>;
}

function FeaturedWork({item,creator,canCooperate,canInvite,workspaceId,featured,priority,from}:{item:PublicListing;creator:boolean;canCooperate:boolean;canInvite:boolean;workspaceId:string;featured:boolean;priority:boolean;from:string}){
  const p=item.payload;const image=p.media_ids[0]&&publicImageHref(item.id,p.media_ids[0]);const detail=`/discover/${item.id}?kind=work&from=${from}`;
  return <article className={`market-public-item market-featured-card${featured?' is-featured':''}`}>
    <Link className="market-cover" href={detail} tabIndex={-1} aria-label={`${featured?'精选，':''}查看作品：${p.title}，热度 ${item.heat}`}>{image?<img src={image} alt="" loading={priority?'eager':'lazy'} fetchPriority={priority?'high':'auto'} decoding="async"/>:<span className="market-cover-empty"><ImageIcon size={32} aria-hidden="true"/></span>}{featured&&<span className="market-cover-flag">精选</span>}</Link>
    <div className="market-featured-body">
      <div><span className="market-featured-kicker"><span className="market-avatar" aria-hidden="true">{item.publisher_name.slice(0,1)}</span>{item.publisher_name} · {contentLabels[p.content_type]}</span><h3><Link href={detail}>{p.title}</Link></h3>{featured&&p.description&&<p className="market-featured-excerpt">{p.description}</p>}</div>
      <div className="market-featured-foot"><span className="market-heat"><Flame size={14} aria-hidden="true"/>热度 {item.heat}</span>{creator?(canInvite&&item.workspace_id!==workspaceId?<Link className="cat-button primary" href={`${detail}&invite=1`}>向创作者发起邀请</Link>:<Link className="cat-button quiet" href={detail}>查看作品</Link>):canCooperate?<Link className="cat-button primary" href={`${detail}&cooperate=1`}>与创作者合作</Link>:<Link className="cat-button quiet" href={detail}>查看作品</Link>}</div>
    </div>
  </article>;
}

function DemandRow({item,creator,canApply,workspaceId,from}:{item:PublicListing;creator:boolean;canApply:boolean;workspaceId:string;from:string}){
  const p=item.payload;const unit=contentUnits[p.content_type];const detail=`/discover/${item.id}?kind=demand&from=${from}`;
  return <article className="market-public-item market-demand-row">
    <div className="market-demand-row-main"><span className="market-featured-kicker"><span className="market-avatar" aria-hidden="true">{item.publisher_name.slice(0,1)}</span>{item.publisher_name} · {contentLabels[p.content_type]} · 可承接 {item.available_quantity} {unit}</span><h3><Link href={detail}>{p.title}<ArrowUpRight size={16} aria-hidden="true"/></Link></h3>{p.description&&<p className="market-demand-row-desc">{p.description}</p>}</div>
    <dl className="market-demand-row-facts">
      <div className="market-budget"><dt><Wallet size={14} aria-hidden="true"/>预算</dt><dd><strong>{money(p.amount_minor)}</strong></dd></div>
      <div><dt><Flame size={14} aria-hidden="true"/>热度</dt><dd><strong>{item.heat}</strong><span className="market-muted"> 份申请</span></dd></div>
      {p.due_date&&<div><dt>截止日期</dt><dd><time dateTime={p.due_date}>{p.due_date}</time></dd></div>}
    </dl>
    <div className="market-row-actions"><Link className="cat-button" href={detail}>查看详情</Link>{canApply&&<Link className="cat-button primary" href={`/app/${workspaceId}/marketplace?apply=${item.id}&revision=${item.version}`}>申请承接</Link>}{creator&&!canApply&&<span className="market-muted">只有团队所有者或管理员可以正式申请。</span>}</div>
  </article>;
}

function SearchCard({item,query}:{item:PublicListing;query:string}){
  const p=item.payload;const image=item.kind!=='demand'&&p.media_ids[0]&&publicImageHref(item.id,p.media_ids[0]);
  return <article className={`market-public-item market-result-card market-result-${item.kind}`}>{item.kind!=='demand'&&<Link className="market-cover" href={`/discover/${item.id}?${query}`} tabIndex={-1} aria-label={`查看${kindLabels[item.kind]}：${p.title}，热度 ${item.heat}`}>{image?<img src={image} alt="" loading="lazy" decoding="async"/>:<span className="market-cover-empty"><ImageIcon size={32} aria-hidden="true"/></span>}<span className="market-cover-heat"><Flame size={13} aria-hidden="true"/>热度 {item.heat}</span></Link>}<div className="market-result-body"><span className="market-featured-kicker"><span className="market-avatar" aria-hidden="true">{item.publisher_name.slice(0,1)}</span>{item.publisher_name} · {kindLabels[item.kind]} · {contentLabels[p.content_type]}{item.kind==='demand'?` · 热度 ${item.heat}`:''}</span><h3><Link href={`/discover/${item.id}?${query}`}>{p.title}<ArrowUpRight size={16} aria-hidden="true"/></Link></h3>
    {item.kind==='demand'?<div className="market-item-facts"><span>预算 <strong>{money(p.amount_minor)}</strong></span><span>可承接 {item.available_quantity} {contentUnits[p.content_type]}</span>{p.due_date&&<time dateTime={p.due_date}>{p.due_date}</time>}</div>:item.kind==='service'?<div className="market-item-facts"><strong>{money(p.amount_minor)}</strong><span>{p.quantity} {contentUnits[p.content_type]} · {p.delivery_days}天</span></div>:null}
  </div></article>;
}
