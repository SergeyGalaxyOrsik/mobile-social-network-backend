import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';

export type DirectMessageRow = {
  readonly message_id: string;
  readonly conversation_id: string;
  readonly sender_id: string;
  readonly body: string;
  readonly created_at: Date;
  /** When the viewer is the sender: peer's read time from `direct_message_receipts`. */
  readonly peer_read_at: Date | null;
};

export type DirectConversationListRow = {
  readonly conversation_id: string;
  readonly peer_user_id: string;
  readonly conv_created_at: Date;
  readonly last_message_id: string | null;
  readonly last_sender_id: string | null;
  readonly last_body: string | null;
  readonly last_created_at: Date | null;
};

export type DirectMessageAttachmentRow = {
  readonly message_id: string;
  readonly media_id: string;
  readonly sort_order: number;
  readonly path: string;
  readonly type: string;
};

@Injectable()
export class ChatDirectRepository {
  constructor(
    @Inject('PG_POOL')
    private readonly pool: Pool,
  ) {}

  public async findConversationIdByUserPair(params: {
    readonly userIdA: string;
    readonly userIdB: string;
  }): Promise<string | null> {
    const result = await this.pool.query<{ conversation_id: string }>(
      `
      SELECT conversation_id
      FROM direct_conversations
      WHERE user_low_id = LEAST($1::uuid, $2::uuid)
        AND user_high_id = GREATEST($1::uuid, $2::uuid)
      `,
      [params.userIdA, params.userIdB],
    );
    return result.rows[0]?.conversation_id ?? null;
  }

  public async getOrCreateConversationId(params: {
    readonly userIdA: string;
    readonly userIdB: string;
  }): Promise<string> {
    const result = await this.pool.query<{ conversation_id: string }>(
      `
      INSERT INTO direct_conversations (user_low_id, user_high_id)
      VALUES (
        LEAST($1::uuid, $2::uuid),
        GREATEST($1::uuid, $2::uuid)
      )
      ON CONFLICT (user_low_id, user_high_id) DO UPDATE
        SET user_high_id = direct_conversations.user_high_id
      RETURNING conversation_id
      `,
      [params.userIdA, params.userIdB],
    );
    const id = result.rows[0]?.conversation_id;
    if (!id) {
      throw new Error('Failed to resolve direct conversation');
    }
    return id;
  }

  public async insertDirectMessage(params: {
    readonly conversationId: string;
    readonly senderId: string;
    readonly body: string;
  }): Promise<DirectMessageRow> {
    const result = await this.pool.query<
      Omit<DirectMessageRow, 'peer_read_at'> & { peer_read_at: null }
    >(
      `
      INSERT INTO direct_messages (conversation_id, sender_id, body)
      VALUES ($1::uuid, $2::uuid, $3)
      RETURNING message_id, conversation_id, sender_id, body, created_at, NULL::timestamptz AS peer_read_at
      `,
      [params.conversationId, params.senderId, params.body],
    );
    const row = result.rows[0];
    if (!row) {
      throw new Error('Failed to insert direct message');
    }
    return { ...row, peer_read_at: null };
  }

  public async insertDirectMessageWithAttachments(params: {
    readonly conversationId: string;
    readonly senderId: string;
    readonly body: string;
    readonly mediaIds: readonly string[];
  }): Promise<DirectMessageRow> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const insertMsg = await client.query<
        Omit<DirectMessageRow, 'peer_read_at'> & { peer_read_at: null }
      >(
        `
        INSERT INTO direct_messages (conversation_id, sender_id, body)
        VALUES ($1::uuid, $2::uuid, $3)
        RETURNING message_id, conversation_id, sender_id, body, created_at, NULL::timestamptz AS peer_read_at
        `,
        [params.conversationId, params.senderId, params.body],
      );
      const row = insertMsg.rows[0];
      if (!row) {
        throw new Error('Failed to insert direct message');
      }
      let sortOrder = 0;
      for (const mediaId of params.mediaIds) {
        await client.query(
          `
          INSERT INTO direct_message_attachments (message_id, media_id, sort_order)
          VALUES ($1::uuid, $2::uuid, $3)
          `,
          [row.message_id, mediaId, sortOrder],
        );
        sortOrder += 1;
      }
      await client.query('COMMIT');
      return { ...row, peer_read_at: null };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  public async listAttachmentRowsByMessageIds(
    messageIds: readonly string[],
  ): Promise<readonly DirectMessageAttachmentRow[]> {
    if (messageIds.length === 0) {
      return [];
    }
    const result = await this.pool.query<DirectMessageAttachmentRow>(
      `
      SELECT
        a.message_id,
        a.media_id,
        a.sort_order,
        mf.path,
        mf.type
      FROM direct_message_attachments a
      INNER JOIN media_files mf ON mf.media_id = a.media_id
      WHERE a.message_id = ANY($1::uuid[])
      ORDER BY a.message_id, a.sort_order, a.media_id
      `,
      [messageIds],
    );
    return result.rows;
  }

  public async countMessagesInConversation(
    conversationId: string,
  ): Promise<number> {
    const result = await this.pool.query<{ count: string }>(
      `
      SELECT COUNT(*)::text AS count
      FROM direct_messages
      WHERE conversation_id = $1::uuid
      `,
      [conversationId],
    );
    return Number(result.rows[0]?.count ?? 0);
  }

  public async listMessagesInConversation(params: {
    readonly conversationId: string;
    readonly viewerUserId: string;
    readonly limit: number;
    readonly offset: number;
  }): Promise<DirectMessageRow[]> {
    const result = await this.pool.query<DirectMessageRow>(
      `
      SELECT
        m.message_id,
        m.conversation_id,
        m.sender_id,
        m.body,
        m.created_at,
        rc.read_at AS peer_read_at
      FROM direct_messages m
      LEFT JOIN direct_message_receipts rc
        ON rc.message_id = m.message_id
        AND m.sender_id = $2::uuid
        AND rc.recipient_user_id <> $2::uuid
      WHERE m.conversation_id = $1::uuid
      ORDER BY m.created_at DESC, m.message_id DESC
      LIMIT $3
      OFFSET $4
      `,
      [
        params.conversationId,
        params.viewerUserId,
        params.limit,
        params.offset,
      ],
    );
    return result.rows;
  }

  public async markMessageReadByRecipientIfInConversation(params: {
    readonly messageId: string;
    readonly readerUserId: string;
    readonly conversationId: string;
  }): Promise<boolean> {
    const result = await this.pool.query<{ message_id: string }>(
      `
      UPDATE direct_message_receipts r
      SET read_at = COALESCE(r.read_at, NOW())
      FROM direct_messages m
      WHERE r.message_id = m.message_id
        AND m.conversation_id = $3::uuid
        AND r.message_id = $1::uuid
        AND r.recipient_user_id = $2::uuid
        AND m.sender_id <> $2::uuid
      RETURNING r.message_id
      `,
      [
        params.messageId,
        params.readerUserId,
        params.conversationId,
      ],
    );
    return (result.rowCount ?? 0) > 0;
  }

  public async deleteDirectMessageIfParticipant(params: {
    readonly messageId: string;
    readonly userId: string;
  }): Promise<
    | { readonly deleted: true; readonly conversationId: string }
    | { readonly deleted: false }
  > {
    const result = await this.pool.query<{ conversation_id: string }>(
      `
      DELETE FROM direct_messages m
      USING direct_conversations c
      WHERE m.message_id = $1::uuid
        AND m.conversation_id = c.conversation_id
        AND (c.user_low_id = $2::uuid OR c.user_high_id = $2::uuid)
      RETURNING m.conversation_id
      `,
      [params.messageId, params.userId],
    );
    const conversationId = result.rows[0]?.conversation_id;
    if (conversationId === undefined) {
      return { deleted: false };
    }
    return { deleted: true, conversationId };
  }

  public async isParticipant(params: {
    readonly conversationId: string;
    readonly userId: string;
  }): Promise<boolean> {
    const result = await this.pool.query<{ ok: boolean }>(
      `
      SELECT EXISTS (
        SELECT 1
        FROM direct_conversations c
        WHERE c.conversation_id = $1::uuid
          AND (c.user_low_id = $2::uuid OR c.user_high_id = $2::uuid)
      ) AS ok
      `,
      [params.conversationId, params.userId],
    );
    return result.rows[0]?.ok === true;
  }

  public async isEitherUserBlockingOther(params: {
    readonly userIdA: string;
    readonly userIdB: string;
  }): Promise<boolean> {
    const result = await this.pool.query<{ v: boolean }>(
      `
      SELECT social_users_block_each_other($1::uuid, $2::uuid) AS v
      `,
      [params.userIdA, params.userIdB],
    );
    return result.rows[0]?.v === true;
  }

  public async countEligibleConversations(
    viewerUserId: string,
  ): Promise<number> {
    const result = await this.pool.query<{ count: string }>(
      `
      WITH eligible AS (
        SELECT
          c.conversation_id,
          CASE
            WHEN c.user_low_id = $1::uuid THEN c.user_high_id
            ELSE c.user_low_id
          END AS peer_user_id
        FROM direct_conversations c
        WHERE c.user_low_id = $1::uuid OR c.user_high_id = $1::uuid
      ),
      filtered AS (
        SELECT e.conversation_id
        FROM eligible e
        WHERE EXISTS (
          SELECT 1
          FROM friends fr
          WHERE fr.user_a_id = LEAST($1::uuid, e.peer_user_id)
            AND fr.user_b_id = GREATEST($1::uuid, e.peer_user_id)
        )
        AND NOT social_users_block_each_other($1::uuid, e.peer_user_id)
      )
      SELECT COUNT(*)::text AS count FROM filtered
      `,
      [viewerUserId],
    );
    return Number(result.rows[0]?.count ?? 0);
  }

  public async listEligibleConversations(params: {
    readonly viewerUserId: string;
    readonly limit: number;
    readonly offset: number;
  }): Promise<readonly DirectConversationListRow[]> {
    const result = await this.pool.query<DirectConversationListRow>(
      `
      WITH eligible AS (
        SELECT
          c.conversation_id,
          CASE
            WHEN c.user_low_id = $1::uuid THEN c.user_high_id
            ELSE c.user_low_id
          END AS peer_user_id,
          c.created_at AS conv_created_at
        FROM direct_conversations c
        WHERE c.user_low_id = $1::uuid OR c.user_high_id = $1::uuid
      ),
      filtered AS (
        SELECT e.conversation_id, e.peer_user_id, e.conv_created_at
        FROM eligible e
        WHERE EXISTS (
          SELECT 1
          FROM friends fr
          WHERE fr.user_a_id = LEAST($1::uuid, e.peer_user_id)
            AND fr.user_b_id = GREATEST($1::uuid, e.peer_user_id)
        )
        AND NOT social_users_block_each_other($1::uuid, e.peer_user_id)
      )
      SELECT
        f.conversation_id,
        f.peer_user_id,
        f.conv_created_at,
        lm.message_id AS last_message_id,
        lm.sender_id AS last_sender_id,
        lm.body AS last_body,
        lm.created_at AS last_created_at
      FROM filtered f
      LEFT JOIN LATERAL (
        SELECT m.message_id, m.sender_id, m.body, m.created_at
        FROM direct_messages m
        WHERE m.conversation_id = f.conversation_id
        ORDER BY m.created_at DESC, m.message_id DESC
        LIMIT 1
      ) lm ON TRUE
      ORDER BY COALESCE(lm.created_at, f.conv_created_at) DESC, f.conversation_id DESC
      LIMIT $2
      OFFSET $3
      `,
      [params.viewerUserId, params.limit, params.offset],
    );
    return result.rows;
  }
}
