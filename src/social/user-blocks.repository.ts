import { Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';

export type BlockListRow = {
  readonly blocked_user_id: string;
  readonly created_at: Date;
};

@Injectable()
export class UserBlocksRepository {
  constructor(
    @Inject('PG_POOL')
    private readonly pool: Pool,
  ) {}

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

  public async insertBlockPair(params: {
    readonly blockerId: string;
    readonly blockedId: string;
    readonly client?: PoolClient;
  }): Promise<void> {
    const runner = params.client ?? this.pool;
    await runner.query(
      `
      INSERT INTO blocks (blocker_id, blocked_id)
      VALUES ($1::uuid, $2::uuid)
      `,
      [params.blockerId, params.blockedId],
    );
  }

  public async deleteBlockPair(params: {
    readonly blockerId: string;
    readonly blockedId: string;
    readonly client?: PoolClient;
  }): Promise<boolean> {
    const runner = params.client ?? this.pool;
    const blocksResult = await runner.query(
      `
      DELETE FROM blocks
      WHERE blocker_id = $1::uuid AND blocked_id = $2::uuid
      `,
      [params.blockerId, params.blockedId],
    );
    return (blocksResult.rowCount ?? 0) > 0;
  }

  public async listBlocksByBlocker(blockerId: string): Promise<
    readonly BlockListRow[]
  > {
    const result = await this.pool.query<BlockListRow>(
      `
      SELECT blocked_id AS blocked_user_id, created_at
      FROM blocks
      WHERE blocker_id = $1::uuid
      ORDER BY created_at DESC
      `,
      [blockerId],
    );
    return result.rows;
  }

  public async runInTransaction<T>(
    fn: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const out = await fn(client);
      await client.query('COMMIT');
      return out;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}
