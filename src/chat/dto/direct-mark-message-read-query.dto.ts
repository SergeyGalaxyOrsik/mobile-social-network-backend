import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class DirectMarkMessageReadQueryDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The friend you are chatting with (same peer as GET /messages).',
  })
  @IsUUID('4')
  public peer_user_id!: string;
}
