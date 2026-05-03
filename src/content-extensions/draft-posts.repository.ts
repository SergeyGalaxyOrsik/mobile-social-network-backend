import { Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import { nanoid } from 'nanoid';
import type {
  PostAuthorInner,
  PostMediaInner,
} from '../posts/posts.repository';

export type DraftPostRow = {
  draft_id: string;
  user_id: string;
  content: string;
  visibility: string;
  post_code: string;
  created_at: Date;
  updated_at: Date;
};

export type DraftFeedRow = DraftPostRow & {
  author: PostAuthorInner;
  media: PostMediaInner[];
};

type DraftFeedDbRow = DraftPostRow & {
  media: PostMediaInner[] | null;
  author_username: string;
  author_bio: string | null;
  author_avatar_id: string | null;
  author_avatar_path: string | null;
};

/**
 * Draft posts and `draft_post_media` (not visible in public `posts` feed).
 */
@Injectable()
export class DraftPostsRepository {
  constructor(@Inject('PG_POOL') private readonly pool: Pool) {}

  private mapDraftFeedRow(r: DraftFeedDbRow): DraftFeedRow {
    return {
      draft_id: r.draft_id,
      user_id: r.user_id,
      content: r.content,
      visibility: r.visibility,
      post_code: r.post_code,
      created_at: r.created_at,
      updated_at: r.updated_at,
      author: {
        username: r.author_username,
        bio: r.author_bio,
        avatar_id: r.author_avatar_id,
        avatar_path: r.author_avatar_path,
      },
      media: Array.isArray(r.media) ? r.media : [],
    };
  }

  public async insertDraft(params: {
    readonly userId: string;
    readonly content: string;
    readonly visibility: string;
    readonly mediaIds: readonly string[];
  }): Promise<DraftPostRow> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const postCode = nanoid(21);
      const ins = await client.query<DraftPostRow>(
        `
        INSERT INTO draft_posts (user_id, content, visibility, post_code)
        VALUES ($1, $2, $3, $4)
        RETURNING draft_id, user_id, content, visibility, post_code, created_at, updated_at
        `,
        [params.userId, params.content, params.visibility, postCode],
      );
      const row = ins.rows[0];
      if (!row) {
        throw new Error('insertDraft: missing row');
      }
      for (let i = 0; i < params.mediaIds.length; i++) {
        await client.query(
          `
          INSERT INTO draft_post_media (draft_id, media_id, sort_order)
          VALUES ($1, $2, $3)
          `,
          [row.draft_id, params.mediaIds[i], i],
        );
      }
      await client.query('COMMIT');
      return row;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  public async updateDraft(params: {
    readonly draftId: string;
    readonly userId: string;
    readonly content?: string;
    readonly visibility?: string;
    readonly mediaIds?: readonly string[];
  }): Promise<DraftPostRow | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const contentParam = params.content === undefined ? null : params.content;
      const visibilityParam =
        params.visibility === undefined ? null : params.visibility;
      await client.query(
        `
        UPDATE draft_posts
        SET
          content = COALESCE($3, content),
          visibility = COALESCE($4, visibility),
          updated_at = NOW()
        WHERE draft_id = $1 AND user_id = $2
        `,
        [params.draftId, params.userId, contentParam, visibilityParam],
      );
      const u = await client.query<DraftPostRow>(
        `
        SELECT draft_id, user_id, content, visibility, post_code, created_at, updated_at
        FROM draft_posts
        WHERE draft_id = $1 AND user_id = $2
        `,
        [params.draftId, params.userId],
      );
      const row = u.rows[0];
      if (!row) {
        await client.query('ROLLBACK');
        return null;
      }
      if (params.mediaIds !== undefined) {
        await client.query(`DELETE FROM draft_post_media WHERE draft_id = $1`, [
          params.draftId,
        ]);
        for (let j = 0; j < params.mediaIds.length; j++) {
          await client.query(
            `
            INSERT INTO draft_post_media (draft_id, media_id, sort_order)
            VALUES ($1, $2, $3)
            `,
            [params.draftId, params.mediaIds[j], j],
          );
        }
      }
      await client.query('COMMIT');
      return row;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  public async findDraftWithMediaById(
    draftId: string,
    userId: string,
  ): Promise<DraftFeedRow | null> {
    const r = await this.pool.query<DraftFeedDbRow>(
      `
      SELECT
        d.draft_id,
        d.user_id,
        d.content,
        d.visibility,
        d.post_code,
        d.created_at,
        d.updated_at,
        pr.username AS author_username,
        pr.bio AS author_bio,
        pr.avatar_id AS author_avatar_id,
        avatar_mf.path AS author_avatar_path,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'media_id', mf.media_id,
                'type', mf.type,
                'path', mf.path
              ) ORDER BY dpm.sort_order
            )
            FROM draft_post_media dpm
            INNER JOIN media_files mf ON mf.media_id = dpm.media_id
            WHERE dpm.draft_id = d.draft_id
          ),
          '[]'::json
        ) AS media
      FROM draft_posts d
      INNER JOIN profiles pr ON pr.user_id = d.user_id
      LEFT JOIN media_files avatar_mf ON avatar_mf.media_id = pr.avatar_id
      WHERE d.draft_id = $1 AND d.user_id = $2
      `,
      [draftId, userId],
    );
    const row = r.rows[0];
    if (!row) {
      return null;
    }
    return this.mapDraftFeedRow(row);
  }

  public async findDraftWithMediaByPostCode(
    postCode: string,
    userId: string,
  ): Promise<DraftFeedRow | null> {
    const r = await this.pool.query<DraftFeedDbRow>(
      `
      SELECT
        d.draft_id,
        d.user_id,
        d.content,
        d.visibility,
        d.post_code,
        d.created_at,
        d.updated_at,
        pr.username AS author_username,
        pr.bio AS author_bio,
        pr.avatar_id AS author_avatar_id,
        avatar_mf.path AS author_avatar_path,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'media_id', mf.media_id,
                'type', mf.type,
                'path', mf.path
              ) ORDER BY dpm.sort_order
            )
            FROM draft_post_media dpm
            INNER JOIN media_files mf ON mf.media_id = dpm.media_id
            WHERE dpm.draft_id = d.draft_id
          ),
          '[]'::json
        ) AS media
      FROM draft_posts d
      INNER JOIN profiles pr ON pr.user_id = d.user_id
      LEFT JOIN media_files avatar_mf ON avatar_mf.media_id = pr.avatar_id
      WHERE d.post_code = $1 AND d.user_id = $2
      `,
      [postCode, userId],
    );
    const row = r.rows[0];
    if (!row) {
      return null;
    }
    return this.mapDraftFeedRow(row);
  }

  public async listDraftsPaginated(
    userId: string,
    limit: number,
    offset: number,
  ): Promise<{ rows: DraftFeedRow[]; total: number }> {
    const c = await this.pool.query<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM draft_posts WHERE user_id = $1`,
      [userId],
    );
    const total = Number.parseInt(c.rows[0]?.n ?? '0', 10);
    const ids = await this.pool.query<{ draft_id: string }>(
      `
      SELECT draft_id
      FROM draft_posts
      WHERE user_id = $1
      ORDER BY updated_at DESC, draft_id DESC
      LIMIT $2 OFFSET $3
      `,
      [userId, limit, offset],
    );
    const rows: DraftFeedRow[] = [];
    for (const id of ids.rows) {
      const row = await this.findDraftWithMediaById(id.draft_id, userId);
      if (row) {
        rows.push(row);
      }
    }
    return { rows, total };
  }

  public async listMediaIdsOrdered(
    client: PoolClient,
    draftId: string,
  ): Promise<string[]> {
    const r = await client.query<{ media_id: string }>(
      `
      SELECT media_id FROM draft_post_media
      WHERE draft_id = $1
      ORDER BY sort_order ASC, media_id ASC
      `,
      [draftId],
    );
    return r.rows.map((x) => x.media_id);
  }

  public async deleteByIdWithClient(
    client: PoolClient,
    draftId: string,
    userId: string,
  ): Promise<boolean> {
    const r = await client.query(
      `DELETE FROM draft_posts WHERE draft_id = $1 AND user_id = $2 RETURNING draft_id`,
      [draftId, userId],
    );
    return (r.rowCount ?? 0) > 0;
  }

  public async deleteById(draftId: string, userId: string): Promise<boolean> {
    const r = await this.pool.query(
      `DELETE FROM draft_posts WHERE draft_id = $1 AND user_id = $2 RETURNING draft_id`,
      [draftId, userId],
    );
    return (r.rowCount ?? 0) > 0;
  }
}
