import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { LinkedinPageService } from './linkedin-page.service';
import { GoalsDto } from '../instagram/instagram.controller';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';

// Live numbers of the company Page. The planner and leads under /linkedin are entered by hand.
@ApiTags('LinkedIn Page')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('linkedin/page')
export class LinkedinPageController {
  constructor(private service: LinkedinPageService) {}

  @Get('overview')
  @Roles('SUPER_ADMIN', 'MANAGER', 'INTERN')
  overview() {
    return this.service.overview();
  }

  @Get('posts')
  @Roles('SUPER_ADMIN', 'MANAGER', 'INTERN')
  posts() {
    return this.service.posts();
  }

  @Get('audience')
  @Roles('SUPER_ADMIN', 'MANAGER', 'INTERN')
  audience() {
    return this.service.audience();
  }

  // LinkedIn's terms limit member data to the people who manage the Page, and forbid using it for leads.
  @Get('comments')
  @Roles('SUPER_ADMIN', 'MANAGER')
  comments() {
    return this.service.comments();
  }

  // Targets are a founder decision.
  @Patch('goals')
  @Roles('SUPER_ADMIN')
  setGoals(@Body() dto: GoalsDto) {
    return this.service.setGoals(dto);
  }
}
