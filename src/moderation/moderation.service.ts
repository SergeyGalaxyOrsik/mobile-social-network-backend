import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SocialGraphRepository } from '../social/social-graph.repository';
import type { ReportListRow, ReportStatus } from './moderation.repository';
import { ModerationRepository } from './moderation.repository';
import type { BanUserDto } from './dto/ban-user.dto';
import type { PatchReportDto } from './dto/patch-report.dto';
import type { ReportItemResponseDto } from './dto/moderation-response.dto';

@Injectable()
export class ModerationService {
  constructor(
    private readonly moderationRepository: ModerationRepository,
    private readonly socialGraph: SocialGraphRepository,
  ) {}

  public async listReports(params: {
    readonly status: ReportStatus | undefined;
    readonly limit: number;
    readonly offset: number;
  }): Promise<{ readonly items: ReportItemResponseDto[]; readonly total: number }> {
    const page = await this.moderationRepository.findReportsPage({
      status: params.status ?? null,
      limit: params.limit,
      offset: params.offset,
    });
    return {
      items: page.rows.map((row) => ModerationService.mapReportRow(row)),
      total: page.total,
    };
  }

  public async updateReport(params: {
    readonly moderatorId: string;
    readonly reportId: string;
    readonly dto: PatchReportDto;
  }): Promise<ReportItemResponseDto> {
    const updated = await this.moderationRepository.updateReportStatus({
      reportId: params.reportId,
      moderatorId: params.moderatorId,
      status: params.dto.status,
      resolutionNote: params.dto.resolution_note ?? null,
    });
    if (!updated) {
      throw new NotFoundException('Report not found');
    }
    return ModerationService.mapReportRow(updated);
  }

  public async banUser(params: {
    readonly moderatorId: string;
    readonly subjectUserId: string;
    readonly dto: BanUserDto;
  }): Promise<{ readonly ban_id: string }> {
    if (params.moderatorId === params.subjectUserId) {
      throw new BadRequestException('Cannot ban yourself');
    }
    const exists = await this.socialGraph.userExists(params.subjectUserId);
    if (!exists) {
      throw new NotFoundException('User not found');
    }
    const endsAt =
      params.dto.ends_at === undefined ? null : new Date(params.dto.ends_at);
    try {
      const banId = await this.moderationRepository.executeBanUser({
        subjectUserId: params.subjectUserId,
        issuerUserId: params.moderatorId,
        reasonText: params.dto.reason_text,
        endsAt: endsAt,
      });
      return { ban_id: banId };
    } catch (err) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'message' in err &&
        String((err as { message: string }).message).includes('cannot_ban_self')
      ) {
        throw new BadRequestException('Cannot ban yourself');
      }
      throw err;
    }
  }

  private static mapReportRow(row: ReportListRow): ReportItemResponseDto {
    return {
      report_id: row.report_id,
      reporter_id: row.reporter_id,
      target_type: row.target_type,
      target_user_id: row.target_user_id,
      target_post_id: row.target_post_id,
      target_comment_id: row.target_comment_id,
      reason_code: row.reason_code,
      details: row.details,
      status: row.status,
      reviewed_by: row.reviewed_by,
      reviewed_at:
        row.reviewed_at === null ? null : row.reviewed_at.toISOString(),
      resolution_note: row.resolution_note,
      created_at: row.created_at.toISOString(),
    };
  }
}
