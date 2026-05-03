import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SocialGraphModule } from '../social/social-graph.module';
import { ModerationController } from './moderation.controller';
import { ModerationRepository } from './moderation.repository';
import { ModerationService } from './moderation.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { ModeratorGuard } from './guards/moderator.guard';

@Module({
  imports: [AuthModule, SocialGraphModule],
  controllers: [ModerationController, ReportsController],
  providers: [
    ModerationRepository,
    ModerationService,
    ReportsService,
    ModeratorGuard,
  ],
  exports: [ModerationRepository, ReportsService],
})
export class ModerationModule {}
