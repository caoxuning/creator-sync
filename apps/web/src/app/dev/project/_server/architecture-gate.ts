import {createHash} from 'node:crypto';
import {lstat, readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

export const architectureFiles = [
  'docs/architecture/00-current-architecture.md',
  'docs/architecture/01-scope-trace.md',
  'docs/architecture/features.json',
  'docs/architecture/05-current-diagrams.md',
  'docs/architecture/06-user-journeys.md',
  'docs/architecture/07-decisions-and-differences.md',
  'docs/architecture/generated/inventory.json',
  'docs/architecture/generated/02-page-map.md',
  'docs/architecture/generated/03-api-map.md',
  'docs/architecture/generated/04-data-dictionary.md',
  'docs/architecture/generated/05-domain-er.md',
  'docs/acceptance/2026-11-11-A-completion.md',
];

// A dated design snapshot, not a live business test or an authorization decision.
export async function readArchitectureGate(root: string): Promise<boolean> {
  try {
    const stamp = JSON.parse(await readFile(resolve(root, 'docs/acceptance/A-design-gate.json'), 'utf8'));
    if (stamp.schema_version !== 1 || stamp.package !== 'A' || stamp.scope !== 'design' || stamp.decision !== 'accepted' || !Number.isFinite(Date.parse(stamp.verified_at))) return false;
    for (const path of architectureFiles) {
      const file = resolve(root, path), info = await lstat(file);
      if (!info.isFile() || info.isSymbolicLink() || info.size > 4 * 1024 * 1024) return false;
      // Development-only documents are read locally, never copied into production traces.
      const digest = createHash('sha256').update(await readFile(/* turbopackIgnore: true */ file)).digest('hex');
      if (stamp.artifacts?.[path] !== digest) return false;
    }
    return true;
  } catch {return false;}
}
