export type DevRole = 'owner' | 'admin' | 'member' | 'viewer';

export function devRoleDestination(workspaceId: string, role: DevRole, pathname: string, search = '', kind: 'client' | 'creator' = 'client') {
  const base = `/app/${encodeURIComponent(workspaceId)}`;
  const home = `${base}/${role === 'member' ? 'work' : 'overview'}`;
  if (!pathname.startsWith(`${base}/`)) return home;
  const relative = pathname.slice(base.length);
  if (relative === '/finance') return role === 'owner' || role === 'admin' ? `${pathname}${search.startsWith('?') ? search : ''}` : home;
  if (relative === '/reports') return role === 'owner' || role === 'admin' ? `${pathname}${search.startsWith('?') ? search : ''}` : home;
  if (relative === '/library') return `${pathname}${search.startsWith('?') ? search : ''}`;
  if (relative === '/messages') return `${pathname}${search.startsWith('?') ? search : ''}`;
  if (relative === '/notifications') return `${pathname}${search.startsWith('?') ? search : ''}`;
  if (relative === '/audit' && role !== 'owner' && role !== 'admin') return home;
  if (/^\/projects\/[a-zA-Z0-9-]+\/creative$/.test(relative)) return `${pathname}${search.startsWith('?') ? search : ''}`;
  if (/^\/cooperations\/[a-zA-Z0-9-]+\/changes$/.test(relative)) return `${pathname}${search.startsWith('?') ? search : ''}`;
  if (kind === 'creator') {
    if (/^\/projects\/[a-zA-Z0-9-]+\/pages\/[a-zA-Z0-9-]+$/.test(relative)) return `${pathname}${search.startsWith('?') ? search : ''}`;
    if (!/^\/(?:profile|marketplace|settings|members|resources|audit)$|^\/projects(?:\/[a-zA-Z0-9-]+)?$|^\/cooperations\/(?:list|[a-zA-Z0-9-]+)$/.test(relative)) return home;
    return `${pathname}${search.startsWith('?') ? search : ''}`;
  }
  if (!/^\/(?:assets|catalog|plans|marketplace|partners|settings|members|audit|resources)$|^\/(?:briefs|projects|engagements|cooperations)(?:\/[a-zA-Z0-9-]+)?$/.test(relative)) return home;
  return `${pathname}${search.startsWith('?') ? search : ''}`;
}
