import { Injectable, Inject, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq, gte, inArray, isNull, lt, lte, notInArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { DB } from '../database/database.module';
import { tasks, users, notifications, dailyUpdates, partners } from '../../drizzle/schema';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';

const IST_OFFSET_MS = 5.5 * 3600_000;

// IST calendar day containing `now`, as UTC instants, plus the IST hour.
export function istDay(now: Date) {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  const start = new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - IST_OFFSET_MS,
  );
  return { start, end: new Date(start.getTime() + 86400_000), hour: shifted.getUTCHours() };
}

// IST calendar date of `now` as YYYY-MM-DD.
export function istDate(now: Date) {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

type DigestKind = 'overdue' | 'dueToday' | 'toReview' | 'followUp';
type DigestRow = { userId: string; email: string; name: string; title: string; kind: DigestKind };

// One digest per person, skipping anyone already sent one today.
export function groupDigests(rows: DigestRow[], alreadySent: Set<string>) {
  const byUser = new Map<string, { email: string; name: string } & Record<DigestKind, string[]>>();
  for (const r of rows) {
    if (alreadySent.has(r.userId) || !r.email) continue;
    if (!byUser.has(r.userId)) {
      byUser.set(r.userId, { email: r.email, name: r.name, overdue: [], dueToday: [], toReview: [], followUp: [] });
    }
    byUser.get(r.userId)[r.kind].push(r.title);
  }
  return byUser;
}

const list = (items: string[], max = 10) =>
  items.length > max ? `${items.slice(0, max).join(', ')} and ${items.length - max} more` : items.join(', ');

// Lines for the Monday email to founders and managers; empty when there is nothing to chase.
export function managerWeeklyLines(w: {
  noTasks: string[];
  staleReviews: string[];
  missedUpdates: { name: string; days: number }[];
  overdueFollowUps: { name: string; count: number }[];
}) {
  const lines: string[] = [];
  if (w.noTasks.length) lines.push(`No open task (${w.noTasks.length}): ${list(w.noTasks)}`);
  if (w.staleReviews.length) lines.push(`Waiting for review more than 2 days (${w.staleReviews.length}): ${list(w.staleReviews)}`);
  if (w.missedUpdates.length) {
    lines.push(`Daily updates last week: ${list(w.missedUpdates.map((m) => `${m.name} ${m.days} of 7 days`))}`);
  }
  if (w.overdueFollowUps.length) {
    lines.push(`Overdue partner follow-ups: ${list(w.overdueFollowUps.map((f) => `${f.name} ${f.count}`))}`);
  }
  return lines;
}

/**
 * Daily email: each current intern gets their tasks due today and overdue,
 * and each assigner gets the tasks waiting on their review.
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
    private notificationsService: NotificationsService,
    private config: ConfigService,
  ) {}

  onModuleInit() {
    if (this.config.get('TASK_DIGEST_ENABLED') !== 'true') return;
    const tick = () => {
      this.run().catch((err) => this.logger.warn(`Task digest failed: ${err?.message}`));
      this.runCheckinReminder().catch((err) => this.logger.warn(`Check-in reminder failed: ${err?.message}`));
      this.runManagerWeekly().catch((err) => this.logger.warn(`Manager weekly failed: ${err?.message}`));
    };
    this.timer = setInterval(tick, 15 * 60_000);
    this.logger.log('Daily task digest enabled (sends from 9:00 IST)');
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  // Who already got this kind of nudge since `start`: the in-app notification is the marker.
  private sentSince(start: Date, kind: string): Promise<{ userId: string }[]> {
    return this.db
      .select({ userId: notifications.userId })
      .from(notifications)
      .where(and(
        gte(notifications.createdAt, start.toISOString()),
        // This driver stores jsonb metadata as a JSON string, so unwrap it before reading the key.
        sql`(${notifications.metadata} #>> '{}')::jsonb ->> 'notificationFor' = ${kind}`,
      ));
  }

  // From 22:00 IST: ask each current intern who has not logged today what they did.
  async runCheckinReminder(now = new Date()) {
    const { start, hour } = istDay(now);
    if (hour < 22) return 0;
    const today = istDate(now);

    const interns = await this.db
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(and(eq(users.role, 'INTERN'), inArray(users.status, ['ACTIVE', 'PROBATION']), isNull(users.cohort)));

    const logged = await this.db
      .select({ userId: dailyUpdates.userId })
      .from(dailyUpdates)
      .where(eq(dailyUpdates.day, today));
    const reminded = await this.sentSince(start, 'daily_checkin');
    const skip = new Set([...logged, ...reminded].map((r: any) => r.userId));

    const pending = interns.filter((u: any) => !skip.has(u.id));
    for (const u of pending) {
      await this.notificationsService.notify({
        userId: u.id,
        type: 'card_assigned',
        title: 'What did you do today?',
        message: 'Log today\'s work and hours in OPS before you sign off.',
        metadata: { notificationFor: 'daily_checkin' },
        isRead: false,
        createdAt: now.toISOString(),
      });
      if (u.email) {
        await this.mailService.sendTaskNudge(u.email, 'What did you do today?', `Hi ${u.name}, log today's work`, [
          'Write a 20 to 30 word summary of what you did today, and how many hours you worked.',
          'It takes a minute and builds your own progress graph.',
        ], '/daily-update');
      }
    }
    return pending.length;
  }

  // Monday from 9:00 IST: tell founders and managers who has no work, what is stuck in review,
  // who skipped daily updates last week and whose partner follow-ups are overdue.
  async runManagerWeekly(now = new Date()) {
    const { start, hour } = istDay(now);
    const monday = new Date(start.getTime() + IST_OFFSET_MS).getUTCDay() === 1;
    if (!monday || hour < 9) return 0;

    const current = and(inArray(users.status, ['ACTIVE', 'PROBATION']), isNull(users.cohort));
    const managers = await this.db
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(and(inArray(users.role, ['SUPER_ADMIN', 'MANAGER']), current));
    const done = new Set((await this.sentSince(start, 'manager_weekly')).map((s) => s.userId));
    const pending = managers.filter((u: any) => !done.has(u.id) && u.email);
    if (pending.length === 0) return 0;

    const interns = await this.db
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(and(eq(users.role, 'INTERN'), current));
    const busy = await this.db
      .selectDistinct({ userId: tasks.assignedToId })
      .from(tasks)
      .where(inArray(tasks.status, ['TODO', 'IN_PROGRESS', 'BLOCKED']));
    const busyIds = new Set(busy.map((b: any) => b.userId));

    const stale = await this.db
      .select({ title: tasks.title, name: users.name })
      .from(tasks)
      .innerJoin(users, eq(users.id, tasks.assignedToId))
      .where(and(eq(tasks.status, 'REVIEW'), lt(tasks.updatedAt, new Date(now.getTime() - 2 * 86400_000).toISOString()), current));

    const updates = await this.db
      .select({ userId: dailyUpdates.userId, days: sql<number>`count(*)::int` })
      .from(dailyUpdates)
      .where(and(
        gte(dailyUpdates.day, istDate(new Date(now.getTime() - 7 * 86400_000))),
        lt(dailyUpdates.day, istDate(now)),
      ))
      .groupBy(dailyUpdates.userId);
    const daysBy = new Map<string, number>(updates.map((u: any) => [u.userId, u.days]));

    const followUps = await this.db
      .select({ name: users.name, count: sql<number>`count(*)::int` })
      .from(partners)
      .innerJoin(users, eq(users.id, partners.ownerId))
      .where(and(lt(partners.nextFollowUp, istDate(now)), notInArray(partners.stage, ['won', 'lost'])))
      .groupBy(users.name);

    const lines = managerWeeklyLines({
      noTasks: interns.filter((i: any) => !busyIds.has(i.id)).map((i: any) => i.name),
      staleReviews: stale.map((t: any) => `${t.title} (${t.name})`),
      // Fewer than 5 of the last 7 days counts as skipped.
      missedUpdates: interns
        .map((i: any) => ({ name: i.name, days: daysBy.get(i.id) ?? 0 }))
        .filter((m: any) => m.days < 5),
      overdueFollowUps: followUps,
    });
    if (lines.length === 0) return 0;

    for (const u of pending) {
      // Marker first: a crash mid-loop then skips one email instead of sending it twice.
      await this.notificationsService.notify({
        userId: u.id,
        type: 'card_assigned',
        title: 'Team check for this week',
        message: lines.join('\n'),
        metadata: { notificationFor: 'manager_weekly' },
        isRead: false,
        createdAt: now.toISOString(),
      });
      await this.mailService.sendTaskNudge(u.email, 'Team check for this week', `Hi ${u.name}, here is what needs you this week`, [
        ...lines,
        'Open OPS to assign tasks and clear reviews.',
      ]);
    }
    return pending.length;
  }

  async run(now = new Date()) {
    const { start, end, hour } = istDay(now);
    // From 9:00 so a restart later in the day still sends; not after 21:00.
    if (hour < 9 || hour >= 21) return 0;
    const today = istDate(now);

    const currentTeam = (u: typeof users) => and(inArray(u.status, ['ACTIVE', 'PROBATION']), isNull(u.cohort));

    const due = await this.db
      .select({
        userId: users.id,
        email: users.email,
        name: users.name,
        title: tasks.title,
        // Due dates are stored as the IST time typed in the form, so compare with IST dates, not UTC instants
        overdue: sql<boolean>`${tasks.dueDate} < ${today}`,
      })
      .from(tasks)
      .innerJoin(users, eq(users.id, tasks.assignedToId))
      .where(and(
        // REVIEW is waiting on the reviewer, not the assignee
        inArray(tasks.status, ['TODO', 'IN_PROGRESS', 'BLOCKED']),
        lt(tasks.dueDate, istDate(end)),
        currentTeam(users),
      ));

    // Tasks in REVIEW go to whoever assigned them. Archived interns' tasks stay hidden, as in the task list.
    const assigner = alias(users, 'assigner');
    const review = await this.db
      .select({
        userId: assigner.id,
        email: assigner.email,
        name: assigner.name,
        title: sql<string>`${tasks.title} || ' (' || ${users.name} || ')'`,
      })
      .from(tasks)
      .innerJoin(users, eq(users.id, tasks.assignedToId))
      .innerJoin(assigner, eq(assigner.id, tasks.assignedById))
      .where(and(eq(tasks.status, 'REVIEW'), currentTeam(users), currentTeam(assigner as any)));

    // Colleges and startups whose follow-up date has arrived go to their owner.
    const followUps = await this.db
      .select({
        userId: users.id,
        email: users.email,
        name: users.name,
        title: sql<string>`${partners.name} || case when ${partners.nextFollowUp} < ${today} then ' (was due ' || to_char(${partners.nextFollowUp}, 'DD Mon') || ')' else '' end`,
      })
      .from(partners)
      .innerJoin(users, eq(users.id, partners.ownerId))
      .where(and(lte(partners.nextFollowUp, today), notInArray(partners.stage, ['won', 'lost']), currentTeam(users)));

    const rows: DigestRow[] = [
      ...due.map((r: any) => ({ ...r, kind: r.overdue ? 'overdue' : 'dueToday' })),
      ...review.map((r: any) => ({ ...r, kind: 'toReview' })),
      ...followUps.map((r: any) => ({ ...r, kind: 'followUp' })),
    ];
    if (rows.length === 0) return 0;

    const sent = await this.sentSince(start, 'daily_digest');

    const digests = groupDigests(rows, new Set(sent.map((s: any) => s.userId)));

    for (const [userId, d] of digests) {
      const lines = [
        ...d.overdue.map((t) => `Overdue: ${t}`),
        ...d.dueToday.map((t) => `Due today: ${t}`),
        ...d.toReview.map((t) => `Waiting on your review: ${t}`),
        ...d.followUp.map((t) => `Follow up with: ${t}`),
      ];
      const summary = [
        d.overdue.length && `${d.overdue.length} overdue`,
        d.dueToday.length && `${d.dueToday.length} due today`,
        d.toReview.length && `${d.toReview.length} to review`,
        d.followUp.length && `${d.followUp.length} to follow up`,
      ].filter(Boolean).join(', ');
      // Marker first: a crash mid-loop then skips one email instead of sending it twice.
      await this.notificationsService.notify({
        userId,
        type: 'card_assigned',
        title: `Your tasks today: ${summary}`,
        message: lines.join('\n'),
        metadata: { notificationFor: 'daily_digest' },
        isRead: false,
        createdAt: now.toISOString(),
      });
      await this.mailService.sendTaskNudge(d.email, `Your tasks today: ${summary}`, `Hi ${d.name}, here are your tasks`, [
        ...lines,
        'Open OPS to update, submit or review these.',
      ]);
    }
    return digests.size;
  }
}
