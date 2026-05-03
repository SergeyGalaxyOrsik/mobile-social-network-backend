import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';

@Injectable()
export class PushTokenRepository {
  constructor(
    @Inject('PG_POOL')
    private readonly pool: Pool,
  ) {}

  public async upsertToken(params: {
    readonly userId: string;
    readonly fcmToken: string;
    readonly platform: string | null;
  }): Promise<void> {
    await this.pool.query(
      `
      INSERT INTO user_push_tokens (fcm_token, user_id, platform, updated_at)
      VALUES ($1, $2::uuid, $3, NOW())
      ON CONFLICT (fcm_token) DO UPDATE SET
        user_id = EXCLUDED.user_id,
        platform = EXCLUDED.platform,
        updated_at = NOW()
      `,
      [params.fcmToken, params.userId, params.platform],
    );
  }

  public async deleteToken(params: {
    readonly userId: string;
    readonly fcmToken: string;
  }): Promise<void> {
    await this.pool.query(
      `
      DELETE FROM user_push_tokens
      WHERE fcm_token = $1 AND user_id = $2::uuid
      `,
      [params.fcmToken, params.userId],
    );
  }

  public async findTokensByUserId(userId: string): Promise<readonly string[]> {
    const result = await this.pool.query<{ fcm_token: string }>(
      `SELECT fcm_token FROM user_push_tokens WHERE user_id = $1::uuid`,
      [userId],
    );
    return result.rows.map((r) => r.fcm_token);
  }

  public async findTokensByUserIds(
    userIds: readonly string[],
  ): Promise<readonly string[]> {
    if (userIds.length === 0) {
      return [];
    }
    const result = await this.pool.query<{ fcm_token: string }>(
      `
      SELECT fcm_token
      FROM user_push_tokens
      WHERE user_id = ANY($1::uuid[])
      `,
      [userIds],
    );
    return result.rows.map((r) => r.fcm_token);
  }

  public async deleteTokens(tokens: readonly string[]): Promise<void> {
    if (tokens.length === 0) {
      return;
    }
    await this.pool.query(
      `DELETE FROM user_push_tokens WHERE fcm_token = ANY($1::text[])`,
      [tokens],
    );
  }
}
