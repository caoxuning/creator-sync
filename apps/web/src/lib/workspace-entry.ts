type Space = { id: string; kind: string; role?: string };
type PreferenceStorage = Pick<Storage, "getItem" | "setItem">;
const key = (userId: string) => `bcp:last-workspace:${userId}`;

export function preferenceStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
export function rememberWorkspace(
  storage: PreferenceStorage | null,
  userId: string,
  workspaceId: string,
) {
  try {
    storage?.setItem(key(userId), workspaceId);
  } catch {}
}
export function lastWorkspace(
  storage: PreferenceStorage | null,
  userId: string,
): string | null {
  try {
    return storage?.getItem(key(userId)) ?? null;
  } catch {
    return null;
  }
}
export function workspaceHome(space: Space): string {
  return `/app/${encodeURIComponent(space.id)}/${space.role === 'member' ? 'work' : 'overview'}`;
}
export function loginDestination(
  spaces: readonly Space[],
  next?: string | null,
  remembered?: string | null,
  platformAdmin = false,
): string {
  if (next?.startsWith("/") && !next.startsWith("//")) {
    try {
      const url = new URL(next, "http://entry.local");
      if (platformAdmin === true && url.origin === 'http://entry.local' && /^\/platform(?:\/(users|content|complaints|operations))?$/.test(url.pathname)) return url.pathname === '/platform' ? '/platform/users' : url.pathname;
      if (url.origin === 'http://entry.local' && url.pathname === '/complaints') return '/complaints';
      if(url.origin === 'http://entry.local' && /^\/discover(?:\/[0-9a-f-]{36})?$/i.test(url.pathname)) return `${url.pathname}${url.search}${url.hash}`;
      const match = url.pathname.match(
        /^\/app\/([^/]+)(?:\/([^/]+))?(?:\/(.*))?$/,
      );
      const space = match && spaces.find((item) => item.id === match[1]);
      if (url.origin === "http://entry.local" && space) {
        const section = match[2];
        const allowed =
          space.kind === "client"
            ? [
                "overview",
                "work",
                "catalog",
                "plans",
                "briefs",
                "projects",
                "resources",
                "engagements",
                "marketplace",
                "assets",
                "library",
                "messages",
                "notifications",
                "partners",
                "cooperations",
                ...(['owner','admin'].includes(space.role ?? '') ? ['audit','finance','reports'] : []),
                "members",
                "settings",
              ]
            : ["overview", "work", "projects", "resources", "library", "messages", "notifications", "cooperations", "profile", "marketplace", "members", "settings",...(['owner','admin'].includes(space.role ?? '') ? ['finance','reports','audit'] : [])];
        const detail = match[3];
        const validDetail =
          (section === 'cooperations' ? detail === 'list' || /^[0-9a-f-]{36}(?:\/changes)?$/i.test(detail ?? '') : !detail) ||
          (["briefs", "projects", "engagements"].includes(section) &&
            /^[0-9a-f-]{36}$/i.test(detail)) ||
          (section==='projects'&&/^[0-9a-f-]{36}\/creative$/i.test(detail??'')) ||
          (space.kind==='creator'&&section==='projects'&&/^[0-9a-f-]{36}\/pages\/[0-9a-f-]{36}$/i.test(detail??''));
        if (!section) return workspaceHome(space);
        if (allowed.includes(section) && validDetail)
          return `${url.pathname}${url.search}${url.hash}`;
      }
    } catch {}
  }
  if (platformAdmin === true) return '/platform/users';
  const space =
    spaces.find((item) => item.id === remembered) ??
    (spaces.length === 1 ? spaces[0] : undefined);
  return space ? workspaceHome(space) : "/workspaces";
}

export function cooperationListHref(workspaceId: string, offset = 0): string {
  const base = `/app/${encodeURIComponent(workspaceId)}/cooperations/list`;
  return offset > 0 ? `${base}?offset=${offset}` : base;
}

export function workspaceSwitchDestination(space: Space, current: string): string {
  const section = current.split('/')[3]?.split(/[?#]/)[0];
  const base = `/app/${encodeURIComponent(space.id)}`;
  if (section === 'cooperations') return cooperationListHref(space.id);
  if (section === 'members' || section === 'settings') return `${base}/${section}`;
  if (section === 'marketplace') return `${base}/marketplace`;
  if (section === 'resources') return `${base}/resources`;
  if (section === 'library') return `${base}/library`;
  if (section === 'messages') return `${base}/messages`;
  if (section === 'notifications') return `${base}/notifications`;
  if (section === 'finance') return ['owner','admin'].includes(space.role ?? '') ? `${base}/finance` : workspaceHome(space);
  if (section === 'reports') return ['owner','admin'].includes(space.role ?? '') ? `${base}/reports` : workspaceHome(space);
  if (section === 'audit') return ['owner','admin'].includes(space.role ?? '') ? `${base}/audit` : workspaceHome(space);
  if (space.kind === 'creator') return section === 'profile' ? `${base}/profile` : workspaceHome(space);
  if (['overview','work','profile'].includes(section)) return workspaceHome(space);
  if (['catalog','plans','briefs','projects','engagements','assets','partners'].includes(section)) return `${base}/${section}`;
  return `${base}/members`;
}
