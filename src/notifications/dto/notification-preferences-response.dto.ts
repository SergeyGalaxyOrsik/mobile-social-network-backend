import { ApiProperty } from '@nestjs/swagger';
import { NotificationPreferenceItemResponseDto } from './notification-preference-item-response.dto';

export class NotificationPreferencesResponseDto {
  @ApiProperty({ type: [NotificationPreferenceItemResponseDto] })
  public readonly items!: NotificationPreferenceItemResponseDto[];
}
