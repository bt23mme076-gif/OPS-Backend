import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { InstagramService } from './instagram.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';

@ApiTags('Instagram')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('instagram')
export class InstagramController {
  constructor(private service: InstagramService) {}

  @Get('overview')
  @Roles('SUPER_ADMIN', 'MANAGER')
  overview() {
    return this.service.overview();
  }

  @Get('posts')
  @Roles('SUPER_ADMIN', 'MANAGER')
  posts() {
    return this.service.posts();
  }

  @Get('audience')
  @Roles('SUPER_ADMIN', 'MANAGER')
  audience() {
    return this.service.audience();
  }

  @Get('comments')
  @Roles('SUPER_ADMIN', 'MANAGER')
  comments() {
    return this.service.comments();
  }

  // Private messages: founders only.
  @Get('messages')
  @Roles('SUPER_ADMIN')
  messages() {
    return this.service.messages();
  }
}
