import { Body, Controller, Delete, Get, Patch, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { NotificationsService } from './notifications.service';
import { SubscribePushDto, UnsubscribePushDto } from './push-subscription.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/roles.decorator';

@ApiTags('Notifications')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private notificationsService: NotificationsService) {}

  // GET /notifications?isRead=false&limit=50
  @Get()
  getForUser(
    @CurrentUser() user: any,
    @Query('isRead') isRead?: string,
    @Query('limit') limit?: string,
  ) {
    return this.notificationsService.getForUser(user.id, {
      isRead: isRead !== undefined ? isRead === 'true' : undefined,
      limit:  limit ? parseInt(limit) : 50,
    });
  }

  @Get('unread-count')
  getUnreadCount(@CurrentUser() user: any) {
    return this.notificationsService.getUnreadCount(user.id);
  }

  @Get('push/key')
  pushKey() {
    return { key: this.notificationsService.pushKey };
  }

  @Post('push')
  subscribePush(@Body() dto: SubscribePushDto, @CurrentUser() user: any) {
    return this.notificationsService.subscribePush(user.id, dto);
  }

  @Delete('push')
  unsubscribePush(@Body() dto: UnsubscribePushDto, @CurrentUser() user: any) {
    return this.notificationsService.unsubscribePush(user.id, dto.endpoint);
  }

  @Patch(':id/read')
  markRead(@Param('id') id: string, @CurrentUser() user: any) {
    return this.notificationsService.markRead(id, user.id);
  }

  @Patch('read-all')
  markAllRead(@CurrentUser() user: any) {
    return this.notificationsService.markAllRead(user.id);
  }
}
