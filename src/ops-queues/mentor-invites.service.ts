import { Injectable, Inject, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Connection } from 'mongoose';
import { MONGO_DB } from '../database/mongo.module';
import { objectId, opsName, clampLimit, lookupUser, personName } from './ops-queues.util';

// Same copy as Atyantbackend services/seniorRequestCopy.js — keep the two in step.
const firstName = (name: string) => String(name || '').trim().split(/\s+/)[0] || 'there';

export function requestMessage(seniorName: string, question: string, link: string) {
  return `Hi ${firstName(seniorName)}, I'm from Atyant, where seniors answer juniors from their own college. ${question} Would you answer them? It takes two minutes: ${link}`;
}

// LinkedIn connection notes are capped (~200 chars on free accounts).
export function requestNote(seniorName: string, link: string) {
  const note = `Hi ${firstName(seniorName)}, a junior from your college has a question about your journey. Atyant is where seniors answer them: ${link}`;
  return note.length <= 200 ? note : `A junior from your college has one question about your journey: ${link}`;
}

// WhatsApp invites (sent by the student themselves, shipped 2026-11-06) never
// carry an inviterIp; website Asks do, except some made before that field existed.
const WHATSAPP_INVITES_SINCE = new Date('2026-11-06T00:00:00+05:30');
const isWebsite = (r: any) => !!r.inviterIp || new Date(r.createdAt) < WHATSAPP_INVITES_SINCE;

// Website Asks the team hasn't messaged yet, senior not joined.
export const PENDING_INVITE = {
  opsInvitedAt: null, mentorId: null,
  $or: [{ inviterIp: { $ne: null } }, { createdAt: { $lt: WHATSAPP_INVITES_SINCE } }],
};
// Joined seniors flagged as possible fraud (see Atyantbackend InviteRewardService), not decided yet.
export const REVIEW_INVITE = { status: 'needs_review', reviewDecision: null };
// Senior accepted the invite and joined (not flagged, or approved).
export const ACCEPTED_INVITE = { status: { $in: ['signed_up', 'onboarded', 'rewarded'] } };

// Seniors students asked for with "Ask" on the Atyant app (`mentorinvites`).
@Injectable()
export class MentorInvitesService {
  private invites: any;
  private appUrl: string;

  constructor(@Inject(MONGO_DB) private mongo: Connection, config: ConfigService) {
    this.invites = this.mongo.collection('mentorinvites');
    this.appUrl = (config.get<string>('ATYANT_APP_URL') || 'https://www.atyant.in').replace(/\/+$/, '');
  }

  // filter: 'pending' | 'review' | 'accepted' | 'all'. Interns get no student contact details.
  async list(filter = 'pending', limit = 100, role?: string) {
    const match = filter === 'pending' ? PENDING_INVITE : filter === 'review' ? REVIEW_INVITE
      : filter === 'accepted' ? ACCEPTED_INVITE : {};
    const rows = await this.invites.aggregate([
      { $match: match },
      { $sort: { createdAt: -1 } },
      { $limit: clampLimit(limit) },
      lookupUser('inviterId', '_student', ['name', 'username', 'email', 'phone']),
      lookupUser('mentorId', '_mentor', ['name', 'username']),
      { $lookup: { from: 'atyantconversations', localField: 'sessionId', foreignField: 'sessionId', as: '_conv',
          pipeline: [{ $project: { _id: 0, college: '$context.identity.college' } }] } },
    ]).toArray();
    return { ...(await this.counts()), invites: rows.map((r: any) => this.toRow(r, role === 'INTERN')) };
  }

  async counts() {
    const [pending, review, accepted] = await Promise.all([
      this.invites.countDocuments(PENDING_INVITE),
      this.invites.countDocuments(REVIEW_INVITE),
      this.invites.countDocuments(ACCEPTED_INVITE),
    ]);
    return { pending, review, accepted };
  }

  async markInvited(id: string, user: { name?: string; email?: string }) {
    const _id = objectId(id);
    // First mark wins, so two people clicking doesn't overwrite who did it.
    await this.invites.updateOne(
      { _id, opsInvitedAt: null },
      { $set: { opsInvitedAt: new Date(), opsInvitedBy: opsName(user) } },
    );
    const doc = await this.invites.findOne({ _id }, { projection: { opsInvitedAt: 1, opsInvitedBy: 1 } });
    if (!doc) throw new NotFoundException('Invite not found');
    return { id, opsInvitedAt: doc.opsInvitedAt, opsInvitedBy: doc.opsInvitedBy };
  }

  // approved → 'onboarded', so the inviter is rewarded after the mentor's first
  // paid session; rejected → stays 'needs_review', which never pays out.
  // shortcut: approving doesn't send the student the "senior joined" email/WhatsApp
  // (that lives in Atyantbackend tellInviter); add a backend hook if approvals become common.
  async review(id: string, decision: string, user: { name?: string; email?: string }) {
    if (decision !== 'approved' && decision !== 'rejected') throw new BadRequestException('decision must be approved or rejected');
    const _id = objectId(id);
    const set: any = { reviewDecision: decision, reviewedBy: opsName(user), reviewedAt: new Date() };
    if (decision === 'approved') set.status = 'onboarded';
    const res = await this.invites.updateOne({ _id, ...REVIEW_INVITE }, { $set: set });
    if (!res.matchedCount) {
      if (!(await this.invites.findOne({ _id }, { projection: { _id: 1 } }))) throw new NotFoundException('Invite not found');
      throw new ConflictException('This invite is not waiting for review');
    }
    return { id, ...set };
  }

  private toRow(r: any, hideContact: boolean) {
    const s = r._student?.[0];
    const m = r._mentor?.[0];
    const seniorName = r.senior?.name || '';
    const question = r.question || '';
    const link = `${this.appUrl}/?invite=${r.code}`;
    return {
      id: String(r._id),
      createdAt: r.createdAt,
      status: r.status,
      openCount: r.openCount || 0,
      channel: isWebsite(r) ? 'website' : 'whatsapp',
      college: r._conv?.[0]?.college || null,
      senior: { name: seniorName, headline: r.senior?.headline || '', linkedinUrl: r.senior?.linkedinUrl || '' },
      student: {
        name: personName(s),
        email: hideContact ? null : s?.email || null,
        phone: hideContact ? null : s?.phone || null,
      },
      question,
      link,
      message: requestMessage(seniorName, question, link),
      note: requestNote(seniorName, link),
      mentor: r.mentorId
        ? { id: String(r.mentorId), name: m ? personName(m) : null, bookUrl: `${this.appUrl}/?book=${r.mentorId}` }
        : null,
      opsInvitedAt: r.opsInvitedAt || null,
      opsInvitedBy: r.opsInvitedBy || null,
      reviewReason: r.reviewReason || null,
      reviewDecision: r.reviewDecision || null,
      reviewedBy: r.reviewedBy || null,
      reviewedAt: r.reviewedAt || null,
    };
  }
}
