import { Inject, Injectable } from '@nestjs/common';
import { Pool } from 'pg';

export type MediaFileRow = {
  media_id: string;
  user_id: string;
  type: string;
  path: string;
  size: string;
  upload_status: string;
  s3_upload_id: string | null;
};

@Injectable()
export class MediaRepository {
  constructor(@Inject('PG_POOL') private readonly pool: Pool) {}

  async insertPendingMedia(params: {
    mediaId: string;
    userId: string;
    mimeType: string;
    objectKey: string;
    declaredSize: number;
  }): Promise<void> {
    await this.pool.query(
      `
      INSERT INTO media_files (media_id, user_id, type, path, size, upload_status)
      VALUES ($1, $2, $3, $4, $5, 'pending')
      `,
      [
        params.mediaId,
        params.userId,
        params.mimeType,
        params.objectKey,
        params.declaredSize,
      ],
    );
  }

  async setMultipartUploadId(params: {
    mediaId: string;
    userId: string;
    uploadId: string;
  }): Promise<void> {
    await this.pool.query(
      `
      UPDATE media_files
      SET s3_upload_id = $3
      WHERE media_id = $1 AND user_id = $2 AND upload_status = 'pending'
      `,
      [params.mediaId, params.userId, params.uploadId],
    );
  }

  async findOwnedById(
    mediaId: string,
    userId: string,
  ): Promise<MediaFileRow | null> {
    const result = await this.pool.query<MediaFileRow>(
      `
      SELECT media_id, user_id, type, path, size::text, upload_status, s3_upload_id
      FROM media_files
      WHERE media_id = $1 AND user_id = $2
      `,
      [mediaId, userId],
    );
    return result.rows[0] ?? null;
  }

  async markReady(params: {
    mediaId: string;
    userId: string;
    size: number;
    mimeType: string;
  }): Promise<boolean> {
    const result = await this.pool.query(
      `
      UPDATE media_files
      SET upload_status = 'ready',
          size = $3,
          type = $4,
          s3_upload_id = NULL
      WHERE media_id = $1 AND user_id = $2 AND upload_status = 'pending'
      RETURNING media_id
      `,
      [params.mediaId, params.userId, params.size, params.mimeType],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async markAborted(mediaId: string, userId: string): Promise<boolean> {
    const result = await this.pool.query(
      `
      UPDATE media_files
      SET upload_status = 'aborted',
          s3_upload_id = NULL
      WHERE media_id = $1 AND user_id = $2 AND upload_status = 'pending'
      RETURNING media_id
      `,
      [mediaId, userId],
    );
    return (result.rowCount ?? 0) > 0;
  }

  /**
   * Returns media_ids that exist, belong to the user, and are ready for posting.
   */
  async findReadyMediaIdsForUser(
    userId: string,
    mediaIds: readonly string[],
  ): Promise<string[]> {
    if (mediaIds.length === 0) {
      return [];
    }
    const result = await this.pool.query<{ media_id: string }>(
      `
      SELECT media_id
      FROM media_files
      WHERE user_id = $1
        AND media_id = ANY($2::uuid[])
        AND upload_status = 'ready'
      `,
      [userId, mediaIds],
    );
    return result.rows.map((r) => r.media_id);
  }

  /**
   * Ready image/video objects owned by the user, in the same order as mediaIds.
   */
  async findReadyImageVideoMediaForUser(params: {
    readonly userId: string;
    readonly mediaIds: readonly string[];
  }): Promise<
    readonly {
      readonly media_id: string;
      readonly type: string;
      readonly path: string;
    }[]
  > {
    if (params.mediaIds.length === 0) {
      return [];
    }
    const result = await this.pool.query<{
      media_id: string;
      type: string;
      path: string;
    }>(
      `
      SELECT media_id, type, path
      FROM media_files
      WHERE user_id = $1
        AND media_id = ANY($2::uuid[])
        AND upload_status = 'ready'
        AND (type LIKE 'image/%' OR type LIKE 'video/%')
      `,
      [params.userId, params.mediaIds],
    );
    const byId = new Map(result.rows.map((r) => [r.media_id, r] as const));
    const ordered: {
      readonly media_id: string;
      readonly type: string;
      readonly path: string;
    }[] = [];
    for (const id of params.mediaIds) {
      const row = byId.get(id);
      if (row !== undefined) {
        ordered.push({
          media_id: row.media_id,
          type: row.type,
          path: row.path,
        });
      }
    }
    return ordered;
  }
}
