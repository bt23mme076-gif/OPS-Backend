import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { IsInt, IsOptional, Matches, Max, Min } from 'class-validator';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { InstagramService } from './instagram.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';

export class GoalsDto {
  @IsOptional() @IsInt() @Min(1) followers: number | null;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) by: string | null;
  @IsInt() @Min(1) @Max(50) postsPerWeek: number;
}

@ApiTags('Instagram')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('instagram')
export class InstagramController {
  constructor(private service: InstagramService) {}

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

  @Get('comments')
  @Roles('SUPER_ADMIN', 'MANAGER', 'INTERN')
  comments() {
    return this.service.comments();
  }

  // Targets are a founder decision.
  @Patch('goals')
  @Roles('SUPER_ADMIN')
  setGoals(@Body() dto: GoalsDto) {
    return this.service.setGoals(dto);
  }

  // Private messages: founders only.
  @Get('messages')
  @Roles('SUPER_ADMIN')
  messages() {
    return this.service.messages();
  }
}
