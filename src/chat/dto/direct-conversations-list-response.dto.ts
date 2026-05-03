import { ApiProperty } from '@nestjs/swagger';
import { DirectConversationItemDto } from './direct-conversation-item.dto';

export class DirectConversationsListResponseDto {
  @ApiProperty({ type: [DirectConversationItemDto] })
  public items!: DirectConversationItemDto[];

  @ApiProperty({ example: 3 })
  public total!: number;
}
