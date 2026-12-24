import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';
import { DB } from '../database/database.module';
import { announcements, users } from '../../drizzle/schema';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateAnnouncementDto } from './announcement.dto';

@Injectable()
export class AnnouncementsService {
  constructor(@Inject(DB) private db: any, private notificationsService: NotificationsService) {}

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
    const team = await this.db.select({ userId: users.id }).from(users).where(eq(users.status, 'ACTIVE'));
    void this.notificationsService.push(
      team.map((u: any) => ({ userId: u.userId, title: dto.title, message: dto.message })),
      '/announcements',
    );
    return created;
  }

  async remove(id: number) {
    const [deleted] = await this.db.delete(announcements).where(eq(announcements.id, id)).returning();
    if (!deleted) throw new NotFoundException('Announcement not found');
    return { message: 'Announcement deleted' };
  }
}
