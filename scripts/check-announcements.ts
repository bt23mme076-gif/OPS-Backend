// Run with: npx ts-node scripts/check-announcements.ts (fake db and mail: sends nothing)
import * as assert from 'node:assert';
import { AnnouncementsService } from '../src/announcements/announcements.service';

const dto = { title: 'Team call', message: 'Today at 6 pm\n\nJoin on Meet', type: 'MEETING' };
const team = [{ userId: 'a', email: 'a@x.test' }, { userId: 'b', email: null }, { userId: 'c', email: 'c@x.test' }];
const db = {
  insert: () => ({ values: () => ({ returning: async () => [{ id: 1, ...dto }] }) }),
  select: () => ({ from: () => ({ where: async () => team }) }),
};
const sent: any[] = [];
const pushed: any[] = [];
const service = new AnnouncementsService(
  db,
  { push: async (rows: any[]) => pushed.push(...rows) } as any,
  { sendTaskNudge: async (...args: any[]) => { sent.push(args); } } as any,
);

async function check() {
  assert.equal((await service.create(dto, 's1')).id, 1);
  await new Promise((resolve) => setTimeout(resolve, 10)); // emails go out after the reply
  assert.equal(pushed.length, 3);
  const body = ['Team call', 'Team call', ['Today at 6 pm', 'Join on Meet'], '/dashboard'];
  assert.deepEqual(sent, [['a@x.test', ...body], ['c@x.test', ...body]]); // b has no email
  console.log('announcement checks passed');
}
check();
