import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';

/**
 * Persistence for `saved_posts` (bookmark rows only; feed shape comes from {@link PostsRepository}).
 */
@Injectable()
export class SavedPostsRepository {
  constructor(@Inject('PG_POOL') private readonly pool: Pool) {}

  public async upsertSave(userId: string, postId: string): Promise<void> {
    await this.pool.query(
      `
      INSERT INTO saved_posts (user_id, post_id)
      VALUES ($1, $2)
      ON CONFLICT (user_id, post_id) DO UPDATE SET saved_at = EXCLUDED.saved_at
      `,
      [userId, postId],
    );
  }

  public async deleteSave(userId: string, postId: string): Promise<boolean> {
    const r = await this.pool.query(
      `DELETE FROM saved_posts WHERE user_id = $1 AND post_id = $2 RETURNING post_id`,
      [userId, postId],
    );
    return (r.rowCount ?? 0) > 0;
  }
}
