import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DirectMessageMediaItemDto } from './direct-message-media-item.dto';

export class DirectMessageItemDto {
  @ApiProperty({ format: 'uuid' })
  public message_id!: string;

  @ApiProperty({ format: 'uuid' })
  public conversation_id!: string;

  @ApiProperty({ format: 'uuid' })
  public sender_id!: string;

  @ApiProperty({
    example: 'Hello!',
    description: 'Empty when the message is media-only',
  })
  public body!: string;

  @ApiProperty({ example: '2026-04-22T12:00:00.000Z' })
  public created_at!: string;

  @ApiProperty({ type: [DirectMessageMediaItemDto] })
  public media!: DirectMessageMediaItemDto[];

  @ApiPropertyOptional({
    nullable: true,
    description:
      'When you sent the message: ISO time your friend read it (from direct_message_receipts). Null if unread or you are not the sender.',
    example: '2026-04-22T12:00:00.000Z',
  })
  public read_by_peer_at?: string | null;
}
