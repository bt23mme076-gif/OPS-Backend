// Run with: npx ts-node scripts/check-push.ts
import * as assert from 'node:assert';
import * as webpush from 'web-push';
import { NotificationsService } from '../src/notifications/notifications.service';
import { PUSH_ENDPOINT } from '../src/notifications/push-subscription.dto';

// Only real push services: anything else would let a user aim the server at an address of their choice.
assert.ok(PUSH_ENDPOINT.test('https://fcm.googleapis.com/fcm/send/abc'));
assert.ok(PUSH_ENDPOINT.test('https://web.push.apple.com/abc'));
assert.ok(PUSH_ENDPOINT.test('https://wns2-pn1p.notify.windows.com/w/?token=abc'));
for (const bad of ['http://fcm.googleapis.com/x', 'https://localhost/x', 'https://fcm.googleapis.com.evil.test/x', 'https://evil.test/https://web.push.apple.com/']) {
  assert.ok(!PUSH_ENDPOINT.test(bad), bad);
}

async function main() {
  const keys = webpush.generateVAPIDKeys();
  const env: Record<string, string> = { VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey };
  const subs = [{ endpoint: 'gone', userId: 'a' }, { endpoint: 'down', userId: 'a' }, { endpoint: 'ok', userId: 'b' }];
  let deleted = 0;
  const db = {
    select: () => ({ from: () => ({ where: async () => subs }) }),
    delete: () => ({ where: async () => { deleted++; } }),
  };
  const sent: Record<string, any> = {};
  (webpush as any).sendNotification = async (sub: any, body: string) => {
    sent[sub.endpoint] = JSON.parse(body);
    if (sub.endpoint === 'gone') throw Object.assign(new Error('gone'), { statusCode: 410 });
    if (sub.endpoint === 'down') throw new Error('network');
  };
  const rows = [{ userId: 'a', title: 'A', message: 'x'.repeat(999) }, { userId: 'b', title: 'B', message: 'hi' }];

  const service = new NotificationsService(db, { get: (k: string) => env[k] } as any);
  await service.push(rows, '/notifications');
  assert.equal(sent.ok.title, 'B'); // each person only gets their own alert
  assert.equal(sent.gone.title, 'A');
  assert.equal(sent.gone.body.length, 300);
  assert.equal(deleted, 1); // 410 removes the phone, a network error keeps it

  const off = new NotificationsService({}, { get: () => undefined } as any);
  assert.equal(off.pushKey, null);
  await off.push(rows, '/notifications'); // no keys: does nothing, does not throw
  console.log('push checks passed');
}
main().catch((err) => { console.error(err); process.exit(1); });
