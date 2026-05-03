import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Pool } from 'pg';

export type AuditRetentionResult = {
  readonly deletedExpiredSessions: number;
  readonly deletedRevokedSessions: number;
  readonly deletedOldLoginHistory: number;
  readonly deletedOldActivityLogs: number;
};

/**
 * Applies configurable retention for audit tables and GDPR-aligned cleanup of expired sessions.
 */
@Injectable()
export class AuditRetentionService {
  constructor(
    @Inject('PG_POOL') private readonly pool: Pool,
    private readonly config: ConfigService,
  ) {}

  /**
   * Deletes rows older than configured retention windows (0 days disables that leg).
   */
  public async executeRetentionCleanup(): Promise<AuditRetentionResult> {
    const loginDays = this.config.get<number>('AUDIT_LOGIN_HISTORY_RETENTION_DAYS', 365);
    const activityDays = this.config.get<number>('AUDIT_ACTIVITY_LOG_RETENTION_DAYS', 730);
    const revokedSessionDays = this.config.get<number>(
      'AUDIT_REVOKED_SESSION_RETENTION_DAYS',
      90,
    );
    const deletedExpiredSessions = await this.executeDeleteExpiredSessions();
    const deletedRevokedSessions = await this.executeDeleteOldRevokedSessions(revokedSessionDays);
    const deletedOldLoginHistory =
      loginDays > 0 ? await this.executeDeleteLoginHistoryOlderThan(loginDays) : 0;
    const deletedOldActivityLogs =
      activityDays > 0 ? await this.executeDeleteActivityLogsOlderThan(activityDays) : 0;
    return {
      deletedExpiredSessions,
      deletedRevokedSessions,
      deletedOldLoginHistory,
      deletedOldActivityLogs,
    };
  }

  private async executeDeleteExpiredSessions(): Promise<number> {
    const result = await this.pool.query(
      `DELETE FROM user_sessions WHERE expires_at < NOW()`,
    );
    return result.rowCount ?? 0;
  }

  private async executeDeleteOldRevokedSessions(days: number): Promise<number> {
    if (days <= 0) {
      return 0;
    }
    const result = await this.pool.query(
      `
      DELETE FROM user_sessions
      WHERE revoked_at IS NOT NULL
        AND revoked_at < NOW() - ($1::bigint * INTERVAL '1 day')
      `,
      [days],
    );
    return result.rowCount ?? 0;
  }

  private async executeDeleteLoginHistoryOlderThan(days: number): Promise<number> {
    const result = await this.pool.query(
      `
      DELETE FROM login_history
      WHERE created_at < NOW() - ($1::bigint * INTERVAL '1 day')
      `,
      [days],
    );
    return result.rowCount ?? 0;
  }

  private async executeDeleteActivityLogsOlderThan(days: number): Promise<number> {
    const result = await this.pool.query(
      `
      DELETE FROM activity_logs
      WHERE created_at < NOW() - ($1::bigint * INTERVAL '1 day')
      `,
      [days],
    );
    return result.rowCount ?? 0;
  }
}
