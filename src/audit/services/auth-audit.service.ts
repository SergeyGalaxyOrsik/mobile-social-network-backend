import { Inject, Injectable, Logger } from '@nestjs/common';
import { nanoid } from 'nanoid';
import type { Pool, PoolClient } from 'pg';
import type { AuthRequestMeta } from '../../common/http/auth-request-meta.type';
import { ACTIVITY_EVENT_TYPE } from '../domain/activity-event-type';
import { LOGIN_OUTCOME } from '../domain/login-outcome';
import { ActivityLogRepository } from '../repositories/activity-log.repository';
import { LoginHistoryRepository } from '../repositories/login-history.repository';
import { UserSessionRepository } from '../repositories/user-session.repository';
import { executeHashRefreshToken } from '../utils/token-hash.util';

@Injectable()
export class AuthAuditService {
  private readonly logger = new Logger(AuthAuditService.name);

  constructor(
    @Inject('PG_POOL') private readonly pool: Pool,
    private readonly loginHistoryRepository: LoginHistoryRepository,
    private readonly userSessionRepository: UserSessionRepository,
    private readonly activityLogRepository: ActivityLogRepository,
  ) {}

  /**
   * Within an open registration transaction: login_history, first refresh session, activity.
   */
  public async executeRegisterAuditAndSessionInTransaction(params: {
    readonly client: PoolClient;
    readonly userId: string;
    readonly email: string;
    readonly meta: AuthRequestMeta;
    readonly refreshExpiresAt: Date;
  }): Promise<{ refreshToken: string }> {
    const { client } = params;
    await this.loginHistoryRepository.insertEntry({
      executor: client,
      userId: params.userId,
      emailAttempted: params.email,
      outcome: LOGIN_OUTCOME.SUCCESS_REGISTER,
      clientIp: params.meta.clientIp,
      userAgent: params.meta.userAgent,
    });
    const refreshToken = nanoid(48);
    const refreshTokenHash = executeHashRefreshToken(refreshToken);
    const { sessionId } = await this.userSessionRepository.insertSession({
      executor: client,
      userId: params.userId,
      refreshTokenHash,
      userAgent: params.meta.userAgent,
      clientIp: params.meta.clientIp,
      expiresAt: params.refreshExpiresAt,
    });
    await this.activityLogRepository.insertEvent({
      executor: client,
      actorUserId: params.userId,
      eventType: ACTIVITY_EVENT_TYPE.AUTH_REGISTER,
      entityType: 'user_session',
      entityId: sessionId,
      payload: {},
    });
    return { refreshToken };
  }

  public async executeRecordFailedLoginUnknownEmail(params: {
    readonly email: string;
    readonly meta: AuthRequestMeta;
  }): Promise<void> {
    try {
      await this.loginHistoryRepository.insertEntry({
        userId: null,
        emailAttempted: params.email,
        outcome: LOGIN_OUTCOME.FAILURE_UNKNOWN_EMAIL,
        clientIp: params.meta.clientIp,
        userAgent: params.meta.userAgent,
      });
    } catch (err) {
      this.logger.error('executeRecordFailedLoginUnknownEmail failed', err);
    }
  }

  public async executeRecordFailedLoginBadPassword(params: {
    readonly userId: string;
    readonly email: string;
    readonly meta: AuthRequestMeta;
  }): Promise<void> {
    try {
      await this.loginHistoryRepository.insertEntry({
        userId: params.userId,
        emailAttempted: params.email,
        outcome: LOGIN_OUTCOME.FAILURE_BAD_PASSWORD,
        clientIp: params.meta.clientIp,
        userAgent: params.meta.userAgent,
      });
    } catch (err) {
      this.logger.error('executeRecordFailedLoginBadPassword failed', err);
    }
  }

  /**
   * Writes login_history, user_sessions, and activity_logs in one transaction.
   */
  public async executeRecordSuccessfulLoginWithNewSession(params: {
    readonly userId: string;
    readonly email: string;
    readonly meta: AuthRequestMeta;
    readonly refreshExpiresAt: Date;
  }): Promise<{ refreshToken: string }> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.loginHistoryRepository.insertEntry({
        executor: client,
        userId: params.userId,
        emailAttempted: params.email,
        outcome: LOGIN_OUTCOME.SUCCESS_LOGIN,
        clientIp: params.meta.clientIp,
        userAgent: params.meta.userAgent,
      });
      const refreshToken = nanoid(48);
      const refreshTokenHash = executeHashRefreshToken(refreshToken);
      const { sessionId } = await this.userSessionRepository.insertSession({
        executor: client,
        userId: params.userId,
        refreshTokenHash,
        userAgent: params.meta.userAgent,
        clientIp: params.meta.clientIp,
        expiresAt: params.refreshExpiresAt,
      });
      await this.activityLogRepository.insertEvent({
        executor: client,
        actorUserId: params.userId,
        eventType: ACTIVITY_EVENT_TYPE.AUTH_LOGIN,
        entityType: 'user_session',
        entityId: sessionId,
        payload: {},
      });
      await client.query('COMMIT');
      return { refreshToken };
    } catch (err) {
      await client.query('ROLLBACK');
      this.logger.error('executeRecordSuccessfulLoginWithNewSession failed', err);
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Rotates the refresh token and records an activity log in one transaction.
   */
  public async executeRecordSuccessfulRefresh(params: {
    readonly currentRefreshTokenPlain: string;
    readonly nextExpiresAt: Date;
  }): Promise<{
    refreshToken: string;
    userId: string;
    email: string;
    sessionId: string;
  } | null> {
    const oldHash = executeHashRefreshToken(params.currentRefreshTokenPlain);
    const newPlain = nanoid(48);
    const newHash = executeHashRefreshToken(newPlain);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const row = await this.userSessionRepository.rotateRefreshToken({
        executor: client,
        currentRefreshTokenHash: oldHash,
        nextRefreshTokenHash: newHash,
        nextExpiresAt: params.nextExpiresAt,
      });
      if (!row) {
        await client.query('ROLLBACK');
        return null;
      }
      await this.activityLogRepository.insertEvent({
        executor: client,
        actorUserId: row.userId,
        eventType: ACTIVITY_EVENT_TYPE.AUTH_REFRESH,
        entityType: 'user_session',
        entityId: row.sessionId,
        payload: {},
      });
      await client.query('COMMIT');
      return {
        refreshToken: newPlain,
        userId: row.userId,
        email: row.email,
        sessionId: row.sessionId,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      this.logger.error('executeRecordSuccessfulRefresh failed', err);
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Revokes the session when the refresh token matches an active row; no-op if unknown (idempotent logout).
   */
  public async executeRecordLogout(params: {
    readonly refreshTokenPlain: string;
  }): Promise<void> {
    const hash = executeHashRefreshToken(params.refreshTokenPlain);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const revoked = await this.userSessionRepository.revokeByRefreshTokenHash({
        executor: client,
        refreshTokenHash: hash,
      });
      if (!revoked) {
        await client.query('ROLLBACK');
        return;
      }
      await this.activityLogRepository.insertEvent({
        executor: client,
        actorUserId: revoked.userId,
        eventType: ACTIVITY_EVENT_TYPE.AUTH_LOGOUT,
        entityType: 'user_session',
        entityId: revoked.sessionId,
        payload: {},
      });
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      this.logger.error('executeRecordLogout failed', err);
    } finally {
      client.release();
    }
  }
}
