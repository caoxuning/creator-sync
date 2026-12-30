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
  MessageSquare,
  Package,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings2,
  ShieldCheck,
  Store,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import { motion, MotionConfig } from "motion/react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api, errorMessage } from "@/lib/api";
import { kindLabels, roleLabels } from "@/lib/domain";
import { rememberWorkspace, preferenceStorage, workspaceHome, workspaceSwitchDestination } from "@/lib/workspace-entry";
import { workspaceNavigation, activeNavigationGroup, navigationItem, matchesNavigation, type NavigationGroup } from "@/lib/workspace-navigation";
import type { WorkspaceList, Workspace } from "@/lib/types";
import { useResource } from "@/lib/use-resource";
import { useSession } from "./session";
import { DevRolesLink } from "./dev-roles-link";
import { DevRoleTabs } from "./dev-role-tabs";
import { InboxBell } from "./inbox/bell";
import { ThemeToggle } from "./theme-toggle";
import { requestWorkspaceNavigation } from '@/lib/production-navigation';
import { Feedback, IconAction, LoadError, Loading } from "./ui";
import { platformItems } from "./platform-nav";
import { CommandPalette, type CommandGroup } from "./command-palette";
import "./catalog/catalog.css";
import "./brand/brand.css";

type WorkspaceContextValue = {
  workspace: Workspace;
  updateWorkspace: (value: Workspace) => void;
  reloadWorkspace: () => void;
};
const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);
const navigationIcons = {home:House, chat:MessageSquare, market:Store, planning:CalendarDays, cooperation:FolderOpen, catalog:Package, assets:ImageIcon, settings:Settings2, members:UsersRound, workspaces:LayoutGrid, account:UserRound, profile:NotebookPen, platform:ShieldCheck};

/* 激活指示滑动：轻弹簧、无回弹过冲（Motion layoutId），尊重 reducedMotion="user"。 */
const indicatorSpring = { type: "spring", bounce: 0.18, duration: 0.38 } as const;

const platformTitles: Record<string, string> = {
  "/platform/users": "用户管理",
  "/platform/content": "公开内容",
  "/platform/complaints": "投诉管理",
  "/platform/operations": "运行与用量",
};

export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("Workspace route context required");
  return value;
}

/** 唯一持久壳层：所有受保护路由共用同一个实例，路由切换时侧栏与顶栏不重挂载。
 *  `/app/<workspaceId>` 由路径推导工作区并加载；其余路由（个人空间、平台管理、我的投诉）沿用同一侧栏骨架。 */
export function ProtectedShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const match = pathname.match(/^\/app\/([^/]+)/);
  const workspaceId = match ? decodeURIComponent(match[1]) : null;
  const resource = useResource<Workspace>(workspaceId ? `/workspaces/${encodeURIComponent(workspaceId)}` : null);
  const workspace = workspaceId ? resource.data : undefined;
  const content = !workspaceId ? children : resource.loading ? (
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
  ) : null;
  return (
    <Shell workspace={workspace} workspaceLoading={Boolean(workspaceId) && resource.loading && !workspace}>
      {content}
    </Shell>
  );
}

export function Shell({
  workspace,
  workspaceLoading = false,
  children,
}: {
  workspace?: Workspace;
  workspaceLoading?: boolean;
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
  const [paletteOpen, setPaletteOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const mobileNavButtonRef = useRef<HTMLButtonElement>(null);
  const mobileNavRef = useRef<HTMLElement>(null);
  const initialPath = useRef(pathname);
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  const closePalette = useCallback(() => setPaletteOpen(false), []);
  useEffect(() => {
    if (user && workspace) rememberWorkspace(preferenceStorage(), user.id, workspace.id);
  }, [user?.id, workspace?.id]);
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("bcp:rail-collapsed") === "true");
    } catch {}
  }, []);
  useEffect(() => {
    if (mobileOpen) mobileNavButtonRef.current?.focus();
    setMobileOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!mobileOpen) return;
    const closeMobileNav = () => {
      setMobileOpen(false);
      mobileNavButtonRef.current?.focus();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMobileNav();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (!mobileNavRef.current?.contains(target) && !mobileNavButtonRef.current?.contains(target)) {
        closeMobileNav();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    mobileNavRef.current?.querySelector<HTMLElement>("a")?.focus();
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [mobileOpen]);
  useEffect(() => {
    if (initialPath.current === pathname) return;
    // SPA navigation: move focus to the new page's heading/main region unless a modal dialog owns focus.
    if (document.querySelector('dialog[open]')) return;
    const main = mainRef.current;
    if (!main) return;
    const heading = main.querySelector<HTMLElement>('h1');
    if (heading) heading.tabIndex = -1;
    (heading ?? main).focus();
  }, [pathname]);
  function toggleRail() {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem("bcp:rail-collapsed", String(next));
    } catch {}
  }
  const platformRoute = pathname === "/platform" || pathname.startsWith("/platform/");
  const platformCurrent = platformRoute
    ? Object.entries(platformTitles).find(([href]) => pathname === href || pathname.startsWith(`${href}/`))?.[1] ?? "平台管理"
    : null;
  const platformGroup: NavigationGroup = {
    id: "platform",
    label: "平台管理",
    href: "/platform/users",
    icon: "platform",
    items: platformItems.map(({ label, href }) => ({ label, href })),
  };
  const navigation = platformRoute ? { main: [platformGroup] } : workspaceNavigation(workspace);
  const currentGroup = activeNavigationGroup(navigation, pathname);
  const currentItem = platformRoute ? null : navigationItem(navigation, pathname);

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

  /* 命令面板分组：平台路由只列平台管理入口；工作区路由列六个大模块下的全部页面 + 其它工作区 + 个人入口。 */
  const paletteGroups = useMemo<CommandGroup[]>(() => {
    const groups: CommandGroup[] = [];
    const seen = new Set<string>();
    const push = (label: string, entries: { id?: string; label: string; href: string; hint?: string }[]) => {
      const items = entries
        .filter((entry) => {
          if (seen.has(entry.href)) return false;
          seen.add(entry.href);
          return true;
        })
        .map((entry, position) => ({
          id: entry.id ?? `${groups.length}-${position}-${entry.href}`,
          label: entry.label,
          href: entry.href,
          hint: entry.hint,
        }));
      if (items.length) groups.push({ label, items });
    };
    if (platformRoute) {
      push('平台管理', platformItems.map((item) => ({ id: `platform-${item.key}`, label: item.label, href: item.href })));
    } else {
      push(workspace ? '当前工作区' : '个人空间', navigation.main.flatMap((group) =>
        group.items.map((item) => ({ label: item.label, href: item.href, hint: group.label !== item.label ? group.label : undefined }))));
    }
    push('工作区', (spaces.data?.items ?? []).map((space) => ({
      id: `space-${space.id}`,
      label: space.name,
      href: workspaceHome(space),
      hint: kindLabels[space.kind],
    })));
    push('个人', [
      { id: 'personal-workspaces', label: '全部工作区', href: '/workspaces' },
      { id: 'personal-account', label: '账户设置', href: '/account' },
      { id: 'personal-complaints', label: '我的投诉', href: '/complaints' },
    ]);
    return groups;
  }, [platformRoute, navigation, workspace, spaces.data]);

  const currentLabel = platformRoute ? platformCurrent ?? "平台管理" : pathname === "/complaints" || pathname.startsWith("/complaints/") ? "我的投诉" : currentItem?.label ?? "工作区";
  const creator = workspace?.kind === 'creator';
  const IdentityIcon = creator ? UserRound : Building2;
  const BrandIcon = platformRoute ? ShieldCheck : creator ? NotebookPen : Layers2;
  const brandTitle = platformRoute ? '平台管理' : creator ? '创作者工作台' : '品牌内容工作台';
  const brandHref = platformRoute ? '/platform/users' : '/workspaces';
  return (
    <MotionConfig reducedMotion="user">
    <div
      className="app-frame catalog-frame brand-frame"
      data-collapsed={collapsed}
      data-mobile-open={mobileOpen}
      data-surface={platformRoute ? 'platform' : workspace ? workspace.kind : 'personal'}
    >
      <a className="skip-link" href="#main-content">
        跳至主要内容
      </a>
      <aside className="sidebar">
        <Link className="brand" href={brandHref} aria-label={brandTitle}>
          <BrandIcon size={24} aria-hidden="true" />
          <span className="rail-label">
            {brandTitle}<small>{platformRoute ? '治理与运行' : '内容与协作'}</small>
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
          ref={mobileNavButtonRef}
          className="icon-button mobile-nav-toggle"
          aria-label={mobileOpen ? "关闭导航" : "打开导航"}
          aria-expanded={mobileOpen}
          aria-controls="brand-primary-nav"
          onClick={() => setMobileOpen(!mobileOpen)}
        >
          {mobileOpen ? <X size={19} /> : <Menu size={19} />}
        </button>
        {platformRoute ? (
          <div className="workspace-identity platform">
            <span className="workspace-mark platform" aria-hidden="true"><ShieldCheck size={18} /></span>
            <div className="rail-label">
              <strong>平台管理</strong>
              <span>账户与公开内容治理</span>
            </div>
          </div>
        ) : workspace ? (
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
        ) : workspaceLoading ? (
          <div className="workspace-identity loading-identity" aria-hidden="true">
            <span className="workspace-mark" />
            <div className="rail-label">
              <strong>正在读取工作区</strong>
              <span>稍候片刻</span>
            </div>
          </div>
        ) : (
          <div className="workspace-identity personal">
            <span className="workspace-mark" aria-hidden="true"><UserRound size={18} /></span>
            <div className="rail-label">
              <strong>个人空间</strong>
              <span>账户与工作区</span>
            </div>
          </div>
        )}
        {platformRoute ? (
          <span className="rail-caption rail-label" aria-hidden="true">平台</span>
        ) : workspace ? (
          <span className="rail-caption rail-label" aria-hidden="true">协作</span>
        ) : (
          <span className="rail-caption rail-label" aria-hidden="true">个人</span>
        )}
        <nav
          ref={mobileNavRef}
          id="brand-primary-nav"
          className="primary-nav"
          aria-label="主要导航"
        >
          {navigation.main.map(({ id, href, label, icon, items }) => {
            const Icon = navigationIcons[icon];
            const active = platformRoute ? id === "platform" : currentGroup?.id === id;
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
              {active ? (
                <motion.span layoutId="rail-active" className="rail-active-pill" transition={indicatorSpring} aria-hidden="true" />
              ) : null}
              <Icon size={18} aria-hidden="true" />
              <span className="rail-label">{label}</span>
            </Link>
          );})}
        </nav>
        <div className="sidebar-bottom">
          <DevRolesLink collapsed={collapsed}/>
          <DevRolesLink collapsed={collapsed} kind="creator"/>
          {workspace || platformRoute ? (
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
          <nav className="brand-breadcrumb" aria-label="当前位置">
            {platformRoute ? (
              <>
                <span title="平台管理">平台管理</span>
                <ChevronRight size={14} aria-hidden="true" />
                <span title={platformCurrent ?? undefined} aria-current="page">{platformCurrent}</span>
              </>
            ) : (
              <>
                <span title={workspace?.name ?? '个人空间'}>{workspace?.name ?? '个人空间'}</span>
                <ChevronRight size={14} aria-hidden="true" />
                {currentGroup && currentGroup.items.length > 1 && currentGroup.label !== currentLabel && <><span title={currentGroup.label}>{currentGroup.label}</span><ChevronRight size={14} aria-hidden="true" /></>}
                <span title={currentLabel} aria-current="page">{currentLabel}</span>
              </>
            )}
          </nav>
          <button
            type="button"
            className="command-trigger"
            onClick={openPalette}
            aria-label="快速跳转"
            title="快速跳转（⌘K）"
            aria-haspopup="dialog"
            aria-expanded={paletteOpen}
            aria-controls="command-palette-dialog"
            aria-keyshortcuts="Meta+K Control+K"
          >
            <Search size={16} aria-hidden="true" />
            <span className="command-trigger-label">快速跳转</span>
            <kbd aria-hidden="true">⌘K</kbd>
          </button>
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
            {platformRoute ? null : (
              <IconAction
                label={leaving ? "正在退出" : "退出登录"}
                disabled={leaving}
                onClick={logout}
              >
                <LogOut size={18} aria-hidden="true" />
              </IconAction>
            )}
          </div>
        </header>
        <DevRoleTabs workspaceId={workspace?.id} kind={workspace?.kind}/>
        {error ? (
          <div className="global-feedback">
            <Feedback error={error} />
          </div>
        ) : null}
        <main ref={mainRef} id="main-content" className="main-content" tabIndex={-1}>
          {!platformRoute && currentGroup && currentGroup.items.length > 1 && (
            <nav className={`section-navigation section-navigation-${currentGroup.id}`} aria-label={`${currentGroup.label}页面`}>
              {currentGroup.items.map(item => {
                const active = matchesNavigation(pathname, item.href);
                return (
                <Link key={item.href} href={item.href} className={active ? 'section-link active' : 'section-link'}
                  aria-current={active ? pathname === item.href ? 'page' : 'location' : undefined}>
                  {active ? (
                    <motion.span layoutId="section-active" className="section-active-bar" transition={indicatorSpring} aria-hidden="true" />
                  ) : null}
                  {item.label}
                </Link>
                );
              })}
            </nav>
          )}
          <div key={pathname} className="brand-page-content">
            {children}
          </div>
        </main>
      </div>
      <CommandPalette open={paletteOpen} onOpen={openPalette} onClose={closePalette} groups={paletteGroups} activePath={pathname} />
    </div>
    </MotionConfig>
  );
}
