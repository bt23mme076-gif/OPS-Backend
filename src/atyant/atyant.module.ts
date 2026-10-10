import { Module } from '@nestjs/common';
import { AtyantController } from './atyant.controller';
import { AtyantService } from './atyant.service';
import { FunnelService } from './funnel.service';
import { MongoModule } from '../database/mongo.module';

@Module({
  imports: [MongoModule],
  controllers: [AtyantController],
  providers: [AtyantService, FunnelService],
})
export class AtyantModule {}