// Run with: npx ts-node scripts/check-mongo-boot.ts
import 'reflect-metadata';
import * as assert from 'node:assert';
import { MongoModule } from '../src/database/mongo.module';
import { HireLeadsService } from '../src/ops-queues/hire-leads.service';
import { MentorInvitesService } from '../src/ops-queues/mentor-invites.service';
import { OpsQueuesController } from '../src/ops-queues/ops-queues.controller';
import { SessionRequestsService } from '../src/ops-queues/session-requests.service';

// A missing or unreachable Mongo must not reject: that would stop the whole API from starting.
const [provider] = Reflect.getMetadata('providers', MongoModule);
(async () => {
  for (const uri of [undefined, 'mongodb://127.0.0.1:1/x?serverSelectionTimeoutMS=500']) {
    const conn = await provider.useFactory({ get: () => uri });
    assert.notEqual(conn.readyState, 1);
    // Sidebar counts must fail as a normal error; an unhandled rejection would crash this script.
    const config: any = { get: (): undefined => undefined };
    const queues = new OpsQueuesController(
      new MentorInvitesService(conn, config), new HireLeadsService(conn), new SessionRequestsService(conn, config),
    );
    await assert.rejects(queues.counts({ role: 'SUPER_ADMIN' }), /initial connection/);
    await new Promise(setImmediate);
  }
  console.log('mongo boot checks passed');
})();
