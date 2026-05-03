import { ApiProperty } from '@nestjs/swagger';

export class NotificationPreferenceItemResponseDto {
  @ApiProperty({ example: 'friend_request' })
  public readonly type_code!: string;

  @ApiProperty({ example: true })
  public readonly push_enabled!: boolean;

  @ApiProperty({ example: true })
  public readonly in_app_enabled!: boolean;
}
