import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {jkFiles} from '../apps/web/src/app/dev/project/_server/jk-gates.ts';

if(!process.argv.includes('--record'))throw Error('Recording requires --record after independent review.');
const root=resolve(import.meta.dirname,'..');
const pytest=file=>JSON.parse(execFileSync(resolve(root,'.venv/Scripts/python.exe'),['-c',`import json,sys,xml.etree.ElementTree as E
r=E.parse(sys.argv[1]).getroot();s=r.find('testsuite')
print(json.dumps({k:int(s.get(k,'0')) for k in ['tests','failures','errors','skipped']}))`,resolve(root,file)],{encoding:'utf8',windowsHide:true}));
const integration=pytest('.runtime/jk-closure-parent.xml'),videoFinal=pytest('.runtime/jk-video-final.xml');
for(const result of [integration,videoFinal])if(result.failures||result.errors||result.skipped)throw Error('Failed or skipped API evidence cannot certify acceptance.');
if(integration.tests<109||videoFinal.tests<21)throw Error('Incomplete API evidence.');
const browser=JSON.parse(readFileSync(resolve(root,'.runtime/jk-closure-browser-final.json'),'utf8')).stats;
if(browser.expected!==3||browser.unexpected||browser.flaky||browser.skipped)throw Error('Incomplete browser evidence.');
const packages=Object.fromEntries(['J','K'].map(code=>[code,{decision:'accepted',apiVerified:true,browserVerified:true,reviewed:true,artifacts:Object.fromEntries(jkFiles[code].map(file=>[file,createHash('sha256').update(readFileSync(resolve(root,file))).digest('hex')]))}]));
const stamp={schema_version:1,verified_at:new Date().toISOString(),scope:'J reserved generation handoff and K business acceptance only; no live model, full-role, six-chain or release certification.',report:'docs/acceptance/2026-11-19-JK-completion.md',evidence:{integrationBeforeAudioFix:integration,videoAfterAudioFix:videoFinal,browserFinal:browser},packages};
writeFileSync(resolve(root,'docs/acceptance/JK-closure-gate.json'),JSON.stringify(stamp,null,2)+'\n');
console.log('Recorded J/K reviewed source-bound business acceptance. No upstream, role or chain gate changed.');
