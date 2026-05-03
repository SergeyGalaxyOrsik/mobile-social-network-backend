import { Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import type { DbQueryExecutor } from '../domain/db-query-executor.type';

@Injectable()
export class ActivityLogRepository {
  constructor(@Inject('PG_POOL') private readonly pool: Pool) {}

  public async insertEvent(params: {
    readonly executor?: PoolClient;
    readonly actorUserId: string | null;
    readonly eventType: string;
    readonly entityType: string | null;
    readonly entityId: string | null;
    readonly payload: Readonly<Record<string, unknown>>;
  }): Promise<void> {
    const ex: DbQueryExecutor = params.executor ?? this.pool;
    await ex.query(
      `
      INSERT INTO activity_logs (actor_user_id, event_type, entity_type, entity_id, payload)
      VALUES ($1::uuid, $2, $3, $4::uuid, $5::jsonb)
      `,
      [
        params.actorUserId,
        params.eventType,
        params.entityType,
        params.entityId,
        JSON.stringify(params.payload),
      ],
    );
  }
}
