import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, ValidateNested } from 'class-validator';
import { NotificationPreferencePatchItemDto } from './notification-preference-patch-item.dto';

export class UpdateNotificationPreferencesDto {
  @ApiProperty({ type: [NotificationPreferencePatchItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => NotificationPreferencePatchItemDto)
  public readonly items!: NotificationPreferencePatchItemDto[];
}
