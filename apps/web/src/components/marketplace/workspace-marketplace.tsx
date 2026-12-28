'use client';

import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {useWorkspace} from '../shell';
import {CreatorListings} from './creator-listings';
import {CreatorInvitations} from './creator-invitations';
import {AcquisitionForm,Consultations,CreatorApplications} from './acquisition';
import {BrandDemands,BrandApplications} from './brand-demands';
import {MarketBackdrop} from './market-backdrop';
import {MarketHome} from './market-home';
import {MarketMasthead} from './market-masthead';
import {MarketScrollEffects} from './market-scroll-effects';
import {ProfileManager} from './public-profile';

const uuid=/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
export function WorkspaceMarketplace() {
  const {workspace}=useWorkspace();const params=useSearchParams();
  const creator=workspace.kind==='creator';
  const title=creator?'作品与服务':'供需中心';
  const tabs=creator
    ?[{id:'home',label:'市场发现'},{id:'work',label:'作品管理'},{id:'service',label:'服务套餐'},{id:'invitations',label:'协作邀请'},{id:'applications',label:'我的申请'}]
    :[{id:'home',label:'市场发现'},{id:'demands',label:'公开需求'},{id:'consultations',label:'服务咨询'}];
  tabs.push({id:'profile',label:'公开资料'});
  const tab=tabs.some(t=>t.id===params.get('tab'))?params.get('tab')!:tabs[0].id;
  const service=params.get('service'),apply=params.get('apply'),listing=params.get('listing');
  const revision=Number(params.get('revision'));
  const base=`/workspaces/${workspace.id}/marketplace`;
  const special=Boolean(service||apply||listing);
  const tabsNav=<nav className="market-tabs" aria-label="供需工作台分类"><div className="market-tabs-scroll">{tabs.map(t=><Link key={t.id} aria-current={!special&&tab===t.id?'page':undefined} href={t.id==='home'?`/app/${workspace.id}/marketplace`:`/app/${workspace.id}/marketplace?tab=${t.id}`}>{t.label}</Link>)}</div><span className="market-scroll-progress" aria-hidden="true"/></nav>;
  let content;
  if((service||apply)&&uuid.test(service??apply??'')&&Number.isSafeInteger(revision)&&revision>0)content=<AcquisitionForm key={`${workspace.id}:${workspace.role}:${service??apply}:${revision}`} id={(service??apply)!} revision={revision} mode={service?'service':'apply'}/>;
  else if(!creator&&listing&&uuid.test(listing))content=<BrandApplications key={`${workspace.id}:${workspace.role}:${listing}`} id={listing}/>;
  else if((service||apply||listing))content=<p className="market-notice">入口参数不可用，请从<Link href="/discover">公开发现页</Link>重新选择。</p>;
  else if(tab==='home')content=<MarketHome title={title} creator={creator} tabs={tabsNav}/>;
  else if(tab==='profile')content=<ProfileManager key={`${workspace.id}:${workspace.role}:profile`}/>;
  else if(creator&&tab==='invitations')content=<CreatorInvitations key={`${workspace.id}:${workspace.role}:invitations`}/>;
  else if(creator&&tab==='applications')content=<CreatorApplications key={`${workspace.id}:${workspace.role}:applications`}/>;
  else if(creator)content=<CreatorListings key={`${workspace.id}:${workspace.role}:${tab}`} base={base} workspaceId={workspace.id} role={workspace.role} kind={tab==='service'?'service':'work'}/>;
  else if(tab==='consultations')content=<Consultations key={`${workspace.id}:${workspace.role}:consultations`}/>;
  else content=<BrandDemands key={`${workspace.id}:${workspace.role}:demands`}/>;
  if(!special&&tab==='home')return <section className="cat-scope brand-page bw-page market-page"><MarketBackdrop/>{content}<MarketScrollEffects/></section>;
  return <section className="cat-scope brand-page bw-page market-page market-page-sub"><MarketBackdrop/>{tabsNav}<MarketMasthead title={title} creator={creator} compact/><div className="market-sub-content">{content}</div><MarketScrollEffects/></section>;
}
