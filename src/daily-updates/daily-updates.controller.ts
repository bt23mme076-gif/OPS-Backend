import { Controller, Get, Post, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { DailyUpdatesService, SubmitDailyUpdateDto } from './daily-updates.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/roles.decorator';

@ApiTags('Daily Updates')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('daily-updates')
export class DailyUpdatesController {
  constructor(private service: DailyUpdatesService) {}

  @Post()
  submit(@Body() dto: SubmitDailyUpdateDto, @CurrentUser() user: any) {
    return this.service.submit(user, dto);
  }

  @Get('chart')
  chart(@CurrentUser() user: any, @Query('userId') userId?: string, @Query('days') days?: string) {
    return this.service.chart(user, userId, Number(days));
  }
}
