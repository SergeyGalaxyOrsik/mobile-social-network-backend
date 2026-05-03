import { ApiProperty } from '@nestjs/swagger';

export class DirectBlockItemDto {
  @ApiProperty({ format: 'uuid' })
  public user_id!: string;

  @ApiProperty({ example: '2026-04-22T12:00:00.000Z' })
  public blocked_at!: string;
}
