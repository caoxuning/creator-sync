import test from 'node:test';
import assert from 'node:assert/strict';
import {blockerLabels, completionReady} from '../src/components/creator-production/domain.ts';
import {archiveBlockerLabels, canArchiveProject} from '../src/lib/brand-workflow.ts';

test('both project surfaces name unresolved private disputes and block active closeout', () => {
  assert.equal(blockerLabels.pending_disputes, '仍有未解决履约争议');
  assert.equal(archiveBlockerLabels.pending_disputes, '仍有未解决履约争议');
  assert.equal(completionReady({status:'active',creator_completed_at:null,tasks:[{status:'accepted'}],deliverables:[{remaining_quantity:0}],archive_blockers:['pending_disputes']}), false);
  assert.equal(canArchiveProject([{status:'accepted'}], [], {delivery_baseline_established:true,archive_blockers:['pending_disputes']}), false);
});
