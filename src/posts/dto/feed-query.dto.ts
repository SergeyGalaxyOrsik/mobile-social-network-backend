import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

const FEED_LIMIT_DEFAULT = 20;
const FEED_LIMIT_MAX = 100;

export class FeedQueryDto {
  @ApiPropertyOptional({
    default: FEED_LIMIT_DEFAULT,
    minimum: 1,
    maximum: FEED_LIMIT_MAX,
    description: 'Page size',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(FEED_LIMIT_MAX)
  limit?: number;

  @ApiPropertyOptional({
    default: 0,
    minimum: 0,
    description: 'Offset for pagination',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}
