// Run with: npx ts-node scripts/check-task-rules.ts
import 'reflect-metadata';
import * as assert from 'node:assert';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateTaskDto } from '../src/tasks/dto/create-task.dto';
import { UpdateTaskDto } from '../src/tasks/dto/update-task.dto';
import { TasksService, canViewTask, selfApprovalError } from '../src/tasks/tasks.service';

const intern = { role: 'INTERN' };
assert.ok(selfApprovalError(intern, { status: 'DONE' }));
assert.ok(selfApprovalError(intern, { reviewStatus: 'APPROVED' }));
for (const status of ['TODO', 'IN_PROGRESS', 'REVIEW', 'BLOCKED']) assert.equal(selfApprovalError(intern, { status }), null);
assert.equal(selfApprovalError(intern, { status: 'REVIEW', reviewStatus: 'PR_SUBMITTED' }), null);
for (const role of ['MANAGER', 'SUPER_ADMIN']) assert.equal(selfApprovalError({ role }, { status: 'DONE', reviewStatus: 'APPROVED' }), null);

const task = { assignedToId: 'i1', squad: 'TECH' };
assert.ok(canViewTask({ id: 'i1', role: 'INTERN', squad: 'TECH' }, task));
assert.ok(!canViewTask({ id: 'i2', role: 'INTERN', squad: 'TECH' }, task)); // same squad, not their task
assert.ok(canViewTask({ id: 'm1', role: 'MANAGER', squad: 'TECH' }, task));
assert.ok(!canViewTask({ id: 'm2', role: 'MANAGER', squad: 'CONTENT' }, task));
assert.ok(canViewTask({ id: 's1', role: 'SUPER_ADMIN' }, task));

const badFields = (dto: any, body: object) => validateSync(plainToInstance(dto, body) as object).map((e) => e.property).sort();
const good = { title: 'Call 5 colleges', squad: 'HR_DESIGN', assignedToId: '7b1f8f0e-3c55-4b0e-9d0c-0b8a3c1f2a11', dueDate: '2026-12-26T18:00', priority: 'HIGH', status: 'TODO', partnerId: null };
assert.deepEqual(badFields(CreateTaskDto, good), []);
assert.deepEqual(badFields(CreateTaskDto, { title: '' }), ['assignedToId', 'dueDate', 'squad', 'title']);
assert.deepEqual(badFields(UpdateTaskDto, { ...good, proofLink: '', feedback: '' }), []); // what the edit form sends
assert.deepEqual(badFields(UpdateTaskDto, { status: 'REVIEW' }), []);
assert.deepEqual(badFields(UpdateTaskDto, { status: 'FINISHED', dueDate: '' }), ['dueDate', 'status']);

async function checkAssigning() {
  // A db that finds nobody on the current team
  const nobody: any = { select: () => nobody, from: () => nobody, where: () => nobody, limit: async () => [] };
  const service = new TasksService(nobody, null, null);
  await assert.rejects(service.create({ ...good }, { id: 'i1', role: 'INTERN' }), /Interns cannot assign tasks/);
  await assert.rejects(service.create({ ...good }, { id: 's1', role: 'SUPER_ADMIN' }), /current team/);
}
checkAssigning().then(() => console.log('task rule checks passed'));
