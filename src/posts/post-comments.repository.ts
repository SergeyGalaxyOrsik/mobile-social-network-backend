import { Inject, Injectable } from '@nestjs/common';
import { Pool } from 'pg';

export type CommentRow = {
  comment_id: string;
  post_id: string;
  user_id: string;
  content: string;
  created_at: Date;
  updated_at: Date;
};

export type CommentWithLikesRow = CommentRow & {
  likes_count: number;
};

@Injectable()
export class PostCommentsRepository {
  constructor(@Inject('PG_POOL') private readonly pool: Pool) {}

  public async addComment(params: {
    readonly postId: string;
    readonly userId: string;
    readonly content: string;
  }): Promise<CommentWithLikesRow> {
    const result = await this.pool.query<CommentWithLikesRow>(
      `
      INSERT INTO comments (post_id, user_id, content)
      VALUES ($1, $2, $3)
      RETURNING
        comment_id,
        post_id,
        user_id,
        content,
        created_at,
        updated_at,
        0::int AS likes_count
      `,
      [params.postId, params.userId, params.content],
    );
    return result.rows[0];
  }

  public async findCommentById(commentId: string): Promise<CommentRow | null> {
    const result = await this.pool.query<CommentRow>(
      `
      SELECT comment_id, post_id, user_id, content, created_at, updated_at
      FROM comments
      WHERE comment_id = $1
      `,
      [commentId],
    );
    return result.rows[0] ?? null;
  }

  public async deleteOwnComment(params: {
    readonly commentId: string;
    readonly userId: string;
  }): Promise<number> {
    const result = await this.pool.query(
      `
      DELETE FROM comments
      WHERE comment_id = $1 AND user_id = $2
      `,
      [params.commentId, params.userId],
    );
    return result.rowCount ?? 0;
  }

  public async findCommentsByPostPaginated(params: {
    readonly postId: string;
    readonly limit: number;
    readonly offset: number;
  }): Promise<{
    readonly rows: CommentWithLikesRow[];
    readonly total: number;
  }> {
    const countResult = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM comments WHERE post_id = $1`,
      [params.postId],
    );
    const total: number = Number.parseInt(countResult.rows[0].count, 10);
    const listResult = await this.pool.query<CommentWithLikesRow>(
      `
      SELECT
        c.comment_id,
        c.post_id,
        c.user_id,
        c.content,
        c.created_at,
        c.updated_at,
        COALESCE(
          (
            SELECT COUNT(*)::int
            FROM comment_likes cl
            WHERE cl.comment_id = c.comment_id
          ),
          0
        ) AS likes_count
      FROM comments c
      WHERE c.post_id = $1
      ORDER BY c.created_at ASC, c.comment_id ASC
      LIMIT $2 OFFSET $3
      `,
      [params.postId, params.limit, params.offset],
    );
    return { rows: listResult.rows, total };
  }
}
