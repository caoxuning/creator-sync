import test from 'node:test';
import assert from 'node:assert/strict';
import {parseConsultationIntent,isDefiniteRejection,listingDisplay} from '../src/components/marketplace/intent.ts';

const body={request_id:'11111111-1111-4111-8111-111111111111',service_id:'22222222-2222-4222-8222-222222222222',service_version:2,brand_id:'33333333-3333-4333-8333-333333333333',title:'原需求',requirements:'原约定',due_date:'2028-01-20',option_keys:['rush']};
test('pending consultation retains an exact request identity across recovery, not newly edited fields',()=>{
  assert.deepEqual(parseConsultationIntent(JSON.stringify(body),body.service_id),body);
  assert.equal(parseConsultationIntent(JSON.stringify(body),'other'),null);
  assert.equal(parseConsultationIntent('{broken',body.service_id),null);
  assert.equal(parseConsultationIntent(JSON.stringify({...body,service_version:0}),body.service_id),null);
  assert.equal(parseConsultationIntent(JSON.stringify({...body,option_keys:['rush','rush']}),body.service_id),null);
});
test('network, server and request-identity conflicts remain uncertain; validation rejection unlocks correction',()=>{
  for(const code of [0,401,403,404,408,429,500,503])assert.equal(isDefiniteRejection(code,'internal_error'),false);
  assert.equal(isDefiniteRejection(409,'marketplace_request_conflict'),false);
  assert.equal(isDefiniteRejection(422,'invalid_input'),true);
  assert.equal(isDefiniteRejection(409,'marketplace_version_conflict'),true);
});
test('published demand previews use published fields and explicitly retain a separate draft',()=>{
  const row={status:'published',draft:{title:'未发布的新标题'},published:{payload:{title:'已确认公开标题'}}};
  assert.equal(listingDisplay(row).title,'已确认公开标题');
  assert.equal(listingDisplay({...row,status:'draft',published:null}).title,'未发布的新标题');
});
