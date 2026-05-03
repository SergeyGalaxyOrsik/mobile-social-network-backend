import { Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import type { DbQueryExecutor } from '../domain/db-query-executor.type';

@Injectable()
export class UserSessionRepository {
  constructor(@Inject('PG_POOL') private readonly pool: Pool) {}

  public async insertSession(params: {
    readonly executor?: PoolClient;
    readonly userId: string;
    readonly refreshTokenHash: string;
    readonly userAgent: string | null;
    readonly clientIp: string | null;
    readonly expiresAt: Date;
  }): Promise<{ sessionId: string }> {
    const ex: DbQueryExecutor = params.executor ?? this.pool;
    const row = await ex.query<{ session_id: string }>(
      `
      INSERT INTO user_sessions (user_id, refresh_token_hash, user_agent, ip_address, expires_at)
      VALUES ($1::uuid, $2, $3, $4::inet, $5)
      RETURNING session_id
      `,
      [
        params.userId,
        params.refreshTokenHash,
        params.userAgent,
        params.clientIp,
        params.expiresAt,
      ],
    );
    const sessionId = row.rows[0]?.session_id;
    if (!sessionId) {
      throw new Error('user_sessions insert did not return session_id');
    }
    return { sessionId };
  }

  public async rotateRefreshToken(params: {
    readonly executor?: PoolClient;
    readonly currentRefreshTokenHash: string;
    readonly nextRefreshTokenHash: string;
    readonly nextExpiresAt: Date;
  }): Promise<{ sessionId: string; userId: string; email: string } | null> {
    const ex: DbQueryExecutor = params.executor ?? this.pool;
    const row = await ex.query<{
      session_id: string;
      user_id: string;
      email: string;
    }>(
      `
      UPDATE user_sessions s
      SET refresh_token_hash = $2,
          expires_at = $3
      FROM users u
      WHERE s.refresh_token_hash = $1
        AND s.revoked_at IS NULL
        AND s.expires_at > NOW()
        AND u.user_id = s.user_id
      RETURNING s.session_id, s.user_id, u.email
      `,
      [
        params.currentRefreshTokenHash,
        params.nextRefreshTokenHash,
        params.nextExpiresAt,
      ],
    );
    const first = row.rows[0];
    if (!first) {
      return null;
    }
    return {
      sessionId: first.session_id,
      userId: first.user_id,
      email: first.email,
    };
  }

  public async revokeByRefreshTokenHash(params: {
    readonly executor?: PoolClient;
    readonly refreshTokenHash: string;
  }): Promise<{ sessionId: string; userId: string } | null> {
    const ex: DbQueryExecutor = params.executor ?? this.pool;
    const row = await ex.query<{ session_id: string; user_id: string }>(
      `
      UPDATE user_sessions
      SET revoked_at = NOW()
      WHERE refresh_token_hash = $1
        AND revoked_at IS NULL
      RETURNING session_id, user_id
      `,
      [params.refreshTokenHash],
    );
    const first = row.rows[0];
    if (!first) {
      return null;
    }
    return { sessionId: first.session_id, userId: first.user_id };
  }
}
