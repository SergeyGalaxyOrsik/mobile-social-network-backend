import { Inject, Injectable } from '@nestjs/common';
import { Pool } from 'pg';

@Injectable()
export class CommentLikesRepository {
  constructor(@Inject('PG_POOL') private readonly pool: Pool) {}

  public async addLike(params: {
    readonly userId: string;
    readonly commentId: string;
  }): Promise<void> {
    await this.pool.query(
      `
      INSERT INTO comment_likes (user_id, comment_id)
      VALUES ($1, $2)
      ON CONFLICT (user_id, comment_id) DO NOTHING
      `,
      [params.userId, params.commentId],
    );
  }

  public async removeLike(params: {
    readonly userId: string;
    readonly commentId: string;
  }): Promise<number> {
    const result = await this.pool.query(
      `
      DELETE FROM comment_likes
      WHERE user_id = $1 AND comment_id = $2
      `,
      [params.userId, params.commentId],
    );
    return result.rowCount ?? 0;
  }
}
