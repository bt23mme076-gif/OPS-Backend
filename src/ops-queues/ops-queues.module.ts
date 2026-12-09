import { Module } from '@nestjs/common';
import { MongoModule } from '../database/mongo.module';
import {
  MentorInvitesController, HireLeadsController, SessionRequestsController, OpsQueuesController,
} from './ops-queues.controller';
import { MentorInvitesService } from './mentor-invites.service';
import { HireLeadsService } from './hire-leads.service';
import { SessionRequestsService } from './session-requests.service';

// Atyant items the team works by hand: student mentor invites, Hire leads, waiting session requests.
@Module({
  imports: [MongoModule],
  controllers: [MentorInvitesController, HireLeadsController, SessionRequestsController, OpsQueuesController],
  providers: [MentorInvitesService, HireLeadsService, SessionRequestsService],
})
export class OpsQueuesModule {}
