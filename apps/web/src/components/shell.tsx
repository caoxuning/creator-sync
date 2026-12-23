"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  House,
  ImageIcon,
  Layers2,
  LayoutGrid,
  LogOut,
  Menu,
  Package,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { motion, useReducedMotion } from "motion/react";
import { api, errorMessage } from "@/lib/api";
import { kindLabels, roleLabels } from "@/lib/domain";
import { rememberWorkspace, preferenceStorage, workspaceSwitchDestination } from "@/lib/workspace-entry";
import { workspaceNavigation, activeNavigationGroup, navigationItem, matchesNavigation } from "@/lib/workspace-navigation";
import type { WorkspaceList, Workspace } from "@/lib/types";
import { useResource } from "@/lib/use-resource";
import { useSession } from "./session";
import { DevRolesLink } from "./dev-roles-link";
import { DevRoleTabs } from "./dev-role-tabs";
import { InboxBell } from "./inbox/bell";
import { ThemeToggle } from "./theme-toggle";
import { requestWorkspaceNavigation } from '@/lib/production-navigation';
import { Feedback, IconAction, LoadError, Loading } from "./ui";
import "./catalog/catalog.css";
import "./brand/brand.css";

type WorkspaceContextValue = {
  workspace: Workspace;
  updateWorkspace: (value: Workspace) => void;
  reloadWorkspace: () => void;
};
const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);
const navigationIcons = {home:House, planning:CalendarDays, cooperation:FolderOpen, catalog:Package, assets:ImageIcon, settings:Settings2, members:UsersRound, workspaces:LayoutGrid, account:UserRound, profile:NotebookPen};

export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("Workspace route context required");
  return value;
}

export function WorkspaceShell({
  workspaceId,
  children,
}: {
  workspaceId: string;
  children: ReactNode;
}) {
  const resource = useResource<Workspace>(
    `/workspaces/${encodeURIComponent(workspaceId)}`,
  );
  return (
    <Shell workspace={resource.data}>
      {resource.loading ? (
        <Loading label="正在加载工作区" />
      ) : resource.error ? (
        <div>
          <LoadError message={resource.error} retry={resource.reload} />
          <Link className="text-link" href="/workspaces">
            返回工作区列表
          </Link>
        </div>
      ) : resource.data ? (
        <WorkspaceContext.Provider
          value={{
            workspace: resource.data,
            updateWorkspace: resource.replace,
            reloadWorkspace: resource.reload,
          }}
        >
          {children}
        </WorkspaceContext.Provider>
      ) : null}
    </Shell>
  );
}

export function Shell({
  workspace,
  children,
}: {
  workspace?: Workspace;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, setUser } = useSession();
  const spaces = useResource<WorkspaceList>("/workspaces");
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (user && workspace) rememberWorkspace(preferenceStorage(), user.id, workspace.id);
  }, [user?.id, workspace?.id]);
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("bcp:rail-collapsed") === "true");
    } catch {}
  }, []);
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);
  function toggleRail() {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem("bcp:rail-collapsed", String(next));
    } catch {}
  }
  const navigation = workspaceNavigation(workspace);
  const currentGroup = activeNavigationGroup(navigation, pathname);
  const currentItem = navigationItem(navigation, pathname);

  function logout() {
    requestWorkspaceNavigation('/login',()=>void performLogout());
  }
  async function performLogout() {
    if (leaving) return;
    setLeaving(true);
    setError(null);
    try {
      await api("/auth/logout", { method: "POST" });
      setUser(null);
      router.replace("/login");
    } catch (reason) {
      setError(errorMessage(reason));
      setLeaving(false);
    }
  }

  const currentLabel = currentItem?.label ?? "工作区";
  const creator = workspace?.kind === 'creator';
  const IdentityIcon = creator ? UserRound : Building2;
  const BrandIcon = creator ? NotebookPen : Layers2;
  return (
    <div
      className="app-frame catalog-frame brand-frame"
      data-collapsed={collapsed}
      data-mobile-open={mobileOpen}
    >
      <a className="skip-link" href="#main-content">
        跳至主要内容
      </a>
      <aside className="sidebar">
        <Link className="brand" href="/workspaces" aria-label={creator ? '创作者工作台' : '品牌内容工作台'}>
          <BrandIcon size={24} aria-hidden="true" />
          <span className="rail-label">
            {creator ? '创作者工作台' : '品牌内容工作台'}<small>内容与协作</small>
          </span>
        </Link>
        <button
          type="button"
          className="icon-button rail-toggle"
          onClick={toggleRail}
          aria-label={collapsed ? "展开侧栏" : "收起侧栏"}
          title={collapsed ? "展开侧栏" : "收起侧栏"}
        >
          {collapsed ? (
            <PanelLeftOpen size={18} />
          ) : (
            <PanelLeftClose size={18} />
          )}
        </button>
        <button
          type="button"
          className="icon-button mobile-nav-toggle"
          aria-label={mobileOpen ? "关闭导航" : "打开导航"}
          aria-expanded={mobileOpen}
          aria-controls={navigation.management ? "brand-primary-nav brand-management-nav" : "brand-primary-nav"}
          onClick={() => setMobileOpen(!mobileOpen)}
        >
          {mobileOpen ? <X size={19} /> : <Menu size={19} />}
        </button>
        {workspace ? (
          <div className="workspace-identity">
            <span className={`workspace-mark${creator ? ' creator' : ''}`} aria-hidden="true">
              {workspace.name.slice(0, 1)}
            </span>
            <div className="rail-label">
              <strong>{workspace.name}</strong>
              <span>
                {kindLabels[workspace.kind]} · {roleLabels[workspace.role]}
              </span>
            </div>
          </div>
        ) : (
          <div className="sidebar-label rail-label">个人空间</div>
        )}
        {workspace ? <span className="rail-caption rail-label" aria-hidden="true">协作</span> : null}
        <nav
          id="brand-primary-nav"
          className="primary-nav"
          aria-label="主要导航"
        >
          {navigation.main.map(({ id, href, label, icon, items }) => {
            const Icon = navigationIcons[icon];
            const active = currentGroup?.id === id;
            return (
            <Link
              key={href}
              href={href}
              title={collapsed ? label : undefined}
              aria-label={label}
              className={
                active
                  ? "nav-link active"
                  : "nav-link"
              }
              aria-current={
                active
                  ? items.length > 1 ? "location" : "page"
                  : undefined
              }
            >
              <Icon size={18} aria-hidden="true" />
              <span className="rail-label">{label}</span>
            </Link>
          );})}
        </nav>
        {navigation.management ? (
          <>
            <span className="rail-caption rail-label" aria-hidden="true">管理</span>
            <nav id="brand-management-nav" aria-label="工作区管理入口">
              <Link href={navigation.management.href} className={`nav-link${currentGroup?.id === 'management' ? ' active' : ''}`}
                aria-label="工作区管理" title={collapsed ? '工作区管理' : undefined}
                aria-current={currentGroup?.id === 'management' ? 'location' : undefined}>
                <Settings2 size={18} aria-hidden="true"/><span className="rail-label">工作区管理</span>
              </Link>
            </nav>
          </>
        ) : null}
        <div className="sidebar-bottom">
          <DevRolesLink collapsed={collapsed}/>
          <DevRolesLink collapsed={collapsed} kind="creator"/>
          {workspace ? (
            <Link
              className="nav-link"
              href="/workspaces"
              aria-label="全部工作区"
              title={collapsed ? "全部工作区" : undefined}
            >
              <ArrowLeft size={17} aria-hidden="true" />
              <span className="rail-label">全部工作区</span>
            </Link>
          ) : null}
        </div>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <div className="brand-breadcrumb" aria-label="当前位置">
            <span>{workspace?.name ?? '个人空间'}</span>
            <ChevronRight size={14} aria-hidden="true" />
            {currentGroup && currentGroup.items.length > 1 && <><span>{currentGroup.label}</span><ChevronRight size={14} aria-hidden="true" /></>}
            <span>{currentLabel}</span>
          </div>
          <div className="workspace-switch">
            <label className="sr-only" htmlFor="workspace-switch">
              切换工作区
            </label>
            <IdentityIcon size={17} aria-hidden="true" />
            <select
              data-testid="workspace-switch"
              id="workspace-switch"
              value={workspace?.id ?? ""}
              aria-label="切换工作区"
              onChange={(e) => {
                if (!e.target.value) requestWorkspaceNavigation('/workspaces',()=>router.push("/workspaces"));
                else {
                  const selected = spaces.data?.items.find(
                    (space) => space.id === e.target.value,
                  );
                  if (selected) {
                    const destination=workspaceSwitchDestination(selected, pathname);
                    requestWorkspaceNavigation(destination,()=>router.push(destination));
                  }
                }
              }}
              disabled={spaces.loading || Boolean(spaces.error)}
            >
              <option value="">
                {spaces.loading
                  ? "正在加载工作区..."
                  : spaces.error
                    ? "工作区加载失败"
                    : "全部工作区"}
              </option>
              {spaces.data?.items.map((value) => (
                <option key={value.id} value={value.id}>
                  {value.id === workspace?.id ? workspace.name : value.name}
                </option>
              ))}
            </select>
            <ChevronDown size={14} aria-hidden="true" />
            {spaces.error ? (
              <button className="text-link" onClick={spaces.reload}>
                重试
              </button>
            ) : null}
          </div>
          <div className="account-actions">
            <ThemeToggle />
            {workspace && user && <InboxBell workspaceId={workspace.id} role={workspace.role} userId={user.id} />}
            <Link
              href="/account"
              className="account-link"
              aria-label={`账户设置：${user?.name}`}
            >
              <span className="avatar">
                {user?.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="account-name">{user?.name}</span>
            </Link>
            <IconAction
              label={leaving ? "正在退出" : "退出登录"}
              disabled={leaving}
              onClick={logout}
            >
              <LogOut size={18} aria-hidden="true" />
            </IconAction>
          </div>
        </header>
        <DevRoleTabs workspaceId={workspace?.id} kind={workspace?.kind}/>
        {error ? (
          <div className="global-feedback">
            <Feedback error={error} />
          </div>
        ) : null}
        <main id="main-content" className="main-content">
          {currentGroup && currentGroup.items.length > 1 && (
            <nav className="section-navigation" aria-label={`${currentGroup.label}页面`}>
              {currentGroup.items.map(item => (
                <Link key={item.href} href={item.href} className={matchesNavigation(pathname,item.href) ? 'section-link active' : 'section-link'}
                  aria-current={matchesNavigation(pathname,item.href) ? pathname === item.href ? 'page' : 'location' : undefined}>
                  {item.label}
                </Link>
              ))}
            </nav>
          )}
          <motion.div
            key={pathname}
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduce ? 0 : 0.18 }}
            className="brand-page-content"
          >
            {children}
          </motion.div>
        </main>
      </div>
    </div>
  );
}
