import { ApiProperty } from '@nestjs/swagger';
import { DirectBlockItemDto } from './direct-block-item.dto';

export class DirectBlocksListResponseDto {
  @ApiProperty({ type: [DirectBlockItemDto] })
  public items!: DirectBlockItemDto[];
}
