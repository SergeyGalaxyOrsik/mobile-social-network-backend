import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';

/**
 * Deduped per-user post views (`content_views`).
 */
@Injectable()
export class ContentViewsRepository {
  constructor(@Inject('PG_POOL') private readonly pool: Pool) {}

  public async upsertView(userId: string, postId: string): Promise<void> {
    await this.pool.query(
      `
      INSERT INTO content_views (user_id, post_id)
      VALUES ($1, $2)
      ON CONFLICT (user_id, post_id) DO UPDATE SET last_viewed_at = NOW()
      `,
      [userId, postId],
    );
  }

  public async countDistinctViewersForPost(postId: string): Promise<number> {
    const r = await this.pool.query<{ c: string }>(
      `SELECT COUNT(*)::text AS c FROM content_views WHERE post_id = $1`,
      [postId],
    );
    return Number.parseInt(r.rows[0]?.c ?? '0', 10);
  }
}
