// Run with: npx ts-node scripts/check-task-rules.ts
import * as assert from 'node:assert';
import { selfApprovalError } from '../src/tasks/tasks.service';

const intern = { role: 'INTERN' };
assert.ok(selfApprovalError(intern, { status: 'DONE' }));
assert.ok(selfApprovalError(intern, { reviewStatus: 'APPROVED' }));
for (const status of ['TODO', 'IN_PROGRESS', 'REVIEW', 'BLOCKED']) assert.equal(selfApprovalError(intern, { status }), null);
assert.equal(selfApprovalError(intern, { status: 'REVIEW', reviewStatus: 'PR_SUBMITTED' }), null);
for (const role of ['MANAGER', 'SUPER_ADMIN']) assert.equal(selfApprovalError({ role }, { status: 'DONE', reviewStatus: 'APPROVED' }), null);
console.log('task rule checks passed');
