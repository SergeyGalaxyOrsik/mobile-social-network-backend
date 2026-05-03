import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

const REPORT_TARGET_TYPES = ['user', 'post', 'comment'] as const;

export type ReportTargetTypeDto = (typeof REPORT_TARGET_TYPES)[number];

const REPORT_REASON_CODES = [
  'spam',
  'harassment',
  'hate',
  'impersonation',
  'nudity',
  'scam',
  'other',
] as const;

export class CreateReportDto {
  @ApiProperty({ enum: REPORT_TARGET_TYPES })
  @IsString()
  @IsIn([...REPORT_TARGET_TYPES])
  public readonly target_type!: ReportTargetTypeDto;

  @ApiProperty({
    format: 'uuid',
    description: 'Target entity id: user_id, post_id, or comment_id depending on target_type',
  })
  @IsUUID()
  public readonly target_id!: string;

  @ApiProperty({
    example: 'spam',
    enum: REPORT_REASON_CODES,
    description: 'Must match an active row in report_reasons',
  })
  @IsString()
  @IsIn([...REPORT_REASON_CODES])
  public readonly reason_code!: (typeof REPORT_REASON_CODES)[number];

  @ApiPropertyOptional({ example: 'Context for moderators.', maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  public readonly details?: string;
}
