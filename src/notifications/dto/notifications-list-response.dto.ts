import { ApiProperty } from '@nestjs/swagger';
import { NotificationItemResponseDto } from './notification-item-response.dto';

export class NotificationsListResponseDto {
  @ApiProperty({ type: [NotificationItemResponseDto] })
  public readonly items!: NotificationItemResponseDto[];

  @ApiProperty({ example: 42 })
  public readonly total!: number;
}
