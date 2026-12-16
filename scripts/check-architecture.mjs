import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {resolve, relative, isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';

export function traceErrors(features, inventory) {
  const errors=[], seen=new Set();
  const pages=new Set(inventory.pages.map(x=>x.path)), tables=new Set(inventory.tables.map(x=>x.name));
  const apis=new Set(inventory.apis.map(x=>`${x.method} ${x.path}`));
  for(const f of features){
    if(seen.has(f.id)) errors.push(`${f.id}: duplicate ID`); seen.add(f.id);
    if(!/^(D0[1-8]|S00)-\d{2}$/.test(f.id??'') || !f.id.startsWith(`${f.domain}-`))errors.push(`${f.id}: invalid domain/ID`);
    for(const key of ['name','operation','result'])if(typeof f[key]!=='string'||!f[key].trim())errors.push(`${f.id}: missing ${key}`);
    for(const key of ['actors','records','pages','apis','exceptions','sources','gaps'])if(!Array.isArray(f[key]))errors.push(`${f.id}: missing array ${key}`);
    if(['actors','exceptions','sources'].some(key=>!f[key]?.length))errors.push(`${f.id}: missing operation trace`);
    if(!['implemented','partial','planned'].includes(f.status))errors.push(`${f.id}: invalid status`);
    if(f.status==='implemented' && f.gaps?.length)errors.push(`${f.id}: implemented with unresolved gaps`);
    if(['planned','partial'].includes(f.status) && !f.gaps?.length)errors.push(`${f.id}: missing explicit gap`);
    const entrypoints=f.entrypoints??[];
    const validEntrypoints=Array.isArray(entrypoints)&&entrypoints.length>0&&entrypoints.every(path=>typeof path==='string'&&f.sources?.includes(path));
    if(f.entrypoints!==undefined&&(!Array.isArray(entrypoints)||entrypoints.some(path=>!f.sources?.includes(path))))errors.push(`${f.id}: entrypoint must reference a declared source`);
    if(f.status==='planned' && ['records','pages','apis','entrypoints'].some(key=>f[key]?.length))errors.push(`${f.id}: planned feature has live references`);
    if(f.status==='implemented' && (!f.records?.length || ((!f.pages?.length || !f.apis?.length)&&!validEntrypoints)))errors.push(`${f.id}: implemented operation lacks live trace`);
    for(const table of f.records??[])if(!tables.has(table))errors.push(`${f.id}: unknown table ${table}`);
    for(const page of f.pages??[])if(!pages.has(page))errors.push(`${f.id}: unknown page ${page}`);
    for(const api of f.apis??[])if(!apis.has(`${api.method} ${api.path}`))errors.push(`${f.id}: unknown API ${api.method} ${api.path}`);
  }
  return errors;
}

export function checkArchitecture(root) {
  const read=path=>readFileSync(resolve(root,path),'utf8');
  const inventory=JSON.parse(read('docs/architecture/generated/inventory.json'));
  const {features}=JSON.parse(read('docs/architecture/features.json'));
  const errors=traceErrors(features,inventory);
  for(const domain of ['D01','D02','D03','D04','D05','D06','D07','D08','S00'])if(!features.some(f=>f.domain===domain))errors.push(`Missing domain ${domain}`);
  for(const f of features)for(const source of f.sources??[]){
    const path=resolve(root,source), rel=relative(root,path);
    if(isAbsolute(source)||rel.startsWith('..')||!existsSync(path))errors.push(`${f.id}: invalid source ${source}`);
  }
  const scope=read('docs/architecture/01-scope-trace.md'), journeys=read('docs/architecture/06-user-journeys.md');
  for(const f of features)if(!scope.includes(f.id))errors.push(`${f.id}: missing readable trace`);
  const ids=new Set(features.map(f=>f.id));
  for(const match of journeys.matchAll(/\b(?:D0[1-8]|S00)-\d{2}\b/g))if(!ids.has(match[0]))errors.push(`Unknown journey feature ${match[0]}`);
  for(let i=1;i<=6;i++)if(!new RegExp(`^## U0${i}\\b`,'m').test(journeys))errors.push(`Missing U0${i} journey`);
  const documents=['00-current-architecture.md','01-scope-trace.md','05-current-diagrams.md','06-user-journeys.md','07-decisions-and-differences.md','generated/02-page-map.md','generated/03-api-map.md','generated/04-data-dictionary.md','generated/05-domain-er.md'];
  for(const doc of documents){
    const path=`docs/architecture/${doc}`, content=read(path);
    for(const [,target] of content.matchAll(/\]\(([^)]+\.md)(?:#[^)]*)?\)/g)){
      if(/^(https?:|[A-Z]:|\/)/i.test(target))continue;
      const linked=resolve(root,'docs/architecture',doc,'..',target);
      if(!existsSync(linked))errors.push(`${path}: broken Markdown link ${target}`);
    }
  }
  const diagrams=read('docs/architecture/05-current-diagrams.md');
  const fkPairs=new Set(inventory.tables.flatMap(table=>table.fields.flatMap(field=>field.foreign_keys.map(fk=>`${table.name}.${field.name}->${fk.target}`))));
  for(const [,from,column,to] of diagrams.matchAll(/^\s+(\w+) -->\|(\w+)\| (\w+)$/gm)){
    if(!fkPairs.has(`${from}.${column}->${to}.id`))errors.push(`Diagram has unknown FK ${from}.${column}->${to}.id`);
  }
  return {errors, counts:{features:features.length, domains:9, journeys:6, ...inventory.counts}, sourceHash:inventory.revision.source_hash};
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const result=checkArchitecture(resolve(fileURLToPath(new URL('..',import.meta.url))));
    console.log(JSON.stringify(result,null,2)); process.exitCode=result.errors.length ? 1 : 0;
    if(process.argv.includes('--record') && !result.errors.length){
      const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
      const python=resolve(root,process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python');
      const fresh=spawnSync(python,['scripts/export_architecture.py','--check'],{cwd:root,encoding:'utf8',env:{...process.env,PYTHONPATH:resolve(root,'apps/api')}});
      if(fresh.status!==0)throw Error(`Inventory is not current: ${fresh.stdout || fresh.error?.message || 'generator check failed'}`);
      const {architectureFiles}=await import('../apps/web/src/app/dev/project/_server/architecture-gate.ts');
      const artifacts=Object.fromEntries(architectureFiles.map(path=>[path,createHash('sha256').update(readFileSync(resolve(root,path))).digest('hex')]));
      writeFileSync(resolve(root,'docs/acceptance/A-design-gate.json'),JSON.stringify({schema_version:1,package:'A',scope:'design',decision:'accepted',verified_at:new Date().toISOString(),source_hash:result.sourceHash,artifacts},null,2)+'\n');
      console.log('A design snapshot recorded; no B-S, chain or role acceptance changed.');
    }
  }catch(error){console.error(`Architecture validation failed: ${error.message}`);process.exitCode=1;}
}
