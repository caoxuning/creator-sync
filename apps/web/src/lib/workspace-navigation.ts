import {workspaceHome} from './workspace-entry.ts';

type Space = {id: string; kind: string; role?: string};
type IconName = 'home' | 'chat' | 'market' | 'planning' | 'cooperation' | 'catalog' | 'assets' | 'settings' | 'members' | 'workspaces' | 'account' | 'profile' | 'platform';
export type NavigationItem = {label: string; href: string};
export type NavigationGroup = NavigationItem & {id: string; icon: IconName; items: NavigationItem[]};
type Navigation = {main: NavigationGroup[]};

function single(id: string, label: string, itemLabel: string, href: string, icon: IconName): NavigationGroup {
  return {id, label, href, icon, items: [{label: itemLabel, href}]};
}

/* 左侧栏只切换六件大事：工作台 / 聊天 / 市场 / 合作 / 资料 / 管理。
 * 每一件大事下的小功能由壳层的页内分区页签承载（当前分组 items.length > 1 时自动出现），
 * 不再单独占用左侧栏。所有小页必须且只能归属一个分组（activeNavigationGroup 按 items 命中）。 */
export function workspaceNavigation(space?: Space): Navigation {
  if (!space) return {main: [single('workspaces','工作区','工作区','/workspaces','workspaces'), single('account','账户设置','账户设置','/account','account')]};
  const base = `/app/${encodeURIComponent(space.id)}`;
  const manager = space.role === 'owner' || space.role === 'admin';
  const homeLabel = space.kind !== 'client'
    ? (space.role === 'member' ? '团队协作' : '工作台')
    : (space.role === 'member' ? '我的工作' : space.role === 'viewer' ? '品牌概览' : '工作台');
  const home = {label: homeLabel, href: workspaceHome(space)};
  const management: NavigationGroup = {
    id: 'management', label: '管理', href: `${base}/settings`, icon: 'settings', items: [
      {label: '基本设置', href: `${base}/settings`}, {label: '成员与邀请', href: `${base}/members`},
      ...(manager ? [{label: '预算与收支', href: `${base}/finance`}, {label: '经营统计', href: `${base}/reports`}, {label: '操作记录', href: `${base}/audit`}] : []),
    ],
  };
  const chat = single('chat', '聊天', '站内会话', `${base}/messages`, 'chat');
  if (space.kind !== 'client') return {main: [
    {id: 'home', label: homeLabel, href: home.href, icon: 'home', items: [home, {label: '通知与待办', href: `${base}/notifications`}]},
    chat,
    single('market', '市场', '作品与服务', `${base}/marketplace`, 'market'),
    {id: 'cooperation', label: '合作', href: `${base}/projects`, icon: 'cooperation', items: [
      {label: '我的项目', href: `${base}/projects`},
      {label: '合作邀请', href: `${base}/cooperations/list`},
      {label: '资源排期', href: `${base}/resources`},
    ]},
    {id: 'data', label: '资料', href: `${base}/profile`, icon: 'profile', items: [
      {label: '创作者档案', href: `${base}/profile`},
      {label: '成果资产', href: `${base}/library`},
    ]},
    management,
  ]};
  return {main: [
    {id: 'home', label: homeLabel, href: home.href, icon: 'home', items: [home, {label: '通知与待办', href: `${base}/notifications`}]},
    chat,
    single('market', '市场', '供需中心', `${base}/marketplace`, 'market'),
    {id: 'cooperation', label: '合作', href: `${base}/projects`, icon: 'cooperation', items: [
      {label: '内容计划', href: `${base}/plans`},
      {label: '需求简报', href: `${base}/briefs`},
      {label: '合作项目', href: `${base}/projects`},
      {label: '合作邀请', href: `${base}/cooperations/list`},
      {label: '合作方', href: `${base}/partners`},
      {label: '总体项目', href: `${base}/engagements`},
      {label: '资源排期', href: `${base}/resources`},
    ]},
    {id: 'data', label: '资料', href: `${base}/catalog`, icon: 'catalog', items: [
      {label: '品牌与商品', href: `${base}/catalog`},
      {label: '资料库', href: `${base}/assets`},
      {label: '成果资产', href: `${base}/library`},
    ]},
    management,
  ]};
}

export function matchesNavigation(pathname: string, href: string) {
  if (href.endsWith('/cooperations/list')) return pathname.startsWith(`${href.slice(0,-4)}`);
  return pathname === href || pathname.startsWith(`${href}/`);
}
export function activeNavigationGroup(navigation: Navigation, pathname: string) {
  return navigation.main.find(group => group.items.some(item => matchesNavigation(pathname,item.href)));
}
export function navigationItem(navigation: Navigation, pathname: string) {
  return activeNavigationGroup(navigation,pathname)?.items.find(item => matchesNavigation(pathname,item.href));
}
