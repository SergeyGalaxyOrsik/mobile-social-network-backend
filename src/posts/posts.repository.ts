import { Inject, Injectable } from '@nestjs/common';
import { Pool, type PoolClient } from 'pg';
import { PostsSearchSort } from './dto/posts-search-query.dto';

export type PostRow = {
  post_id: string;
  user_id: string;
  content: string;
  visibility: string;
  post_code: string;
  created_at: Date;
  updated_at: Date;
};

export type PostMediaInner = {
  media_id: string;
  type: string;
  path: string;
};

export type PostAuthorInner = {
  username: string;
  bio: string | null;
  avatar_id: string | null;
  avatar_path: string | null;
};

export type PostFeedRow = PostRow & {
  author: PostAuthorInner;
  media: PostMediaInner[];
  hashtags: string[];
  likes_count: number;
  comments_count: number;
};

export type CustomTagBrief = {
  readonly tag_id: string;
  readonly name: string;
};

export type SavedPostFeedRow = PostFeedRow & {
  readonly saved_at: Date;
  readonly custom_tags: readonly CustomTagBrief[];
};

export type PostSummaryRow = {
  post_id: string;
  user_id: string;
  visibility: string;
};

type PostFeedDbRow = PostRow & {
  media: PostMediaInner[] | null;
  hashtags: string[] | null;
  likes_count: string;
  comments_count: string;
  author_username: string;
  author_bio: string | null;
  author_avatar_id: string | null;
  author_avatar_path: string | null;
};

type SavedPostFeedDbRow = PostFeedDbRow & {
  saved_at: Date;
  custom_tags: CustomTagBrief[] | null;
};

const SQL_POST_HASHTAGS_AGG = `
        COALESCE(
          (
            SELECT json_agg(h.name ORDER BY h.name)
            FROM post_hashtags ph
            INNER JOIN hashtags h ON h.hashtag_id = ph.hashtag_id
            WHERE ph.post_id = p.post_id
          ),
          '[]'::json
        ) AS hashtags`;

/** Denormalized counters on posts; maintained by migration 012 triggers. */
const SQL_POST_ENGAGEMENT_COUNT_SELECT = `
        p.likes_count::text AS likes_count,
        p.comments_count::text AS comments_count,`;

@Injectable()
export class PostsRepository {
  constructor(@Inject('PG_POOL') private readonly pool: Pool) {}

  private mapDbRowToPostFeedRow(r: PostFeedDbRow): PostFeedRow {
    return {
      post_id: r.post_id,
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
      likes_count: Number.parseInt(r.likes_count, 10),
      comments_count: Number.parseInt(r.comments_count, 10),
      media: Array.isArray(r.media) ? r.media : [],
      hashtags: Array.isArray(r.hashtags) ? r.hashtags : [],
    };
  }

  private mapDbRowToSavedPostFeedRow(r: SavedPostFeedDbRow): SavedPostFeedRow {
    const base = this.mapDbRowToPostFeedRow(r);
    return {
      ...base,
      saved_at: r.saved_at,
      custom_tags: Array.isArray(r.custom_tags) ? r.custom_tags : [],
    };
  }

  async findPostSummaryById(postId: string): Promise<PostSummaryRow | null> {
    const result = await this.pool.query<PostSummaryRow>(
      `
      SELECT post_id, user_id, visibility
      FROM posts
      WHERE post_id = $1
      `,
      [postId],
    );
    return result.rows[0] ?? null;
  }

  async create(
    userId: string,
    content: string,
    visibility: string,
  ): Promise<PostRow> {
    return this.createWithMedia(userId, content, visibility, [], []);
  }

  async createWithMedia(
    userId: string,
    content: string,
    visibility: string,
    mediaIds: readonly string[],
    normalizedHashtagNames: readonly string[],
  ): Promise<PostRow> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const post = await this.insertPublishedPostWithMedia(
        client,
        userId,
        content,
        visibility,
        mediaIds,
        normalizedHashtagNames,
      );
      await client.query('COMMIT');
      return post;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Inserts a published row into `posts` with media and hashtag links.
   * Caller owns the transaction on `client` (BEGIN/COMMIT).
   * Uses two statements: rows written by `create_post` are not visible to a `posts`
   * scan in the same SQL command (single-statement snapshot).
   */
  public async insertPublishedPostWithMedia(
    client: PoolClient,
    userId: string,
    content: string,
    visibility: string,
    mediaIds: readonly string[],
    normalizedHashtagNames: readonly string[],
  ): Promise<PostRow> {
    const tags =
      normalizedHashtagNames.length > 0 ? [...normalizedHashtagNames] : [];
    const sqlCreateNoMedia = `
      SELECT create_post(
        $1::uuid,
        $2::text,
        $3::text,
        ARRAY[]::uuid[],
        COALESCE($4::text[], ARRAY[]::text[]),
        false
      ) AS post_id
    `;
    const sqlCreateWithMedia = `
      SELECT create_post(
        $1::uuid,
        $2::text,
        $3::text,
        $4::uuid[],
        COALESCE($5::text[], ARRAY[]::text[]),
        false
      ) AS post_id
    `;
    const sqlSelectPost = `
      SELECT post_id, user_id, content, visibility, post_code, created_at, updated_at
      FROM posts
      WHERE post_id = $1::uuid
    `;
    const created =
      mediaIds.length === 0
        ? await client.query<{ post_id: string }>(sqlCreateNoMedia, [
            userId,
            content,
            visibility,
            tags,
          ])
        : await client.query<{ post_id: string }>(sqlCreateWithMedia, [
            userId,
            content,
            visibility,
            [...mediaIds],
            tags,
          ]);
    const postId = created.rows[0]?.post_id;
    if (!postId) {
      throw new Error(
        'insertPublishedPostWithMedia: create_post returned no post_id',
      );
    }
    const rowResult = await client.query<PostRow>(sqlSelectPost, [postId]);
    const post = rowResult.rows[0];
    if (!post) {
      throw new Error(
        'insertPublishedPostWithMedia: post row missing after create_post',
      );
    }
    return post;
  }

  /**
   * Saved posts for a user, ordered by bookmark time, only rows the viewer may still access.
   */
  async findSavedPostsFeedPaginated(
    viewerUserId: string,
    limit: number,
    offset: number,
  ): Promise<{ rows: SavedPostFeedRow[]; total: number }> {
    const visibilitySql = `
      (
        p.visibility = 'public'
        OR ($1::uuid IS NOT NULL AND p.user_id = $1::uuid)
        OR (
          p.visibility = 'followers'
          AND $1::uuid IS NOT NULL
          AND (
            EXISTS (
              SELECT 1
              FROM follows f
              WHERE f.follower_id = $1::uuid AND f.following_id = p.user_id
            )
            OR EXISTS (
              SELECT 1
              FROM friends fr_rel
              WHERE fr_rel.user_a_id = LEAST($1::uuid, p.user_id)
                AND fr_rel.user_b_id = GREATEST($1::uuid, p.user_id)
            )
          )
        )
      )
    `;
    const baseWhere = `
      sp.user_id = $1::uuid
      AND (${visibilitySql})
      AND ($1::uuid IS NULL OR NOT social_users_block_each_other($1::uuid, p.user_id))
    `;
    const countResult = await this.pool.query<{ count: string }>(
      `
      SELECT COUNT(*)::text AS count
      FROM saved_posts sp
      INNER JOIN posts p ON p.post_id = sp.post_id
      WHERE ${baseWhere}
      `,
      [viewerUserId],
    );
    const total: number = Number.parseInt(countResult.rows[0]?.count ?? '0', 10);
    const listResult = await this.pool.query<SavedPostFeedDbRow>(
      `
      SELECT
        p.post_id,
        p.user_id,
        p.content,
        p.visibility,
        p.post_code,
        p.created_at,
        p.updated_at,
        sp.saved_at,
        pr.username AS author_username,
        pr.bio AS author_bio,
        pr.avatar_id AS author_avatar_id,
        avatar_mf.path AS author_avatar_path,
        ${SQL_POST_ENGAGEMENT_COUNT_SELECT}
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'media_id', mf.media_id,
                'type', mf.type,
                'path', mf.path
              ) ORDER BY pm.sort_order
            )
            FROM post_media pm
            INNER JOIN media_files mf ON mf.media_id = pm.media_id
            WHERE pm.post_id = p.post_id
          ),
          '[]'::json
        ) AS media,
        ${SQL_POST_HASHTAGS_AGG},
        COALESCE(
          (
            SELECT json_agg(
              json_build_object('tag_id', t.tag_id, 'name', t.name)
              ORDER BY t.name
            )
            FROM saved_post_tags spt
            INNER JOIN tags_custom t ON t.tag_id = spt.tag_id
            WHERE spt.user_id = sp.user_id AND spt.post_id = p.post_id
          ),
          '[]'::json
        ) AS custom_tags
      FROM saved_posts sp
      INNER JOIN posts p ON p.post_id = sp.post_id
      INNER JOIN profiles pr ON pr.user_id = p.user_id
      LEFT JOIN media_files avatar_mf ON avatar_mf.media_id = pr.avatar_id
      WHERE ${baseWhere}
      ORDER BY sp.saved_at DESC, p.post_id DESC
      LIMIT $2 OFFSET $3
      `,
      [viewerUserId, limit, offset],
    );
    const rows: SavedPostFeedRow[] = listResult.rows.map((r) =>
      this.mapDbRowToSavedPostFeedRow(r),
    );
    return { rows, total };
  }

  /**
   * Returns public posts ordered by newest first with total count for pagination.
   */
  async findPublicFeedPaginated(
    limit: number,
    offset: number,
  ): Promise<{ rows: PostFeedRow[]; total: number }> {
    const countResult = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM posts WHERE visibility = 'public'`,
    );
    const total: number = Number.parseInt(countResult.rows[0].count, 10);
    const listResult = await this.pool.query<PostFeedDbRow>(
      `
      SELECT
        p.post_id,
        p.user_id,
        p.content,
        p.visibility,
        p.post_code,
        p.created_at,
        p.updated_at,
        pr.username AS author_username,
        pr.bio AS author_bio,
        pr.avatar_id AS author_avatar_id,
        avatar_mf.path AS author_avatar_path,
        ${SQL_POST_ENGAGEMENT_COUNT_SELECT}
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'media_id', mf.media_id,
                'type', mf.type,
                'path', mf.path
              ) ORDER BY pm.sort_order
            )
            FROM post_media pm
            INNER JOIN media_files mf ON mf.media_id = pm.media_id
            WHERE pm.post_id = p.post_id
          ),
          '[]'::json
        ) AS media,
        ${SQL_POST_HASHTAGS_AGG}
      FROM posts p
      INNER JOIN profiles pr ON pr.user_id = p.user_id
      LEFT JOIN media_files avatar_mf ON avatar_mf.media_id = pr.avatar_id
      WHERE p.visibility = 'public'
      ORDER BY p.created_at DESC, p.post_id DESC
      LIMIT $1 OFFSET $2
      `,
      [limit, offset],
    );
    const rows: PostFeedRow[] = listResult.rows.map((r) =>
      this.mapDbRowToPostFeedRow(r),
    );
    return { rows, total };
  }

  /**
   * Public posts that include the given normalized hashtag name, newest first.
   */
  async findPublicFeedByHashtagPaginated(
    normalizedName: string,
    limit: number,
    offset: number,
  ): Promise<{ rows: PostFeedRow[]; total: number }> {
    const countResult = await this.pool.query<{ count: string }>(
      `
      SELECT COUNT(*)::text AS count
      FROM posts p
      INNER JOIN post_hashtags ph ON ph.post_id = p.post_id
      INNER JOIN hashtags h ON h.hashtag_id = ph.hashtag_id AND h.name = $1
      WHERE p.visibility = 'public'
      `,
      [normalizedName],
    );
    const total: number = Number.parseInt(countResult.rows[0]?.count ?? '0', 10);
    const listResult = await this.pool.query<PostFeedDbRow>(
      `
      SELECT
        p.post_id,
        p.user_id,
        p.content,
        p.visibility,
        p.post_code,
        p.created_at,
        p.updated_at,
        pr.username AS author_username,
        pr.bio AS author_bio,
        pr.avatar_id AS author_avatar_id,
        avatar_mf.path AS author_avatar_path,
        ${SQL_POST_ENGAGEMENT_COUNT_SELECT}
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'media_id', mf.media_id,
                'type', mf.type,
                'path', mf.path
              ) ORDER BY pm.sort_order
            )
            FROM post_media pm
            INNER JOIN media_files mf ON mf.media_id = pm.media_id
            WHERE pm.post_id = p.post_id
          ),
          '[]'::json
        ) AS media,
        ${SQL_POST_HASHTAGS_AGG}
      FROM posts p
      INNER JOIN post_hashtags ph ON ph.post_id = p.post_id
      INNER JOIN hashtags h ON h.hashtag_id = ph.hashtag_id AND h.name = $1
      INNER JOIN profiles pr ON pr.user_id = p.user_id
      LEFT JOIN media_files avatar_mf ON avatar_mf.media_id = pr.avatar_id
      WHERE p.visibility = 'public'
      ORDER BY p.created_at DESC, p.post_id DESC
      LIMIT $2 OFFSET $3
      `,
      [normalizedName, limit, offset],
    );
    const rows: PostFeedRow[] = listResult.rows.map((r) =>
      this.mapDbRowToPostFeedRow(r),
    );
    return { rows, total };
  }

  /**
   * Posts owned by `profileUserId` visible to `viewerUserId` (or only public when viewer is null).
   */
  async findPostsForProfilePaginated(
    profileUserId: string,
    viewerUserId: string | null,
    limit: number,
    offset: number,
  ): Promise<{ rows: PostFeedRow[]; total: number }> {
    const visibilitySql = `
      p.visibility = 'public'
      OR (
        p.visibility = 'private'
        AND $2::uuid IS NOT NULL
        AND $2::uuid = p.user_id
      )
      OR (
        p.visibility = 'followers'
        AND $2::uuid IS NOT NULL
        AND (
          $2::uuid = p.user_id
          OR EXISTS (
            SELECT 1
            FROM follows f
            WHERE f.follower_id = $2::uuid AND f.following_id = p.user_id
          )
          OR EXISTS (
            SELECT 1
            FROM friends fr
            WHERE fr.user_a_id = LEAST($2::uuid, p.user_id)
              AND fr.user_b_id = GREATEST($2::uuid, p.user_id)
          )
        )
      )
    `;
    const countResult = await this.pool.query<{ count: string }>(
      `
      SELECT COUNT(*)::text AS count
      FROM posts p
      WHERE p.user_id = $1::uuid
        AND (${visibilitySql})
        AND (
          $2::uuid IS NULL
          OR NOT social_users_block_each_other($2::uuid, $1::uuid)
        )
      `,
      [profileUserId, viewerUserId],
    );
    const total: number = Number.parseInt(countResult.rows[0]?.count ?? '0', 10);
    const listResult = await this.pool.query<PostFeedDbRow>(
      `
      SELECT
        p.post_id,
        p.user_id,
        p.content,
        p.visibility,
        p.post_code,
        p.created_at,
        p.updated_at,
        pr.username AS author_username,
        pr.bio AS author_bio,
        pr.avatar_id AS author_avatar_id,
        avatar_mf.path AS author_avatar_path,
        ${SQL_POST_ENGAGEMENT_COUNT_SELECT}
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'media_id', mf.media_id,
                'type', mf.type,
                'path', mf.path
              ) ORDER BY pm.sort_order
            )
            FROM post_media pm
            INNER JOIN media_files mf ON mf.media_id = pm.media_id
            WHERE pm.post_id = p.post_id
          ),
          '[]'::json
        ) AS media,
        ${SQL_POST_HASHTAGS_AGG}
      FROM posts p
      INNER JOIN profiles pr ON pr.user_id = p.user_id
      LEFT JOIN media_files avatar_mf ON avatar_mf.media_id = pr.avatar_id
      WHERE p.user_id = $1::uuid
        AND (${visibilitySql})
        AND (
          $2::uuid IS NULL
          OR NOT social_users_block_each_other($2::uuid, $1::uuid)
        )
      ORDER BY p.created_at DESC, p.post_id DESC
      LIMIT $3 OFFSET $4
      `,
      [profileUserId, viewerUserId, limit, offset],
    );
    const rows: PostFeedRow[] = listResult.rows.map((r) =>
      this.mapDbRowToPostFeedRow(r),
    );
    return { rows, total };
  }

  async findPostWithMediaById(postId: string): Promise<PostFeedRow | null> {
    const result = await this.pool.query<PostFeedDbRow>(
      `
      SELECT
        p.post_id,
        p.user_id,
        p.content,
        p.visibility,
        p.post_code,
        p.created_at,
        p.updated_at,
        pr.username AS author_username,
        pr.bio AS author_bio,
        pr.avatar_id AS author_avatar_id,
        avatar_mf.path AS author_avatar_path,
        ${SQL_POST_ENGAGEMENT_COUNT_SELECT}
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'media_id', mf.media_id,
                'type', mf.type,
                'path', mf.path
              ) ORDER BY pm.sort_order
            )
            FROM post_media pm
            INNER JOIN media_files mf ON mf.media_id = pm.media_id
            WHERE pm.post_id = p.post_id
          ),
          '[]'::json
        ) AS media,
        ${SQL_POST_HASHTAGS_AGG}
      FROM posts p
      INNER JOIN profiles pr ON pr.user_id = p.user_id
      LEFT JOIN media_files avatar_mf ON avatar_mf.media_id = pr.avatar_id
      WHERE p.post_id = $1
      `,
      [postId],
    );
    const row = result.rows[0];
    if (!row) {
      return null;
    }
    return this.mapDbRowToPostFeedRow(row);
  }

  /**
   * Search posts visible to the viewer with optional fuzzy text match, filters, and sort.
   */
  async findPostsSearchPaginated(params: {
    readonly viewerUserId: string | null;
    readonly q: string;
    readonly authorUserId: string | null;
    readonly visibilityFilter: string | null;
    readonly sort: PostsSearchSort;
    readonly limit: number;
    readonly offset: number;
  }): Promise<{ rows: PostFeedRow[]; total: number }> {
    const hasTextQuery = params.q.length > 0;
    const orderBy = PostsRepository.buildPostsSearchOrderBy(
      params.sort,
      hasTextQuery,
    );
    const visibilitySql = `
      (
        p.visibility = 'public'
        OR ($1::uuid IS NOT NULL AND p.user_id = $1::uuid)
        OR (
          p.visibility = 'followers'
          AND $1::uuid IS NOT NULL
          AND (
            EXISTS (
              SELECT 1
              FROM follows f
              WHERE f.follower_id = $1::uuid AND f.following_id = p.user_id
            )
            OR EXISTS (
              SELECT 1
              FROM friends fr_rel
              WHERE fr_rel.user_a_id = LEAST($1::uuid, p.user_id)
                AND fr_rel.user_b_id = GREATEST($1::uuid, p.user_id)
            )
          )
        )
      )
    `;
    const filterSql = `
      AND (${visibilitySql})
      AND ($2 = '' OR p.content % $2 OR p.content ILIKE '%' || $2 || '%')
      AND ($3::uuid IS NULL OR p.user_id = $3::uuid)
      AND ($4::text IS NULL OR p.visibility = $4)
      AND ($1::uuid IS NULL OR NOT social_users_block_each_other($1::uuid, p.user_id))
    `;
    const baseFrom = `
      FROM posts p
      INNER JOIN profiles pr ON pr.user_id = p.user_id
      LEFT JOIN media_files avatar_mf ON avatar_mf.media_id = pr.avatar_id
    `;
    const countResult = await this.pool.query<{ count: string }>(
      `
      SELECT COUNT(*)::text AS count
      ${baseFrom}
      WHERE 1 = 1
      ${filterSql}
      `,
      [
        params.viewerUserId,
        params.q,
        params.authorUserId,
        params.visibilityFilter,
      ],
    );
    const total = Number.parseInt(countResult.rows[0]?.count ?? '0', 10);
    const listResult = await this.pool.query<PostFeedDbRow>(
      `
      SELECT
        p.post_id,
        p.user_id,
        p.content,
        p.visibility,
        p.post_code,
        p.created_at,
        p.updated_at,
        pr.username AS author_username,
        pr.bio AS author_bio,
        pr.avatar_id AS author_avatar_id,
        avatar_mf.path AS author_avatar_path,
        ${SQL_POST_ENGAGEMENT_COUNT_SELECT}
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'media_id', mf.media_id,
                'type', mf.type,
                'path', mf.path
              ) ORDER BY pm.sort_order
            )
            FROM post_media pm
            INNER JOIN media_files mf ON mf.media_id = pm.media_id
            WHERE pm.post_id = p.post_id
          ),
          '[]'::json
        ) AS media,
        ${SQL_POST_HASHTAGS_AGG}
      ${baseFrom}
      WHERE 1 = 1
      ${filterSql}
      ORDER BY ${orderBy}
      LIMIT $5 OFFSET $6
      `,
      [
        params.viewerUserId,
        params.q,
        params.authorUserId,
        params.visibilityFilter,
        params.limit,
        params.offset,
      ],
    );
    const rows: PostFeedRow[] = listResult.rows.map((r) =>
      this.mapDbRowToPostFeedRow(r),
    );
    return { rows, total };
  }

  private static buildPostsSearchOrderBy(
    sort: PostsSearchSort,
    hasTextQuery: boolean,
  ): string {
    switch (sort) {
      case PostsSearchSort.RELEVANCE:
        if (hasTextQuery) {
          return 'similarity(p.content, $2) DESC, p.created_at DESC, p.post_id DESC';
        }
        return 'p.created_at DESC, p.post_id DESC';
      case PostsSearchSort.CREATED_AT_ASC:
        return 'p.created_at ASC, p.post_id ASC';
      case PostsSearchSort.LIKES_DESC:
        return 'likes_count::int DESC, p.created_at DESC, p.post_id DESC';
      case PostsSearchSort.COMMENTS_DESC:
        return 'comments_count::int DESC, p.created_at DESC, p.post_id DESC';
      case PostsSearchSort.CREATED_AT_DESC:
      default:
        return 'p.created_at DESC, p.post_id DESC';
    }
  }
}
