import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class BanUserDto {
  @ApiProperty({ example: 'Repeated policy violations after warnings.' })
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  public readonly reason_text!: string;

  @ApiPropertyOptional({
    description: 'If omitted, ban is indefinite until lifted manually',
    example: '2027-01-01T00:00:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  public readonly ends_at?: string;
}
