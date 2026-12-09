import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { AtyantService } from './atyant.service';
import { FunnelService } from './funnel.service';
import { ReminderService } from './reminder.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';

@ApiTags('atyant')
@Controller('atyant')
@UseGuards(JwtAuthGuard)
export class AtyantController {
  constructor(private svc: AtyantService, private funnel: FunnelService, private reminders: ReminderService) {}

  @Get('mentors')
  getMentors(
    @Query('limit') limit = '50',
    @Query('skip') skip = '0',
  ) {
    return this.svc.getMentors(+limit, +skip);
  }

  @Get('mentors/active')
  getActiveMentors() {
    return this.svc.getActiveMentors();
  }

  @Get('mentors/search')
  searchMentors(@Query('q') q: string) {
    return this.svc.searchMentors(q);
  }

  @Get('users')
  getUsers(
    @Query('limit') limit = '50',
    @Query('skip') skip = '0',
  ) {
    return this.svc.getUsers(+limit, +skip);
  }

  @Get('stats')
  getStats() {
    return this.svc.getStats();
  }

  @Get('sessions')
  getSessions(
    @Query('status') status?: string,
    @Query('limit') limit = '200',
    @Query('skip') skip = '0',
  ) {
    return this.svc.getSessions(status, +limit, +skip);
  }

  @Get('sessions/stats')
  getSessionStats() {
    return this.svc.getSessionStats();
  }

  // Student journeys: who came, every step in order, where they left. Includes
  // student contact details, so limited to the same roles as Sessions/Students.
  @Get('journeys')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN', 'MANAGER')
  getJourneys(
    @Query('days') days = '7',
    @Query('limit') limit = '50',
    @Query('email') email?: string,
  ) {
    return this.funnel.getJourneys(+days, +limit, email);
  }

  @Get('funnel')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN', 'MANAGER')
  getFunnel(@Query('days') days = '7') {
    return this.funnel.getFunnel(+days);
  }

  // Students due a re-engagement email right now and the exact email each would
  // get. Read-only; the scheduled job does the sending.
  @Get('reminders/due')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN', 'MANAGER')
  getDueReminders() {
    return this.reminders.preview();
  }

  @Get('reminders/sent')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN', 'MANAGER')
  getSentReminders(@Query('days') days = '7') {
    return this.reminders.sent(+days);
  }
}
