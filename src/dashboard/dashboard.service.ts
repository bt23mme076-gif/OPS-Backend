import { Injectable, Inject } from '@nestjs/common';
import { eq, gte, count, sql, desc } from 'drizzle-orm';
import { subDays, startOfMonth } from 'date-fns';
import { DB } from '../database/database.module';
import {
  students, mentors, sessions, rolesPosted,
  pipelineActivities, tasks,
} from '../../drizzle/schema';

@Injectable()
export class DashboardService {
  constructor(@Inject(DB) private db: any) { }

  // GET /dashboard — shape expected by frontend
  async getDashboard() {
    const now = new Date();
    const weekAgo = subDays(now, 7).toISOString();

    const [[totalMentors], [activeMentors], [totalStudents], [activeStudents], [sessionsThisWeek], [pendingTasks]] =
      await Promise.all([
        this.db.select({ count: count() }).from(mentors),
        this.db.select({ count: count() }).from(mentors).where(eq(mentors.status, 'active')),
        this.db.select({ count: count() }).from(students),
        this.db.select({ count: count() }).from(students).where(
          sql`${students.stage} NOT IN ('dropped_off')`,
        ),
        this.db.select({ count: count() }).from(sessions).where(
          sql`${sessions.scheduledAt} >= ${weekAgo}::timestamp`,
        ),
        // Tasks — try/catch in case table doesn't exist yet
        this.db.execute(sql`SELECT COUNT(*) as count FROM tasks WHERE status != 'DONE'`).then(
          (r: any) => [{ count: Number((r.rows ?? r)[0]?.count ?? 0) }]
        ).catch(() => [{ count: 0 }]),
      ]);

    // Recent activity from pipeline_activities
    const recentActivity = await this.db
      .select({
        id: pipelineActivities.id,
        type: pipelineActivities.activityType,
        description: pipelineActivities.activityType,
        createdAt: pipelineActivities.createdAt,
      })
      .from(pipelineActivities)
      .orderBy(desc(pipelineActivities.createdAt))
      .limit(10);

    // Conversion rate: placed / total students
    const [placedResult] = await this.db
      .select({ count: count() })
      .from(students)
      .where(eq(students.stage, 'placed'));

    const total = Number(totalStudents?.count ?? 0);
    const placed = Number(placedResult?.count ?? 0);
    const conversionRate = total > 0 ? Math.round((placed / total) * 100) : 0;
    // Weekly momentum: leading squad and completed task count
const weeklyMomentumRows = await this.db.execute(sql`
  SELECT 
    squad,
    COALESCE(SUM(points), 0) as points,
    COUNT(*) as completed_tasks
  FROM tasks
  WHERE status = 'DONE'
    AND (assigned_to_id IS NULL OR assigned_to_id IN (SELECT id FROM users WHERE status IN ('ACTIVE', 'PROBATION')))
  GROUP BY squad
  ORDER BY points DESC
  LIMIT 1
`).then((r: any) => r.rows ?? r).catch(() => []);

const [completedTasksResult] = await this.db.execute(sql`
  SELECT COUNT(*) as count
  FROM tasks
  WHERE status = 'DONE'
    AND (assigned_to_id IS NULL OR assigned_to_id IN (SELECT id FROM users WHERE status IN ('ACTIVE', 'PROBATION')))
`).then((r: any) => r.rows ?? r).catch(() => [{ count: 0 }]);

const weeklyMomentum = {
  leadingSquad: weeklyMomentumRows[0]?.squad ?? null,
  leadingSquadPoints: Number(weeklyMomentumRows[0]?.points ?? 0),
  totalCompletedTasks: Number(completedTasksResult?.count ?? 0),
};

    return {
      totalMentors: Number(totalMentors?.count ?? 0),
      activeMentors: Number(activeMentors?.count ?? 0),
      totalStudents: total,
      activeStudents: Number(activeStudents?.count ?? 0),
      sessionsThisWeek: Number(sessionsThisWeek?.count ?? 0),
      pendingTasks: Number(pendingTasks?.count ?? 0),
      conversionRate,
      weeklyMomentum,
      recentActivity,
    };
  }

  // GET /dashboard/omtm — detailed OMTM metrics (legacy)
  async getOmtm() {
    const now = new Date();
    const thirtyDaysAgo = subDays(now, 30).toISOString();
    const thisMonthStart = startOfMonth(now).toISOString();

    const [activeStudentsResult] = await this.db
      .select({ count: count() })
      .from(students)
      .where(sql`${students.stage} NOT IN ('dropped_off') AND ${students.createdAt} >= ${thirtyDaysAgo}`);
    const activeStudents = Number(activeStudentsResult?.count || 0);

    const [inviteResult] = await this.db
      .select({ total: sql<number>`SUM(${students.interviewInvitesReceived})` })
      .from(students)
      .where(sql`${students.updatedAt} >= ${thirtyDaysAgo}::timestamp`);
    const totalInvites = Number(inviteResult?.total || 0);

    const inviteRatePer30Days = activeStudents > 0
      ? parseFloat((totalInvites / activeStudents).toFixed(2)) : 0;

    const [rolesResult] = await this.db
      .select({ count: count() })
      .from(rolesPosted)
      .where(sql`${rolesPosted.status} IN ('live', 'filled') AND ${rolesPosted.createdAt} >= ${thisMonthStart}`);
    const rolesPostedThisMonth = Number(rolesResult?.count || 0);

    return {
      activeStudentsLast30Days: activeStudents,
      inviteRatePer30Days,
      rolesPostedThisMonth,
    };
  }
}
