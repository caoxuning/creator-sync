import test from 'node:test';
import assert from 'node:assert/strict';
import * as domain from '../src/lib/brand-workflow.ts';

test('accepted task does not close six required images with only one accepted', () => {
  assert.equal(domain.canArchiveProject([{status:'accepted'}], [], {
    delivery_baseline_established:true, archive_blockers:['deliveries_incomplete'],
  }), false);
});
test('legacy baseline and authoritative source/handover blockers prevent closure', () => {
  for (const blocker of ['delivery_baseline_required','source_ack_required','handover_required','pending_changes']) {
    assert.equal(domain.canArchiveProject([{status:'accepted'}], [], {
      delivery_baseline_established:blocker !== 'delivery_baseline_required', archive_blockers:[blocker],
    }), false);
  }
  assert.equal(domain.canArchiveProject([{status:'accepted'}], [], {delivery_baseline_established:true,archive_blockers:[]}), true);
});
test('image quantity equals proof count; bundles declare actual units and cannot exceed remaining', () => {
  assert.equal(typeof domain.submissionQuantity, 'function');
  assert.equal(domain.submissionQuantity('image', 2, '99', 6), 2);
  assert.equal(domain.submissionQuantity('detail_page', 3, '1', 2), 1);
  for (const quantity of ['0','1.5','1000','']) assert.throws(() => domain.submissionQuantity('article',1,quantity,999));
  assert.throws(() => domain.submissionQuantity('image',2,'2',1));
  assert.throws(() => domain.submissionQuantity('image',0,'1',6));
});
test('viewer and departed assignees are never new assignment choices', () => {
  assert.equal(typeof domain.eligibleAssignees, 'function');
  assert.deepEqual(domain.eligibleAssignees([{user_id:'a',role:'owner'},{user_id:'v',role:'viewer'},{user_id:'m',role:'member'}]).map(x=>x.user_id), ['a','m']);
});
test('additive delivery definitions validate quantities without altering existing rows', () => {
  assert.equal(typeof domain.validateDeliveryDefinitions, 'function');
  assert.throws(() => domain.validateDeliveryDefinitions([],true));
  assert.throws(() => domain.validateDeliveryDefinitions([{title:'主图',content_type:'image',required_quantity:0}]));
  assert.deepEqual(domain.validateDeliveryDefinitions([{title:' 新增详情 ',content_type:'detail_page',required_quantity:2}]), [{title:'新增详情',content_type:'detail_page',required_quantity:2}]);
});

test('handover reasons distinguish removal, departure and read-only downgrade', () => {
  assert.equal(domain.handoverReasonLabels?.member_removed,'成员已移除');
  assert.equal(domain.handoverReasonLabels?.member_left,'成员已退出');
  assert.equal(domain.handoverReasonLabels?.member_read_only,'成员已转为只读');
});

test('editing legacy task metadata does not implicitly relink or clear its delivery item', () => {
  assert.equal(typeof domain.deliveryLinkUpdate,'function');
  assert.deepEqual(domain.deliveryLinkUpdate(null,''),{});
  assert.deepEqual(domain.deliveryLinkUpdate('delivery-a','delivery-a'),{});
  assert.deepEqual(domain.deliveryLinkUpdate(null,'delivery-a'),{deliverable_id:'delivery-a'});
  assert.throws(()=>domain.deliveryLinkUpdate('delivery-a',''));
});

test('unreconciled legacy quantity is unknown, never presented as zero completed units', () => {
  assert.equal(typeof domain.declaredQuantityLabel,'function');
  assert.equal(domain.declaredQuantityLabel(0,undefined),'历史数量未核对');
  assert.equal(domain.declaredQuantityLabel(2,'张'),'2 张');
  assert.equal(domain.declaredQuantityLabel(1,'套'),'1 套');
});
