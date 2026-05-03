import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CreateUserReportDto } from '../social/dto/create-user-report.dto';
import { SocialGraphRepository } from '../social/social-graph.repository';
import type { ReportTargetType } from './moderation.repository';
import { ModerationRepository } from './moderation.repository';
import type { CreateReportDto } from './dto/create-report.dto';

@Injectable()
export class ReportsService {
  constructor(
    private readonly moderationRepository: ModerationRepository,
    private readonly socialGraph: SocialGraphRepository,
  ) {}

  public async createReport(params: {
    readonly reporterId: string;
    readonly dto: CreateReportDto;
  }): Promise<{ readonly report_id: string }> {
    const dto = params.dto;
    if (dto.target_type === 'user') {
      if (params.reporterId === dto.target_id) {
        throw new BadRequestException('Cannot report yourself');
      }
      const exists = await this.socialGraph.userExists(dto.target_id);
      if (!exists) {
        throw new NotFoundException('User not found');
      }
      return this.insertReportRow({
        reporterId: params.reporterId,
        targetType: 'user',
        targetUserId: dto.target_id,
        targetPostId: null,
        targetCommentId: null,
        reasonCode: dto.reason_code,
        details: params.dto.details ?? null,
      });
    }
    if (dto.target_type === 'post') {
      const exists = await this.moderationRepository.postExists(dto.target_id);
      if (!exists) {
        throw new NotFoundException('Post not found');
      }
      return this.insertReportRow({
        reporterId: params.reporterId,
        targetType: 'post',
        targetUserId: null,
        targetPostId: dto.target_id,
        targetCommentId: null,
        reasonCode: dto.reason_code,
        details: params.dto.details ?? null,
      });
    }
    const exists = await this.moderationRepository.commentExists(dto.target_id);
    if (!exists) {
      throw new NotFoundException('Comment not found');
    }
    return this.insertReportRow({
      reporterId: params.reporterId,
      targetType: 'comment',
      targetUserId: null,
      targetPostId: null,
      targetCommentId: dto.target_id,
      reasonCode: dto.reason_code,
      details: params.dto.details ?? null,
    });
  }

  public async createUserReport(params: {
    readonly reporterId: string;
    readonly reportedUserId: string;
    readonly dto: CreateUserReportDto;
  }): Promise<{ readonly report_id: string }> {
    return this.createReport({
      reporterId: params.reporterId,
      dto: {
        target_type: 'user',
        target_id: params.reportedUserId,
        reason_code: params.dto.reason_code,
        details: params.dto.details,
      },
    });
  }

  private async insertReportRow(params: {
    readonly reporterId: string;
    readonly targetType: ReportTargetType;
    readonly targetUserId: string | null;
    readonly targetPostId: string | null;
    readonly targetCommentId: string | null;
    readonly reasonCode: string;
    readonly details: string | null;
  }): Promise<{ readonly report_id: string }> {
    const reportId = await this.moderationRepository.insertReport(params);
    if (reportId === null) {
      throw new BadRequestException('Invalid or inactive reason_code');
    }
    return { report_id: reportId };
  }
}
