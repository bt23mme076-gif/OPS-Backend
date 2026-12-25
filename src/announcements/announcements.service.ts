import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { DB } from '../database/database.module';
import { announcements, users } from '../../drizzle/schema';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateAnnouncementDto } from './announcement.dto';

@Injectable()
export class AnnouncementsService {
  constructor(
    @Inject(DB) private db: any,
    private notificationsService: NotificationsService,
    private mailService: MailService,
  ) {}

  list() {
    return this.db.select().from(announcements).orderBy(desc(announcements.id));
  }

  async latest() {
    const [row] = await this.db.select().from(announcements).orderBy(desc(announcements.id)).limit(1);
    return row ?? null;
  }

  async create(dto: CreateAnnouncementDto, userId: string) {
    const [created] = await this.db.insert(announcements)
      .values({ title: dto.title, message: dto.message, type: dto.type, createdBy: userId }).returning();
    const team = await this.db.select({ userId: users.id, email: users.email }).from(users)
      .where(and(inArray(users.status, ['ACTIVE', 'PROBATION']), isNull(users.cohort)));
    void this.notificationsService.push(
      team.map((u: any) => ({ userId: u.userId, title: dto.title, message: dto.message })),
      '/dashboard',
    );
    // Not awaited: the post is saved, so the founder should not wait for every email
    void this.emailTeam(team.map((u: any) => u.email).filter(Boolean), dto);
    return created;
  }

  // One at a time so the mail provider does not throttle us; a failed email is logged and skipped.
  private async emailTeam(emails: string[], { title, message }: CreateAnnouncementDto) {
    const lines = message.split('\n').filter((l) => l.trim());
    for (const email of emails) {
      await this.mailService.sendTaskNudge(email, title, title, lines, '/dashboard');
    }
  }

  async remove(id: number) {
    const [deleted] = await this.db.delete(announcements).where(eq(announcements.id, id)).returning();
    if (!deleted) throw new NotFoundException('Announcement not found');
    return { message: 'Announcement deleted' };
  }
}
