import {workspaceHome} from './workspace-entry.ts';

type Space = {id: string; kind: string; role?: string};
type IconName = 'home' | 'planning' | 'cooperation' | 'catalog' | 'assets' | 'settings' | 'members' | 'workspaces' | 'account' | 'profile';
export type NavigationItem = {label: string; href: string};
export type NavigationGroup = NavigationItem & {id: string; icon: IconName; items: NavigationItem[]};
type Navigation = {main: NavigationGroup[]; management?: NavigationGroup};

function single(id: string, label: string, href: string, icon: IconName): NavigationGroup {
  return {id, label, href, icon, items: [{label, href}]};
}

export function workspaceNavigation(space?: Space): Navigation {
  if (!space) return {main: [single('workspaces','工作区','/workspaces','workspaces'), single('account','账户设置','/account','account')]};
  const base = `/app/${encodeURIComponent(space.id)}`;
  const manager = space.role === 'owner' || space.role === 'admin';
  if (space.kind !== 'client') return {main: [
    {id:'home',label:space.role === 'member' ? '团队协作' : '工作台',href:workspaceHome(space),icon:'home',items:[
      {label:space.role === 'member' ? '团队协作' : '工作台',href:workspaceHome(space)}, {label:'站内会话',href:`${base}/messages`},
      {label:'通知与待办',href:`${base}/notifications`},
    ]},
    {id:'projects',label:'我的项目',href:`${base}/projects`,icon:'cooperation',items:[
      {label:'我的项目',href:`${base}/projects`},{label:'资源排期',href:`${base}/resources`},{label:'成果资产',href:`${base}/library`},
    ]},
    single('cooperation','合作邀请',`${base}/cooperations/list`,'cooperation'),
    {id:'profile',label:'创作者档案',href:`${base}/profile`,icon:'profile',items:[
      {label:'创作者档案',href:`${base}/profile`},{label:'作品与服务',href:`${base}/marketplace`},
    ]},
  ], management: {id:'management',label:'工作区管理',href:`${base}/settings`,icon:'settings',items:[
    {label:'基本设置',href:`${base}/settings`}, {label:'成员与邀请',href:`${base}/members`},
    ...(manager ? [{label:'预算与收支',href:`${base}/finance`},{label:'经营统计',href:`${base}/reports`},{label:'操作记录',href:`${base}/audit`}] : []),
  ]}};
  return {
    main: [
      {id:'home',label:space.role === 'member' ? '我的工作' : space.role === 'viewer' ? '品牌概览' : '工作台',href:workspaceHome(space),icon:'home',items:[
        {label:space.role === 'member' ? '我的工作' : space.role === 'viewer' ? '品牌概览' : '工作台',href:workspaceHome(space)}, {label:'站内会话',href:`${base}/messages`},
        {label:'通知与待办',href:`${base}/notifications`},
      ]},
      {id:'planning',label:'计划与需求',href:`${base}/plans`,icon:'planning',items:[
        {label:'内容计划',href:`${base}/plans`}, {label:'需求简报',href:`${base}/briefs`},
      ]},
      {id:'cooperation',label:'合作管理',href:`${base}/projects`,icon:'cooperation',items:[
        {label:'总体项目',href:`${base}/engagements`},
        {label:'供需中心',href:`${base}/marketplace`},
        {label:'合作项目',href:`${base}/projects`}, {label:'合作邀请',href:`${base}/cooperations/list`}, {label:'合作方',href:`${base}/partners`}, {label:'资源排期',href:`${base}/resources`},
      ]},
      single('catalog','品牌与商品',`${base}/catalog`,'catalog'),
      {id:'assets',label:'资料库',href:`${base}/assets`,icon:'assets',items:[
        {label:'资料库',href:`${base}/assets`},{label:'成果资产',href:`${base}/library`},
      ]},
    ],
    management: {id:'management',label:'工作区管理',href:`${base}/settings`,icon:'settings',items:[
      {label:'基本设置',href:`${base}/settings`}, {label:'成员与邀请',href:`${base}/members`},
      ...(manager ? [{label:'预算与收支',href:`${base}/finance`},{label:'经营统计',href:`${base}/reports`}] : []),
      ...(manager ? [{label:'操作记录',href:`${base}/audit`}] : []),
    ]},
  };
}

export function matchesNavigation(pathname: string, href: string) {
  if (href.endsWith('/cooperations/list')) return pathname.startsWith(`${href.slice(0,-4)}`);
  return pathname === href || pathname.startsWith(`${href}/`);
}
export function activeNavigationGroup(navigation: Navigation, pathname: string) {
  return [...navigation.main, ...(navigation.management ? [navigation.management] : [])]
    .find(group => group.items.some(item => matchesNavigation(pathname,item.href)));
}
export function navigationItem(navigation: Navigation, pathname: string) {
  return activeNavigationGroup(navigation,pathname)?.items.find(item => matchesNavigation(pathname,item.href));
}
