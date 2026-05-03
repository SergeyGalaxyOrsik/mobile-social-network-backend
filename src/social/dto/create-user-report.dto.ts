import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

const REPORT_REASONS = [
  'spam',
  'harassment',
  'hate',
  'impersonation',
  'nudity',
  'scam',
  'other',
] as const;

export class CreateUserReportDto {
  @ApiProperty({
    example: 'spam',
    enum: REPORT_REASONS,
    description: 'Machine-readable reason code',
  })
  @IsString()
  @IsIn([...REPORT_REASONS])
  public readonly reason_code!: (typeof REPORT_REASONS)[number];

  @ApiPropertyOptional({ example: 'Repeated unsolicited links in DMs.', maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  public readonly details?: string;
}
