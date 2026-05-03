import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class NotificationItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  public readonly notification_id!: string;

  @ApiProperty({ example: 'friend_request' })
  public readonly type_code!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  public readonly actor_user_id!: string | null;

  @ApiProperty({ example: 'Friend request' })
  public readonly title!: string;

  @ApiProperty({ example: 'Ann sent you a friend request' })
  public readonly body!: string;

  @ApiProperty({
    example: { request_id: '…', from_user_id: '…', from_username: 'Ann' },
    description: 'Structured metadata for deep links',
  })
  public readonly payload!: Record<string, unknown>;

  @ApiPropertyOptional({ description: 'ISO8601 when read' })
  public readonly read_at!: string | null;

  @ApiProperty({ description: 'ISO8601 creation time' })
  public readonly created_at!: string;
}
