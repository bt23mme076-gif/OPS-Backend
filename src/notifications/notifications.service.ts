import { Injectable, Inject, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as webpush from 'web-push';
import { eq, desc, and, gte, inArray } from 'drizzle-orm';
import { DB } from '../database/database.module';
import { notifications, pushSubscriptions } from '../../drizzle/schema';
import { SubscribePushDto } from './push-subscription.dto';

type PushRow = { userId: string; title: string; message: string };

// Notifications from earlier intern cycles (Phase 1) are kept but not shown.
// shortcut: date cutoff, bump it when the next cycle starts; add a cohort link if cycles overlap
const CURRENT_CYCLE_START = '2026-12-10';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  // Null when the VAPID keys are not set: push is off, the bell list still works.
  readonly pushKey: string | null;

  constructor(@Inject(DB) private db: any, config: ConfigService) {
    const publicKey = config.get('VAPID_PUBLIC_KEY');
    const privateKey = config.get('VAPID_PRIVATE_KEY');
    this.pushKey = publicKey && privateKey ? publicKey : null;
    if (this.pushKey) webpush.setVapidDetails('https://ops.atyant.in', publicKey, privateKey);
  }

  // Save to the bell list and send to the phones of everyone it is for.
  async notify(input: any) {
    const rows = [].concat(input);
    await this.db.insert(notifications).values(rows);
    void this.push(rows, '/notifications');
  }

  // Never throws: a failed push must not fail the action that caused it.
  async push(rows: PushRow[], url: string) {
    if (!this.pushKey || rows.length === 0) return;
    try {
      const subs = await this.db.select().from(pushSubscriptions)
        .where(inArray(pushSubscriptions.userId, rows.map((r) => r.userId)));
      await Promise.all(rows.flatMap((row) => subs
        .filter((s: any) => s.userId === row.userId)
        .map((s: any) => this.sendPush(s, { title: row.title, body: row.message.slice(0, 300), url }))));
    } catch (err: any) {
      this.logger.warn(`Push failed: ${err?.message}`);
    }
  }

  private async sendPush(sub: any, payload: { title: string; body: string; url: string }) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload),
        { TTL: 86400, timeout: 10_000 },
      );
    } catch (err: any) {
      // 404 and 410 mean the phone removed the app or turned alerts off.
      if (err?.statusCode === 404 || err?.statusCode === 410) {
        await this.db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, sub.endpoint));
      } else {
        this.logger.warn(`Push failed: ${err?.statusCode ?? ''} ${err?.message}`);
      }
    }
  }

  // A phone belongs to whoever signed in on it last.
  async subscribePush(userId: string, { endpoint, p256dh, auth }: SubscribePushDto) {
    await this.db.insert(pushSubscriptions).values({ endpoint, userId, p256dh, auth })
      .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId, p256dh, auth } });
    return { success: true };
  }

  async unsubscribePush(userId: string, endpoint: string) {
    await this.db.delete(pushSubscriptions)
      .where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, userId)));
    return { success: true };
  }

  async getForUser(userId: string, opts?: { isRead?: boolean; limit?: number }) {
    const conditions = [eq(notifications.userId, userId), gte(notifications.createdAt, CURRENT_CYCLE_START)];
    if (opts?.isRead !== undefined) {
      conditions.push(eq(notifications.isRead, opts.isRead));
    }

    const rows = await this.db.select().from(notifications)
      .where(and(...conditions))
      .orderBy(desc(notifications.createdAt))
      .limit(opts?.limit ?? 50);

    // Map message → body for frontend compatibility
    return rows.map((n: any) => ({
      id:        n.id,
      title:     n.title,
      body:      n.message,   // schema has 'message', frontend expects 'body'
      type:      n.type,
      isRead:    n.isRead,
      createdAt: n.createdAt,
    }));
  }

  async markRead(notificationId: string, userId: string) {
    await this.db.update(notifications)
      .set({ isRead: true })
      .where(and(
        eq(notifications.id, notificationId),
        eq(notifications.userId, userId),
      ));
    return { success: true };
  }

  async markAllRead(userId: string) {
    await this.db.update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, userId));
    return { success: true };
  }

  async getUnreadCount(userId: string) {
    const result = await this.db.select().from(notifications)
      .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false), gte(notifications.createdAt, CURRENT_CYCLE_START)));
    return { count: result.length };
  }
}
