import { Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';

type CreatePostRoutineParams = {
  readonly authorUserId: string;
  readonly content: string;
  readonly visibility: string;
  readonly mediaIds: readonly string[];
  readonly normalizedHashtagNames: readonly string[];
  readonly notifyFollowers: boolean;
};

type BanUserRoutineParams = {
  readonly moderatorUserId: string;
  readonly targetUserId: string;
  readonly reason: string;
  readonly endsAt: Date | null;
};

type SendNotificationRoutineParams = {
  readonly recipientUserId: string;
  readonly actorUserId: string | null;
  readonly typeCode: string;
  readonly postId: string | null;
  readonly commentId: string | null;
  readonly payload: Readonly<Record<string, unknown>>;
};

/**
 * Thin adapter for PostgreSQL routines from migration 012 (phase 8).
 * Application services remain the orchestration layer; this repository is optional
 * when you want a single transactional path in the database.
 */
@Injectable()
export class PostgresRoutinesRepository {
  constructor(@Inject('PG_POOL') private readonly pool: Pool) {}

  /**
   * Creates a post with media links and hashtag associations inside one DB transaction.
   */
  public async executeCreatePost(
    params: CreatePostRoutineParams,
  ): Promise<string> {
    const result = await this.pool.query<{ post_id: string }>(
      `
      SELECT create_post(
        $1::uuid,
        $2::text,
        $3::text,
        $4::uuid[],
        $5::text[],
        $6::boolean
      ) AS post_id
      `,
      [
        params.authorUserId,
        params.content,
        params.visibility,
        [...params.mediaIds],
        [...params.normalizedHashtagNames],
        params.notifyFollowers,
      ],
    );
    const postId = result.rows[0]?.post_id;
    if (!postId) {
      throw new Error('create_post returned no post_id');
    }
    return postId;
  }

  /**
   * Suspends a user, records ban + moderation log, and strips follow edges.
   */
  public async executeBanUser(params: BanUserRoutineParams): Promise<void> {
    await this.pool.query(
      `
      CALL ban_user($1::uuid, $2::uuid, $3::text, $4::timestamptz)
      `,
      [
        params.moderatorUserId,
        params.targetUserId,
        params.reason,
        params.endsAt,
      ],
    );
  }

  /**
   * Inserts one inbox notification row with a validated notification type code.
   */
  public async executeSendNotification(
    params: SendNotificationRoutineParams,
  ): Promise<string> {
    const result = await this.pool.query<{ notification_id: string }>(
      `
      SELECT send_notification(
        $1::uuid,
        $2::uuid,
        $3::varchar,
        $4::uuid,
        $5::uuid,
        $6::jsonb
      ) AS notification_id
      `,
      [
        params.recipientUserId,
        params.actorUserId,
        params.typeCode,
        params.postId,
        params.commentId,
        params.payload,
      ],
    );
    const id = result.rows[0]?.notification_id;
    if (!id) {
      throw new Error('send_notification returned no id');
    }
    return id;
  }

  /**
   * Returns user ids that are friends with both users (excluding the pair itself).
   */
  public async findMutualFriends(
    userIdA: string,
    userIdB: string,
  ): Promise<readonly string[]> {
    const result = await this.pool.query<{ mutual_user_id: string }>(
      `
      SELECT mutual_user_id
      FROM get_mutual_friends($1::uuid, $2::uuid)
      `,
      [userIdA, userIdB],
    );
    return result.rows.map((r) => r.mutual_user_id);
  }

  /**
   * Heuristic ranking score; null when the post does not exist.
   */
  public async calculatePopularityScore(
    postId: string,
  ): Promise<number | null> {
    const result = await this.pool.query<{ score: string | null }>(
      `SELECT calculate_popularity_score($1::uuid)::text AS score`,
      [postId],
    );
    const raw = result.rows[0]?.score;
    if (raw === undefined || raw === null) {
      return null;
    }
    return Number.parseFloat(raw);
  }

  /**
   * Same as {@link executeCreatePost} but uses an existing transaction client.
   */
  public async executeCreatePostWithClient(
    client: PoolClient,
    params: CreatePostRoutineParams,
  ): Promise<string> {
    const result = await client.query<{ post_id: string }>(
      `
      SELECT create_post(
        $1::uuid,
        $2::text,
        $3::text,
        $4::uuid[],
        $5::text[],
        $6::boolean
      ) AS post_id
      `,
      [
        params.authorUserId,
        params.content,
        params.visibility,
        [...params.mediaIds],
        [...params.normalizedHashtagNames],
        params.notifyFollowers,
      ],
    );
    const postId = result.rows[0]?.post_id;
    if (!postId) {
      throw new Error('create_post returned no post_id');
    }
    return postId;
  }
}
