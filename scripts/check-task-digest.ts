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

type Kind = 'overdue' | 'dueToday' | 'toReview';
const row = (userId: string, title: string, kind: Kind, email = `${userId}@x.test`) =>
  ({ userId, email, name: userId, title, kind });
const g = groupDigests(
  [
    row('a', 't1', 'overdue'), row('a', 't2', 'dueToday'), row('a', 't6', 'toReview'),
    row('b', 't3', 'toReview'), row('c', 't4', 'overdue'), row('d', 't5', 'overdue', ''),
  ],
  new Set(['c']),
);
assert.deepEqual([...g.keys()], ['a', 'b']); // c already sent today, d has no email
assert.deepEqual(g.get('a'), { email: 'a@x.test', name: 'a', overdue: ['t1'], dueToday: ['t2'], toReview: ['t6'] });
assert.deepEqual(g.get('b').toReview, ['t3']); // a reviewer with nothing due still gets a digest

console.log('task digest checks passed');

// ── daily updates ──
import { istDate } from '../src/tasks/task-digest.service';
import { lastDays, buildSeries } from '../src/daily-updates/daily-updates.service';

assert.equal(istDate(new Date('2026-12-24T20:00:00Z')), '2026-12-25'); // 01:30 IST next day
const days = lastDays(new Date('2026-12-24T20:00:00Z'), 3);
assert.deepEqual(days, ['2026-12-23', '2026-12-24', '2026-12-25']);
assert.deepEqual(
  buildSeries(days, 'a',
    [{ userId: 'a', day: '2026-12-24', summary: 'did x', hours: 5 }, { userId: 'b', day: '2026-12-23', summary: 'other', hours: 9 }],
    [{ userId: 'a', day: '2026-12-25', n: 2 }]),
  [
    { day: '2026-12-23', hours: null, summary: null, tasksDone: 0 }, // missed day is a gap, not zero
    { day: '2026-12-24', hours: 5, summary: 'did x', tasksDone: 0 },
    { day: '2026-12-25', hours: null, summary: null, tasksDone: 2 },
  ],
);
console.log('daily update checks passed');

// ── instagram ──
import { breakdown, metricTotals, needsReply, otherParty, weeklyLines } from '../src/instagram/instagram.service';

assert.deepEqual(
  metricTotals({ data: [
    { name: 'reach', total_value: { value: 224 } },
    { name: 'saved', values: [{ value: 3 }] },
    { name: 'views', total_value: { value: 0 } }, // a measured zero is kept
    { name: 'shares' },                           // no value at all is dropped
  ] }),
  { reach: 224, saved: 3, views: 0 },
);
assert.deepEqual(metricTotals(undefined), {});
const dm = { from: { username: 'atyant' }, to: { data: [{ username: 'student1' }] } };
assert.equal(otherParty(dm, 'atyant'), 'student1');
assert.equal(otherParty({ from: { username: 'student1' }, to: { data: [{ username: 'atyant' }] } }, 'atyant'), 'student1');
assert.equal(otherParty(null, 'atyant'), 'unknown');
assert.deepEqual(
  breakdown({ data: [{ total_value: { breakdowns: [{ results: [
    { dimension_values: ['25-34'], value: 78 },
    { dimension_values: ['18-24'], value: 643 },
    { dimension_values: [], value: 5 }, // no label is dropped
  ] }] } }] }),
  [{ label: '18-24', value: 643 }, { label: '25-34', value: 78 }],
);
assert.deepEqual(breakdown({ data: [] }), []);
// needs a reply: someone else's comment with no reply from us
assert.equal(needsReply({ from: { username: 'student1' } }, 'atyant'), true);
assert.equal(needsReply({ from: { username: 'student1' }, replies: { data: [{ from: { username: 'student2' } }] } }, 'atyant'), true);
assert.equal(needsReply({ from: { username: 'student1' }, replies: { data: [{ username: 'atyant' }] } }, 'atyant'), false);
assert.equal(needsReply({ username: 'atyant' }, 'atyant'), false); // our own comment
assert.deepEqual(
  weeklyLines({ followers: 1200, followersWeekAgo: 1250, reach: 0, bestPost: { caption: ' Hello ', reach: 900 }, needReply: 1 }),
  ['Followers: 1,200 (-50 this week)', 'People reached in the last 7 days: 0', 'Best post this week: "Hello", reached 900', '1 comment still waiting for a reply'],
);
assert.deepEqual(weeklyLines({ followers: 5, needReply: 0 }), ['Followers: 5']);
console.log('instagram checks passed');
