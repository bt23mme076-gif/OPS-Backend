import { Injectable, Inject, Logger, OnModuleInit, OnModuleDestroy, BadGatewayException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import { DB } from '../database/database.module';
import { appSettings, notifications, users } from '../../drizzle/schema';
import { InstagramGoals, mergeGoals, weeklyLines } from '../instagram/instagram.service';
import { istDay } from '../tasks/task-digest.service';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';

const API = 'https://api.linkedin.com/rest';
const DAY_MS = 86400_000;
// LinkedIn's Development tier allows 100 calls per member per day, and a full refresh costs about 25.
// It also forbids keeping member comments beyond 48 hours, so this cache stays in memory only.
const TTL_MS = 8 * 3600_000;

// URNs inside a Rest.li URL need their brackets encoded too, which encodeURIComponent leaves alone.
export const enc = (urn: string) => encodeURIComponent(urn).replace(/\(/g, '%28').replace(/\)/g, '%29');

// Post text arrives in LinkedIn's "little text" markup: {hashtag|\#|tag}, @[Name](urn), and \-escaped punctuation.
export function plainText(commentary?: string): string {
  return (commentary ?? '')
    .replace(/\{hashtag\|\\?#\|([^}]*)\}/g, '#$1')
    .replace(/@\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\\([\\|{}@[\]()<>#*_~])/g, '$1');
}

export function postFormat(post: any): string {
  if (post?.reshareContext) return 'Repost';
  const c = post?.content ?? {};
  if (c.multiImage) return 'Images';
  if (c.article) return 'Article';
  if (c.poll) return 'Poll';
  const media = String(c.media?.id ?? '');
  if (media.startsWith('urn:li:video:')) return 'Video';
  if (media.startsWith('urn:li:document:')) return 'Document';
  if (media) return 'Image';
  return Object.keys(c).length ? 'Other' : 'Text';
}

type Day = { day: string; impressions: number; clicks: number; interactions: number; newFollowers: number | null };

// One row per day from the two daily reports; follower gains lag by two days, so those stay null.
export function dailyRows(shares: any[], followers: any[]): Day[] {
  const dayOf = (e: any) => new Date(e.timeRange.start).toISOString().slice(0, 10);
  const gains = new Map(followers.map((e) => [
    dayOf(e), (e.followerGains?.organicFollowerGain ?? 0) + (e.followerGains?.paidFollowerGain ?? 0),
  ]));
  return shares
    .map((e) => {
      const s = e.totalShareStatistics ?? {};
      return {
        day: dayOf(e),
        impressions: s.impressionCount ?? 0,
        clicks: s.clickCount ?? 0,
        interactions: (s.likeCount ?? 0) + (s.commentCount ?? 0) + (s.shareCount ?? 0),
        newFollowers: gains.get(dayOf(e)) ?? null,
      };
    })
    .sort((a, b) => a.day.localeCompare(b.day));
}

export function totals(rows: Day[]) {
  const sum = (k: 'impressions' | 'clicks' | 'interactions' | 'newFollowers') => rows.reduce((n, r) => n + (r[k] ?? 0), 0);
  return {
    impressions: sum('impressions'), clicks: sum('clicks'), interactions: sum('interactions'),
    newFollowers: rows.some((r) => r.newFollowers != null) ? sum('newFollowers') : null,
  };
}

const SENIORITY = ['', 'Unpaid', 'Training', 'Entry', 'Senior', 'Manager', 'Director', 'VP', 'CXO', 'Partner', 'Owner'];
const FUNCTIONS = [
  '', 'Accounting', 'Administrative', 'Arts and Design', 'Business Development', 'Community and Social Services', 'Consulting',
  'Education', 'Engineering', 'Entrepreneurship', 'Finance', 'Healthcare Services', 'Human Resources', 'Information Technology',
  'Legal', 'Marketing', 'Media and Communication', 'Military and Protective Services', 'Operations', 'Product Management',
  'Program and Project Management', 'Purchasing', 'Quality Assurance', 'Real Estate', 'Research', 'Sales', 'Customer Support',
];

// A follower facet as [{ label, value }], largest first. `names` turns the number ending a URN into words.
export function facet(rows: any[] | undefined, key: string, names?: string[]) {
  return (rows ?? [])
    .map((r) => {
      const raw = String(r[key] ?? '');
      const label = names ? names[Number(raw.split(':').pop())] ?? raw
        : raw.replace('SIZE_', '').replace('_TO_', '–').replace('_OR_MORE', '+');
      return { label, value: r.followerCounts?.organicFollowerCount ?? 0 };
    })
    .filter((r) => r.label && r.value > 0)
    .sort((a, b) => b.value - a.value);
}

@Injectable()
export class LinkedinPageService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LinkedinPageService.name);
  private timer?: NodeJS.Timeout;
  private cache = new Map<string, { at: number; data: Promise<any> }>();

  constructor(@Inject(DB) private db: any, private config: ConfigService, private mailService: MailService, private notificationsService: NotificationsService) {}

  onModuleInit() {
    const tick = () => this.weeklyEmail().catch((err) => this.logger.warn(`LinkedIn weekly email failed: ${err?.message}`));
    this.timer = setInterval(tick, 3600_000);
    setTimeout(tick, 30_000).unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  private connected() {
    return !!(this.config.get('LINKEDIN_ACCESS_TOKEN') && this.config.get('LINKEDIN_ORGANIZATION_ID'));
  }

  private get org() {
    return `urn:li:organization:${this.config.get('LINKEDIN_ORGANIZATION_ID')}`;
  }

  // `path` carries its own query: Rest.li needs literal brackets and commas that URLSearchParams would encode.
  private async get(path: string): Promise<any> {
    if (!this.connected()) throw new BadRequestException('LinkedIn is not connected');
    const res = await fetch(`${API}/${path}`, {
      headers: {
        Authorization: `Bearer ${this.config.get('LINKEDIN_ACCESS_TOKEN')}`,
        'LinkedIn-Version': this.config.get('LINKEDIN_API_VERSION') || '202611',
        'X-Restli-Protocol-Version': '2.0.0',
      },
    });
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new BadGatewayException(res.status === 401
        ? 'LinkedIn: the access token has expired. Generate a new one and update LINKEDIN_ACCESS_TOKEN.'
        : `LinkedIn: ${body?.message ?? res.statusText}`);
    }
    return body;
  }

  // Holds the promise, so people opening the page together share one set of calls. Failures are not kept.
  private cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.data;
    const data = fn();
    this.cache.set(key, { at: Date.now(), data });
    data.catch(() => this.cache.delete(key));
    return data;
  }

  private range(days: number) {
    const end = Math.floor(Date.now() / DAY_MS) * DAY_MS;
    return `timeIntervals=(timeRange:(start:${end - days * DAY_MS},end:${end}),timeGranularityType:DAY)`;
  }

  // One missing report hides one part of the page, not all of it.
  private optional<T>(name: string, p: Promise<T>): Promise<T | null> {
    return p.catch((err) => {
      this.logger.warn(`LinkedIn ${name} unavailable: ${err?.message}`);
      return null;
    });
  }

  private numbers() {
    return this.cached('numbers', async () => {
      const entity = `q=organizationalEntity&organizationalEntity=${enc(this.org)}`;
      const [org, size, shares, followers, views] = await Promise.all([
        this.get(`organizations/${this.config.get('LINKEDIN_ORGANIZATION_ID')}`),
        this.get(`networkSizes/${enc(this.org)}?edgeType=COMPANY_FOLLOWED_BY_MEMBER`),
        this.optional('post statistics', this.get(`organizationalEntityShareStatistics?${entity}&${this.range(90)}`)),
        this.optional('follower gains', this.get(`organizationalEntityFollowerStatistics?${entity}&${this.range(90)}`)),
        this.optional('page views', this.get(`organizationPageStatistics?q=organization&organization=${enc(this.org)}&${this.range(28)}`)),
      ]);
      return {
        profile: { name: org.localizedName, vanityName: org.vanityName, followers: size.firstDegreeSize as number },
        history: shares ? dailyRows(shares.elements ?? [], followers?.elements ?? []) : null,
        pageViews: views
          ? (views.elements ?? []).reduce((n: number, e: any) => n + (e.totalPageStatistics?.views?.allPageViews?.pageViews ?? 0), 0) as number
          : null,
      };
    });
  }

  private since(history: Day[], days: number) {
    const from = new Date(Date.now() - days * DAY_MS).toISOString().slice(0, 10);
    return totals(history.filter((r) => r.day >= from));
  }

  async overview() {
    if (!this.connected()) return { connected: false };
    const { profile, history, pageViews } = await this.numbers();
    return {
      connected: true, profile, history: history ?? [],
      last28Days: history && { ...this.since(history, 28), pageViews },
      goals: await this.goals(),
    };
  }

  private async goals() {
    const [saved] = await this.db.select().from(appSettings).where(eq(appSettings.key, 'linkedin_goals')).limit(1);
    return mergeGoals(saved?.value, { followers: null, by: null, postsPerWeek: 5 });
  }

  async setGoals(goals: InstagramGoals) {
    const value = JSON.stringify({ followers: goals.followers ?? null, by: goals.by ?? null, postsPerWeek: goals.postsPerWeek });
    const updatedAt = new Date().toISOString();
    await this.db.insert(appSettings).values({ key: 'linkedin_goals', value, updatedAt })
      .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt } });
    return this.goals();
  }

  posts() {
    return this.cached('posts', async () => {
      const found = (await this.get(`posts?q=author&author=${enc(this.org)}&count=24&sortBy=CREATED`)).elements ?? [];
      const posts = found.filter((p: any) => p.lifecycleState === 'PUBLISHED');
      const stats = new Map<string, any>();
      // Shares and ugcPosts are asked for separately; a post with no activity is left out of the answer.
      const load = async (param: 'shares' | 'ugcPosts', type: 'share' | 'ugcPost') => {
        const ids = posts.map((p: any) => p.id).filter((id: string) => id.startsWith(`urn:li:${type}:`));
        if (!ids.length) return;
        const res = await this.optional('per-post statistics', this.get(
          `organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${enc(this.org)}&${param}=List(${ids.map(enc).join(',')})`));
        if (!res) return;
        for (const id of ids) stats.set(id, {});
        for (const e of res.elements ?? []) stats.set(e[type], e.totalShareStatistics ?? {});
      };
      await Promise.all([load('shares', 'share'), load('ugcPosts', 'ugcPost')]);
      return posts.map((p: any) => {
        const s = stats.get(p.id);
        return {
          id: p.id as string,
          caption: plainText(p.commentary),
          format: postFormat(p),
          permalink: `https://www.linkedin.com/feed/update/${p.id}/`,
          timestamp: new Date(p.publishedAt ?? p.createdAt).toISOString(),
          // null when LinkedIn refused the numbers, so an unknown never reads as zero
          insights: s ? {
            impressions: s.impressionCount ?? 0, reach: s.uniqueImpressionsCount ?? 0, clicks: s.clickCount ?? 0,
            likes: s.likeCount ?? 0, comments: s.commentCount ?? 0, shares: s.shareCount ?? 0,
          } : null,
        };
      });
    });
  }

  audience() {
    return this.cached('audience', async () => {
      const res = await this.get(`organizationalEntityFollowerStatistics?q=organizationalEntity&organizationalEntity=${enc(this.org)}`);
      const f = res.elements?.[0] ?? {};
      return {
        functions: facet(f.followerCountsByFunction, 'function', FUNCTIONS).slice(0, 8),
        seniorities: facet(f.followerCountsBySeniority, 'seniority', SENIORITY),
        companySizes: facet(f.followerCountsByStaffCountRange, 'staffCountRange'),
      };
    });
  }

  // Comments on the five newest posts that have any. LinkedIn gives no commenter names, only an id.
  comments() {
    return this.cached('comments', async () => {
      const posts = (await this.posts()).filter((p: any) => p.insights?.comments > 0).slice(0, 5);
      const perPost = await Promise.all(posts.map(async (p: any) =>
        ((await this.get(`socialActions/${enc(p.id)}/comments`)).elements ?? []).map((c: any) => ({ c, p }))));
      const newest = perPost.flat()
        .sort((a, b) => (b.c.created?.time ?? 0) - (a.c.created?.time ?? 0))
        .slice(0, 10);
      return Promise.all(newest.map(async ({ c, p }) => {
        const fromUs = c.actor === this.org;
        const urn = c.commentUrn ?? `urn:li:comment:(${c.object},${c.id})`;
        const replies = fromUs ? null : await this.optional('replies', this.get(`socialActions/${enc(urn)}/comments`));
        return {
          id: String(c.id),
          text: c.message?.text ?? '',
          fromUs,
          timestamp: new Date(c.created?.time ?? 0).toISOString(),
          permalink: p.permalink,
          post: p.caption.slice(0, 80),
          // Unknown (replies could not be read) is not reported as waiting.
          needsReply: !!replies && !(replies.elements ?? []).some((r: any) => r.actor === this.org),
        };
      }));
    });
  }

  // Monday from 9:00 IST, to the same people and behind the same switch as the Instagram email.
  async weeklyEmail(now = new Date()) {
    const { start, hour } = istDay(now);
    const monday = new Date(start.getTime() + 5.5 * 3600_000).getUTCDay() === 1;
    if (this.config.get('TASK_DIGEST_ENABLED') !== 'true' || !monday || hour < 9 || !this.connected()) return 0;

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
        sql`(${notifications.metadata} #>> '{}')::jsonb ->> 'notificationFor' = 'linkedin_weekly'`,
      ));
    const done = new Set(sent.map((s: any) => s.userId));
    const pending = team.filter((u: any) => !done.has(u.id) && u.email);
    if (pending.length === 0) return 0;

    const [{ profile, history }, posts, comments] = await Promise.all([this.numbers(), this.posts(), this.comments()]);
    const week = history && this.since(history, 7);
    const best = posts
      .filter((p: any) => +new Date(p.timestamp) >= now.getTime() - 7 * DAY_MS && p.insights)
      .sort((a: any, b: any) => b.insights.reach - a.insights.reach)[0];
    const lines = weeklyLines({
      followers: profile.followers,
      views: week?.impressions,
      bestPost: best && { caption: best.caption, reach: best.insights.reach },
      needReply: comments.filter((c) => c.needsReply).length,
    });
    if (week) lines.push(`Likes, comments and reposts in the last 7 days: ${week.interactions.toLocaleString('en-IN')}`);

    for (const u of pending) {
      // Marker first: a crash mid-loop then skips one email instead of sending it twice.
      await this.notificationsService.notify({
        userId: u.id,
        type: 'card_assigned',
        title: 'LinkedIn last week',
        message: lines.join('\n'),
        metadata: { notificationFor: 'linkedin_weekly' },
        isRead: false,
        createdAt: now.toISOString(),
      });
      await this.mailService.sendTaskNudge(u.email, 'LinkedIn last week', `Hi ${u.name}, here is LinkedIn last week`, [
        ...lines,
        'Open OPS for the full breakdown and the comments to reply to.',
      ], '/linkedin');
    }
    return pending.length;
  }
}
