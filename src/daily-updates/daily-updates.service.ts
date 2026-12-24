import { Injectable, Inject, ForbiddenException } from '@nestjs/common';
import { and, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import { IsNumber, IsString, IsNotEmpty, MaxLength, Min, Max } from 'class-validator';
import { DB } from '../database/database.module';
import { dailyUpdates, tasks, users } from '../../drizzle/schema';
import { istDate } from '../tasks/task-digest.service';

export class SubmitDailyUpdateDto {
  @IsString() @IsNotEmpty() @MaxLength(2000) summary: string;
  @IsNumber() @Min(0) @Max(24) hours: number;
}

// The last `n` IST dates ending today, oldest first.
export function lastDays(now: Date, n: number) {
  return Array.from({ length: n }, (_, i) => istDate(new Date(now.getTime() - (n - 1 - i) * 86400_000)));
}

type Update = { userId: string; day: string; summary: string; hours: number };
type Done = { userId: string; day: string; n: number };

// One point per day per user; hours is null on days with no update so the graph shows a gap.
export function buildSeries(days: string[], userId: string, updates: Update[], done: Done[]) {
  return days.map((day) => {
    const u = updates.find((x) => x.userId === userId && x.day === day);
    const d = done.find((x) => x.userId === userId && x.day === day);
    return { day, hours: u?.hours ?? null, summary: u?.summary ?? null, tasksDone: d?.n ?? 0 };
  });
}

@Injectable()
export class DailyUpdatesService {
  constructor(@Inject(DB) private db: any) {}

  // One entry per IST day: submitting again the same day edits it.
  async submit(user: any, dto: SubmitDailyUpdateDto) {
    const now = new Date();
    const values = { summary: dto.summary.trim(), hours: dto.hours, updatedAt: now.toISOString() };
    const [row] = await this.db
      .insert(dailyUpdates)
      .values({ userId: user.id, day: istDate(now), createdAt: now.toISOString(), ...values })
      .onConflictDoUpdate({ target: [dailyUpdates.userId, dailyUpdates.day], set: values })
      .returning();
    return row;
  }

  // Interns see themselves; managers their squad's interns; super admins every current intern.
  async chart(user: any, userId?: string, daysParam?: number) {
    const days = lastDays(new Date(), Math.min(Math.max(Number(daysParam) || 30, 1), 90));

    let who;
    if (user.role === 'INTERN') {
      if (userId && userId !== user.id) throw new ForbiddenException('You can only view your own updates');
      who = eq(users.id, user.id);
    } else {
      who = and(
        eq(users.role, 'INTERN'),
        inArray(users.status, ['ACTIVE', 'PROBATION']),
        isNull(users.cohort),
        user.role === 'MANAGER' ? eq(users.squad, user.squad) : undefined,
        userId ? eq(users.id, userId) : undefined,
      );
    }
    const people = await this.db
      .select({ id: users.id, name: users.name, squad: users.squad })
      .from(users)
      .where(who)
      .orderBy(users.name);
    if (people.length === 0) return [];
    const ids = people.map((p: any) => p.id);

    const updates: Update[] = await this.db
      .select({ userId: dailyUpdates.userId, day: dailyUpdates.day, summary: dailyUpdates.summary, hours: dailyUpdates.hours })
      .from(dailyUpdates)
      .where(and(inArray(dailyUpdates.userId, ids), gte(dailyUpdates.day, days[0])));

    // shortcut: a task's completion day is its last update while DONE (tasks has no completed_at);
    // add that column if later edits to finished tasks start skewing the graph.
    const doneDay = sql<string>`to_char(${tasks.updatedAt} + interval '5 hours 30 minutes', 'YYYY-MM-DD')`;
    const done: Done[] = await this.db
      .select({ userId: tasks.assignedToId, day: doneDay, n: sql<number>`count(*)::int` })
      .from(tasks)
      .where(and(eq(tasks.status, 'DONE'), inArray(tasks.assignedToId, ids), sql`${doneDay} >= ${days[0]}`))
      .groupBy(tasks.assignedToId, doneDay);

    return people.map((p: any) => ({ user: p, series: buildSeries(days, p.id, updates, done) }));
  }
}
