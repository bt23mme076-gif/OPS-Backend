// Run with: npx ts-node scripts/check-task-digest.ts
import * as assert from 'node:assert';
import { istDay, groupDigests, managerWeeklyLines } from '../src/tasks/task-digest.service';

// 02:00 UTC on 24 Dec is 07:30 IST on 24 Dec
let d = istDay(new Date('2026-12-24T02:00:00Z'));
assert.equal(d.start.toISOString(), '2026-12-23T18:30:00.000Z');
assert.equal(d.end.toISOString(), '2026-12-24T18:30:00.000Z');
assert.equal(d.hour, 7);

// 20:00 UTC on 24 Dec is already 01:30 IST on 25 Dec
d = istDay(new Date('2026-12-24T20:00:00Z'));
assert.equal(d.start.toISOString(), '2026-12-24T18:30:00.000Z');
assert.equal(d.hour, 1);

type Kind = 'overdue' | 'dueToday' | 'toReview' | 'followUp';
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
assert.deepEqual(g.get('a'), { email: 'a@x.test', name: 'a', overdue: ['t1'], dueToday: ['t2'], toReview: ['t6'], followUp: [] });
assert.deepEqual(g.get('b').toReview, ['t3']); // a reviewer with nothing due still gets a digest

assert.deepEqual(groupDigests([row('e', 'ABC College', 'followUp')], new Set()).get('e').followUp, ['ABC College']);

assert.deepEqual(managerWeeklyLines({ noTasks: [], staleReviews: [], missedUpdates: [], overdueFollowUps: [] }), []);
assert.deepEqual(
  managerWeeklyLines({
    noTasks: ['Asha', 'Ravi'],
    staleReviews: ['Fix login (Asha)'],
    missedUpdates: [{ name: 'Ravi', days: 2 }],
    overdueFollowUps: [{ name: 'Asha', count: 3 }],
  }),
  [
    'No open task (2): Asha, Ravi',
    'Waiting for review more than 2 days (1): Fix login (Asha)',
    'Daily updates last week: Ravi 2 of 7 days',
    'Overdue partner follow-ups: Asha 3',
  ],
);
const many = managerWeeklyLines({ noTasks: Array.from({ length: 12 }, (_, i) => `i${i}`), staleReviews: [], missedUpdates: [], overdueFollowUps: [] });
assert.ok(many[0].endsWith('i9 and 2 more'));

console.log('task digest checks passed');

// ── daily updates ──
import { istDate } from '../src/tasks/task-digest.service';
import { lastDays, buildSeries } from '../src/daily-updates/daily-updates.service';

assert.equal(istDate(new Date('2026-12-24T20:00:00Z')), '2026-12-25'); // 01:30 IST next day
// A task due 8 pm IST is due that same day: due dates are compared with IST dates [today, tomorrow)
const digestAt = new Date('2026-12-26T09:15:00+05:30');
assert.equal(istDate(digestAt), '2026-12-26');
assert.equal(istDate(istDay(digestAt).end), '2026-12-27');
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
import { mergeGoals } from '../src/instagram/instagram.service';
const envGoals = { followers: null, by: null, postsPerWeek: 5 };
assert.deepEqual(mergeGoals(undefined, envGoals), envGoals);
assert.deepEqual(mergeGoals('not json', envGoals), envGoals);
assert.deepEqual(mergeGoals('{"followers":1000,"by":"2027-01-31","postsPerWeek":7}', envGoals), { followers: 1000, by: '2027-01-31', postsPerWeek: 7 });
assert.deepEqual(mergeGoals('{"postsPerWeek":0}', envGoals), envGoals); // a cleared goal stays cleared, a zero target falls back

console.log('instagram checks passed');

import { partnerError, partnerAccessError } from '../src/partners/partners.service';
assert.equal(partnerError({ stage: 'research' }), null);
assert.equal(partnerError({ stage: 'won', nextFollowUp: null }), null);
assert.ok(partnerError({ stage: 'contacted', nextFollowUp: null }));
assert.equal(partnerError({ stage: 'meeting', nextFollowUp: '2027-01-05' }), null);
const intern = { id: 'i1', role: 'INTERN' };
assert.equal(partnerAccessError(intern, { ownerId: 'i1' }), null);
assert.ok(partnerAccessError(intern, { ownerId: 'i2' })); // someone else's college
assert.ok(partnerAccessError(intern, { ownerId: 'i1' }, { ownerId: 'i2' })); // cannot hand it over themselves
assert.equal(partnerAccessError({ id: 'm1', role: 'MANAGER' }, { ownerId: 'i1' }, { ownerId: 'i2' }), null);

console.log('partner checks passed');

// ── linkedin page ──
import { dailyRows, enc, facet, plainText, postFormat, totals } from '../src/linkedin/linkedin-page.service';

assert.equal(enc('urn:li:comment:(urn:li:activity:1,2)'), 'urn%3Ali%3Acomment%3A%28urn%3Ali%3Aactivity%3A1%2C2%29');
assert.equal(plainText('Hi @[Asha](urn:li:person:x) \\(new\\) {hashtag|\\#|jobs}'), 'Hi Asha (new) #jobs');
assert.equal(plainText(undefined), '');
assert.equal(postFormat({}), 'Text');
assert.equal(postFormat({ content: { media: { id: 'urn:li:video:1' } } }), 'Video');
const at = (day: string) => ({ timeRange: { start: Date.parse(`${day}T00:00:00Z`) } });
const liDays = dailyRows(
  [
    { ...at('2026-12-23'), totalShareStatistics: { impressionCount: 10, likeCount: 1 } },
    { ...at('2026-12-21'), totalShareStatistics: { impressionCount: 5, clickCount: 2, commentCount: 1, shareCount: 1 } },
  ],
  [{ ...at('2026-12-21'), followerGains: { organicFollowerGain: 3, paidFollowerGain: 1 } }],
);
assert.deepEqual(liDays, [
  { day: '2026-12-21', impressions: 5, clicks: 2, interactions: 2, newFollowers: 4 },
  { day: '2026-12-23', impressions: 10, clicks: 0, interactions: 1, newFollowers: null }, // not reported yet, not zero
]);
assert.deepEqual(totals(liDays), { impressions: 15, clicks: 2, interactions: 3, newFollowers: 4 });
assert.equal(totals([liDays[1]]).newFollowers, null);
assert.deepEqual(
  facet([
    { seniority: 'urn:li:seniority:3', followerCounts: { organicFollowerCount: 5 } },
    { seniority: 'urn:li:seniority:4', followerCounts: { organicFollowerCount: 9 } },
  ], 'seniority', ['', '', '', 'Entry', 'Senior']),
  [{ label: 'Senior', value: 9 }, { label: 'Entry', value: 5 }],
);
assert.equal(facet([{ staffCountRange: 'SIZE_2_TO_10', followerCounts: { organicFollowerCount: 1 } }], 'staffCountRange')[0].label, '2–10');
console.log('linkedin page checks passed');
