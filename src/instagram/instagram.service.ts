import { Injectable, Inject, Logger, OnModuleInit, OnModuleDestroy, BadGatewayException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import { DB } from '../database/database.module';
import { appSettings, instagramDaily, integrationTokens, notifications, users } from '../../drizzle/schema';
import { istDate, istDay } from '../tasks/task-digest.service';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';

const HOST = 'https://graph.instagram.com';
const GRAPH = `${HOST}/v27.0`;
const DAY_MS = 86400_000;
const ACCOUNT_METRICS = 'reach,views,profile_views,accounts_engaged,total_interactions,profile_links_taps';
const MEDIA_METRICS = 'reach,views,saved,shares,total_interactions';

// Insights come back as [{ name, total_value: { value } }] or [{ name, values: [{ value }] }].
export function metricTotals(resp: any): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of resp?.data ?? []) {
    const v = m?.total_value?.value ?? m?.values?.[0]?.value;
    if (typeof v === 'number') out[m.name] = v;
  }
  return out;
}

// A breakdown insight (by city, age, follow type...) as [{ label, value }], largest first.
export function breakdown(resp: any): { label: string; value: number }[] {
  const rows = resp?.data?.[0]?.total_value?.breakdowns?.[0]?.results ?? [];
  return rows
    .map((r: any) => ({ label: (r.dimension_values ?? []).join(' / '), value: r.value }))
    .filter((r: any) => r.label && typeof r.value === 'number')
    .sort((a: any, b: any) => b.value - a.value);
}

// A comment still waits for us when it is someone else's and none of its replies is ours.
// Instagram names our own account in `username`, everyone in `from`.
export function needsReply(comment: any, ownUsername: string): boolean {
  const by = (c: any) => c?.from?.username ?? c?.username;
  if (by(comment) === ownUsername) return false;
  return !(comment?.replies?.data ?? []).some((r: any) => by(r) === ownUsername);
}

type Week = {
  followers: number; followersWeekAgo?: number | null;
  reach?: number; views?: number; interactions?: number;
  bestPost?: { caption?: string; reach?: number } | null; needReply: number;
};

// The Monday email, as plain lines. A number Instagram did not return is left out, never shown as 0.
export function weeklyLines(w: Week): string[] {
  const n = (v: number) => v.toLocaleString('en-IN');
  const change = w.followersWeekAgo == null ? null : w.followers - w.followersWeekAgo;
  return [
    `Followers: ${n(w.followers)}${change == null ? '' : ` (${change >= 0 ? '+' : ''}${n(change)} this week)`}`,
    w.reach != null && `People reached in the last 7 days: ${n(w.reach)}`,
    w.views != null && `Views in the last 7 days: ${n(w.views)}`,
    w.interactions != null && `Likes, comments, saves and shares: ${n(w.interactions)}`,
    w.bestPost && `Best post this week: "${(w.bestPost.caption ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'no caption'}"${w.bestPost.reach != null ? `, reached ${n(w.bestPost.reach)}` : ''}`,
    w.needReply > 0 && `${n(w.needReply)} comment${w.needReply > 1 ? 's' : ''} still waiting for a reply`,
  ].filter((l): l is string => !!l);
}

// The person on the other side of a DM: whoever in from/to is not our own account.
export function otherParty(message: any, ownUsername: string): string {
  const people = [message?.from, ...(message?.to?.data ?? [])].filter(Boolean);
  return people.find((p: any) => p.username !== ownUsername)?.username ?? 'unknown';
}

export type InstagramGoals = { followers: number | null; by: string | null; postsPerWeek: number };

// Saved targets as JSON text, or the fallback when nothing valid is saved.
export function mergeGoals(saved: string | undefined, fallback: InstagramGoals): InstagramGoals {
  try {
    const g = JSON.parse(saved ?? '');
    return { followers: g.followers ?? null, by: g.by ?? null, postsPerWeek: Number(g.postsPerWeek) || fallback.postsPerWeek };
  } catch {
    return fallback;
  }
}

@Injectable()
export class InstagramService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(InstagramService.name);
  private timer?: NodeJS.Timeout;
  private cache = new Map<string, { at: number; data: any }>();

  constructor(@Inject(DB) private db: any, private config: ConfigService, private mailService: MailService, private notificationsService: NotificationsService) {}

  onModuleInit() {
    const tick = () => {
      this.dailyJob().catch((err) => this.logger.warn(`Instagram daily job failed: ${err?.message}`));
      this.weeklyEmail().catch((err) => this.logger.warn(`Instagram weekly email failed: ${err?.message}`));
    };
    this.timer = setInterval(tick, 3600_000);
    setTimeout(tick, 30_000).unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  // The refreshed token in the DB wins; .env holds the one first pasted in.
  private async tokenRow() {
    const [row] = await this.db.select().from(integrationTokens).where(eq(integrationTokens.provider, 'instagram')).limit(1);
    return row;
  }

  private async token(): Promise<string | null> {
    return (await this.tokenRow())?.accessToken ?? this.config.get('INSTAGRAM_ACCESS_TOKEN') ?? null;
  }

  private async get(path: string, params: Record<string, string | number> = {}, base = GRAPH) {
    const token = await this.token();
    if (!token) throw new BadRequestException('Instagram is not connected');

    // Instagram takes the token as a query parameter, so this URL must never be logged.
    const qs = new URLSearchParams({ ...params, access_token: token } as Record<string, string>);
    const res = await fetch(`${base}/${path}?${qs}`);
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      // 190 = token expired or revoked: drop the stored copy so a fresh one in .env takes over.
      if (body?.error?.code === 190) {
        await this.db.delete(integrationTokens).where(eq(integrationTokens.provider, 'instagram'));
      }
      throw new BadGatewayException(`Instagram: ${body?.error?.message ?? res.statusText}`);
    }
    return body;
  }

  // Page loads hit this cache, not Instagram, so a busy dashboard stays inside the rate limit.
  private async cached<T>(key: string, fn: () => Promise<T>, ttlMs = 10 * 60_000): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < ttlMs) return hit.data;
    const data = await fn();
    this.cache.set(key, { at: Date.now(), data });
    return data;
  }

  private profile() {
    return this.cached('profile', () =>
      this.get('me', { fields: 'user_id,username,name,profile_picture_url,followers_count,follows_count,media_count' }));
  }

  private media() {
    return this.cached('media', async () => (await this.get('me/media', {
      fields: 'id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count,media_url,thumbnail_url',
      limit: 24,
    })).data ?? []);
  }

  async overview() {
    if (!(await this.token())) return { connected: false };

    const profile = await this.profile();
    const until = Math.floor(Date.now() / 1000);
    // Insights can be unavailable (new or small accounts); the profile numbers still show.
    const last28Days = await this.cached('insights28', async () =>
      metricTotals(await this.get('me/insights', {
        metric: ACCOUNT_METRICS, period: 'day', metric_type: 'total_value', since: until - 28 * 86400, until,
      }))).catch((err) => {
        this.logger.warn(`Instagram insights unavailable: ${err?.message}`);
        return null;
      });

    const history = await this.db
      .select()
      .from(instagramDaily)
      .where(gte(instagramDaily.day, istDate(new Date(Date.now() - 90 * DAY_MS))))
      .orderBy(instagramDaily.day);

    return { connected: true, profile, last28Days, history, goals: await this.goals() };
  }

  // Targets set in the app win; the .env values are only the starting point.
  private async goals() {
    const [saved] = await this.db.select().from(appSettings).where(eq(appSettings.key, 'instagram_goals')).limit(1);
    return mergeGoals(saved?.value, {
      followers: Number(this.config.get('INSTAGRAM_FOLLOWER_GOAL')) || null,
      by: this.config.get<string>('INSTAGRAM_GOAL_DATE') || null,
      postsPerWeek: Number(this.config.get('INSTAGRAM_POSTS_PER_WEEK')) || 5,
    });
  }

  async setGoals(goals: InstagramGoals) {
    const value = JSON.stringify({ followers: goals.followers ?? null, by: goals.by ?? null, postsPerWeek: goals.postsPerWeek });
    const updatedAt = new Date().toISOString();
    await this.db.insert(appSettings).values({ key: 'instagram_goals', value, updatedAt })
      .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt } });
    return this.goals();
  }

  posts() {
    return this.cached('posts', async () => {
      const media = await this.media();
      return Promise.all(media.map(async ({ media_url, thumbnail_url, ...m }: any) => ({
        ...m,
        // Instagram's image links expire after a few days; the 10-minute cache keeps them fresh.
        thumbnail: thumbnail_url ?? (m.media_type === 'VIDEO' ? null : media_url) ?? null,
        // Watch time exists for reels only; asking for it on any other post fails the whole call.
        insights: await this.get(`${m.id}/insights`, {
          metric: m.media_product_type === 'REELS' ? `${MEDIA_METRICS},ig_reels_avg_watch_time` : MEDIA_METRICS,
        }).then(metricTotals).catch(() => null),
      })));
    });
  }

  // Who follows the account and where the last 28 days of reach and views came from.
  audience() {
    return this.cached('audience', async () => {
      const until = Math.floor(Date.now() / 1000);
      const range = { period: 'day', metric_type: 'total_value', since: until - 28 * 86400, until };
      // Each part can be missing on its own (demographics need 100+ followers), so one failure hides one part.
      const part = (params: Record<string, string | number>) =>
        this.get('me/insights', params).then(breakdown).catch(() => null);
      const followers = (by: string) =>
        part({ metric: 'follower_demographics', period: 'lifetime', metric_type: 'total_value', breakdown: by });
      const [cities, ages, genders, reachByFollowType, viewsBySurface, follows] = await Promise.all([
        followers('city'), followers('age'), followers('gender'),
        part({ ...range, metric: 'reach', breakdown: 'follow_type' }),
        part({ ...range, metric: 'views', breakdown: 'media_product_type' }),
        part({ ...range, metric: 'follows_and_unfollows', breakdown: 'follow_type' }),
      ]);
      return { cities: cities?.slice(0, 6) ?? null, ages, genders, reachByFollowType, viewsBySurface, follows };
    }, 60 * 60_000);
  }

  // Latest comments across the recent posts that have any.
  comments() {
    return this.cached('comments', async () => {
      const own = (await this.profile()).username;
      const media = (await this.media()).filter((m: any) => m.comments_count > 0).slice(0, 8);
      const perPost = await Promise.all(media.map(async (m: any) => {
        const res = await this.get(`${m.id}/comments`, { fields: 'id,text,from,username,timestamp,like_count,replies{from,username}', limit: 10 });
        return (res.data ?? []).map(({ from, replies, ...c }: any) => ({
          ...c,
          needsReply: needsReply({ from, replies, ...c }, own),
          // Instagram fills the top-level `username` only on our own comments; `from` has everyone's.
          username: from?.username ?? 'unknown',
          permalink: m.permalink,
          post: (m.caption ?? '').slice(0, 80),
        }));
      }));
      return perPost.flat().sort((a, b) => +new Date(b.timestamp) - +new Date(a.timestamp)).slice(0, 30);
    });
  }

  // The 10 most recent conversations with their latest message. Read-only.
  messages() {
    return this.cached('messages', async () => {
      const own = (await this.profile()).username;
      const conversations = (await this.get('me/conversations', { platform: 'instagram', limit: 10 })).data ?? [];
      return Promise.all(conversations.map(async (c: any) => {
        const latestId = (await this.get(c.id, { fields: 'messages' })).messages?.data?.[0]?.id;
        const last = latestId ? await this.get(latestId, { fields: 'id,created_time,from,to,message,shares' }) : null;
        return {
          id: c.id,
          updatedTime: c.updated_time,
          with: otherParty(last, own),
          lastMessage: last?.message || (last?.shares?.data?.length ? 'Shared a post' : ''),
          lastFromUs: last?.from?.username === own,
        };
      }));
    });
  }

  // Monday from 9:00 IST: last week's numbers to everyone who can open the Instagram page.
  // Shares TASK_DIGEST_ENABLED, so a dev machine pointed at the real DB never mails the team.
  async weeklyEmail(now = new Date()) {
    const { start, hour } = istDay(now);
    const monday = new Date(start.getTime() + 5.5 * 3600_000).getUTCDay() === 1;
    if (this.config.get('TASK_DIGEST_ENABLED') !== 'true' || !monday || hour < 9 || !(await this.token())) return 0;

    const team = await this.db
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(and(inArray(users.role, ['SUPER_ADMIN', 'MANAGER']), inArray(users.status, ['ACTIVE', 'PROBATION']), isNull(users.cohort)));
    const sent = await this.db
      .select({ userId: notifications.userId })
      .from(notifications)
      .where(and(
        gte(notifications.createdAt, start.toISOString()),
        // This driver stores jsonb metadata as a JSON string, so unwrap it before reading the key.
        sql`(${notifications.metadata} #>> '{}')::jsonb ->> 'notificationFor' = 'instagram_weekly'`,
      ));
    const done = new Set(sent.map((s: any) => s.userId));
    const pending = team.filter((u: any) => !done.has(u.id) && u.email);
    if (pending.length === 0) return 0;

    const until = Math.floor(now.getTime() / 1000);
    const weekAgo = now.getTime() - 7 * DAY_MS;
    const [profile, totals, posts, comments, [before]] = await Promise.all([
      this.profile(),
      this.get('me/insights', { metric: ACCOUNT_METRICS, period: 'day', metric_type: 'total_value', since: until - 7 * 86400, until })
        .then(metricTotals).catch(() => ({} as Record<string, number>)),
      this.posts(),
      this.comments(),
      this.db.select().from(instagramDaily).where(eq(instagramDaily.day, istDate(new Date(weekAgo)))).limit(1),
    ]);
    const bestPost = posts
      .filter((p: any) => +new Date(p.timestamp) >= weekAgo && p.insights?.reach != null)
      .sort((a: any, b: any) => b.insights.reach - a.insights.reach)[0];
    const lines = weeklyLines({
      followers: profile.followers_count,
      followersWeekAgo: before?.followers,
      reach: totals.reach, views: totals.views, interactions: totals.total_interactions,
      bestPost: bestPost && { caption: bestPost.caption, reach: bestPost.insights.reach },
      needReply: comments.filter((c: any) => c.needsReply).length,
    });

    for (const u of pending) {
      // Marker first: a crash mid-loop then skips one email instead of sending it twice.
      await this.notificationsService.notify({
        userId: u.id,
        type: 'card_assigned',
        title: 'Instagram last week',
        message: lines.join('\n'),
        metadata: { notificationFor: 'instagram_weekly' },
        isRead: false,
        createdAt: now.toISOString(),
      });
      await this.mailService.sendTaskNudge(u.email, 'Instagram last week', `Hi ${u.name}, here is Instagram last week`, [
        ...lines,
        'Open OPS for the full breakdown and the comments to reply to.',
      ], '/instagram');
    }
    return pending.length;
  }

  // Hourly tick: keep the 60-day token alive and take one snapshot per IST day.
  async dailyJob(now = new Date()) {
    if (!(await this.token())) return;

    const row = await this.tokenRow();
    if (!row || Date.now() - +new Date(`${row.updatedAt.replace(' ', 'T')}Z`) > 7 * DAY_MS) {
      await this.get('refresh_access_token', { grant_type: 'ig_refresh_token' }, HOST)
        .then((r) => this.db
          .insert(integrationTokens)
          .values({ provider: 'instagram', accessToken: r.access_token, updatedAt: now.toISOString() })
          .onConflictDoUpdate({ target: integrationTokens.provider, set: { accessToken: r.access_token, updatedAt: now.toISOString() } }))
        // A token younger than 24h cannot be refreshed yet; the next tick retries.
        .catch((err) => this.logger.warn(`Instagram token refresh skipped: ${err?.message}`));
    }

    const day = istDate(now);
    const [existing] = await this.db.select().from(instagramDaily).where(eq(instagramDaily.day, day)).limit(1);
    if (existing) return;

    const p = await this.get('me', { fields: 'followers_count,follows_count,media_count' });
    const i = await this.get('me/insights', { metric: ACCOUNT_METRICS, period: 'day', metric_type: 'total_value' })
      .then(metricTotals)
      .catch(() => ({} as Record<string, number>));
    await this.db.insert(instagramDaily).values({
      day,
      followers: p.followers_count ?? 0,
      following: p.follows_count ?? 0,
      posts: p.media_count ?? 0,
      reach: i.reach ?? null,
      views: i.views ?? null,
      profileViews: i.profile_views ?? null,
      interactions: i.total_interactions ?? null,
    }).onConflictDoNothing();
  }
}
