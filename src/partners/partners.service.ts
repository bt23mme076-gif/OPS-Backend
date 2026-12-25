import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import { DB } from '../database/database.module';
import { partners, partnerNotes, users } from '../../drizzle/schema';
import { CreatePartnerDto, UpdatePartnerDto } from './partner.dto';

const ACTIVE_STAGES = ['contacted', 'replied', 'meeting', 'proposal'];
const FIELDS = ['name', 'city', 'website', 'contactName', 'contactRole', 'contactEmail', 'contactPhone', 'openings', 'stage', 'ownerId', 'nextFollowUp'];

// A record being worked must always say when it is next touched, or it goes quiet.
export function partnerError(p: { stage: string; nextFollowUp?: string | null }) {
  return ACTIVE_STAGES.includes(p.stage) && !p.nextFollowUp
    ? 'Set a next follow-up date before moving to this stage'
    : null;
}

// Interns work only their own records; founders and managers can change any, and only they move ownership.
export function partnerAccessError(user: { id: string; role: string }, partner: { ownerId: string }, dto: { ownerId?: string } = {}) {
  const manages = user.role === 'SUPER_ADMIN' || user.role === 'MANAGER';
  if (!manages && partner.ownerId !== user.id) return 'This one is owned by someone else';
  if (!manages && dto.ownerId && dto.ownerId !== partner.ownerId) return 'Only a manager can change the owner';
  return null;
}

const pick = (dto: any) => Object.fromEntries(FIELDS.filter((k) => dto[k] !== undefined).map((k) => [k, dto[k]]));

@Injectable()
export class PartnersService {
  constructor(@Inject(DB) private db: any) {}

  private rows() {
    return this.db
      .select({ partner: partners, ownerName: users.name })
      .from(partners)
      .innerJoin(users, eq(users.id, partners.ownerId));
  }

  async list(type?: string) {
    const rows = await this.rows()
      .where(type ? eq(partners.type, type) : undefined)
      .orderBy(sql`${partners.nextFollowUp} asc nulls last`, desc(partners.updatedAt));
    return rows.map((r: any) => ({ ...r.partner, ownerName: r.ownerName }));
  }

  async findOne(id: string) {
    const [row] = await this.rows().where(eq(partners.id, id)).limit(1);
    if (!row) throw new NotFoundException('Not found');
    const notes = await this.db
      .select({ id: partnerNotes.id, text: partnerNotes.text, createdAt: partnerNotes.createdAt, authorName: users.name })
      .from(partnerNotes)
      .innerJoin(users, eq(users.id, partnerNotes.authorId))
      .where(eq(partnerNotes.partnerId, id))
      .orderBy(desc(partnerNotes.createdAt));
    return { ...row.partner, ownerName: row.ownerName, notes };
  }

  private async userName(id: string) {
    const [u] = await this.db.select({ name: users.name }).from(users).where(eq(users.id, id)).limit(1);
    if (!u) throw new BadRequestException('Owner not found');
    return u.name as string;
  }

  private note(partnerId: string, authorId: string, text: string) {
    return this.db.insert(partnerNotes).values({ partnerId, authorId, text, createdAt: new Date().toISOString() });
  }

  // Duplicates are checked first so the message can say who owns it; the unique index still catches a race.
  private async save(type: string, name: string, write: () => Promise<any[]>, selfId?: string): Promise<any[]> {
    const [dup] = await this.rows()
      .where(and(eq(partners.type, type), sql`lower(${partners.name}) = ${name.trim().toLowerCase()}`)).limit(1);
    if (dup && dup.partner.id !== selfId) throw new ConflictException(`${name.trim()} is already added, owned by ${dup.ownerName}`);
    try {
      return await write();
    } catch (err: any) {
      if (err?.code !== '23505') throw err;
      throw new ConflictException(`${name.trim()} is already added`);
    }
  }

  async create(dto: CreatePartnerDto, user: any) {
    const stage = dto.stage ?? 'research';
    const error = partnerError({ stage, nextFollowUp: dto.nextFollowUp });
    if (error) throw new BadRequestException(error);
    const ownerId = user.role === 'INTERN' ? user.id : dto.ownerId ?? user.id;
    if (ownerId !== user.id) await this.userName(ownerId);

    const now = new Date().toISOString();
    const [created] = await this.save(dto.type, dto.name, () => this.db.insert(partners).values({
      ...pick(dto), type: dto.type, name: dto.name.trim(), stage, ownerId, createdBy: user.id, createdAt: now, updatedAt: now,
    }).returning());
    return created;
  }

  async update(id: string, dto: UpdatePartnerDto, user: any) {
    const [existing] = await this.db.select().from(partners).where(eq(partners.id, id)).limit(1);
    if (!existing) throw new NotFoundException('Not found');
    const denied = partnerAccessError(user, existing, dto);
    if (denied) throw new ForbiddenException(denied);

    const changes: any = pick(dto);
    if (changes.name) changes.name = changes.name.trim();
    const merged = { ...existing, ...changes };
    const error = partnerError(merged);
    if (error) throw new BadRequestException(error);

    const newOwner = changes.ownerId && changes.ownerId !== existing.ownerId ? await this.userName(changes.ownerId) : null;
    const [updated] = await this.save(existing.type, merged.name, () => this.db.update(partners)
      .set({ ...changes, updatedAt: new Date().toISOString() }).where(eq(partners.id, id)).returning(), id);

    // The timeline records moves, so the history survives a change of owner.
    if (merged.stage !== existing.stage) await this.note(id, user.id, `Stage: ${existing.stage} → ${merged.stage}`);
    if (newOwner) await this.note(id, user.id, `Owner changed to ${newOwner}`);
    return updated;
  }

  async addNote(id: string, text: string, user: any) {
    const [existing] = await this.db.select().from(partners).where(eq(partners.id, id)).limit(1);
    if (!existing) throw new NotFoundException('Not found');
    const denied = partnerAccessError(user, existing);
    if (denied) throw new ForbiddenException(denied);
    await this.note(id, user.id, text.trim());
    await this.db.update(partners).set({ updatedAt: new Date().toISOString() }).where(eq(partners.id, id));
    return this.findOne(id);
  }
}
