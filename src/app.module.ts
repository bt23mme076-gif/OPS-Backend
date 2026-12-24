import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { MentorsModule } from './mentors/mentors.module';
import { StudentsModule } from './students/students.module';
import { SessionsModule } from './sessions/sessions.module';
import { RolesModule } from './roles/roles.module';
import { NotificationsModule } from './notifications/notifications.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { TasksModule } from './tasks/tasks.module';
import { MongoModule } from './database/mongo.module';
import { AtyantModule } from './atyant/atyant.module';
import { OutreachModule } from './outreach/outreach.module';
import { ContentModule } from './content/content.module';
import { LinkedinModule } from './linkedin/linkedin.module';
import { OpsQueuesModule } from './ops-queues/ops-queues.module';
import { DailyUpdatesModule } from './daily-updates/daily-updates.module';
import { InstagramModule } from './instagram/instagram.module';
import { PartnersModule } from './partners/partners.module';
import { AnnouncementsModule } from './announcements/announcements.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    AuthModule,
    UsersModule,
    MentorsModule,
    StudentsModule,
    SessionsModule,
    RolesModule,
    NotificationsModule,
    DashboardModule,
    TasksModule,
    MongoModule,
    AtyantModule,
    OutreachModule,
    ContentModule,
    LinkedinModule,
    OpsQueuesModule,
    DailyUpdatesModule,
    InstagramModule,
    PartnersModule,
    AnnouncementsModule,
  ],
})
export class AppModule {}