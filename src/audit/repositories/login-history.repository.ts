import { Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import type { DbQueryExecutor } from '../domain/db-query-executor.type';

@Injectable()
export class LoginHistoryRepository {
  constructor(@Inject('PG_POOL') private readonly pool: Pool) {}

  public async insertEntry(params: {
    readonly executor?: PoolClient;
    readonly userId: string | null;
    readonly emailAttempted: string;
    readonly outcome: string;
    readonly clientIp: string | null;
    readonly userAgent: string | null;
  }): Promise<void> {
    const ex: DbQueryExecutor = params.executor ?? this.pool;
    await ex.query(
      `
      INSERT INTO login_history (user_id, email_attempted, outcome, ip_address, user_agent)
      VALUES ($1::uuid, $2, $3, $4::inet, $5)
      `,
      [
        params.userId,
        params.emailAttempted,
        params.outcome,
        params.clientIp,
        params.userAgent,
      ],
    );
  }
}
