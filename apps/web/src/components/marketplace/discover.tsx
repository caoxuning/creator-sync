'use client';

import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowUpRight,ImageIcon,Layers2,Search} from 'lucide-react';
import {useSession} from '../session';
import {ConfirmDialog,Feedback,Loading,LoadError} from '../ui';
import {useCooperationWrite} from '../cooperations/use-write';
import {useResource} from '@/lib/use-resource';
import {money} from '@/lib/brand-workflow';
import {contentLabels,contentUnits} from '@/lib/planning-domain';
import type {WorkspaceList} from '@/lib/types';
import type {CreatorInvitation,PublicListing,Page} from './types';
import {hasNextMarketPage,kindLabels,marketParams,navigableLastOffset,parseMarketOffset,publicImageHref,invitationInput,invitationSendNotice} from './domain';
import {MarketBackdrop} from './market-backdrop';
import {MarketScrollEffects} from './market-scroll-effects';
import {ReportContent} from '../complaints';
import type {ServiceCategory} from './profile-types';

export function Discovery({id}: {id?:string}) {
  const {user}=useSession();
  return <div className="cat-scope market-public"><MarketBackdrop/><MarketScrollEffects/><header className="market-public-header"><Link className="market-brand" href="/discover"><Layers2 size={24} aria-hidden="true"/><span>品牌内容合作平台</span></Link><nav aria-label="公开门户导航"><Link href="/discover" aria-current={id?undefined:"page"}>发现</Link><Link href="/discover/profiles">品牌与创作者</Link><Link className="cat-button" href={user?'/workspaces':'/login'}>{user?'进入工作台':'登录'}</Link></nav></header>
    <main className="market-public-main">{id?<PublicDetail key={id} id={id}/>:<DiscoveryList/>}</main>
  </div>;
}

function DiscoveryList() {
  const params=useSearchParams();
  const clean=marketParams(params);
  const kind=clean.get('kind')??'work';
  const query=clean.get('q')??'';
  const [debounced,setDebounced]=useState(query.trim());
  useEffect(()=>{const timer=setTimeout(()=>setDebounced(query.trim()),250);return()=>clearTimeout(timer);},[query]);
  const fetchParams=new URLSearchParams(clean);
  if(debounced)fetchParams.set('q',debounced);else fetchParams.delete('q');
  fetchParams.set('limit','24');
  const rows=useResource<Page<PublicListing>>(`/marketplace/listings?${fetchParams}`);
  const lastTotal=useRef<number|null>(null);
  if(rows.data)lastTotal.current=rows.data.total;
  const resultTotal=rows.data?.total??lastTotal.current;
  const categories=useResource<Page<ServiceCategory>>('/marketplace/service-categories');
  const offset=Number(clean.get('offset')??0);
  const requestedOffset=parseMarketOffset(params.get('offset'));
  const lastOffset=navigableLastOffset(rows.data?.total??0);
  const offsetParam=params.get('offset');
  const normalizingOffset=Boolean(rows.data&&(requestedOffset>lastOffset||(offsetParam!==null&&requestedOffset===0)));
  useEffect(()=>{
    if(!normalizingOffset)return;
    const next=new URLSearchParams(params.toString());
    if(lastOffset>0)next.set('offset',String(lastOffset));else next.delete('offset');
    window.history.replaceState(null,'',`/discover?${marketParams(next)}`);
  },[normalizingOffset,lastOffset,params]);
  function update(key:string,value:string) {
    const next=new URLSearchParams(clean);next.set(key,value);if(key!=='offset')next.delete('offset');
    window.history.replaceState(null,'',`/discover?${marketParams(next)}`);
  }
  return <><div className="market-page-heading"><h1>发现作品与服务</h1></div>
    {kind==='service'&&<div className="market-filters"><select aria-label="服务分类筛选" value={clean.get('category_id')??''} onChange={e=>update('category_id',e.target.value)}><option value="">全部服务分类</option>{categories.data?.items.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>{categories.error&&<LoadError message={categories.error} retry={categories.reload}/>}</div>}
    <div className="market-tabs" role="group" aria-label="发现分类">{Object.entries(kindLabels).map(([value,label])=><button key={value} type="button" aria-pressed={kind===value} onClick={()=>update('kind',value)}>{label}</button>)}</div>
    <div className="market-filters"><label className="market-search"><Search size={18} aria-hidden="true"/><input aria-label="搜索公开内容" placeholder="搜索作品、服务或需求" value={query} maxLength={120} onChange={e=>update('q',e.target.value)}/></label><select aria-label="内容类型筛选" value={clean.get('content_type')??''} onChange={e=>update('content_type',e.target.value)}><option value="">全部内容类型</option>{Object.entries(contentLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></div>
    {rows.loading||normalizingOffset?<Loading/>:rows.error?<LoadError message={rows.error} retry={rows.reload}/>:!rows.data?.items.length?<div className="cat-empty"><Search size={28}/><h2>暂无符合条件的公开内容</h2></div>:<div className={kind==='demand'?'market-demand-list':'market-gallery'}>{rows.data.items.map((item,index)=><PublicItem key={item.id} item={item} query={clean.toString()} priority={index===0}/>)}</div>}
    {resultTotal!==null&&<footer className="market-pagination"><span>{resultTotal} 项</span><div><button className="cat-button" disabled={offset===0||rows.loading||normalizingOffset} onClick={()=>update('offset',String(Math.max(0,offset-24)))}>上一页</button><button className="cat-button" disabled={!hasNextMarketPage(offset,resultTotal)||rows.loading||normalizingOffset} onClick={()=>update('offset',String(offset+24))}>下一页</button></div></footer>}
  </>;
}

function PublicItem({item,query,priority}: {item:PublicListing;query:string;priority?:boolean}) {
  const p=item.payload;
  const image=p.media_ids[0]&&publicImageHref(item.id,p.media_ids[0]);
  return <article className="market-public-item">{item.kind!=='demand'&&<Link className="market-cover" href={`/discover/${item.id}?${query}`} tabIndex={-1} aria-label={`查看${kindLabels[item.kind]}：${p.title}，热度 ${item.heat}`}>{image?<img src={image} alt="" loading={priority?'eager':'lazy'} fetchPriority={priority?'high':'auto'} decoding="async"/>:<ImageIcon size={32} aria-hidden="true"/>}</Link>}<div><span className="market-muted">{item.publisher_name} · {contentLabels[p.content_type]} · 热度 {item.heat}</span><h2><Link href={`/discover/${item.id}?${query}`}>{p.title}<ArrowUpRight size={16} aria-hidden="true"/></Link></h2>
    {item.kind==='demand'?<div className="market-item-facts"><span>预算 <strong>{money(p.amount_minor)}</strong></span><span>可承接 {item.available_quantity} {contentUnits[p.content_type]}</span>{p.due_date&&<time dateTime={p.due_date}>{p.due_date}</time>}</div>:item.kind==='service'?<div className="market-item-facts"><strong>{money(p.amount_minor)}</strong><span>{p.quantity} {contentUnits[p.content_type]} · {p.delivery_days}天</span></div>:null}
  </div></article>;
}

function PublicDetail({id}: {id:string}) {
  const params=useSearchParams();
  const item=useResource<PublicListing>(`/marketplace/listings/${encodeURIComponent(id)}`);
  if(item.loading)return <Loading label="正在加载公开内容"/>;
  if(item.error)return <><Link className="market-back" href="/discover"><ArrowLeft size={16} aria-hidden="true"/>返回发现</Link><LoadError message={item.error} retry={item.reload}/></>;
  if(!item.data)return null;
  const data=item.data,p=data.payload;
  const back=marketParams(params);
  if(!params.get('kind'))back.set('kind',data.kind);
  const fromParam=params.get('from');
  const safeFrom=fromParam&&/^\/app\/[0-9a-f-]{36}\/marketplace(?:\?[^#]*)?$/.test(fromParam)?fromParam:null;
  return <><Link className="market-back" href={safeFrom??`/discover?${back}`}><ArrowLeft size={16} aria-hidden="true"/>{safeFrom?'返回市场发现':'返回发现'}</Link><div className="market-detail-grid"><article><header className="market-detail-header"><span className="market-muted">{kindLabels[data.kind]} · {contentLabels[p.content_type]}</span><h1>{p.title}</h1><span>{data.publisher_name}</span><PublisherProfile workspaceId={data.workspace_id}/></header>
    <div className="market-detail-images">{p.media_ids.map((mid,index)=>{const src=publicImageHref(id,mid);return src?<img key={mid} src={src} alt={`${p.title} 展示图 ${index+1}`} loading={index===0?'eager':'lazy'} fetchPriority={index===0?'high':'auto'} decoding="async"/>:null;})}</div>
    {p.description&&<p className="market-description">{p.description}</p>}
  </article><aside className="market-detail-side"><h2>{data.kind==='service'?'套餐内容':data.kind==='demand'?'需求摘要':'作品信息'}</h2><dl className="market-facts"><div><dt>内容类型</dt><dd>{contentLabels[p.content_type]}</dd></div><div><dt>{data.kind==='demand'?'当前可承接':'数量'}</dt><dd>{data.kind==='demand'?data.available_quantity:p.quantity} {contentUnits[p.content_type]}</dd></div>{data.kind==='demand'&&<div><dt>预算</dt><dd>{money(p.amount_minor)}</dd></div>}<div><dt>热度</dt><dd>{data.heat}{data.kind==='demand'?' 份申请':data.kind==='service'?' 次咨询':' 份协作邀请'}</dd></div>{data.kind==='service'&&<><div><dt>套餐参考价</dt><dd>{money(p.amount_minor)}</dd></div><div><dt>预计制作周期</dt><dd>{p.delivery_days} 天</dd></div><div><dt>包含修改</dt><dd>{p.revision_limit} 次</dd></div></>}{p.due_date&&<div><dt>截止日期</dt><dd>{p.due_date}</dd></div>}</dl>
    {!!p.options.length&&<section className="market-options-summary"><h3>可选服务</h3>{p.options.map(option=><div key={option.key}><span>{option.label}</span><span>+{money(option.amount_minor)}</span></div>)}</section>}
    <PublicAction item={data}/>
    <ReportContent listing={data}/>
  </aside></div></>;
}

function PublisherProfile({workspaceId}:{workspaceId:string}){
  const profile=useResource<import('./profile-types').ProfileSnapshot>(`/marketplace/profiles/${workspaceId}`);
  return profile.data?<Link href={`/discover/profiles/${workspaceId}`}>查看{profile.data.payload.display_name}的公开资料<ArrowUpRight size={14} aria-hidden="true"/></Link>:null;
}

function PublicAction({item}: {item:PublicListing}) {
  const {user,loading}=useSession();
  const spaces=useResource<WorkspaceList>(user?'/workspaces':null);
  const services=useResource<Page<PublicListing>>(item.kind==='work'?`/marketplace/listings?kind=service&workspace_id=${item.workspace_id}&limit=50&sort=featured`:null);
  const inviteWrite=useCooperationWrite();
  const eligible=spaces.data?.items.filter(space=>space.kind===(item.kind==='demand'?'creator':'client')&&(item.kind==='demand'?['owner','admin'].includes(space.role):space.role!=='viewer'))??[];
  const [chosen,setChosen]=useState('');
  const [inviteChosen,setInviteChosen]=useState('');
  const [inviteText,setInviteText]=useState('');
  const [inviteDraft,setInviteDraft]=useState<{workspaceId:string;workspaceName:string;body:{listing_id:string;listing_version:number;message:string}}|null>(null);
  const [inviteDone,setInviteDone]=useState<{workspaceId:string;status:CreatorInvitation['status'];conversationId:string|null}|null>(null);
  const selected=eligible.find(space=>space.id===chosen)?.id??(eligible.length===1?eligible[0].id:'');
  if(item.kind==='work'){
    const brandSpaces=spaces.data?.items.filter(space=>space.kind==='client'&&space.role!=='viewer')??[];
    const hasBrandSpace=spaces.data?.items.some(space=>space.kind==='client')??false;
    const creatorSpaces=spaces.data?.items.filter(space=>space.kind==='creator')??[];
    const senderSpaces=creatorSpaces.filter(space=>['owner','admin'].includes(space.role)&&space.id!==item.workspace_id);
    const brandSelected=brandSpaces.find(space=>space.id===chosen)?.id??(brandSpaces.length===1?brandSpaces[0].id:'');
    const inviteSelected=senderSpaces.find(space=>space.id===inviteChosen)?.id??(senderSpaces.length===1?senderSpaces[0].id:'');
    const ownWork=creatorSpaces.some(space=>space.id===item.workspace_id);
    return <div className="market-cooperate">
      <section className="market-cooperate-block"><h3>与创作者合作</h3><p className="market-muted">选择该创作者已公开的服务套餐，以品牌工作区发起定制需求；也可以先查看其公开资料。</p>
        {loading?<Loading label="正在确认登录"/>:!user?<Link className="cat-button primary" href={`/login?next=${encodeURIComponent(`/discover/${item.id}`)}`}>登录后选择工作区发起合作</Link>:spaces.loading?<Loading label="正在加载工作区"/>:spaces.error?<LoadError message={spaces.error} retry={spaces.reload}/>:<>
          {brandSpaces.length?<div className="market-action"><label htmlFor="market-work-brand">办理品牌工作区</label><select id="market-work-brand" value={brandSelected} onChange={event=>setChosen(event.target.value)}><option value="">选择品牌工作区</option>{brandSpaces.map(space=><option key={space.id} value={space.id}>{space.name}</option>)}</select>{brandSpaces.length>1&&!brandSelected&&<p className="market-muted">先选择品牌工作区，再选择套餐发起定制需求。</p>}</div>:hasBrandSpace?<p className="market-muted">当前账号是品牌工作区只读成员；只有所有者或管理员可以发起合作。</p>:<p className="market-muted">当前账号还没有品牌工作区。请先<Link href="/workspaces">前往工作区页面</Link>创建或加入品牌团队，再来发起合作。</p>}
          {services.loading?<Loading/>:services.error?<LoadError message={services.error} retry={services.reload}/>:!services.data?.items.length?<p className="market-muted">该创作者暂未发布服务套餐。</p>:<div className="market-service-picks">{services.data.items.map(service=><article key={service.id}><div className="market-service-pick-main"><Link href={`/discover/${service.id}?kind=service`}>{service.payload.title}</Link><span className="market-muted">{money(service.payload.amount_minor)} · {service.payload.quantity} {contentUnits[service.payload.content_type]} · {service.payload.delivery_days}天</span></div>{brandSelected&&<Link className="cat-button primary" href={`/app/${brandSelected}/marketplace?service=${service.id}&revision=${service.version}`}>用“{service.payload.title}”<span className="market-cta-tail">发起定制需求<ArrowUpRight size={15} aria-hidden="true"/></span></Link>}</article>)}</div>}
        </>}
        <PublisherProfile workspaceId={item.workspace_id}/>
      </section>
      <section className="market-cooperate-block"><h3>创作者之间发起邀请</h3>
        {loading?<Loading label="正在确认登录"/>:!user?<Link className="cat-button" href={`/login?next=${encodeURIComponent(`/discover/${item.id}`)}`}>登录后向创作者发起邀请</Link>:spaces.loading?<Loading label="正在加载工作区"/>:spaces.error?<LoadError message={spaces.error} retry={spaces.reload}/>:<>
          {ownWork&&<p className="market-muted">这是你团队自己的公开作品，可在创作工作区的“作品管理”中维护，不能向自己发起邀请。</p>}
          {senderSpaces.length?<>
            {inviteDone?<>
              {inviteDone.status==='pending'||inviteDone.status==='accepted'?<Feedback success={invitationSendNotice(inviteDone.status,item.publisher_name)}/>:<p className="market-notice" role="status">{invitationSendNotice(inviteDone.status,item.publisher_name)}</p>}
              {inviteDone.status==='accepted'&&inviteDone.conversationId&&<Link className="cat-button primary" href={`/app/${inviteDone.workspaceId}/messages?conversation=${inviteDone.conversationId}`}>打开站内会话</Link>}
              <Link className="cat-button" href={`/app/${inviteDone.workspaceId}/marketplace?tab=invitations&direction=sent`}>查看我发出的邀请<ArrowUpRight size={15} aria-hidden="true"/></Link>
            </>:<>
              <div className="market-action">
                <label htmlFor="market-invite-workspace">以哪个创作者工作区发送</label>
                <select id="market-invite-workspace" value={inviteSelected} onChange={event=>setInviteChosen(event.target.value)}><option value="">选择创作者工作区</option>{senderSpaces.map(space=><option key={space.id} value={space.id}>{space.name}</option>)}</select>
                <label htmlFor="market-invite-message">邀请说明</label>
                <textarea id="market-invite-message" rows={4} maxLength={4000} value={inviteText} placeholder="说明想合作的内容、时间或分工" onChange={event=>setInviteText(event.target.value)}/>
                <Feedback error={inviteDraft?null:inviteWrite.error}/>
                <button type="button" className="cat-button primary" disabled={!inviteSelected||!inviteText.trim()||inviteWrite.busy} onClick={()=>{try{inviteWrite.setError(null);setInviteDraft({workspaceId:inviteSelected,workspaceName:senderSpaces.find(space=>space.id===inviteSelected)?.name??'',body:invitationInput(item.id,item.version,inviteText)});}catch(reason){inviteWrite.setError(reason instanceof Error?reason.message:'请核对邀请内容。');}}}>核对并发送邀请</button>
              </div>
              <ConfirmDialog open={!!inviteDraft} onOpenChange={open=>{if(!open)setInviteDraft(null);}} title="确认发送协作邀请" description={`以“${inviteDraft?.workspaceName??''}”的名义向${item.publisher_name}发送关于作品《${item.payload.title}》的协作邀请。对方接受后会开启双方站内会话；不会自动成立项目、占用档期或产生费用。`} confirmLabel="确认发送邀请" busy={inviteWrite.busy} error={inviteWrite.error} danger={false} onConfirm={()=>{if(!inviteDraft)return;const draft=inviteDraft;void inviteWrite.write<CreatorInvitation>(`/workspaces/${draft.workspaceId}/marketplace/creator-invitations`,draft.body,row=>{setInviteDone({workspaceId:draft.workspaceId,status:row.status,conversationId:row.conversation_id});setInviteDraft(null);});}}/>
            </>}
          </>:!ownWork&&<p className="market-muted">需要拥有创作者工作区负责人权限，才能向其他创作者发起邀请。</p>}
        </>}
      </section>
    </div>;
  }
  if(loading)return <Loading label="正在确认登录"/>;
  if(!user)return <Link className="cat-button primary" href={`/login?next=${encodeURIComponent(`/discover/${item.id}`)}`}>登录后{item.kind==='service'?'发起需求':'申请承接'}</Link>;
  if(spaces.loading)return <Loading label="正在加载工作区"/>;
  if(spaces.error)return <LoadError message={spaces.error} retry={spaces.reload}/>;
  if(!eligible.length){
    const hasKind=spaces.data?.items.some(space=>space.kind===(item.kind==='demand'?'creator':'client'))??false;
    return hasKind?<p className="market-muted">{item.kind==='demand'?'只有创作者工作区所有者或管理员可以代表团队正式申请。':'当前账号是品牌工作区只读成员；只有所有者、管理员或成员可以发起定制需求。'}</p>:<Link className="cat-button" href="/workspaces">选择或创建{item.kind==='service'?'品牌':'创作者'}工作区</Link>;
  }
  return <div className="market-action"><label htmlFor="market-action-workspace">办理工作区</label><select id="market-action-workspace" value={selected} onChange={e=>setChosen(e.target.value)}><option value="">选择工作区</option>{eligible.map(space=><option key={space.id} value={space.id}>{space.name}</option>)}</select>{selected&&<Link className="cat-button primary" href={`/app/${selected}/marketplace?${item.kind==='service'?'service':'apply'}=${item.id}&revision=${item.version}`}>{item.kind==='service'?'发起定制需求':'申请承接'}<ArrowUpRight size={16} aria-hidden="true"/></Link>}</div>;
}
