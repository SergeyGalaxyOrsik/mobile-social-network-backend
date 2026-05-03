import { Inject, Injectable } from '@nestjs/common';
import { Pool } from 'pg';

@Injectable()
export class PostReactionsRepository {
  constructor(@Inject('PG_POOL') private readonly pool: Pool) {}

  /**
   * Inserts a reaction; duplicate PK is ignored (idempotent like).
   */
  public async addReaction(params: {
    readonly userId: string;
    readonly postId: string;
    readonly reactionType: string;
  }): Promise<void> {
    await this.pool.query(
      `
      INSERT INTO reactions (user_id, post_id, reaction_type)
      VALUES ($1, $2, $3)
      ON CONFLICT (user_id, post_id, reaction_type) DO NOTHING
      `,
      [params.userId, params.postId, params.reactionType],
    );
  }

  public async removeReaction(params: {
    readonly userId: string;
    readonly postId: string;
    readonly reactionType: string;
  }): Promise<number> {
    const result = await this.pool.query(
      `
      DELETE FROM reactions
      WHERE user_id = $1 AND post_id = $2 AND reaction_type = $3
      `,
      [params.userId, params.postId, params.reactionType],
    );
    return result.rowCount ?? 0;
  }
}
