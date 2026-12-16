import {createHash} from 'node:crypto';
import {lstat, readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

export const foundationFiles = [
  'package-lock.json', 'apps/api/requirements.lock',
  'apps/api/app/worker.py', 'apps/api/app/worker_cli.py',
  'apps/api/app/services/worker_cleanup.py', 'apps/api/app/services/worker_runtime.py',
  'apps/api/app/config.py', 'apps/api/app/main.py',
  'apps/api/app/routes/catalog.py', 'apps/api/app/services/catalog_media.py',
  'infra/api.Dockerfile', 'infra/web.Dockerfile', 'infra/full-stack.compose.yaml',
  'infra/init-full-stack-db.sh', '.dockerignore',
  'tests/infra-common.ps1', 'scripts/start-full-stack.ps1',
  'scripts/verify-full-stack.ps1', 'tests/e2e/full-stack-foundation.spec.ts',
];

// A dated local acceptance snapshot, not live health or whole-system acceptance.
export async function readFoundationGate(root: string): Promise<boolean> {
  try {
    const file = resolve(root, 'docs/acceptance/B-runtime-gate.json');
    const stamp = JSON.parse(await readFile(/* turbopackIgnore: true */ file, 'utf8'));
    if (stamp.schema_version !== 1 || stamp.package !== 'B' || stamp.scope !== 'runtime' || stamp.decision !== 'accepted' || !Number.isFinite(Date.parse(stamp.verified_at))) return false;
    if (!/^bcp-full-stack-verify-[a-f0-9]{12}$/.test(stamp.project)) return false;
    for (const key of ['passed', 'coldBuild', 'apiWorkerVerified', 'browserVerified']) {
      if (stamp.checks?.[key] !== true) return false;
    }
    const empty = stamp.empty;
    if (empty?.beforeMigrations !== true || empty.databaseTables !== 0 || empty.redisKeys !== 0 || empty.mediaFiles !== 0) return false;
    for (const path of foundationFiles) {
      const file = resolve(root, path), info = await lstat(file);
      if (!info.isFile() || info.isSymbolicLink() || info.size > 4 * 1024 * 1024) return false;
      const digest = createHash('sha256').update(await readFile(/* turbopackIgnore: true */ file)).digest('hex');
      if (stamp.artifacts?.[path] !== digest) return false;
    }
    return true;
  } catch {return false;}
}
