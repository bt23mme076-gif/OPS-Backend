import { Injectable, Inject, NotFoundException, BadRequestException } from '@nestjs/common';
import { Connection } from 'mongoose';
import { MONGO_DB } from '../database/mongo.module';
import { objectId, opsName, clampLimit } from './ops-queues.util';

// Same enum as Atyantbackend models/HireLead.js.
export const HIRE_LEAD_STATUSES = ['new', 'contacted', 'agreement_signed', 'closed'];

// Companies' intern requirements from the Atyant Hire form (`hireleads`).
// The team calls them, settles seats/start date, then signs the agreement.
@Injectable()
export class HireLeadsService {
  private leads: any;

  constructor(@Inject(MONGO_DB) private mongo: Connection) {
    this.leads = this.mongo.collection('hireleads');
  }

  async list(status = 'all', limit = 200) {
    const match = HIRE_LEAD_STATUSES.includes(status) ? { status } : {};
    const [rows, byStatus] = await Promise.all([
      this.leads.find(match).sort({ createdAt: -1 }).limit(clampLimit(limit)).toArray(),
      this.leads.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]).toArray(),
    ]);
    const counts = Object.fromEntries(HIRE_LEAD_STATUSES.map((s) => [s, 0]));
    for (const g of byStatus) counts[g._id] = g.n;
    return { counts, leads: rows.map((r: any) => this.toRow(r)) };
  }

  async countNew() {
    return this.leads.countDocuments({ status: 'new' });
  }

  async setStatus(id: string, status: string, user: { name?: string; email?: string }) {
    if (!HIRE_LEAD_STATUSES.includes(status)) throw new BadRequestException(`status must be one of ${HIRE_LEAD_STATUSES.join(', ')}`);
    const set = { status, statusUpdatedBy: opsName(user), statusUpdatedAt: new Date() };
    const res = await this.leads.updateOne({ _id: objectId(id) }, { $set: set });
    if (!res.matchedCount) throw new NotFoundException('Lead not found');
    return { id, ...set };
  }

  private toRow(r: any) {
    return {
      id: String(r._id),
      createdAt: r.createdAt,
      company: r.company,
      contactName: r.contactName,
      phone: r.phone,
      email: r.email,
      role: r.role,
      stipend: r.stipend || null,
      duration: r.duration || null,
      source: r.source || null,
      status: r.status,
      statusUpdatedBy: r.statusUpdatedBy || null,
      statusUpdatedAt: r.statusUpdatedAt || null,
    };
  }
}
