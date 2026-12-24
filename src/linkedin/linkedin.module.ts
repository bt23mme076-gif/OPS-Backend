import { Module } from '@nestjs/common';
import { LinkedinController } from './linkedin.controller';
import { LinkedinService } from './linkedin.service';
import { LinkedinPageController } from './linkedin-page.controller';
import { LinkedinPageService } from './linkedin-page.service';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [NotificationsModule],
  controllers: [LinkedinController, LinkedinPageController],
  providers: [LinkedinService, LinkedinPageService],
  exports: [LinkedinService],
})
export class LinkedinModule {}
