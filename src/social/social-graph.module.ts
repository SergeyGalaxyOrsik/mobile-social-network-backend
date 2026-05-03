import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { SocialGraphRepository } from './social-graph.repository';
import { UserBlocksRepository } from './user-blocks.repository';
import { UserBlocksService } from './user-blocks.service';

@Module({
  imports: [DatabaseModule],
  providers: [SocialGraphRepository, UserBlocksRepository, UserBlocksService],
  exports: [SocialGraphRepository, UserBlocksService],
})
export class SocialGraphModule {}
