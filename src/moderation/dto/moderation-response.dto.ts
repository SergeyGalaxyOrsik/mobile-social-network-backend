import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ReportItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  public readonly report_id!: string;

  @ApiProperty({ format: 'uuid' })
  public readonly reporter_id!: string;

  @ApiProperty({ enum: ['user', 'post', 'comment'] })
  public readonly target_type!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  public readonly target_user_id!: string | null;

  @ApiPropertyOptional({ format: 'uuid' })
  public readonly target_post_id!: string | null;

  @ApiPropertyOptional({ format: 'uuid' })
  public readonly target_comment_id!: string | null;

  @ApiProperty()
  public readonly reason_code!: string;

  @ApiPropertyOptional()
  public readonly details!: string | null;

  @ApiProperty()
  public readonly status!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  public readonly reviewed_by!: string | null;

  @ApiPropertyOptional()
  public readonly reviewed_at!: string | null;

  @ApiPropertyOptional()
  public readonly resolution_note!: string | null;

  @ApiProperty()
  public readonly created_at!: string;
}

export class ReportListResponseDto {
  @ApiProperty({ type: [ReportItemResponseDto] })
  public readonly items!: ReportItemResponseDto[];

  @ApiProperty()
  public readonly total!: number;
}

export class BanUserResponseDto {
  @ApiProperty({ format: 'uuid' })
  public readonly ban_id!: string;
}

export class ModerationTestResponseDto {
  @ApiProperty({ example: true })
  public readonly ok!: boolean;
}

export class CreateReportResponseDto {
  @ApiProperty({ format: 'uuid' })
  public readonly report_id!: string;
}
