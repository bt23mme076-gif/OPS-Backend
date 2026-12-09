import { Module } from '@nestjs/common';
import { AtyantController } from './atyant.controller';
import { AtyantService } from './atyant.service';
import { FunnelService } from './funnel.service';
import { ReminderService } from './reminder.service';
import { MongoModule } from '../database/mongo.module';

@Module({
  imports: [MongoModule],
  controllers: [AtyantController],
  providers: [AtyantService, FunnelService, ReminderService],
})
export class AtyantModule {}