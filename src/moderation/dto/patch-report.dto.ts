import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

const REPORT_STATUSES = ['pending', 'triaged', 'resolved', 'dismissed'] as const;

export class PatchReportDto {
  @ApiProperty({ enum: REPORT_STATUSES })
  @IsString()
  @IsIn([...REPORT_STATUSES])
  public readonly status!: (typeof REPORT_STATUSES)[number];

  @ApiPropertyOptional({ example: 'Duplicate of #123', maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  public readonly resolution_note?: string;
}
