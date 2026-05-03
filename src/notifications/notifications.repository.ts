import { Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import type { NotificationListRow } from './domain/in-app-notification.types';

export type NotificationInsertInput = {
  readonly recipientUserId: string;
  readonly typeCode: string;
  readonly actorUserId: string | null;
  readonly title: string;
  readonly body: string;
  readonly payload: Readonly<Record<string, unknown>>;
};

@Injectable()
export class NotificationsRepository {
  private readonly typeIdByCode = new Map<string, number>();

  constructor(
    @Inject('PG_POOL')
    private readonly pool: Pool,
  ) {}

  /**
   * Inserts one notification row and a matching outbox row in a single statement.
   */
  public async insertWithOutbox(
    input: NotificationInsertInput,
  ): Promise<string> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const id = await this.insertWithOutboxOnClient(client, input);
      await client.query('COMMIT');
      return id;
    } catch (err) {
      await this.safeRollback(client);
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Batch insert for multiple recipients; one transaction.
   */
  public async insertManyWithOutbox(
    inputs: readonly NotificationInsertInput[],
  ): Promise<readonly string[]> {
    if (inputs.length === 0) {
      return [];
    }
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const ids: string[] = [];
      for (const row of inputs) {
        ids.push(await this.insertWithOutboxOnClient(client, row));
      }
      await client.query('COMMIT');
      return ids;
    } catch (err) {
      await this.safeRollback(client);
      throw err;
    } finally {
      client.release();
    }
  }

  public async listForUser(params: {
    readonly userId: string;
    readonly limit: number;
    readonly offset: number;
    readonly unreadOnly: boolean;
  }): Promise<{
    readonly rows: NotificationListRow[];
    readonly total: number;
  }> {
    const listResult = await this.pool.query<{
      notification_id: string;
      type_code: string;
      actor_user_id: string | null;
      title: string;
      body: string;
      payload: Record<string, unknown>;
      read_at: Date | null;
      created_at: Date;
    }>(
      `
      SELECT
        n.notification_id,
        nt.type_code,
        n.actor_user_id,
        n.title,
        n.body,
        n.payload,
        n.read_at,
        n.created_at
      FROM notifications n
      INNER JOIN notification_types nt ON nt.notification_type_id = n.notification_type_id
      LEFT JOIN user_notification_preferences unp
        ON unp.user_id = n.user_id AND unp.notification_type_id = n.notification_type_id
      WHERE n.user_id = $1::uuid
        AND COALESCE(unp.in_app_enabled, nt.default_in_app_enabled) = TRUE
        AND ($4::boolean = FALSE OR n.read_at IS NULL)
      ORDER BY n.created_at DESC
      LIMIT $2
      OFFSET $3
      `,
      [params.userId, params.limit, params.offset, params.unreadOnly],
    );
    const countResult = await this.pool.query<{ count: string }>(
      `
      SELECT COUNT(*)::text AS count
      FROM notifications n
      INNER JOIN notification_types nt ON nt.notification_type_id = n.notification_type_id
      LEFT JOIN user_notification_preferences unp
        ON unp.user_id = n.user_id AND unp.notification_type_id = n.notification_type_id
      WHERE n.user_id = $1::uuid
        AND COALESCE(unp.in_app_enabled, nt.default_in_app_enabled) = TRUE
        AND ($2::boolean = FALSE OR n.read_at IS NULL)
      `,
      [params.userId, params.unreadOnly],
    );
    const total = Number.parseInt(countResult.rows[0]?.count ?? '0', 10);
    const rows: NotificationListRow[] = listResult.rows.map((r) => ({
      notification_id: r.notification_id,
      type_code: r.type_code,
      actor_user_id: r.actor_user_id,
      title: r.title,
      body: r.body,
      payload: r.payload,
      read_at: r.read_at,
      created_at: r.created_at,
    }));
    return { rows, total };
  }

  public async markRead(params: {
    readonly userId: string;
    readonly notificationId: string;
  }): Promise<number> {
    const result = await this.pool.query(
      `
      UPDATE notifications
      SET read_at = COALESCE(read_at, NOW())
      WHERE notification_id = $1::uuid AND user_id = $2::uuid
      `,
      [params.notificationId, params.userId],
    );
    return result.rowCount ?? 0;
  }

  public async markAllRead(userId: string): Promise<number> {
    const result = await this.pool.query(
      `
      UPDATE notifications
      SET read_at = COALESCE(read_at, NOW())
      WHERE user_id = $1::uuid AND read_at IS NULL
      `,
      [userId],
    );
    return result.rowCount ?? 0;
  }

  public async loadForDispatch(notificationId: string): Promise<{
    readonly notification_id: string;
    readonly user_id: string;
    readonly type_code: string;
    readonly title: string;
    readonly body: string;
    readonly payload: Record<string, unknown>;
    readonly notification_type_id: number;
  } | null> {
    const result = await this.pool.query<{
      notification_id: string;
      user_id: string;
      type_code: string;
      title: string;
      body: string;
      payload: Record<string, unknown>;
      notification_type_id: number;
    }>(
      `
      SELECT
        n.notification_id,
        n.user_id,
        nt.type_code,
        n.title,
        n.body,
        n.payload,
        n.notification_type_id
      FROM notifications n
      INNER JOIN notification_types nt ON nt.notification_type_id = n.notification_type_id
      WHERE n.notification_id = $1::uuid
      `,
      [notificationId],
    );
    const row = result.rows[0];
    return row ?? null;
  }

  public async loadEffectivePushPreference(params: {
    readonly userId: string;
    readonly notificationTypeId: number;
  }): Promise<boolean> {
    const result = await this.pool.query<{ push: boolean }>(
      `
      SELECT COALESCE(unp.push_enabled, nt.default_push_enabled) AS push
      FROM notification_types nt
      LEFT JOIN user_notification_preferences unp
        ON unp.notification_type_id = nt.notification_type_id AND unp.user_id = $1::uuid
      WHERE nt.notification_type_id = $2::smallint
      `,
      [params.userId, params.notificationTypeId],
    );
    const row = result.rows[0];
    return row?.push ?? true;
  }

  public async markOutboxSent(notificationId: string): Promise<void> {
    await this.pool.query(
      `
      UPDATE notification_push_outbox
      SET status = 'sent', processed_at = NOW(), last_error = NULL
      WHERE notification_id = $1::uuid
      `,
      [notificationId],
    );
  }

  public async markOutboxFailed(
    notificationId: string,
    errorMessage: string,
  ): Promise<void> {
    await this.pool.query(
      `
      UPDATE notification_push_outbox
      SET status = 'failed', last_error = $2, processed_at = NOW()
      WHERE notification_id = $1::uuid
      `,
      [notificationId, errorMessage],
    );
  }

  public async getOutboxStatus(
    notificationId: string,
  ): Promise<'pending' | 'sent' | 'failed' | null> {
    const result = await this.pool.query<{ status: string }>(
      `SELECT status FROM notification_push_outbox WHERE notification_id = $1::uuid`,
      [notificationId],
    );
    const s = result.rows[0]?.status;
    if (s === 'pending' || s === 'sent' || s === 'failed') {
      return s;
    }
    return null;
  }

  private async insertWithOutboxOnClient(
    client: PoolClient,
    input: NotificationInsertInput,
  ): Promise<string> {
    const typeId = await this.resolveTypeId(client, input.typeCode);
    const payloadJson = JSON.stringify(input.payload);
    const result = await client.query<{ notification_id: string }>(
      `
      WITH n AS (
        INSERT INTO notifications (
          user_id,
          notification_type_id,
          actor_user_id,
          title,
          body,
          payload
        )
        VALUES ($1::uuid, $2::smallint, $3::uuid, $4, $5, $6::jsonb)
        RETURNING notification_id
      ),
      o AS (
        INSERT INTO notification_push_outbox (notification_id)
        SELECT notification_id FROM n
        RETURNING notification_id
      )
      SELECT notification_id FROM o
      `,
      [
        input.recipientUserId,
        typeId,
        input.actorUserId,
        input.title,
        input.body,
        payloadJson,
      ],
    );
    const id = result.rows[0]?.notification_id;
    if (!id) {
      throw new Error('Notification insert returned no id');
    }
    return id;
  }

  private async resolveTypeId(
    q: Pool | PoolClient,
    code: string,
  ): Promise<number> {
    const cached = this.typeIdByCode.get(code);
    if (cached !== undefined) {
      return cached;
    }
    const result = await q.query<{ notification_type_id: number }>(
      `SELECT notification_type_id FROM notification_types WHERE type_code = $1`,
      [code],
    );
    const id = result.rows[0]?.notification_type_id;
    if (id === undefined) {
      throw new Error(`Unknown notification type_code: ${code}`);
    }
    this.typeIdByCode.set(code, id);
    return id;
  }

  private async safeRollback(client: PoolClient): Promise<void> {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore
    }
  }
}
