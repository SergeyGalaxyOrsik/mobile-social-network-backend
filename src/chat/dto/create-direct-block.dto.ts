import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class CreateDirectBlockDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  public readonly blocked_user_id!: string;
}
