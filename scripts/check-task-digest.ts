// Run with: npx ts-node scripts/check-task-digest.ts
import * as assert from 'node:assert';
import { istDay, groupDigests } from '../src/tasks/task-digest.service';

// 02:00 UTC on 24 Dec is 07:30 IST on 24 Dec
let d = istDay(new Date('2026-12-24T02:00:00Z'));
assert.equal(d.start.toISOString(), '2026-12-23T18:30:00.000Z');
assert.equal(d.end.toISOString(), '2026-12-24T18:30:00.000Z');
assert.equal(d.hour, 7);

// 20:00 UTC on 24 Dec is already 01:30 IST on 25 Dec
d = istDay(new Date('2026-12-24T20:00:00Z'));
assert.equal(d.start.toISOString(), '2026-12-24T18:30:00.000Z');
assert.equal(d.hour, 1);

const row = (userId: string, title: string, overdue: boolean, email = `${userId}@x.test`) =>
  ({ userId, email, name: userId, title, overdue });
const g = groupDigests(
  [row('a', 't1', true), row('a', 't2', false), row('b', 't3', false), row('c', 't4', true), row('d', 't5', true, '')],
  new Set(['c']),
);
assert.deepEqual([...g.keys()], ['a', 'b']); // c already sent today, d has no email
assert.deepEqual(g.get('a'), { email: 'a@x.test', name: 'a', overdue: ['t1'], dueToday: ['t2'] });

console.log('task digest checks passed');
