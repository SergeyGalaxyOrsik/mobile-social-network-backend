import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class DirectChatSubscribeDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  public readonly peer_user_id!: string;
}
