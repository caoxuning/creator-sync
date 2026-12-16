import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../src/lib/api.ts';

test('expired quote errors explain revision without exposing server details',async t=>{
 t.mock.method(globalThis,'fetch',async()=>Response.json({error:{code:'quote_expired',message:'PRIVATE DATABASE DETAILS'}},{status:409}));
 await assert.rejects(api('/workspaces/test/cooperations/test'),error=>/报价.*过期/.test(error.message)&&/新版本/.test(error.message)&&!error.message.includes('PRIVATE'));
});

test('invalid persisted pricing rows require explicit revision without server detail leakage',async t=>{
 t.mock.method(globalThis,'fetch',async()=>Response.json({error:{code:'quote_line_items_invalid',message:'PRIVATE DATABASE DETAILS'}},{status:409}));
 await assert.rejects(api('/workspaces/test/cooperations/test'),error=>/报价明细/.test(error.message)&&!error.message.includes('PRIVATE'));
});

test('unmapped consultation options need an explicit included or excluded decision',async t=>{
 t.mock.method(globalThis,'fetch',async()=>Response.json({error:{code:'quote_source_items_incomplete',message:'PRIVATE DATABASE DETAILS'}},{status:409}));
 await assert.rejects(api('/workspaces/test/cooperations/test'),error=>/咨询选项/.test(error.message)&&/包含.*不包含/.test(error.message)&&!error.message.includes('PRIVATE'));
});
