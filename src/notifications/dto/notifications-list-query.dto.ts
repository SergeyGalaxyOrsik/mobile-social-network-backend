import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';

const NOTIFICATIONS_LIMIT_DEFAULT = 20;
const NOTIFICATIONS_LIMIT_MAX = 100;

export class NotificationsListQueryDto {
  @ApiPropertyOptional({
    default: NOTIFICATIONS_LIMIT_DEFAULT,
    minimum: 1,
    maximum: NOTIFICATIONS_LIMIT_MAX,
    description: 'Page size',
  })
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === '' ? undefined : Number(value),
  )
  @IsInt()
  @Min(1)
  @Max(NOTIFICATIONS_LIMIT_MAX)
  public readonly limit?: number;

  @ApiPropertyOptional({
    default: 0,
    minimum: 0,
    description: 'Offset for pagination',
  })
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === '' ? undefined : Number(value),
  )
  @IsInt()
  @Min(0)
  public readonly offset?: number;

  @ApiPropertyOptional({
    description: 'When true, only notifications with read_at IS NULL',
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === '') {
      return undefined;
    }
    if (value === true || value === 'true' || value === '1') {
      return true;
    }
    if (value === false || value === 'false' || value === '0') {
      return false;
    }
    return undefined;
  })
  @IsBoolean()
  public readonly unread_only?: boolean;
}
