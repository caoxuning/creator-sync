export function foundationTarget(raw: string | undefined, project: string | undefined): string | null {
  if (!raw && !project) return null;
  if (!raw || !/^bcp-full-stack-verify-[a-f0-9]{12}$/.test(project ?? '')) throw Error('Explicit isolated foundation target required');
  const url = new URL(raw);
  const port = Number(url.port);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || port < 9000 || port > 9999 || [9001, 9002].includes(port) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw Error('Unsafe foundation verification target');
  return url.origin;
}
