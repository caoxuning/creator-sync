import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
const file=new URL('../../../tests/e2e/helpers/foundation-target.ts',import.meta.url);
const d=existsSync(file)?await import(file):{};
test('foundation verification never defaults to current development or a remote service',()=>{
 assert.equal(typeof d.foundationTarget,'function');
 assert.equal(d.foundationTarget(undefined,undefined),null);
 assert.equal(d.foundationTarget('http://127.0.0.1:9041','bcp-full-stack-verify-a01234567890'),'http://127.0.0.1:9041');
 for(const value of ['http://127.0.0.1:9001','http://127.0.0.1:9002','http://127.0.0.1:8000','https://example.com:9041','http://user:password@127.0.0.1:9041','http://127.0.0.1:9041/path','http://127.0.0.1:9041?x=1'])assert.throws(()=>d.foundationTarget(value,'bcp-full-stack-verify-a01234567890'));
 assert.throws(()=>d.foundationTarget('http://127.0.0.1:9041','bcp-full-stack'));
});
