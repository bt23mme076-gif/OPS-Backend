import { Injectable, Inject, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import { DB } from '../database/database.module';
import { tasks, users, notifications } from '../../drizzle/schema';
import { MailService } from '../mail/mail.service';

const IST_OFFSET_MS = 5.5 * 3600_000;

// IST calendar day containing `now`, as UTC instants, plus the IST hour.
export function istDay(now: Date) {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  const start = new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - IST_OFFSET_MS,
  );
  return { start, end: new Date(start.getTime() + 86400_000), hour: shifted.getUTCHours() };
}

type DigestRow = { userId: string; email: string; name: string; title: string; overdue: boolean };

// One digest per assignee, skipping anyone already sent one today.
export function groupDigests(rows: DigestRow[], alreadySent: Set<string>) {
  const byUser = new Map<string, { email: string; name: string; dueToday: string[]; overdue: string[] }>();
  for (const r of rows) {
    if (alreadySent.has(r.userId) || !r.email) continue;
    if (!byUser.has(r.userId)) byUser.set(r.userId, { email: r.email, name: r.name, dueToday: [], overdue: [] });
    byUser.get(r.userId)[r.overdue ? 'overdue' : 'dueToday'].push(r.title);
  }
  return byUser;
}

/**
 * Daily email to each current intern listing their tasks due today and overdue.
 * Off unless TASK_DIGEST_ENABLED=true, so a dev machine pointed at the real DB never mails the team.
 * shortcut: in-process timer, assumes one backend instance (PM2 fork mode); move to a real
 * scheduler with a lock if the backend is ever run as several instances.
 */
@Injectable()
export class TaskDigestService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TaskDigestService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(DB) private db: any,
    private mailService: MailService,
    private config: ConfigService,
  ) {}

  onModuleInit() {
    if (this.config.get('TASK_DIGEST_ENABLED') !== 'true') return;
    const tick = () => this.run().catch((err) => this.logger.warn(`Task digest failed: ${err?.message}`));
    this.timer = setInterval(tick, 15 * 60_000);
    this.logger.log('Daily task digest enabled (sends from 9:00 IST)');
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async run(now = new Date()) {
    const { start, end, hour } = istDay(now);
    // From 9:00 so a restart later in the day still sends; not after 21:00.
    if (hour < 9 || hour >= 21) return 0;

    const rows: DigestRow[] = await this.db
      .select({
        userId: users.id,
        email: users.email,
        name: users.name,
        title: tasks.title,
        overdue: sql<boolean>`${tasks.dueDate} < ${start.toISOString()}`,
      })
      .from(tasks)
      .innerJoin(users, eq(users.id, tasks.assignedToId))
      .where(and(
        // REVIEW is waiting on the reviewer, not the assignee
        inArray(tasks.status, ['TODO', 'IN_PROGRESS', 'BLOCKED']),
        lt(tasks.dueDate, end.toISOString()),
        inArray(users.status, ['ACTIVE', 'PROBATION']),
        isNull(users.cohort),
      ));
    if (rows.length === 0) return 0;

    // The in-app notification doubles as the "already sent today" marker.
    const sent = await this.db
      .select({ userId: notifications.userId })
      .from(notifications)
      .where(and(
        gte(notifications.createdAt, start.toISOString()),
        sql`${notifications.metadata}->>'notificationFor' = 'daily_digest'`,
      ));

    const digests = groupDigests(rows, new Set(sent.map((s: any) => s.userId)));

    for (const [userId, d] of digests) {
      const summary = `${d.overdue.length} overdue, ${d.dueToday.length} due today`;
      // Marker first: a crash mid-loop then skips one email instead of sending it twice.
      await this.db.insert(notifications).values({
        userId,
        type: 'card_assigned',
        title: `Your tasks today: ${summary}`,
        message: [...d.overdue.map((t) => `Overdue: ${t}`), ...d.dueToday.map((t) => `Due today: ${t}`)].join('\n'),
        metadata: { notificationFor: 'daily_digest' },
        isRead: false,
        createdAt: now.toISOString(),
      });
      await this.mailService.sendTaskNudge(d.email, `Your tasks today: ${summary}`, `Hi ${d.name}, here are your tasks`, [
        ...d.overdue.map((t) => `Overdue: ${t}`),
        ...d.dueToday.map((t) => `Due today: ${t}`),
        'Update each task status in OPS, and submit with a proof link when done.',
      ]);
    }
    return digests.size;
  }
}
