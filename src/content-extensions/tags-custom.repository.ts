import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';

export type CustomTagRow = {
  tag_id: string;
  user_id: string;
  name: string;
  created_at: Date;
};

/**
 * User-defined labels (`tags_custom`) and assignments on saved posts (`saved_post_tags`).
 */
@Injectable()
export class TagsCustomRepository {
  constructor(@Inject('PG_POOL') private readonly pool: Pool) {}

  public async listByUserId(
    userId: string,
    limit: number,
    offset: number,
  ): Promise<{ rows: CustomTagRow[]; total: number }> {
    const totalR = await this.pool.query<{ c: string }>(
      `SELECT COUNT(*)::text AS c FROM tags_custom WHERE user_id = $1`,
      [userId],
    );
    const total = Number.parseInt(totalR.rows[0]?.c ?? '0', 10);
    const list = await this.pool.query<CustomTagRow>(
      `
      SELECT tag_id, user_id, name, created_at
      FROM tags_custom
      WHERE user_id = $1
      ORDER BY lower(name) ASC, tag_id ASC
      LIMIT $2 OFFSET $3
      `,
      [userId, limit, offset],
    );
    return { rows: list.rows, total };
  }

  public async createTag(userId: string, name: string): Promise<CustomTagRow> {
    const r = await this.pool.query<CustomTagRow>(
      `
      INSERT INTO tags_custom (user_id, name)
      VALUES ($1, trim($2))
      RETURNING tag_id, user_id, name, created_at
      `,
      [userId, name],
    );
    const row = r.rows[0];
    if (!row) {
      throw new Error('createTag: no row returned');
    }
    return row;
  }

  public async findTagByIdForUser(
    tagId: string,
    userId: string,
  ): Promise<CustomTagRow | null> {
    const r = await this.pool.query<CustomTagRow>(
      `
      SELECT tag_id, user_id, name, created_at
      FROM tags_custom
      WHERE tag_id = $1 AND user_id = $2
      `,
      [tagId, userId],
    );
    return r.rows[0] ?? null;
  }

  public async updateTagName(
    tagId: string,
    userId: string,
    name: string,
  ): Promise<CustomTagRow | null> {
    const r = await this.pool.query<CustomTagRow>(
      `
      UPDATE tags_custom
      SET name = trim($3)
      WHERE tag_id = $1 AND user_id = $2
      RETURNING tag_id, user_id, name, created_at
      `,
      [tagId, userId, name],
    );
    return r.rows[0] ?? null;
  }

  public async deleteTag(tagId: string, userId: string): Promise<boolean> {
    const r = await this.pool.query(
      `DELETE FROM tags_custom WHERE tag_id = $1 AND user_id = $2 RETURNING tag_id`,
      [tagId, userId],
    );
    return (r.rowCount ?? 0) > 0;
  }

  public async assignTagToSavedPost(params: {
    readonly userId: string;
    readonly postId: string;
    readonly tagId: string;
  }): Promise<void> {
    await this.pool.query(
      `
      INSERT INTO saved_post_tags (user_id, post_id, tag_id)
      VALUES ($1, $2, $3)
      ON CONFLICT DO NOTHING
      `,
      [params.userId, params.postId, params.tagId],
    );
  }

  public async removeTagFromSavedPost(params: {
    readonly userId: string;
    readonly postId: string;
    readonly tagId: string;
  }): Promise<boolean> {
    const r = await this.pool.query(
      `
      DELETE FROM saved_post_tags
      WHERE user_id = $1 AND post_id = $2 AND tag_id = $3
      RETURNING tag_id
      `,
      [params.userId, params.postId, params.tagId],
    );
    return (r.rowCount ?? 0) > 0;
  }
}
