import { Controller, Get, Patch, Param, Query, Body, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles, CurrentUser } from '../common/decorators/roles.decorator';
import { MentorInvitesService } from './mentor-invites.service';
import { HireLeadsService } from './hire-leads.service';
import { SessionRequestsService } from './session-requests.service';

const ADMINS = ['SUPER_ADMIN', 'MANAGER'];

// Interns work the invite queue too; the service hides student contact details from them.
@ApiTags('atyant')
@Controller('atyant/mentor-invites')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...ADMINS, 'INTERN')
export class MentorInvitesController {
  constructor(private svc: MentorInvitesService) {}

  @Get()
  list(@Query('filter') filter = 'pending', @Query('limit') limit = '100', @CurrentUser() user: any) {
    return this.svc.list(filter, +limit, user?.role);
  }

  @Patch(':id/invited')
  markInvited(@Param('id') id: string, @CurrentUser() user: any) {
    return this.svc.markInvited(id, user);
  }

  // Approving can lead to a reward payout, so not interns.
  @Patch(':id/review')
  @Roles(...ADMINS)
  review(@Param('id') id: string, @Body('decision') decision: string, @CurrentUser() user: any) {
    return this.svc.review(id, decision, user);
  }
}

// Company contact details, so admins only.
@ApiTags('atyant')
@Controller('atyant/hire-leads')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...ADMINS)
export class HireLeadsController {
  constructor(private svc: HireLeadsService) {}

  @Get()
  list(@Query('status') status = 'all', @Query('limit') limit = '200') {
    return this.svc.list(status, +limit);
  }

  @Patch(':id/status')
  setStatus(@Param('id') id: string, @Body('status') status: string, @CurrentUser() user: any) {
    return this.svc.setStatus(id, status, user);
  }
}

// Student and mentor contact details, so admins only.
@ApiTags('atyant')
@Controller('atyant/session-requests')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...ADMINS)
export class SessionRequestsController {
  constructor(private svc: SessionRequestsService) {}

  @Get()
  list(@Query('filter') filter = 'pending', @Query('limit') limit = '200') {
    return this.svc.list(filter, +limit);
  }

  @Patch(':id/followed-up')
  markFollowedUp(@Param('id') id: string, @CurrentUser() user: any) {
    return this.svc.markFollowedUp(id, user);
  }
}

// Sidebar badges: only the counts this role can open.
@ApiTags('atyant')
@Controller('atyant/queues')
@UseGuards(JwtAuthGuard)
export class OpsQueuesController {
  constructor(
    private invites: MentorInvitesService,
    private hireLeads: HireLeadsService,
    private sessionRequests: SessionRequestsService,
  ) {}

  @Get('counts')
  async counts(@CurrentUser() user: any) {
    const role = user?.role;
    if (role === 'INTERN') return { invites: (await this.invites.counts()).pending };
    if (!ADMINS.includes(role)) return {};
    const [inv, hireLeads, sessionRequests] = await Promise.all([
      this.invites.counts(), this.hireLeads.countNew(), this.sessionRequests.countUnchased(),
    ]);
    return { invites: inv.pending + inv.review, hireLeads, sessionRequests };
  }
}
