import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Connection } from 'mongoose';
import { MONGO_DB } from '../database/mongo.module';
import { objectId, opsName, clampLimit, lookupUser, personName } from './ops-queues.util';

// Pending requests nobody on the team has chased yet.
export const UNCHASED_REQUEST = { status: 'pending', opsFollowedUpAt: null };

// Students asking a mentor to open sessions (mentor has no services or no free
// slots) — `sessionrequests`. Atyant emails the mentor once; the team nudges
// the ones still waiting. They turn 'fulfilled' on their own once bookable.
@Injectable()
export class SessionRequestsService {
  private requests: any;
  private appUrl: string;

  constructor(@Inject(MONGO_DB) private mongo: Connection, config: ConfigService) {
    this.requests = this.mongo.collection('sessionrequests');
    this.appUrl = (config.get<string>('ATYANT_APP_URL') || 'https://www.atyant.in').replace(/\/+$/, '');
  }

  // 'pending' lists the longest-waiting first; 'all' the newest first.
  async list(filter = 'pending', limit = 200) {
    const pending = filter === 'pending';
    const rows = await this.requests.aggregate([
      { $match: pending ? { status: 'pending' } : {} },
      { $sort: { createdAt: pending ? 1 : -1 } },
      { $limit: clampLimit(limit) },
      lookupUser('studentId', '_student', ['name', 'username', 'email', 'phone']),
      lookupUser('mentorId', '_mentor', ['name', 'username', 'email', 'phone']),
    ]).toArray();
    return { unchased: await this.countUnchased(), requests: rows.map((r: any) => this.toRow(r)) };
  }

  async countUnchased() {
    return this.requests.countDocuments(UNCHASED_REQUEST);
  }

  // Latest follow-up wins: a request can wait days and be chased more than once.
  async markFollowedUp(id: string, user: { name?: string; email?: string }) {
    const set = { opsFollowedUpAt: new Date(), opsFollowedUpBy: opsName(user) };
    const res = await this.requests.updateOne({ _id: objectId(id) }, { $set: set });
    if (!res.matchedCount) throw new NotFoundException('Request not found');
    return { id, ...set };
  }

  private toRow(r: any) {
    const s = r._student?.[0];
    const m = r._mentor?.[0];
    return {
      id: String(r._id),
      createdAt: r.createdAt,
      reason: r.reason,
      note: r.note || '',
      status: r.status,
      mentorEmailedAt: r.mentorEmailedAt || null,
      fulfilledAt: r.fulfilledAt || null,
      student: { name: personName(s), email: s?.email || null, phone: s?.phone || null },
      mentor: {
        id: String(r.mentorId), name: personName(m), email: m?.email || null, phone: m?.phone || null,
        bookUrl: `${this.appUrl}/?book=${r.mentorId}`,
      },
      opsFollowedUpAt: r.opsFollowedUpAt || null,
      opsFollowedUpBy: r.opsFollowedUpBy || null,
    };
  }
}
