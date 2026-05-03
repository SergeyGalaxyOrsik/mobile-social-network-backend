import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';

export type ReportTargetType = 'user' | 'post' | 'comment';

export type ReportStatus = 'pending' | 'triaged' | 'resolved' | 'dismissed';

export type ReportListRow = {
  readonly report_id: string;
  readonly reporter_id: string;
  readonly target_type: ReportTargetType;
  readonly target_user_id: string | null;
  readonly target_post_id: string | null;
  readonly target_comment_id: string | null;
  readonly reason_code: string;
  readonly details: string | null;
  readonly status: ReportStatus;
  readonly reviewed_by: string | null;
  readonly reviewed_at: Date | null;
  readonly resolution_note: string | null;
  readonly created_at: Date;
};

@Injectable()
export class ModerationRepository {
  constructor(
    @Inject('PG_POOL')
    private readonly pool: Pool,
  ) {}

  public async insertReport(params: {
    readonly reporterId: string;
    readonly targetType: ReportTargetType;
    readonly targetUserId: string | null;
    readonly targetPostId: string | null;
    readonly targetCommentId: string | null;
    readonly reasonCode: string;
    readonly details: string | null;
  }): Promise<string | null> {
    const result = await this.pool.query<{ report_id: string }>(
      `
      INSERT INTO reports (
        reporter_id,
        target_type,
        target_user_id,
        target_post_id,
        target_comment_id,
        reason_id,
        details
      )
      SELECT
        $1::uuid,
        $2::varchar,
        $3::uuid,
        $4::uuid,
        $5::uuid,
        rr.reason_id,
        $6
      FROM report_reasons rr
      WHERE rr.code = $7 AND rr.is_active = TRUE
      RETURNING report_id
      `,
      [
        params.reporterId,
        params.targetType,
        params.targetUserId,
        params.targetPostId,
        params.targetCommentId,
        params.details,
        params.reasonCode,
      ],
    );
    return result.rows[0]?.report_id ?? null;
  }

  public async findReportsPage(params: {
    readonly status: ReportStatus | null;
    readonly limit: number;
    readonly offset: number;
  }): Promise<{ readonly rows: ReportListRow[]; readonly total: number }> {
    const countParams =
      params.status === null ? [] : [params.status];
    const countQuery =
      params.status === null
        ? `SELECT COUNT(*)::text AS c FROM reports r`
        : `SELECT COUNT(*)::text AS c FROM reports r WHERE r.status = $1::varchar`;
    const countResult = await this.pool.query<{ c: string }>(
      countQuery,
      countParams,
    );
    const total = Number.parseInt(countResult.rows[0]?.c ?? '0', 10);
    const listSelectBody = `
      SELECT
        r.report_id,
        r.reporter_id,
        r.target_type,
        r.target_user_id,
        r.target_post_id,
        r.target_comment_id,
        rr.code AS reason_code,
        r.details,
        r.status,
        r.reviewed_by,
        r.reviewed_at,
        r.resolution_note,
        r.created_at
      FROM reports r
      INNER JOIN report_reasons rr ON rr.reason_id = r.reason_id
    `;
    const listQuery =
      params.status === null
        ? `${listSelectBody}
      ORDER BY r.created_at DESC
      LIMIT $1::int OFFSET $2::int`
        : `${listSelectBody}
      WHERE r.status = $3::varchar
      ORDER BY r.created_at DESC
      LIMIT $1::int OFFSET $2::int`;
    const listParams: readonly (number | string)[] =
      params.status === null
        ? [params.limit, params.offset]
        : [params.limit, params.offset, params.status];
    const list = await this.pool.query<ReportListRow>(listQuery, [...listParams]);
    return { rows: list.rows, total };
  }

  public async findReportById(
    reportId: string,
  ): Promise<ReportListRow | null> {
    const result = await this.pool.query<ReportListRow>(
      `
      SELECT
        r.report_id,
        r.reporter_id,
        r.target_type,
        r.target_user_id,
        r.target_post_id,
        r.target_comment_id,
        rr.code AS reason_code,
        r.details,
        r.status,
        r.reviewed_by,
        r.reviewed_at,
        r.resolution_note,
        r.created_at
      FROM reports r
      INNER JOIN report_reasons rr ON rr.reason_id = r.reason_id
      WHERE r.report_id = $1::uuid
      LIMIT 1
      `,
      [reportId],
    );
    return result.rows[0] ?? null;
  }

  public async updateReportStatus(params: {
    readonly reportId: string;
    readonly moderatorId: string;
    readonly status: ReportStatus;
    readonly resolutionNote: string | null;
  }): Promise<ReportListRow | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const actionType = await client.query<{ action_type_id: string }>(
        `
        SELECT action_type_id::text
        FROM moderation_action_types
        WHERE code = 'report_status_change'
        LIMIT 1
        `,
      );
      const actionTypeId = actionType.rows[0]?.action_type_id;
      if (!actionTypeId) {
        throw new Error('Missing moderation_action_types.report_status_change');
      }
      const subject = await client.query<{ subject: string | null }>(
        `
        UPDATE reports
        SET
          status = $2::varchar,
          reviewed_by = $3::uuid,
          reviewed_at = NOW(),
          resolution_note = COALESCE($4, resolution_note)
        WHERE report_id = $1::uuid
        RETURNING target_user_id AS subject
        `,
        [
          params.reportId,
          params.status,
          params.moderatorId,
          params.resolutionNote,
        ],
      );
      if (subject.rowCount === 0) {
        await client.query('ROLLBACK');
        return null;
      }
      const subjectUserId = subject.rows[0]?.subject ?? null;
      await client.query(
        `
        INSERT INTO moderation_logs (
          moderator_id,
          subject_user_id,
          report_id,
          action_type_id,
          details
        ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::smallint, $5::jsonb)
        `,
        [
          params.moderatorId,
          subjectUserId,
          params.reportId,
          Number.parseInt(actionTypeId, 10),
          JSON.stringify({
            new_status: params.status,
            note: params.resolutionNote,
          }),
        ],
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return this.findReportById(params.reportId);
  }

  public async executeBanUser(params: {
    readonly subjectUserId: string;
    readonly issuerUserId: string;
    readonly reasonText: string;
    readonly endsAt: Date | null;
  }): Promise<string> {
    await this.pool.query(
      `CALL ban_user($1::uuid, $2::uuid, $3::text, $4::timestamptz)`,
      [
        params.issuerUserId,
        params.subjectUserId,
        params.reasonText,
        params.endsAt,
      ],
    );
    const latest = await this.pool.query<{ ban_id: string }>(
      `
      SELECT ban_id
      FROM bans
      WHERE user_id = $1::uuid
      ORDER BY created_at DESC
      LIMIT 1
      `,
      [params.subjectUserId],
    );
    const banId = latest.rows[0]?.ban_id;
    if (!banId) {
      throw new Error('ban_user: expected bans row after CALL');
    }
    return banId;
  }

  public async postExists(postId: string): Promise<boolean> {
    const r = await this.pool.query<{ exists: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM posts WHERE post_id = $1::uuid) AS exists`,
      [postId],
    );
    return r.rows[0]?.exists === true;
  }

  public async commentExists(commentId: string): Promise<boolean> {
    const r = await this.pool.query<{ exists: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM comments WHERE comment_id = $1::uuid) AS exists`,
      [commentId],
    );
    return r.rows[0]?.exists === true;
  }
}
