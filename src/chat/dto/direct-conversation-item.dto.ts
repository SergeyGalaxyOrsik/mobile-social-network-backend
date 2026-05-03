import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DirectMessageItemDto } from './direct-message-item.dto';

export class DirectConversationItemDto {
  @ApiProperty({ format: 'uuid' })
  public conversation_id!: string;

  @ApiProperty({ format: 'uuid' })
  public peer_user_id!: string;

  @ApiProperty({
    example: '2026-04-22T12:00:00.000Z',
    description: 'Last message time, or conversation creation time if empty',
  })
  public last_activity_at!: string;

  @ApiPropertyOptional({
    type: DirectMessageItemDto,
    description: 'Null if there are no messages yet',
  })
  public last_message!: DirectMessageItemDto | null;
}
