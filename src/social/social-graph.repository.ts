import { Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import { FriendsListSort } from './dto/friends-query.dto';

export type ViewerAuthorRelationRow = {
  readonly is_follower: boolean;
  readonly is_friend: boolean;
};

export type ProfileWithRelationRow = {
  readonly user_id: string;
  readonly profile_id: string;
  readonly username: string;
  readonly bio: string | null;
  readonly birth_date: string | null;
  readonly avatar_id: string | null;
  readonly avatar_path: string | null;
  readonly is_friend: boolean;
  readonly is_following: boolean;
  readonly has_outgoing_friend_request: boolean;
  readonly has_incoming_friend_request: boolean;
};

export type FriendRequestListRow = {
  readonly request_id: string;
  readonly peer_user_id: string;
  readonly peer_username: string;
  readonly created_at: Date;
};

export type SearchUserRow = {
  readonly user_id: string;
  readonly username: string;
  readonly bio: string | null;
};

export type FriendListRow = {
  readonly friend_user_id: string;
  readonly friendship_created_at: Date;
  readonly username: string;
  readonly bio: string | null;
  readonly avatar_id: string | null;
  readonly avatar_path: string | null;
};

export type SendFriendRequestResult =
  | { readonly kind: 'created'; readonly request_id: string }
  | { readonly kind: 'auto_accepted' }
  | { readonly kind: 'already_pending'; readonly request_id: string };

export type AcceptFriendRequestResult =
  | { readonly status: 'not_found' }
  | {
      readonly status: 'accepted';
      readonly requesterId: string;
      readonly recipientId: string;
    };

@Injectable()
export class SocialGraphRepository {
  constructor(
    @Inject('PG_POOL')
    private readonly pool: Pool,
  ) {}

  public async userExists(userId: string): Promise<boolean> {
    const result = await this.pool.query<{ exists: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM users WHERE user_id = $1::uuid) AS exists`,
      [userId],
    );
    return result.rows[0]?.exists === true;
  }

  public async findViewerToAuthorRelation(
    viewerUserId: string | null,
    authorUserId: string,
  ): Promise<{ readonly isFollower: boolean; readonly isFriend: boolean }> {
    if (viewerUserId === null || viewerUserId === authorUserId) {
      return { isFollower: false, isFriend: false };
    }
    const result = await this.pool.query<ViewerAuthorRelationRow>(
      `
      SELECT
        EXISTS (
          SELECT 1
          FROM follows f
          WHERE f.follower_id = $1::uuid AND f.following_id = $2::uuid
        ) AS is_follower,
        EXISTS (
          SELECT 1
          FROM friends fr
          WHERE fr.user_a_id = LEAST($1::uuid, $2::uuid)
            AND fr.user_b_id = GREATEST($1::uuid, $2::uuid)
        ) AS is_friend
      `,
      [viewerUserId, authorUserId],
    );
    const row = result.rows[0];
    if (!row) {
      return { isFollower: false, isFriend: false };
    }
    return { isFollower: row.is_follower, isFriend: row.is_friend };
  }

  public async findProfileWithRelation(
    targetUserId: string,
    viewerUserId: string,
  ): Promise<ProfileWithRelationRow | null> {
    const result = await this.pool.query<ProfileWithRelationRow>(
      `
      SELECT
        p.user_id,
        p.profile_id,
        p.username,
        p.bio,
        p.birth_date::text AS birth_date,
        p.avatar_id,
        mf.path AS avatar_path,
        EXISTS (
          SELECT 1
          FROM friends fr
          WHERE fr.user_a_id = LEAST($2::uuid, p.user_id)
            AND fr.user_b_id = GREATEST($2::uuid, p.user_id)
        ) AS is_friend,
        EXISTS (
          SELECT 1
          FROM follows fl
          WHERE fl.follower_id = $2::uuid AND fl.following_id = p.user_id
        ) AS is_following,
        EXISTS (
          SELECT 1
          FROM friend_requests frq
          WHERE frq.requester_id = $2::uuid
            AND frq.recipient_id = p.user_id
            AND frq.status = 'pending'
        ) AS has_outgoing_friend_request,
        EXISTS (
          SELECT 1
          FROM friend_requests frq
          WHERE frq.requester_id = p.user_id
            AND frq.recipient_id = $2::uuid
            AND frq.status = 'pending'
        ) AS has_incoming_friend_request
      FROM profiles p
      LEFT JOIN media_files mf ON mf.media_id = p.avatar_id
      WHERE p.user_id = $1::uuid
      `,
      [targetUserId, viewerUserId],
    );
    return result.rows[0] ?? null;
  }

  public async searchUsers(params: {
    readonly viewerUserId: string;
    readonly query: string;
    readonly limit: number;
    readonly offset: number;
  }): Promise<SearchUserRow[]> {
    const result = await this.pool.query<SearchUserRow>(
      `
      SELECT p.user_id, p.username, p.bio
      FROM profiles p
      WHERE p.user_id <> $1::uuid
        AND NOT social_users_block_each_other($1::uuid, p.user_id)
        AND (
          p.username % $2
          OR p.username ILIKE '%' || $2 || '%'
        )
      ORDER BY similarity(p.username, $2) DESC, p.username ASC
      LIMIT $3 OFFSET $4
      `,
      [params.viewerUserId, params.query, params.limit, params.offset],
    );
    return result.rows;
  }

  public async getUsername(userId: string): Promise<string | null> {
    const result = await this.pool.query<{ username: string }>(
      `SELECT username FROM profiles WHERE user_id = $1::uuid`,
      [userId],
    );
    return result.rows[0]?.username ?? null;
  }

  public async listFriendUserIds(userId: string): Promise<readonly string[]> {
    const result = await this.pool.query<{ friend_id: string }>(
      `
      SELECT CASE
        WHEN fr.user_a_id = $1::uuid THEN fr.user_b_id
        ELSE fr.user_a_id
      END AS friend_id
      FROM friends fr
      WHERE fr.user_a_id = $1::uuid OR fr.user_b_id = $1::uuid
      `,
      [userId],
    );
    return result.rows.map((r) => r.friend_id);
  }

  public async areFriends(userIdA: string, userIdB: string): Promise<boolean> {
    const result = await this.pool.query<{ exists: boolean }>(
      `
      SELECT EXISTS (
        SELECT 1
        FROM friends fr
        WHERE fr.user_a_id = LEAST($1::uuid, $2::uuid)
          AND fr.user_b_id = GREATEST($1::uuid, $2::uuid)
      ) AS exists
      `,
      [userIdA, userIdB],
    );
    return result.rows[0]?.exists === true;
  }

  public async hasPendingRequestBetween(
    requesterId: string,
    recipientId: string,
  ): Promise<boolean> {
    const result = await this.pool.query<{ exists: boolean }>(
      `
      SELECT EXISTS (
        SELECT 1
        FROM friend_requests fr
        WHERE fr.requester_id = $1::uuid
          AND fr.recipient_id = $2::uuid
          AND fr.status = 'pending'
      ) AS exists
      `,
      [requesterId, recipientId],
    );
    return result.rows[0]?.exists === true;
  }

  public async sendFriendRequest(
    requesterId: string,
    recipientId: string,
  ): Promise<SendFriendRequestResult> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const reverse = await client.query<{ request_id: string }>(
        `
        SELECT request_id
        FROM friend_requests
        WHERE requester_id = $1::uuid
          AND recipient_id = $2::uuid
          AND status = 'pending'
        FOR UPDATE
        `,
        [recipientId, requesterId],
      );
      if (reverse.rows[0]) {
        await client.query(
          `
          UPDATE friend_requests
          SET status = 'accepted', resolved_at = NOW()
          WHERE request_id = $1::uuid
          `,
          [reverse.rows[0].request_id],
        );
        await SocialGraphRepository.insertFriendsPair(client, requesterId, recipientId);
        await client.query('COMMIT');
        return { kind: 'auto_accepted' };
      }
      const sameDir = await client.query<{ request_id: string }>(
        `
        SELECT request_id
        FROM friend_requests
        WHERE requester_id = $1::uuid
          AND recipient_id = $2::uuid
          AND status = 'pending'
        FOR UPDATE
        `,
        [requesterId, recipientId],
      );
      if (sameDir.rows[0]) {
        await client.query('ROLLBACK');
        return {
          kind: 'already_pending',
          request_id: sameDir.rows[0].request_id,
        };
      }
      const inserted = await client.query<{ request_id: string }>(
        `
        INSERT INTO friend_requests (requester_id, recipient_id, status)
        VALUES ($1::uuid, $2::uuid, 'pending')
        RETURNING request_id
        `,
        [requesterId, recipientId],
      );
      await client.query('COMMIT');
      const requestId = inserted.rows[0]?.request_id;
      if (!requestId) {
        throw new Error('Friend request insert returned no id');
      }
      return { kind: 'created', request_id: requestId };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  private static async insertFriendsPair(
    client: PoolClient,
    userIdA: string,
    userIdB: string,
  ): Promise<void> {
    const low = userIdA < userIdB ? userIdA : userIdB;
    const high = userIdA < userIdB ? userIdB : userIdA;
    await client.query(
      `
      INSERT INTO friends (user_a_id, user_b_id)
      VALUES ($1::uuid, $2::uuid)
      ON CONFLICT DO NOTHING
      `,
      [low, high],
    );
  }

  public async acceptFriendRequest(params: {
    readonly recipientId: string;
    readonly requestId: string;
  }): Promise<AcceptFriendRequestResult> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const locked = await client.query<{
        requester_id: string;
        recipient_id: string;
      }>(
        `
        SELECT requester_id, recipient_id
        FROM friend_requests
        WHERE request_id = $1::uuid
          AND recipient_id = $2::uuid
          AND status = 'pending'
        FOR UPDATE
        `,
        [params.requestId, params.recipientId],
      );
      const row = locked.rows[0];
      if (!row) {
        await client.query('ROLLBACK');
        return { status: 'not_found' };
      }
      await client.query(
        `
        UPDATE friend_requests
        SET status = 'accepted', resolved_at = NOW()
        WHERE request_id = $1::uuid
        `,
        [params.requestId],
      );
      await SocialGraphRepository.insertFriendsPair(
        client,
        row.requester_id,
        row.recipient_id,
      );
      await client.query('COMMIT');
      return {
        status: 'accepted',
        requesterId: row.requester_id,
        recipientId: row.recipient_id,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  public async declineFriendRequest(params: {
    readonly recipientId: string;
    readonly requestId: string;
  }): Promise<'ok' | 'not_found'> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const locked = await client.query<{ requester_id: string }>(
        `
        SELECT requester_id
        FROM friend_requests
        WHERE request_id = $1::uuid
          AND recipient_id = $2::uuid
          AND status = 'pending'
        FOR UPDATE
        `,
        [params.requestId, params.recipientId],
      );
      const row = locked.rows[0];
      if (!row) {
        await client.query('ROLLBACK');
        return 'not_found';
      }
      await client.query(
        `
        UPDATE friend_requests
        SET status = 'declined', resolved_at = NOW()
        WHERE request_id = $1::uuid
        `,
        [params.requestId],
      );
      await client.query(
        `
        INSERT INTO follows (follower_id, following_id)
        VALUES ($1::uuid, $2::uuid)
        ON CONFLICT DO NOTHING
        `,
        [row.requester_id, params.recipientId],
      );
      await client.query('COMMIT');
      return 'ok';
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  public async cancelOutgoingFriendRequest(params: {
    readonly requesterId: string;
    readonly requestId: string;
  }): Promise<'ok' | 'not_found'> {
    const result = await this.pool.query(
      `
      UPDATE friend_requests
      SET status = 'cancelled', resolved_at = NOW()
      WHERE request_id = $1::uuid
        AND requester_id = $2::uuid
        AND status = 'pending'
      `,
      [params.requestId, params.requesterId],
    );
    return result.rowCount === 1 ? 'ok' : 'not_found';
  }

  public async listIncomingFriendRequests(params: {
    readonly recipientId: string;
    readonly limit: number;
    readonly offset: number;
  }): Promise<{ readonly items: FriendRequestListRow[]; readonly total: number }> {
    const countResult = await this.pool.query<{ count: string }>(
      `
      SELECT COUNT(*)::text AS count
      FROM friend_requests fr
      WHERE fr.recipient_id = $1::uuid AND fr.status = 'pending'
      `,
      [params.recipientId],
    );
    const total = Number.parseInt(countResult.rows[0]?.count ?? '0', 10);
    const list = await this.pool.query<FriendRequestListRow>(
      `
      SELECT
        fr.request_id,
        fr.requester_id AS peer_user_id,
        p.username AS peer_username,
        fr.created_at
      FROM friend_requests fr
      INNER JOIN profiles p ON p.user_id = fr.requester_id
      WHERE fr.recipient_id = $1::uuid AND fr.status = 'pending'
      ORDER BY fr.created_at DESC
      LIMIT $2 OFFSET $3
      `,
      [params.recipientId, params.limit, params.offset],
    );
    return { items: list.rows, total };
  }

  public async listOutgoingFriendRequests(params: {
    readonly requesterId: string;
    readonly limit: number;
    readonly offset: number;
  }): Promise<{ readonly items: FriendRequestListRow[]; readonly total: number }> {
    const countResult = await this.pool.query<{ count: string }>(
      `
      SELECT COUNT(*)::text AS count
      FROM friend_requests fr
      WHERE fr.requester_id = $1::uuid AND fr.status = 'pending'
      `,
      [params.requesterId],
    );
    const total = Number.parseInt(countResult.rows[0]?.count ?? '0', 10);
    const list = await this.pool.query<FriendRequestListRow>(
      `
      SELECT
        fr.request_id,
        fr.recipient_id AS peer_user_id,
        p.username AS peer_username,
        fr.created_at
      FROM friend_requests fr
      INNER JOIN profiles p ON p.user_id = fr.recipient_id
      WHERE fr.requester_id = $1::uuid AND fr.status = 'pending'
      ORDER BY fr.created_at DESC
      LIMIT $2 OFFSET $3
      `,
      [params.requesterId, params.limit, params.offset],
    );
    return { items: list.rows, total };
  }

  /**
   * Paginated friends with optional fuzzy / substring search, filters, and sort.
   */
  public async findFriendsPaginated(params: {
    readonly userId: string;
    readonly q: string;
    readonly sort: FriendsListSort;
    readonly usernamePrefix: string;
    readonly friendshipCreatedAfter: string | null;
    readonly friendshipCreatedBefore: string | null;
    readonly limit: number;
    readonly offset: number;
  }): Promise<{ readonly rows: FriendListRow[]; readonly total: number }> {
    const hasTextQuery = params.q.length > 0;
    const orderBy = SocialGraphRepository.buildFriendsOrderBy(
      params.sort,
      hasTextQuery,
    );
    const cte = `
      WITH friend_pairs AS (
        SELECT
          CASE
            WHEN fr.user_a_id = $1::uuid THEN fr.user_b_id
            ELSE fr.user_a_id
          END AS friend_user_id,
          fr.created_at AS friendship_created_at
        FROM friends fr
        WHERE fr.user_a_id = $1::uuid OR fr.user_b_id = $1::uuid
      )
    `;
    const whereSql = `
      WHERE
        ($2 = '' OR (
          p.username % $2
          OR p.username ILIKE '%' || $2 || '%'
          OR (p.bio IS NOT NULL AND p.bio ILIKE '%' || $2 || '%')
        ))
        AND ($3 = '' OR p.username ILIKE $3 || '%')
        AND ($4::timestamptz IS NULL OR fp.friendship_created_at >= $4::timestamptz)
        AND ($5::timestamptz IS NULL OR fp.friendship_created_at < $5::timestamptz)
    `;
    const countResult = await this.pool.query<{ count: string }>(
      `
      ${cte}
      SELECT COUNT(*)::text AS count
      FROM friend_pairs fp
      INNER JOIN profiles p ON p.user_id = fp.friend_user_id
      ${whereSql}
      `,
      [
        params.userId,
        params.q,
        params.usernamePrefix,
        params.friendshipCreatedAfter,
        params.friendshipCreatedBefore,
      ],
    );
    const total = Number.parseInt(countResult.rows[0]?.count ?? '0', 10);
    const listResult = await this.pool.query<FriendListRow>(
      `
      ${cte}
      SELECT
        fp.friend_user_id,
        fp.friendship_created_at,
        p.username,
        p.bio,
        p.avatar_id,
        mf.path AS avatar_path
      FROM friend_pairs fp
      INNER JOIN profiles p ON p.user_id = fp.friend_user_id
      LEFT JOIN media_files mf ON mf.media_id = p.avatar_id
      ${whereSql}
      ORDER BY ${orderBy}
      LIMIT $6 OFFSET $7
      `,
      [
        params.userId,
        params.q,
        params.usernamePrefix,
        params.friendshipCreatedAfter,
        params.friendshipCreatedBefore,
        params.limit,
        params.offset,
      ],
    );
    return { rows: listResult.rows, total };
  }

  private static buildFriendsOrderBy(
    sort: FriendsListSort,
    hasTextQuery: boolean,
  ): string {
    switch (sort) {
      case FriendsListSort.RELEVANCE:
        if (hasTextQuery) {
          return 'similarity(p.username, $2) DESC, p.username ASC, fp.friend_user_id ASC';
        }
        return 'p.username ASC, fp.friend_user_id ASC';
      case FriendsListSort.USERNAME_DESC:
        return 'p.username DESC, fp.friend_user_id ASC';
      case FriendsListSort.FRIENDSHIP_CREATED_ASC:
        return 'fp.friendship_created_at ASC, p.username ASC';
      case FriendsListSort.FRIENDSHIP_CREATED_DESC:
        return 'fp.friendship_created_at DESC, p.username ASC';
      case FriendsListSort.USERNAME_ASC:
      default:
        return 'p.username ASC, fp.friend_user_id ASC';
    }
  }
}
