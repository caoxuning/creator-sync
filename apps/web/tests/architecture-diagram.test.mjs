import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
const file=new URL('../src/components/project-center/diagram-policy.ts',import.meta.url);
const d=existsSync(file)?await import(file):{};
test('architecture diagrams admit only bounded declarative syntax without configuration, remote images or click directives',()=>{
 assert.equal(typeof d.diagramSource,'function');assert.equal(d.diagramSource('flowchart LR\n A --> B'),'flowchart LR\n A --> B');assert.equal(d.diagramSource('erDiagram\n users ||--o{ sessions : owns').startsWith('erDiagram'),true);
 for(const value of ['%%{init: {"securityLevel":"loose"}}%%\nflowchart LR\n A-->B','flowchart LR\n click A "https://example.com"','<svg onload=alert(1)>','flowchart LR\n A\0B','flowchart LR\n'+ 'x'.repeat(60001),'---\nconfig: bad\n---\nflowchart LR\n A-->B'])assert.throws(()=>d.diagramSource(value));
});
test('diagram export dimensions preserve aspect ratio and cap resource use',()=>{assert.deepEqual(d.exportSize(1000,500),{width:2400,height:1200});assert.deepEqual(d.exportSize(100,10000),{width:40,height:4000});assert.throws(()=>d.exportSize(0,100));});

test('diagram rendering cannot fetch arbitrary images or CSS resources',()=>{
 for(const value of ['flowchart LR\n A@{img:"https://example.com/x.png"}', 'flowchart LR\n A["<img src=data:image/svg+xml,test>"]', 'flowchart LR\n style A fill:url(https://example.com/x)', 'flowchart LR\n A["![x](https://example.com/x)"]'])assert.throws(()=>d.diagramSource(value));
});
