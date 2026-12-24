import { Injectable, Inject, Logger, OnModuleInit, OnModuleDestroy, BadGatewayException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { desc, eq, gte } from 'drizzle-orm';
import { DB } from '../database/database.module';
import { instagramDaily, integrationTokens } from '../../drizzle/schema';
import { istDate } from '../tasks/task-digest.service';

const HOST = 'https://graph.instagram.com';
const GRAPH = `${HOST}/v27.0`;
const DAY_MS = 86400_000;
const ACCOUNT_METRICS = 'reach,views,profile_views,accounts_engaged,total_interactions';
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

// The person on the other side of a DM: whoever in from/to is not our own account.
export function otherParty(message: any, ownUsername: string): string {
  const people = [message?.from, ...(message?.to?.data ?? [])].filter(Boolean);
  return people.find((p: any) => p.username !== ownUsername)?.username ?? 'unknown';
}

@Injectable()
export class InstagramService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(InstagramService.name);
  private timer?: NodeJS.Timeout;
  private cache = new Map<string, { at: number; data: any }>();

  constructor(@Inject(DB) private db: any, private config: ConfigService) {}

  onModuleInit() {
    const tick = () => this.dailyJob().catch((err) => this.logger.warn(`Instagram daily job failed: ${err?.message}`));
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
      fields: 'id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count',
      limit: 12,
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

    return { connected: true, profile, last28Days, history };
  }

  posts() {
    return this.cached('posts', async () => {
      const media = await this.media();
      return Promise.all(media.map(async (m: any) => ({
        ...m,
        insights: await this.get(`${m.id}/insights`, { metric: MEDIA_METRICS }).then(metricTotals).catch(() => null),
      })));
    });
  }

  // Latest comments across the recent posts that have any.
  comments() {
    return this.cached('comments', async () => {
      const media = (await this.media()).filter((m: any) => m.comments_count > 0).slice(0, 8);
      const perPost = await Promise.all(media.map(async (m: any) => {
        const res = await this.get(`${m.id}/comments`, { fields: 'id,text,from,timestamp,like_count', limit: 10 });
        return (res.data ?? []).map(({ from, ...c }: any) => ({
          ...c,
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
