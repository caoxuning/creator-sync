import {readdir, readFile} from 'node:fs/promises';
import {dirname, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const build = resolve(root, 'apps/web', process.env.BCP_ISOLATED_PREVIEW === '1' ? '.next-build' : '.next');
let traces = 0;
let failures = 0;
let documentFailures = 0;
async function inspect(directory) {
  for (const entry of await readdir(directory, {withFileTypes:true})) {
    const path = resolve(directory,entry.name);
    if (entry.isDirectory()) await inspect(path);
    else if (entry.name.endsWith('.nft.json')) {
      traces++;
      const trace = JSON.parse(await readFile(path,'utf8'));
      if (!Array.isArray(trace.files)) throw Error('Invalid production trace');
      if (trace.files.some(file => resolve(dirname(path),file).split(sep).includes('.private'))) {
        failures++;
        console.error(`Private file included by production trace: ${path.slice(build.length+1)}`);
      }
      if (trace.files.some(file => {
        const resolved=resolve(dirname(path),file);
        return resolved.startsWith(resolve(root,'docs')+sep) || resolved===resolve(root,'AGENTS.md') || resolved.startsWith(resolve(root,'../项目规划')+sep);
      })) {
        documentFailures++;
        console.error(`Development project document included by production trace: ${path.slice(build.length+1)}`);
      }
    }
  }
}
try {
  await inspect(build);
  if (!traces) throw Error('No production traces found');
  console.log(`Production traces checked: ${traces}; private-file violations: ${failures}`);
  console.log(`Development-document violations: ${documentFailures}`);
  if (failures || documentFailures) process.exitCode=1;
} catch {
  console.error('Production private-file verification could not complete. Build first.');
  process.exitCode=1;
}
