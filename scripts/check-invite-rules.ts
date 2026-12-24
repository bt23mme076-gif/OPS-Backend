// Run with: npx ts-node scripts/check-invite-rules.ts
import 'reflect-metadata';
import * as assert from 'node:assert';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AuthService } from '../src/auth/auth.service';
import { InviteUserDto } from '../src/users/dto/invite-user.dto';
import { UsersService } from '../src/users/users.service';

// Fake db: each select() resolves to the next queued result; writes are recorded.
function fakeDb(results: any[][]) {
  const writes: any[] = [];
  const write = (v: any) => {
    writes.push(v);
    return { where: async () => {}, returning: async () => [{ id: 'new', ...v }] };
  };
  const query: any = { from: () => query, where: () => query, limit: async () => results.shift() ?? [] };
  return { writes, select: () => query, insert: () => ({ values: write }), update: () => ({ set: write }) };
}

const manager = { id: 'm1', role: 'MANAGER', squad: 'CONTENT' };
const admin = { id: 'a1', role: 'SUPER_ADMIN', squad: null };
const invite = async (requester: any, role: any, pending: any[] = [], squad?: any) => {
  const db = fakeDb([[], pending]);
  await new UsersService(db, { sendInvite: async () => {} } as any).inviteUser({ email: 'x@example.com', role, squad }, requester);
  return db.writes[0];
};
const accept = async (squad: any) => {
  const db = fakeDb([[{ id: 'i1', email: 'x@example.com', role: 'INTERN', squad, invitedBy: 'a1' }], []]);
  const service: any = Object.create(AuthService.prototype);
  Object.assign(service, { db, jwtService: { sign: () => 'token' } });
  await service.acceptInvite({ token: 't', name: 'X', password: 'example-pass' });
  return db.writes[0].squad;
};

async function main() {
  assert.equal((await invite(manager, 'INTERN')).invitedBy, 'm1');
  assert.equal((await invite(manager, 'INTERN', [{ id: 'i1', role: 'INTERN' }])).invitedBy, 'm1');
  for (const role of ['MANAGER', 'SUPER_ADMIN']) {
    await assert.rejects(invite(manager, role), /only invite interns/);
    assert.equal((await invite(admin, role)).role, role);
  }
  await assert.rejects(invite(manager, 'INTERN', [{ id: 'i1', role: 'MANAGER' }]), /another role/);
  for (const pending of [[], [{ id: 'i1', role: 'INTERN' }]]) {
    assert.equal((await invite(admin, 'INTERN', pending, 'PRODUCT')).squad, 'PRODUCT');
    assert.equal((await invite(manager, 'INTERN', pending, 'PRODUCT')).squad, 'CONTENT');
    assert.equal((await invite(admin, 'INTERN', pending)).squad, null);
  }
  assert.equal(await accept('CONTENT'), 'CONTENT');
  assert.equal(await accept(null), 'TECH');
  assert.equal(validateSync(plainToInstance(InviteUserDto, { email: 'x@example.com', role: 'INTERN', squad: 'CBM' })).length, 0);
  assert.equal(validateSync(plainToInstance(InviteUserDto, { email: 'x@example.com', role: 'INTERN', squad: 'NOPE' })).length, 1);
  console.log('invite rule checks passed');
}
main().catch((err) => { console.error(err); process.exit(1); });
