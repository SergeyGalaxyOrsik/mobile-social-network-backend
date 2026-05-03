import { ApiProperty } from '@nestjs/swagger';
import { DirectMessageItemDto } from './direct-message-item.dto';

export class DirectMessagesListResponseDto {
  @ApiProperty({ type: [DirectMessageItemDto] })
  public items!: DirectMessageItemDto[];

  @ApiProperty({ example: 42 })
  public total!: number;
}
