import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class NotificationPreferencePatchItemDto {
  @ApiProperty({ example: 'friend_request' })
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  public readonly type_code!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  public readonly push_enabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  public readonly in_app_enabled?: boolean;
}
