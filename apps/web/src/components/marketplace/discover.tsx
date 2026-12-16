'use client';

import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {useEffect,useState} from 'react';
import {ArrowLeft,ArrowUpRight,ImageIcon,Layers2,Search} from 'lucide-react';
import {useSession} from '../session';
import {Loading,LoadError} from '../ui';
import {useResource} from '@/lib/use-resource';
import {money} from '@/lib/brand-workflow';
import {contentLabels,contentUnits} from '@/lib/planning-domain';
import type {WorkspaceList} from '@/lib/types';
import type {PublicListing,Page} from './types';
import {kindLabels,marketParams,publicImageHref} from './domain';
import {ReportContent} from '../complaints';
import type {ServiceCategory} from './profile-types';

export function Discovery({id}: {id?:string}) {
  const {user}=useSession();
  return <div className="cat-scope market-public"><header className="market-public-header"><Link className="market-brand" href="/discover"><Layers2 size={24}/><span>品牌内容合作平台</span></Link><nav aria-label="公开门户导航"><Link href="/discover">发现</Link><Link href="/discover/profiles">品牌与创作者</Link><Link className="cat-button" href={user?'/workspaces':'/login'}>{user?'进入工作台':'登录'}</Link></nav></header>
    <main className="market-public-main">{id?<PublicDetail key={id} id={id}/>:<DiscoveryList/>}</main>
  </div>;
}

function DiscoveryList() {
  const params=useSearchParams();
  const clean=marketParams(params);
  const kind=clean.get('kind')??'work';
  const query=clean.get('q')??'';
  const [debounced,setDebounced]=useState(query);
  useEffect(()=>{const timer=setTimeout(()=>setDebounced(query.trim()),250);return()=>clearTimeout(timer);},[query]);
  const fetchParams=new URLSearchParams(clean);
  if(debounced)fetchParams.set('q',debounced);else fetchParams.delete('q');
  fetchParams.set('limit','24');
  const rows=useResource<Page<PublicListing>>(`/marketplace/listings?${fetchParams}`);
  const categories=useResource<Page<ServiceCategory>>('/marketplace/service-categories');
  const offset=Number(clean.get('offset')??0);
  function update(key:string,value:string) {
    const next=new URLSearchParams(clean);next.set(key,value);if(key!=='offset')next.delete('offset');
    window.history.replaceState(null,'',`/discover?${marketParams(next)}`);
  }
  return <><div className="market-page-heading"><h1>发现作品与服务</h1></div>
    {kind==='service'&&<div className="market-filters"><select aria-label="服务分类筛选" value={clean.get('category_id')??''} onChange={e=>update('category_id',e.target.value)}><option value="">全部服务分类</option>{categories.data?.items.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>{categories.error&&<LoadError message={categories.error} retry={categories.reload}/>}</div>}
    <div className="market-tabs" role="tablist" aria-label="发现分类">{Object.entries(kindLabels).map(([value,label])=><button key={value} role="tab" aria-selected={kind===value} onClick={()=>update('kind',value)}>{label}</button>)}</div>
    <div className="market-filters"><label className="market-search"><Search size={18}/><input aria-label="搜索公开内容" placeholder="搜索作品、服务或需求" value={query} maxLength={120} onChange={e=>update('q',e.target.value)}/></label><select aria-label="内容类型筛选" value={clean.get('content_type')??''} onChange={e=>update('content_type',e.target.value)}><option value="">全部内容类型</option>{Object.entries(contentLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></div>
    {rows.loading?<Loading/>:rows.error?<LoadError message={rows.error} retry={rows.reload}/>:!rows.data?.items.length?<div className="cat-empty"><Search size={28}/><h2>暂无符合条件的公开内容</h2></div>:<div className={kind==='demand'?'market-demand-list':'market-gallery'}>{rows.data.items.map(item=><PublicItem key={item.id} item={item} query={clean.toString()}/>)}</div>}
    {rows.data&&<footer className="market-pagination"><span>{rows.data.total} 项</span><div><button className="cat-button" disabled={offset===0||rows.loading} onClick={()=>update('offset',String(Math.max(0,offset-24)))}>上一页</button><button className="cat-button" disabled={offset+24>=rows.data.total||rows.loading} onClick={()=>update('offset',String(offset+24))}>下一页</button></div></footer>}
  </>;
}

function PublicItem({item,query}: {item:PublicListing;query:string}) {
  const p=item.payload;
  const image=p.media_ids[0]&&publicImageHref(item.id,p.media_ids[0]);
  return <article className="market-public-item">{item.kind!=='demand'&&<Link className="market-cover" href={`/discover/${item.id}?${query}`} tabIndex={-1} aria-hidden="true">{image?<img src={image} alt="" loading="lazy" decoding="async"/>:<ImageIcon size={32}/>}</Link>}<div><span className="market-muted">{item.publisher_name} · {contentLabels[p.content_type]}</span><h2><Link href={`/discover/${item.id}?${query}`}>{p.title}<ArrowUpRight size={16}/></Link></h2>
    {item.kind==='demand'?<div className="market-item-facts"><span>可承接 {item.available_quantity} {contentUnits[p.content_type]}</span>{p.due_date&&<time dateTime={p.due_date}>{p.due_date}</time>}</div>:item.kind==='service'?<div className="market-item-facts"><strong>{money(p.amount_minor)}</strong><span>{p.quantity} {contentUnits[p.content_type]} · {p.delivery_days}天</span></div>:null}
  </div></article>;
}

function PublicDetail({id}: {id:string}) {
  const params=useSearchParams();
  const item=useResource<PublicListing>(`/marketplace/listings/${encodeURIComponent(id)}`);
  if(item.loading)return <Loading label="正在加载公开内容"/>;
  if(item.error)return <><Link className="market-back" href="/discover"><ArrowLeft size={16}/>返回发现</Link><LoadError message={item.error} retry={item.reload}/></>;
  if(!item.data)return null;
  const data=item.data,p=data.payload;
  return <><Link className="market-back" href={`/discover?${marketParams(params)}`}><ArrowLeft size={16}/>返回发现</Link><div className="market-detail-grid"><article><header className="market-detail-header"><span className="market-muted">{kindLabels[data.kind]} · {contentLabels[p.content_type]}</span><h1>{p.title}</h1><span>{data.publisher_name}</span><PublisherProfile workspaceId={data.workspace_id}/></header>
    <div className="market-detail-images">{p.media_ids.map((mid,index)=>{const src=publicImageHref(id,mid);return src?<img key={mid} src={src} alt={`${p.title} 展示图 ${index+1}`} loading={index===0?'eager':'lazy'} decoding="async"/>:null;})}</div>
    {p.description&&<p className="market-description">{p.description}</p>}
  </article><aside className="market-detail-side"><h2>{data.kind==='service'?'套餐内容':data.kind==='demand'?'需求摘要':'作品信息'}</h2><dl className="market-facts"><div><dt>内容类型</dt><dd>{contentLabels[p.content_type]}</dd></div><div><dt>{data.kind==='demand'?'当前可承接':'数量'}</dt><dd>{data.kind==='demand'?data.available_quantity:p.quantity} {contentUnits[p.content_type]}</dd></div>{data.kind==='service'&&<><div><dt>套餐参考价</dt><dd>{money(p.amount_minor)}</dd></div><div><dt>预计制作周期</dt><dd>{p.delivery_days} 天</dd></div><div><dt>包含修改</dt><dd>{p.revision_limit} 次</dd></div></>}{p.due_date&&<div><dt>截止日期</dt><dd>{p.due_date}</dd></div>}</dl>
    {!!p.options.length&&<section className="market-options-summary"><h3>可选服务</h3>{p.options.map(option=><div key={option.key}><span>{option.label}</span><span>+{money(option.amount_minor)}</span></div>)}</section>}
    <PublicAction item={data}/>
    <ReportContent listing={data}/>
  </aside></div></>;
}

function PublisherProfile({workspaceId}:{workspaceId:string}){
  const profile=useResource<import('./profile-types').ProfileSnapshot>(`/marketplace/profiles/${workspaceId}`);
  return profile.data?<Link href={`/discover/profiles/${workspaceId}`}>查看{profile.data.payload.display_name}的公开资料<ArrowUpRight size={14}/></Link>:null;
}

function PublicAction({item}: {item:PublicListing}) {
  const {user,loading}=useSession();
  const spaces=useResource<WorkspaceList>(user?'/workspaces':null);
  const eligible=spaces.data?.items.filter(space=>space.kind===(item.kind==='demand'?'creator':'client'))??[];
  const [chosen,setChosen]=useState('');
  const selected=eligible.find(space=>space.id===chosen)?.id??(eligible.length===1?eligible[0].id:'');
  if(item.kind==='work')return <Link className="cat-button" href="/discover?kind=service">浏览服务套餐<ArrowUpRight size={15}/></Link>;
  if(loading)return <Loading label="正在确认登录"/>;
  if(!user)return <Link className="cat-button primary" href={`/login?next=${encodeURIComponent(`/discover/${item.id}`)}`}>登录后{item.kind==='service'?'发起需求':'申请承接'}</Link>;
  if(spaces.loading)return <Loading label="正在加载工作区"/>;
  if(spaces.error)return <LoadError message={spaces.error} retry={spaces.reload}/>;
  if(!eligible.length)return <Link className="cat-button" href="/workspaces">选择或创建{item.kind==='service'?'品牌':'创作者'}工作区</Link>;
  return <div className="market-action"><label htmlFor="market-action-workspace">办理工作区</label><select id="market-action-workspace" value={selected} onChange={e=>setChosen(e.target.value)}><option value="">选择工作区</option>{eligible.map(space=><option key={space.id} value={space.id}>{space.name}</option>)}</select>{selected&&<Link className="cat-button primary" href={`/app/${selected}/marketplace?${item.kind==='service'?'service':'apply'}=${item.id}&revision=${item.version}`}>{item.kind==='service'?'发起定制需求':'申请承接'}<ArrowUpRight size={16}/></Link>}</div>;
}
