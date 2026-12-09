import { Injectable, Inject } from '@nestjs/common';
import { Connection, Types } from 'mongoose';
import { MONGO_DB } from '../database/mongo.module';

// Student journeys + funnel, read from the Atyant `funnelevents` collection that
// the Atyant backend writes (backend/utils/funnel.js, routes/eventRoutes.js).
// Same logic as Atyant's scripts/userJourneys.js and scripts/funnelReport.js.

const FUNNEL_STEPS = [
  'chat_started', 'handoff_shown', 'chat_mentor_clicked', 'clarity_opened',
  'mentor_profile_opened', 'booking_started',
];

const STEP_LABELS: Record<string, string> = {
  chat_started: 'Started a chat',
  handoff_shown: 'Shown seniors',
  chat_mentor_clicked: 'Tapped a senior in chat',
  clarity_opened: 'Opened clarity results',
  mentor_profile_opened: 'Viewed a senior profile',
  booking_started: 'Started booking',
};

const PAGE_NAMES: Record<string, string> = {
  ask: 'Ask Atyant (chat)', clarity: 'Clarity results', book: 'Book a session', sessions: 'My sessions',
  jobs: 'Jobs', roadmap: 'Roadmap', saved: 'Saved answers', profile: 'Profile', upgrade: 'Upgrade',
  chat: 'Messages', track: 'Track', tpo: 'TPO',
};

// Lead scoring: each distinct signal counts once, so repeats don't inflate it.
const LEAD_WEIGHTS: Record<string, [number, string]> = {
  booking_started: [35, 'Started booking'],
  'page:upgrade': [25, 'Viewed Upgrade'],
  'page:book': [20, 'Opened booking page'],
  mentor_profile_opened: [15, 'Viewed a senior profile'],
  chat_mentor_clicked: [15, 'Tapped a senior in chat'],
  chat_started: [10, 'Started a chat'],
  'page:clarity': [10, 'Saw clarity results'],
  handoff_shown: [5, 'Shown seniors'],
  'page:ask': [5, 'Opened Ask Atyant'],
  'page:profile': [5, 'Opened Profile'],
};

function signalKey(e: any): string {
  return e.event === 'page_view' ? `page:${e.props?.page}` : e.event;
}

function scoreLead(signals: Set<string>, steps: { at: Date }[], paid: boolean, hasPhone: boolean) {
  if (paid) return { score: 100, tag: 'converted', reasons: ['Paid'] };
  let score = 0;
  const reasons: string[] = [];
  for (const s of signals) {
    const w = LEAD_WEIGHTS[s];
    if (w) { score += w[0]; reasons.push(w[1]); }
  }
  const days = new Set(steps.map(s => new Date(s.at).toDateString())).size;
  if (days > 1) { score += 15; reasons.push(`Came back on ${days} days`); }
  if (Date.now() - +new Date(steps[steps.length - 1].at) < 48 * 60 * 60 * 1000) { score += 10; reasons.push('Active in last 48h'); }
  if (hasPhone) { score += 10; reasons.push('Has phone'); }
  score = Math.min(score, 99);
  return { score, tag: score >= 60 ? 'hot' : score >= 30 ? 'warm' : 'cold', reasons };
}

function stepText(e: any): string | null {
  switch (e.event) {
    case 'page_view': return `Opened ${PAGE_NAMES[e.props?.page] || e.props?.page || 'a page'}`;
    case 'chat_started': return 'Started a chat';
    case 'handoff_shown': return `Shown ${e.props?.mentors ?? '?'} seniors`;
    case 'chat_mentor_clicked': return `Tapped senior #${e.props?.position ?? '?'} in chat`;
    case 'clarity_opened': return null; // same moment as the clarity page_view
    case 'mentor_profile_opened': return 'Viewed a senior profile';
    case 'booking_started': return 'Started booking';
    case 'purchase': return `Paid (${e.props?.kind || 'purchase'})`;
    default: return e.event;
  }
}

@Injectable()
export class FunnelService {
  private Events: any;
  private Users: any;

  constructor(@Inject(MONGO_DB) private mongo: Connection) {
    this.Events = this.mongo.collection('funnelevents');
    this.Users = this.mongo.collection('users');
  }

  private since(days: number) {
    return new Date(Date.now() - Math.max(1, days) * 24 * 60 * 60 * 1000);
  }

  // Step counts per unique chat session, plus purchases and handoff quality.
  async getFunnel(days = 7) {
    const since = this.since(days);
    const steps: { event: string; label: string; count: number }[] = [];
    for (const event of FUNNEL_STEPS) {
      const ids = await this.Events.distinct('funnelId', { event, createdAt: { $gte: since }, funnelId: { $ne: null } });
      steps.push({ event, label: STEP_LABELS[event], count: ids.length });
    }

    const purchases = await this.Events.find({ event: 'purchase', createdAt: { $gte: since } }, { projection: { props: 1 } }).toArray();
    const paid = new Set(purchases.map((p: any) => p.props?.refId || String(p._id))).size;

    const handoffs = await this.Events.find({ event: 'handoff_shown', createdAt: { $gte: since } }, { projection: { props: 1 } }).toArray();
    const avg = (k: string) => handoffs.length
      ? +(handoffs.reduce((s: number, h: any) => s + (h.props?.[k] || 0), 0) / handoffs.length).toFixed(1) : 0;

    return {
      days,
      steps,
      purchases: paid,
      handoffs: {
        total: handoffs.length,
        avgSeniorsShown: avg('mentors'),
        avgRepliesBeforeSeniors: avg('assistantTurns'),
        noSameCollegePct: handoffs.length
          ? Math.round((handoffs.filter((h: any) => !(h.props?.sameCollege > 0)).length / handoffs.length) * 100) : 0,
      },
    };
  }

  // One row per person (signed-in user, or a guest's browser), steps in order,
  // where they left, and who to follow up with.
  async getJourneys(days = 7, limit = 50, email?: string) {
    const query: any = { createdAt: { $gte: this.since(days) } };
    if (email) {
      const u = await this.Users.findOne({ email: email.toLowerCase().trim() }, { projection: { _id: 1 } });
      if (!u) return { days, people: 0, signedIn: 0, guests: 0, leftAt: [], followUp: [], journeys: [] };
      query.userId = u._id;
    }
    const events = await this.Events.find(query).sort({ createdAt: 1 }).limit(20000).toArray();

    // Server-side chat events carry only the chat session id; borrow the visitor
    // id from a client event in the same session so they group with the person.
    const visitorForFunnel = new Map<string, string>();
    const userForVisitor = new Map<string, string>();
    for (const e of events) {
      if (e.funnelId && e.visitorId) visitorForFunnel.set(e.funnelId, e.visitorId);
      if (e.userId && e.visitorId) userForVisitor.set(e.visitorId, String(e.userId));
    }

    const people = new Map<string, { text: string; at: Date; event: string }[]>();
    const signals = new Map<string, Set<string>>();
    for (const e of events) {
      const vid = e.visitorId || visitorForFunnel.get(e.funnelId) || null;
      const uid = e.userId ? String(e.userId) : (vid && userForVisitor.get(vid)) || null;
      const key = uid ? `u:${uid}` : vid ? `v:${vid}` : e.funnelId ? `f:${e.funnelId}` : null;
      if (!key) continue;
      if (!signals.has(key)) signals.set(key, new Set());
      signals.get(key)!.add(signalKey(e));
      const text = stepText(e);
      if (!text) continue;
      if (!people.has(key)) people.set(key, []);
      const steps = people.get(key)!;
      if (steps.length && steps[steps.length - 1].text === text) continue; // collapse repeats
      steps.push({ text, at: e.createdAt, event: e.event });
    }

    const userIds = [...people.keys()].filter(k => k.startsWith('u:')).map(k => new Types.ObjectId(k.slice(2)));
    const users = new Map<string, any>((await this.Users.find(
      { _id: { $in: userIds } },
      { projection: { name: 1, username: 1, email: 1, phone: 1, education: 1 } },
    ).toArray()).map((u: any) => [String(u._id), u]));

    const all = [...people.entries()].map(([key, steps]) => {
      const u = key.startsWith('u:') ? users.get(key.slice(2)) : null;
      const edu = u?.education?.[0] || {};
      const paid = steps.some(s => s.event === 'purchase');
      return {
        id: key,
        person: u
          ? { type: 'user', name: u.name || u.username || 'User', email: u.email || null, phone: u.phone || null,
              college: edu.institutionName || edu.institution || null }
          : { type: 'guest', name: `Guest ${key.slice(2, 10)}`, email: null, phone: null, college: null },
        steps,
        firstSeen: steps[0].at,
        lastSeen: steps[steps.length - 1].at,
        paid,
        startedBooking: steps.some(s => s.event === 'booking_started'),
        leftAfter: steps[steps.length - 1].text,
        lead: scoreLead(signals.get(key) || new Set(), steps, paid, !!u?.phone),
      };
    }).sort((a, b) => +new Date(b.lastSeen) - +new Date(a.lastSeen));

    const leftAtMap = new Map<string, number>();
    for (const p of all) {
      const k = p.paid ? 'Paid' : p.leftAfter;
      leftAtMap.set(k, (leftAtMap.get(k) || 0) + 1);
    }

    return {
      days,
      people: all.length,
      signedIn: all.filter(p => p.person.type === 'user').length,
      guests: all.filter(p => p.person.type === 'guest').length,
      leftAt: [...leftAtMap.entries()].map(([step, count]) => ({ step, count })).sort((a, b) => b.count - a.count),
      followUp: all.filter(p => p.person.type === 'user' && p.startedBooking && !p.paid)
        .map(p => ({ id: p.id, ...p.person, lastSeen: p.lastSeen, leftAfter: p.leftAfter })),
      journeys: all.slice(0, Math.min(Math.max(limit, 1), 200)),
    };
  }
}
