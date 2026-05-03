import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ActivityLogRepository } from './repositories/activity-log.repository';
import { LoginHistoryRepository } from './repositories/login-history.repository';
import { UserSessionRepository } from './repositories/user-session.repository';
import { AuditRetentionService } from './services/audit-retention.service';
import { AuthAuditService } from './services/auth-audit.service';

@Module({
  imports: [ConfigModule],
  providers: [
    LoginHistoryRepository,
    UserSessionRepository,
    ActivityLogRepository,
    AuthAuditService,
    AuditRetentionService,
  ],
  exports: [AuthAuditService, AuditRetentionService],
})
export class AuditModule {}
